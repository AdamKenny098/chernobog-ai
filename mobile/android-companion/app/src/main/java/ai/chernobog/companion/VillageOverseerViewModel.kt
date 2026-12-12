package ai.chernobog.companion

import android.app.Application
import android.media.MediaPlayer
import android.media.MediaRecorder
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URL
import java.util.UUID
import javax.net.ssl.HttpsURLConnection

internal class VillageOverseerClient {
    @Volatile private var active: HttpsURLConnection? = null
    fun cancel() { active?.disconnect() }
    fun reply(origin: String, session: String, message: String): String {
        require(message.isNotBlank() && message.length <= 8000)
        val base = VillageLinks.origin(origin)
        val connection = URL(base + "/api/overseer/chat").openConnection() as HttpsURLConnection
        active = connection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 15000
            connection.readTimeout = 130000
            connection.requestMethod = "POST"
            connection.setRequestProperty("Origin", base)
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Accept", "application/json")
            connection.doOutput = true
            val body = JSONObject().put("sessionId", session).put("message", message)
                .put("useVault", false).toString().toByteArray(Charsets.UTF_8)
            connection.setFixedLengthStreamingMode(body.size)
            connection.outputStream.use { it.write(body) }
            val code = connection.responseCode
            require(code == 200) { "Village Overseer returned HTTP " + code + ". No reply confirmed." }
            require(connection.contentType?.startsWith("application/json", ignoreCase = true) == true)
            val output = ByteArrayOutputStream()
            connection.inputStream.use { input ->
                val buffer = ByteArray(8192)
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    require(output.size() + read <= 262144) { "Overseer response too large" }
                    output.write(buffer, 0, read)
                }
            }
            val result = JSONObject(output.toString("UTF-8"))
            require(result.getString("responder") == "Overseer" && result.getString("sessionId") == session) {
                "Village did not confirm the Overseer identity and session."
            }
            return result.getString("reply").also { require(it.isNotBlank()) }
        } finally { if (active === connection) active = null; connection.disconnect() }
    }
}

data class VillageOverseerState(
    val turns: List<ConversationTurn> = emptyList(),
    val draft: String = "",
    val status: String = "Configure the private Village connection.",
    val error: String? = null,
    val busy: Boolean = false,
    val recording: Boolean = false,
    val speaking: Boolean = false,
    val speak: Boolean = false,
)

class VillageOverseerViewModel(application: Application) : AndroidViewModel(application) {
    private val credentials = SecureCredentialStore(application)
    private val village = VillageOverseerClient()
    private val sensory = ConversationClient()
    private val mutable = MutableStateFlow(VillageOverseerState())
    val state = mutable.asStateFlow()
    private var origin = ""
    private fun sessionId() = "village-overseer-" + UUID.randomUUID().toString()
    private var session = sessionId()
    private var generation = 0
    private var job: Job? = null
    private var recorder: MediaRecorder? = null
    private var recordingFile: File? = null
    private var player: MediaPlayer? = null
    private var playbackFile: File? = null

    fun configure(value: String) {
        val normalized = VillageLinks.origin(value)
        if (origin != normalized) {
            stop()
            origin = normalized
            session = sessionId()
            mutable.value = VillageOverseerState(status = "Ready to contact Village Overseer")
        }
    }
    fun draft(value: String) { mutable.value = mutable.value.copy(draft = value.take(8000)) }
    fun speak(value: Boolean) { if (!value) releasePlayer(); mutable.value = mutable.value.copy(speak = value) }
    fun permissionDenied() { mutable.value = mutable.value.copy(error = "Microphone permission is required for voice input.") }
    fun newSession() { stop(); session = sessionId(); mutable.value = VillageOverseerState(status = "New Overseer session", speak = mutable.value.speak) }
    fun send() {
        val text = mutable.value.draft.trim()
        if (text.isNotBlank() && !mutable.value.busy && !mutable.value.recording) turn(text, null)
    }

    @Suppress("DEPRECATION")
    fun startRecording() {
        if (origin.isBlank() || mutable.value.busy || mutable.value.recording) return
        val token = runCatching { credentials.chatToken() }.getOrDefault("")
        if (token.isBlank()) {
            mutable.value = mutable.value.copy(error = "Configure phone-core speech credentials in System first.")
            return
        }
        releasePlayer()
        try {
            val file = File.createTempFile("overseer-voice-", ".m4a", getApplication<Application>().cacheDir)
            recordingFile = file
            val active = MediaRecorder()
            recorder = active
            active.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioSamplingRate(16000)
                setAudioEncodingBitRate(64000)
                setMaxDuration(45000)
                setOutputFile(file.absolutePath)
                setOnInfoListener { source, what, _ ->
                    if (source === recorder && what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) finishRecording()
                }
                prepare()
                start()
            }
            mutable.value = mutable.value.copy(recording = true, status = "Recording / tap to send", error = null)
        } catch (_: Exception) {
            releaseRecorder()
            mutable.value = mutable.value.copy(recording = false, error = "Unable to start microphone.")
        }
    }
    fun finishRecording() {
        val active = recorder ?: return
        val file = recordingFile ?: return
        recorder = null
        recordingFile = null
        val valid = runCatching { active.stop() }.isSuccess
        runCatching { active.release() }
        mutable.value = mutable.value.copy(recording = false)
        if (valid && file.length() > 0) turn(null, file)
        else { file.delete(); mutable.value = mutable.value.copy(error = "Recording was too short or unavailable.") }
    }

    private fun turn(text: String?, audio: File?) {
        if (origin.isBlank() || mutable.value.busy) { audio?.delete(); return }
        releasePlayer()
        val epoch = ++generation
        val target = origin
        val id = session
        val speakReply = mutable.value.speak
        mutable.value = mutable.value.copy(busy = true, error = null, status = if (audio == null) "Contacting Overseer…" else "Transcribing on phone core…")
        job = viewModelScope.launch {
            try {
                val message = text ?: withContext(Dispatchers.IO) {
                    val token = credentials.chatToken()
                    require(token.isNotBlank()) { "Phone-core speech credentials are missing." }
                    sensory.transcribe(credentials.chatEndpoint(), token, checkNotNull(audio))
                }
                if (epoch != generation) return@launch
                require(message.isNotBlank() && message.length <= 8000) { "Message exceeds the permitted length." }
                mutable.value = mutable.value.copy(draft = message, status = "Contacting Overseer…")
                val reply = withContext(Dispatchers.IO) { village.reply(target, id, message) }
                if (epoch != generation) return@launch
                mutable.value = mutable.value.copy(turns = (mutable.value.turns +
                    listOf(ConversationTurn("You", message), ConversationTurn("Overseer", reply))).takeLast(100),
                    draft = "", status = "Verified Overseer reply")
                if (speakReply && mutable.value.speak) {
                    try {
                        require(reply.length <= 4000) { "Reply is too long for speech; text is available." }
                        val bytes = withContext(Dispatchers.IO) {
                            val token = credentials.chatToken()
                            require(token.isNotBlank()) { "Phone-core speech credentials are missing." }
                            sensory.request(credentials.chatEndpoint(), token, "/api/sensory/speak",
                                JSONObject().put("text", reply).toString().toByteArray())
                        }
                        if (epoch == generation && mutable.value.speak) play(bytes, epoch)
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { if (epoch == generation) mutable.value = mutable.value.copy(error = "Spoken reply unavailable; the verified text reply is retained.") }
                }
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { if (epoch == generation) mutable.value = mutable.value.copy(status = "No reply confirmed", error = e.message ?: "Unable to contact Overseer.") }
            finally {
                audio?.delete()
                if (epoch == generation) mutable.value = mutable.value.copy(busy = false)
            }
        }
    }

    private fun play(bytes: ByteArray, epoch: Int) {
        require(bytes.isNotEmpty())
        val file = File.createTempFile("overseer-reply-", ".audio", getApplication<Application>().cacheDir)
        playbackFile = file
        try {
            file.writeBytes(bytes)
            val active = MediaPlayer()
            player = active
            active.setDataSource(file.absolutePath)
            active.setOnPreparedListener {
                if (player === active && generation == epoch && mutable.value.speak) {
                    if (runCatching { active.start() }.isSuccess) mutable.value = mutable.value.copy(speaking = true)
                    else { releasePlayer(); mutable.value = mutable.value.copy(error = "Speech playback failed.") }
                }
            }
            active.setOnCompletionListener { if (player === active) releasePlayer() }
            active.setOnErrorListener { _, _, _ ->
                if (player === active) { releasePlayer(); mutable.value = mutable.value.copy(error = "Speech playback failed.") }
                true
            }
            active.prepareAsync()
        } catch (e: Exception) { releasePlayer(); throw e }
    }
    private fun releasePlayer() {
        val active = player
        player = null
        runCatching { active?.release() }
        playbackFile?.delete()
        playbackFile = null
        mutable.value = mutable.value.copy(speaking = false)
    }
    private fun releaseRecorder() {
        val active = recorder
        recorder = null
        runCatching { active?.stop() }
        runCatching { active?.release() }
        recordingFile?.delete()
        recordingFile = null
    }
    fun stop() {
        val interrupted = mutable.value.busy || mutable.value.recording || mutable.value.speaking
        generation++
        job?.cancel()
        job = null
        village.cancel()
        sensory.cancel()
        releaseRecorder()
        releasePlayer()
        mutable.value = mutable.value.copy(busy = false, recording = false, speaking = false,
            status = if (interrupted) "Interrupted; a submitted message may have reached the server." else mutable.value.status)
    }
    override fun onCleared() { stop(); super.onCleared() }
}
