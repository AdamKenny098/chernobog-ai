package ai.chernobog.companion

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import java.net.URI

// Life System uses an HTTP-only browser cookie. Never import or copy it,
// attach companion credentials, or create a separate character database.
internal object VillageLinks {
    fun origin(raw: String): String {
        val uri = URI(EndpointPolicy.normalize(raw))
        require(uri.rawPath.isNullOrEmpty() || uri.rawPath == "/") { "Enter the Village HTTPS origin, without a path." }
        require(uri.port == -1 || uri.port in 1..65535) { "Invalid port." }
        return uri.toString().trimEnd('/')
    }
    fun life(raw: String, anchor: String): String {
        require(anchor in setOf("character-name", "life-class", "life-attributes", "life-achievements",
            "quest-log", "life-vitality", "life-social", "life-companion", "life-chronicle", "life-overseer"))
        return origin(raw) + "/life-system?from=android#" + anchor
    }
}
internal fun villagePrefs(context: Context) = context.getSharedPreferences("village_connection", Context.MODE_PRIVATE)

@Composable
internal fun VillageAddress(compact: Boolean = false, content: @Composable (String) -> Unit) {
    val context = LocalContext.current
    val prefs = remember { villagePrefs(context) }
    var saved by remember { mutableStateOf(prefs.getString("origin", "").orEmpty()) }
    var draft by remember { mutableStateOf(saved) }
    var error by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf(saved.isBlank() || !compact) }
    if (compact && !editing) {
        TextButton(onClick = { editing = true }) { Text("Change Village address") }
    } else {
        Text("VILLAGE CONNECTION", color = ChernobogAmberBright, style = MaterialTheme.typography.labelLarge)
        OutlinedTextField(value = draft, onValueChange = { draft = it; error = null },
            label = { Text("Private Village HTTPS address") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), modifier = Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = {
                try {
                    val normalized = VillageLinks.origin(draft)
                    prefs.edit().putString("origin", normalized).apply()
                    saved = normalized
                    draft = normalized
                    error = null
                    editing = !compact
                } catch (_: Exception) { error = "Enter the Village HTTPS origin, including its port if needed." }
            }) { Text("Save Village address") }
            if (compact && saved.isNotBlank()) TextButton(onClick = { draft = saved; editing = false }) { Text("Cancel") }
        }
        error?.let { Text(it, color = ChernobogDanger) }
    }
    if (saved.isNotBlank() && (!compact || !editing)) key(saved) { content(saved) }
    else if (saved.isBlank()) Text("Configure your existing private Village address to enable this module.", color = ChernobogMuted)
}

@Composable
internal fun LifeModule(title: String, description: String, links: List<Pair<String, String>>, back: () -> Unit) {
    val context = LocalContext.current
    var error by remember { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TextButton(onClick = back) { Text("Back to command centre") }
        Text(title, style = MaterialTheme.typography.headlineMedium)
        Text(description, color = ChernobogMuted)
        Text("Opens the shared Village Life System in your browser. Use the same address and browser profile to retain your existing character; a different profile may have separate progress. No mobile credentials are transferred.")
        VillageAddress { origin ->
            links.forEach { (label, anchor) ->
                OutlinedButton(onClick = {
                    try {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(VillageLinks.life(origin, anchor))))
                        error = null
                    } catch (_: Exception) { error = "Unable to open the Village in a browser." }
                }, modifier = Modifier.fillMaxWidth()) { Text(label) }
            }
        }
        error?.let { Text(it, color = ChernobogDanger) }
    }
}
