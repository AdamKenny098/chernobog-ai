package ai.chernobog.companion

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

private const val DEFAULT_UPDATE_BASE = "https://homelab-server.tail3fcb3d.ts.net:10444/updates"
private const val MAX_APK = 200L * 1024 * 1024
private fun digest(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }
private fun request(url: String): HttpsURLConnection {
    val connection = URL(url).openConnection() as HttpsURLConnection
    connection.instanceFollowRedirects = false
    connection.connectTimeout = 10000
    connection.readTimeout = 30000
    try {
        require(connection.responseCode == 200) { "Update server HTTP " + connection.responseCode }
        return connection
    } catch (e: Exception) { connection.disconnect(); throw e }
}
private fun readRelease(base: String): MobileRelease {
    val c = request(EndpointPolicy.normalize(base) + "/latest.json")
    try {
        val raw = c.inputStream.use(::readMobileManifestBytes)
        val j = JSONObject(String(raw, Charsets.UTF_8))
        return validateMobileRelease(j.get("versionCode"), j.getString("versionName"), j.getString("sha256"), j.getString("file"))
    } finally { c.disconnect() }
}
@Suppress("DEPRECATION")
private fun fetchApk(context: Context, base: String, release: MobileRelease): File {
    val dir = File(context.cacheDir, "updates").apply { mkdirs() }
    val file = File(dir, "pending.apk")
    val md = MessageDigest.getInstance("SHA-256")
    try {
        val c = request(EndpointPolicy.normalize(base) + "/" + release.file)
        try {
            c.inputStream.use { input -> file.outputStream().use { output ->
                val buffer = ByteArray(65536)
                var total = 0L
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    total += n
                    require(total <= MAX_APK) { "APK too large" }
                    md.update(buffer, 0, n)
                    output.write(buffer, 0, n)
                }
            } }
        } finally { c.disconnect() }
        require(digest(md.digest()) == release.hash) { "APK hash mismatch" }
        val pm = context.packageManager
        val flags = PackageManager.GET_SIGNING_CERTIFICATES
        val installed = pm.getPackageInfo(context.packageName, flags)
        val candidate = pm.getPackageArchiveInfo(file.absolutePath, flags) ?: error("Invalid APK")
        require(candidate.packageName == context.packageName && candidate.longVersionCode == release.code && candidate.versionName == release.name && release.newerThan(installed.longVersionCode)) { "Wrong package or version" }
        val current = installed.signingInfo?.apkContentsSigners?.map { digest(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }?.toSet()
        val incoming = candidate.signingInfo?.apkContentsSigners?.map { digest(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }?.toSet()
        require(!current.isNullOrEmpty() && current == incoming) { "APK signing key mismatch" }
        return file
    } catch (e: Exception) { file.delete(); throw e }
}

@Composable
fun MobileUpdateControl() {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("mobile_updates", Context.MODE_PRIVATE) }
    var base by remember { mutableStateOf(prefs.getString("base", DEFAULT_UPDATE_BASE) ?: DEFAULT_UPDATE_BASE) }
    var draftBase by remember { mutableStateOf(base) }
    var dialog by remember { mutableStateOf(false) }
    var advanced by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Version " + BuildConfig.VERSION_NAME) }
    var release by remember { mutableStateOf<MobileRelease?>(null) }
    val scope = rememberCoroutineScope()
    suspend fun check() {
        busy = true
        release = null
        try {
            val result = withContext(Dispatchers.IO) { readRelease(base) }
            if (result.newerThan(BuildConfig.VERSION_CODE.toLong())) {
                release = result
                status = "Version " + result.name + " available"
            } else status = "Up to date"
        } catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) { status = "Update check failed: " + (e.message ?: "Network error") }
        finally { busy = false }
    }
    LaunchedEffect(Unit) { check() }
    TextButton(onClick = { dialog = true }) { Text(if (release != null) "Update available" else "Updates") }
    if (dialog) AlertDialog(
        onDismissRequest = { if (!busy) dialog = false },
        title = { Text("Chernobog updates") },
        text = { Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(status)
            Text("Installed ${BuildConfig.VERSION_NAME} · code ${BuildConfig.VERSION_CODE}")
            TextButton(enabled = !busy, onClick = { scope.launch { check() } }) { Text("Check for updates") }
            TextButton(enabled = !busy, onClick = { advanced = !advanced }) {
                Text(if (advanced) "Hide test channel settings" else "Advanced test channel")
            }
            if (advanced) {
                OutlinedTextField(value = draftBase, onValueChange = { draftBase = it }, enabled = !busy,
                    label = { Text("HTTPS update directory") }, singleLine = true)
                TextButton(enabled = !busy, onClick = {
                    try {
                        base = EndpointPolicy.normalize(draftBase)
                        draftBase = base
                        prefs.edit().putString("base", base).apply()
                        scope.launch { check() }
                    } catch (_: IllegalArgumentException) {
                        status = "Enter a valid HTTPS update directory."
                    }
                }) { Text("Save test channel and check") }
                TextButton(enabled = !busy, onClick = {
                    base = DEFAULT_UPDATE_BASE
                    draftBase = base
                    prefs.edit().remove("base").apply()
                    scope.launch { check() }
                }) { Text("Restore normal update channel") }
            }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        } },
        confirmButton = {
            Button(enabled = !busy && release != null, onClick = {
                if (!context.packageManager.canRequestPackageInstalls()) {
                    context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)))
                    status = "Allow installation from Chernobog, then tap Install again."
                } else {
                    val selected = release ?: return@Button
                    val source = base
                    scope.launch {
                        busy = true
                        try {
                            val apk = withContext(Dispatchers.IO) { fetchApk(context, source, selected) }
                            val uri = FileProvider.getUriForFile(context, context.packageName + ".updates", apk)
                            context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                            status = "Approve installation in Android."
                        } catch (e: kotlinx.coroutines.CancellationException) { throw e }
                        catch (e: Exception) { status = "Install failed: " + (e.message ?: "Unknown error") }
                        finally { busy = false }
                    }
                }
            }) { Text("Install") }
        },
        dismissButton = { TextButton(enabled = !busy, onClick = { dialog = false }) { Text("Close") } }
    )
}
