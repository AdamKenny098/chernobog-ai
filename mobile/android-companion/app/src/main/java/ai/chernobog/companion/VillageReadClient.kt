package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal object VillageReadClient {
    fun get(origin: String, path: String, bearer: String? = null): JSONObject {
        require(path in setOf("/api/project-tracker", "/api/trade-hall"))
        val connection = URL(VillageLinks.origin(origin) + path).openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 10000
            connection.readTimeout = 15000
            connection.setRequestProperty("Accept", "application/json")
            connection.useCaches = false
            if (!bearer.isNullOrBlank()) {
                require(path == "/api/project-tracker")
                connection.setRequestProperty("Authorization", "Bearer " + bearer.trim())
            }
            val code = connection.responseCode
            require(code == 200) { when (code) {
                401, 403 -> "Access rejected. Check your Village credentials."
                404 -> "This Village release does not expose the requested module."
                503 -> "The service is unavailable or not configured."
                else -> "Village returned HTTP " + code
            } }
            require(connection.contentType?.startsWith("application/json", ignoreCase = true) == true) { "Unexpected Village response" }
            val output = ByteArrayOutputStream()
            connection.inputStream.use { input ->
                val buffer = ByteArray(8192)
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    require(output.size() + read <= 262144) { "Village response too large" }
                    output.write(buffer, 0, read)
                }
            }
            return JSONObject(output.toString("UTF-8"))
        } finally { connection.disconnect() }
    }
}

internal data class WorkshopCard(val title: String, val lane: String, val details: String)
internal data class WorkshopProject(val name: String, val version: String, val objective: String, val cards: List<WorkshopCard>, val vault: String?)
internal data class WorkshopBoard(val revision: Long, val projects: List<WorkshopProject>)
internal fun parseWorkshop(value: JSONObject): WorkshopBoard {
    val revision = value.getLong("revision")
    require(revision >= 0)
    val list = value.getJSONArray("projects")
    require(list.length() <= 50)
    return WorkshopBoard(revision, (0 until list.length()).map { i ->
        val p = list.getJSONObject(i)
        val cards = p.getJSONArray("cards")
        require(cards.length() <= 100)
        WorkshopProject(p.getString("name"), p.getString("version"), p.getString("objective"),
            (0 until cards.length()).map { index ->
                val c = cards.getJSONObject(index)
                WorkshopCard(c.getString("title"), c.getString("lane"), c.getString("details"))
            }, p.optJSONObject("vaultLink")?.let { link ->
                when (link.optString("state")) {
                    "linked" -> "Vault: " + link.getString("projectId")
                    "pending" -> "Vault registration pending"
                    else -> null
                }
            })
    })
}

@Composable
internal fun WorkshopPanel(back: () -> Unit, openVault: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TextButton(onClick = back) { Text("Back to command centre") }
        Text("Workshop", style = MaterialTheme.typography.headlineMedium)
        Text("Read-only view of the shared Village project tracker.", color = ChernobogMuted)
        Button(onClick = openVault) { Text("Open Vault") }
        VillageAddress { origin -> WorkshopContent(origin) }
    }
}

@Composable
private fun WorkshopContent(origin: String) {
    var key by remember { mutableStateOf("") }
    var board by remember { mutableStateOf<WorkshopBoard?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    OutlinedTextField(value = key, onValueChange = { key = it; board = null; error = null }, enabled = !busy,
        label = { Text("Village tracker key") }, singleLine = true,
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), modifier = Modifier.fillMaxWidth())
    Text("The key stays in this screen's memory and is only sent to the configured HTTPS Village origin.", color = ChernobogMuted, style = MaterialTheme.typography.bodySmall)
    Button(enabled = !busy && key.isNotBlank(), onClick = {
        val token = key
        board = null
        error = null
        busy = true
        scope.launch {
            try { board = withContext(Dispatchers.IO) { parseWorkshop(VillageReadClient.get(origin, "/api/project-tracker", token)) } }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = e.message ?: "Unable to load project tracker" }
            finally { busy = false }
        }
    }) { Text("Load shared projects") }
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    error?.let { Text(it, color = ChernobogDanger) }
    board?.let { snapshot ->
        Text("Board revision " + snapshot.revision, color = ChernobogMuted)
        if (snapshot.projects.isEmpty()) Text("No projects in the shared tracker.")
        snapshot.projects.forEach { project ->
            var expanded by remember(project) { mutableStateOf(false) }
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(project.name, style = MaterialTheme.typography.titleMedium, color = ChernobogAmberBright)
                    if (project.version.isNotBlank()) Text(project.version)
                    Text(project.objective)
                    project.vault?.let { Text(it, color = ChernobogMuted) }
                    TextButton(onClick = { expanded = !expanded }) { Text(if (expanded) "Hide tasks" else "Show tasks (" + project.cards.size + ")") }
                    if (expanded) project.cards.forEach { card ->
                        HorizontalDivider()
                        Text(card.lane + " / " + card.title)
                        if (card.details.isNotBlank()) Text(card.details, color = ChernobogMuted, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}
