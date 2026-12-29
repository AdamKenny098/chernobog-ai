package ai.chernobog.companion

import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.Image
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import java.io.File
import java.io.RandomAccessFile
import java.util.Base64

// Checkpoints are local to this screen. Leaving the screen discards the private cache file.
@Composable
internal fun ObservatoryChunkDownload(api: FeatureRequests, device: String, root: String, parts: List<String>) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var file by remember { mutableStateOf<File?>(null) }
    var revision by remember { mutableStateOf("-") }
    var offset by remember { mutableLongStateOf(0) }
    var total by remember { mutableLongStateOf(-1) }
    var busy by remember { mutableStateOf(false) }
    var job by remember { mutableStateOf<Job?>(null) }
    var message by remember { mutableStateOf("") }
    var thumbnail by remember { mutableStateOf<android.graphics.Bitmap?>(null) }
    var thumbnailStatus by remember { mutableStateOf("") }
    var thumbnailBusy by remember { mutableStateOf(false) }
    fun discard() {
        file?.delete(); file = null; revision = "-"; offset = 0; total = -1
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        val source = file
        if (uri == null || source == null) {
            busy = false; message = "Save cancelled. Resume to choose a destination."
        } else {
            job = scope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        context.contentResolver.openOutputStream(uri, "w")?.use { out ->
                            source.inputStream().use { input -> input.copyTo(out) }
                        } ?: error("No destination")
                    }
                    discard(); message = "Saved."
                } catch (e: CancellationException) {
                    message = "Save cancelled; destination may be partial."; throw e
                } catch (_: Exception) {
                    message = "Save failed; destination may be partial. Resume to choose a destination."
                } finally { busy = false }
            }
        }
    }
    DisposableEffect(Unit) { onDispose { job?.cancel(); file?.delete() } }
    OutlinedButton(enabled = !busy, onClick = {
        busy = true
        job = scope.launch {
            try {
                val target = file ?: File.createTempFile("observatory-", ".part", context.cacheDir).also { file = it }
                while (total < 0 || offset < total) {
                    val route = observatoryChunkPath(device, root, parts, offset, revision) ?: error("Invalid transfer")
                    val result = api.get(route)
                    val version = result.optString("revision")
                    val length = result.optLong("totalBytes", -1)
                    val encoded = result.optString("base64")
                    require(length in 0L..(1L shl 30) && Regex("[a-f0-9]{64}").matches(version))
                    require(revision == "-" || revision == version)
                    require(total == -1L || total == length)
                    require(result.optLong("offset", -1) == offset && result.optString("name") == parts.last() &&
                            result.has("base64") && encoded.length <= 349528)
                    val bytes = Base64.getDecoder().decode(encoded)
                    require(bytes.size <= 262144 && result.optLong("sizeBytes", -1) == bytes.size.toLong() &&
                        offset + bytes.size <= length && (bytes.isNotEmpty() || length == offset))
                    require(result.optBoolean("eof") == (offset + bytes.size == length))
                    // Offset advances only after a complete local write. A cancelled write is truncated on resume.
                    withContext(Dispatchers.IO) {
                        RandomAccessFile(target, "rw").use { out ->
                            require(out.length() >= offset)
                            out.setLength(offset); out.seek(offset); out.write(bytes)
                        }
                    }
                    revision = version; total = length; offset += bytes.size
                    message = "$offset / $total bytes"
                }
                message = "Choose where to save."
                picker.launch(parts.last())
            } catch (e: CancellationException) {
                busy = false; message = "Paused. Resume or discard."; throw e
            } catch (_: Exception) {
                busy = false; message = "Interrupted, file changed, or exceeds 1 GiB. Resume or discard."
            }
        }
    }) { Text(if (busy) "Transferring" else if (file != null) "Resume download" else "Download (up to 1 GiB)") }
    if (total > 0) LinearProgressIndicator(progress = { (offset.toDouble() / total).toFloat().coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
    if (busy && job?.isActive == true) TextButton(onClick = { job?.cancel() }) { Text("Pause") }
    if (!busy && file != null) TextButton(onClick = { discard(); message = "Partial download discarded." }) { Text("Discard partial download") }
    if (message.isNotBlank()) Text(message, style = MaterialTheme.typography.bodySmall)
    if (parts.lastOrNull()?.substringAfterLast('.')?.lowercase() in setOf("png", "jpg", "jpeg", "webp")) {
        TextButton(enabled = !thumbnailBusy && !busy, onClick = {
            thumbnailBusy = true
            scope.launch {
                try {
                    val route = observatoryChunkPath(device, root, parts, 0, "-") ?: error("Invalid path")
                    val result = api.get(route)
                    val encoded = result.optString("base64")
                    require(result.optBoolean("eof") && result.optLong("totalBytes", -1) in 1L..262144L &&
                        encoded.length <= 349528 && result.optString("name") == parts.last())
                    val bytes = Base64.getDecoder().decode(encoded)
                    require(bytes.size.toLong() == result.optLong("totalBytes"))
                    thumbnail = withContext(Dispatchers.IO) {
                        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                        require(bounds.outWidth in 1..4096 && bounds.outHeight in 1..4096 &&
                            bounds.outWidth.toLong() * bounds.outHeight <= 8_000_000)
                        var sample = 1
                        while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 512) sample *= 2
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
                    }
                    thumbnailStatus = if (thumbnail != null) "" else "Image unavailable."
                } catch (e: CancellationException) { throw e }
                catch (_: Exception) { thumbnailStatus = "Thumbnail unavailable. Preview limit: 256 KiB and 8 megapixels." }
                finally { thumbnailBusy = false }
            }
        }) { Text("Load image thumbnail") }
        thumbnail?.let { Image(it.asImageBitmap(), contentDescription = "File thumbnail", modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp)) }
        if (thumbnailStatus.isNotBlank()) Text(thumbnailStatus, style = MaterialTheme.typography.bodySmall)
    }
}
