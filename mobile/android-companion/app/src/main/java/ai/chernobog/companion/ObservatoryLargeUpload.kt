package ai.chernobog.companion

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID

@Composable
internal fun ObservatoryLargeUpload(api: FeatureRequests, device: String, root: String, parts: List<String>, onFinished: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var expanded by remember { mutableStateOf(false) }
    var uri by remember { mutableStateOf<Uri?>(null) }
    var name by remember { mutableStateOf("") }
    var identifier by remember { mutableStateOf("") }
    var total by remember { mutableLongStateOf(-1) }
    var offset by remember { mutableLongStateOf(0) }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var job by remember { mutableStateOf<Job?>(null) }
    var finishing by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { selected ->
        uri = selected
        if (selected != null) {
            name = runCatching { context.contentResolver.query(selected, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                if (it.moveToFirst()) it.getString(0) else null
            } }.getOrNull() ?: "upload.bin"
        }
    }
    val route = observatoryFileMutationPath(device, root) ?: return
    suspend fun post(action: String, id: String, extra: JSONObject.() -> Unit = {}): JSONObject {
        val result = api.post(route, JSONObject().apply { put("action", action); put("uploadId", id); extra() })
        require(result.optString("status") == "succeeded") { "Unconfirmed transfer action" }
        return result
    }
    fun launchTransfer() {
        val source = uri ?: return
        if (busy || finishing || (identifier.isEmpty() && observatoryFileOperationPath(device, root, "download", parts + name) == null)) return
        busy = true
        job = scope.launch {
            try {
                val oldId = identifier
                if (oldId.isBlank()) {
                    message = "Checking source checksum (up to 1 GiB)."
                    val (size, digest) = withContext(Dispatchers.IO) {
                        val sha = MessageDigest.getInstance("SHA-256")
                        var count = 0L
                        context.contentResolver.openInputStream(source)?.use { input ->
                            val buffer = ByteArray(262144)
                            while (true) {
                                ensureActive()
                                val n = input.read(buffer)
                                if (n < 0) break
                                count += n
                                require(count <= (1L shl 30))
                                sha.update(buffer, 0, n)
                            }
                        } ?: error("No source")
                        count to sha.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
                    }
                    total = size
                    identifier = UUID.randomUUID().toString().replace("-", "")
                    post("upload-begin", identifier) { put("parts", JSONArray(parts + name)); put("totalBytes", size); put("sha256", digest) }
                }
                // Re-read the server checkpoint after every interruption, not the cached client position.
                val state = post("upload-status", identifier)
                total = state.optLong("totalBytes", -1)
                offset = state.optLong("offset", -1)
                require(total in 0L..(1L shl 30) && offset in 0L..total)
                val input = withContext(Dispatchers.IO) { context.contentResolver.openInputStream(source) ?: error("No source") }
                try {
                    withContext(Dispatchers.IO) {
                        var skip = offset
                        val buffer = ByteArray(262144)
                        while (skip > 0) {
                            ensureActive()
                            val n = input.read(buffer, 0, minOf(skip, buffer.size.toLong()).toInt())
                            require(n > 0)
                            skip -= n
                        }
                    }
                    while (offset < total) {
                        val bytes = withContext(Dispatchers.IO) {
                            val buffer = ByteArray(minOf(total - offset, 262144L).toInt())
                            var n = 0
                            while (n < buffer.size) {
                                ensureActive()
                                val got = input.read(buffer, n, buffer.size - n)
                                require(got > 0)
                                n += got
                            }
                            buffer
                        }
                        val result = post("upload-chunk", identifier) { put("offset", offset); put("content", Base64.getEncoder().encodeToString(bytes)) }
                        val acknowledged = result.optLong("offset", -1)
                        require(acknowledged == offset + bytes.size && result.optLong("totalBytes", -1) == total)
                        offset = acknowledged
                        message = "$offset / $total bytes acknowledged"
                    }
                    require(withContext(Dispatchers.IO) { input.read() } == -1)
                } finally { withContext(NonCancellable + Dispatchers.IO) { input.close() } }
                finishing = true
                message = "Verifying checksum and publishing file atomically."
                val result = post("upload-finish", identifier)
                require(result.optLong("offset", -1) == total && Regex("[a-f0-9]{64}").matches(result.optString("sha256")))
                identifier = ""; uri = null; finishing = false; message = "Upload verified."; onFinished()
            } catch (e: CancellationException) {
                message = if (finishing) "Final result uncertain. Recheck destination before any retry." else "Paused. Reopen this session using its ID."
                throw e
            } catch (_: Exception) {
                message = if (finishing) "Final result uncertain. Recheck destination and audit before retrying." else "Interrupted. Resume with the same source and session ID, or cancel staging."
            } finally { busy = false }
        }
    }
    TextButton(onClick = { expanded = !expanded }) { Text(if (expanded) "Hide large upload" else "Large upload / resume") }
    if (expanded) {
        OutlinedTextField(value = identifier, onValueChange = { identifier = it.take(32); finishing = false }, enabled = !busy && !finishing,
            label = { Text("Session ID (blank for new)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        if (identifier.isBlank()) OutlinedTextField(value = name, onValueChange = { name = it.take(128) }, enabled = !busy,
            label = { Text("Destination filename") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        TextButton(enabled = !busy && !finishing, onClick = { picker.launch(arrayOf("*/*")) }) { Text(if (uri == null) "Choose source file" else "Choose same source again") }
        OutlinedButton(enabled = !busy && !finishing && uri != null && (identifier.isBlank() || Regex("[a-f0-9]{32}").matches(identifier)),
            onClick = ::launchTransfer) { Text(if (identifier.isBlank()) "Start new upload" else "Resume upload") }
        if (busy && !finishing) TextButton(onClick = { job?.cancel() }) { Text("Pause upload") }
        if (!busy && !finishing && Regex("[a-f0-9]{32}").matches(identifier)) TextButton(onClick = {
            busy = true
            job = scope.launch {
                try {
                    post("upload-cancel", identifier); identifier = ""; offset = 0; total = -1; message = "Staging cancelled."
                } catch (_: Exception) { message = "Cancellation uncertain; retain the session ID for review." }
                finally { busy = false }
            }
        }) { Text("Cancel staging and delete partial upload") }
        if (total > 0) LinearProgressIndicator(progress = { (offset.toDouble() / total).toFloat().coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
        if (identifier.isNotBlank()) Text("Keep the session ID to resume after leaving this screen.")
        if (message.isNotBlank()) Text(message, style = MaterialTheme.typography.bodySmall)
    }
}
