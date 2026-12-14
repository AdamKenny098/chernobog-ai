package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

private suspend fun gateway(store: SecureCredentialStore, path: String, method: String, body: JSONObject?) =
    withContext(Dispatchers.IO) {
        val token = store.savedToken() ?: error("Pair this device in System first.")
        val endpoint = EndpointPolicy.apiUrl(store.savedEndpoint(), "/api/unification/v1/" + path)
        val connection = URL(endpoint).openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 10000
            connection.readTimeout = if (path == "overseer") 125000 else 15000
            connection.requestMethod = method
            connection.setRequestProperty("Authorization", "Bearer " + token)
            connection.setRequestProperty("Accept", "application/json")
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            when (connection.responseCode) {
                in 200..299 -> Unit
                401 -> error("Pairing expired. Reconnect in System.")
                403 -> error("This paired device needs owner access on Nitro.")
                400 -> error("The module rejected that action. Check the values or refresh and try again.")
                404 -> error("This module or record is unavailable.")
                429 -> error("Too many requests. Try again in a minute.")
                else -> error("The module could not complete the request.")
            }
            val output = java.io.ByteArrayOutputStream()
            connection.inputStream.use { input ->
                val buffer = ByteArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    require(output.size() + count <= 1100000) { "Response exceeds the app limit." }
                    output.write(buffer, 0, count)
                }
            }
            val bytes = output.toByteArray()
            JSONObject(String(bytes, Charsets.UTF_8)).get("data")
        } finally { connection.disconnect() }
    }

@Composable
internal fun UnifiedPanel(module: String, title: String, back: () -> Unit, legacy: (() -> Unit)? = null) {
    val context = LocalContext.current
    val store = remember(context) { SecureCredentialStore(context) }
    val scope = rememberCoroutineScope()
    var data by remember(module) { mutableStateOf<Any?>(null) }
    var problem by remember(module) { mutableStateOf<String?>(null) }
    var busy by remember(module) { mutableStateOf(false) }
    var draft by remember(module) { mutableStateOf("") }
    var thread by remember(module) { mutableStateOf(listOf<String>()) }
    var editing by remember(module) { mutableStateOf<String?>(null) }
    var name by remember(module) { mutableStateOf("") }
    var ingredients by remember(module) { mutableStateOf("") }
    var steps by remember(module) { mutableStateOf("") }
    var confirm by remember(module) { mutableStateOf(false) }
    var project by remember(module) { mutableStateOf<String?>(null) }
    fun request(path: String = module, method: String = "GET", body: JSONObject? = null, onSuccess: (Any) -> Unit = { data = it }) {
        if (busy) return
        busy = true
        problem = null
        scope.launch {
            try { onSuccess(gateway(store, path, method, body)) }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (failure: Exception) { problem = failure.message ?: "Connection failed." }
            finally { busy = false }
        }
    }
    fun load() {
        when (module) {
            "overseer" -> Unit
            "vault" -> request(method = "POST", body = JSONObject().put("action", "list"))
            else -> request()
        }
    }
    LaunchedEffect(module) { load() }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TextButton(onClick = back) { Text("Back to command centre") }
        Text(title, style = MaterialTheme.typography.headlineMedium)
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (!busy && problem == null && (data != null || thread.isNotEmpty())) {
            Text("Connected to Chernobog", color = ChernobogMuted, style = MaterialTheme.typography.labelMedium)
        }
        problem?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        if (module != "overseer") TextButton(onClick = { project = null; load() }, enabled = !busy) { Text("Refresh") }
        legacy?.let { TextButton(onClick = it) { Text("Open previous controls") } }
        when (module) {
            "overseer" -> {
                thread.forEach { Text(it) }
                TextButton(enabled = !busy, onClick = {
                    request(method = "POST", body = JSONObject().put("operation", "nitroDiagnostics")) { result ->
                        thread = thread + (result as JSONObject).getString("reply")
                    }
                }) { Text("Check Nitro status") }
                OutlinedTextField(draft, { draft = it }, label = { Text("Message") }, modifier = Modifier.fillMaxWidth())
                Button(enabled = !busy && draft.isNotBlank(), onClick = {
                    val message = draft.trim()
                    request(method = "POST", body = JSONObject().put("message", message)) { result ->
                        thread = thread + listOf("You: " + message, (result as JSONObject).getString("reply"))
                        draft = ""
                    }
                }) { Text("Send") }
            }
            "cookbook" -> {
                val recipes = (data as? JSONObject)?.optJSONArray("recipes")
                if (editing == null) {
                    JsonRows(recipes) { recipe ->
                        TextButton(enabled = !busy, onClick = {
                            request("cookbook/" + recipe.getString("id")) { result ->
                                val value = result as JSONObject
                                editing = value.getString("id")
                                name = value.getString("title")
                                ingredients = value.getJSONArray("ingredients").lines()
                                steps = value.getJSONArray("steps").lines()
                            }
                        }) { Text(recipe.optString("title")) }
                    }
                    Button(enabled = !busy, onClick = { editing = ""; name = ""; ingredients = ""; steps = "" }) { Text("New recipe") }
                } else {
                    OutlinedTextField(name, { name = it }, label = { Text("Recipe name") })
                    OutlinedTextField(ingredients, { ingredients = it }, label = { Text("Ingredients, one per line") })
                    OutlinedTextField(steps, { steps = it }, label = { Text("Instructions, one step per line") })
                    val id = editing.orEmpty()
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(enabled = !busy && name.isNotBlank() && ingredients.isNotBlank() && steps.isNotBlank(), onClick = {
                            val value = JSONObject().put("title", name)
                                .put("ingredients", JSONArray(ingredients.lineSequence().filter { it.isNotBlank() }.toList()))
                                .put("steps", JSONArray(steps.lineSequence().filter { it.isNotBlank() }.toList()))
                            val path = if (id.isEmpty()) module else "$module/$id"
                            request(path, if (id.isEmpty()) "POST" else "PUT", value) { editing = null; data = null }
                        }) { Text("Save") }
                        TextButton(enabled = !busy, onClick = { editing = null }) { Text("Close") }
                        if (id.isNotEmpty()) TextButton(enabled = !busy, onClick = { confirm = true }) { Text("Delete") }
                    }
                    if (confirm) AlertDialog(
                        onDismissRequest = { confirm = false },
                        title = { Text("Delete this recipe?") },
                        confirmButton = { TextButton(onClick = {
                            confirm = false
                            request("$module/$id", "DELETE") { editing = null; data = null }
                        }) { Text("Delete") } },
                        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } },
                    )
                }
                LaunchedEffect(editing, data, busy) {
                    if (editing == null && data == null && !busy && problem == null) load()
                }
            }
            "vault" -> {
                val value = data as? JSONObject
                JsonRows(value?.optJSONArray("projects")) { entry ->
                    TextButton(enabled = !busy, onClick = {
                        val id = entry.getString("id")
                        request(method = "POST", body = JSONObject().put("action", "select").put("projectId", id)) {
                            data = it; project = id
                        }
                    }) { Text(entry.optString("name", entry.optString("id"))) }
                }
                project?.let { id ->
                    TextButton(enabled = !busy, onClick = {
                        request(method = "POST", body = JSONObject().put("action", "browse").put("projectId", id))
                    }) { Text("Browse selected project") }
                    OutlinedTextField(draft, { draft = it }, label = { Text("Search Vault") })
                    Button(enabled = !busy && draft.trim().length >= 2, onClick = {
                        request(method = "POST", body = JSONObject().put("action", "search").put("query", draft.trim()))
                    }) { Text("Search") }
                }
                JsonRows(value?.optJSONArray("records") ?: value?.optJSONArray("snippets")) {
                    Text(it.optString("excerpt", it.optString("text", it.optString("body"))))
                }
            }
            "diagnostics" -> {
                val value = data as? JSONObject
                value?.optJSONObject("host")?.let { host ->
                    if (!host.isNull("cpuPercent")) Text("CPU: " + host.optInt("cpuPercent") + "%")
                    Text("Free RAM: " + host.optLong("memoryFreeBytes") / 1048576 + " MiB")
                    host.optJSONObject("storage")?.let { Text("Free disk: " + it.optLong("availableBytes") / 1073741824 + " GiB") }
                    Text("Uptime: " + host.optLong("uptimeSeconds") / 3600 + " hours")
                    Text(if (host.optBoolean("networkInterfaceAvailable")) "Network interface up" else "No active network interface reported")
                    JsonRows(host.optJSONArray("temperatures")) { Text(it.optString("zone") + ": " + it.optString("celsius") + " °C") }
                }
                val services = value?.optJSONObject("services")
                if (value != null) for (group in listOf("system", "user")) {
                    Text(group.replaceFirstChar { it.uppercase() } + " services", style = MaterialTheme.typography.titleMedium)
                    if (services?.isNull(group) != false) Text("Service status unavailable")
                    JsonRows(services?.optJSONArray(group)) { service ->
                        Text(service.optString("name") + " · " + service.optString("state"))
                        if (!service.isNull("restarts")) Text("Restarts: " + service.optInt("restarts"))
                        if (!service.isNull("directory")) Text(service.optString("directory"), color = ChernobogMuted)
                    }
                }
                JsonRows(value?.optJSONArray("upstreams")) { upstream ->
                    Text(upstream.optString("name") + " · " + upstream.optString("state"))
                }
                if (value != null) {
                    Text("Listening TCP ports", style = MaterialTheme.typography.titleMedium)
                    if (value.isNull("tcpListeners")) Text("Listener details unavailable")
                    JsonRows(value.optJSONArray("tcpListeners")) { listener ->
                        Text("Port " + listener.optInt("port"))
                        if (!listener.optBoolean("ownershipObserved")) Text("Process ownership unavailable", color = ChernobogMuted)
                        JsonRows(listener.optJSONArray("processes")) {
                            Text(it.optString("name") + " · PID " + it.optInt("pid"))
                        }
                    }
                    val backups = value.optJSONObject("backups")
                    Text("Backup receipts", style = MaterialTheme.typography.titleMedium)
                    if (backups?.optString("verification") != "receipt_reported") Text("No verified receipt available")
                    JsonRows(backups?.optJSONArray("entries")) {
                        Text(it.optString("service") + " · " + it.optString("integrity") + " · " + it.optString("checkedAt"))
                    }
                }
            }
            "progression" -> (data as? JSONObject)?.let { progress ->
                ProgressionControls(progress, busy) { request(method = "POST", body = it) }
            }
            else -> {
                val value = data as? JSONObject
                if (module == "village" && value != null) {
                    Text("Status: " + value.optString("status"))
                }
                if (module == "trade" && value != null) {
                    Text(if (value.optBoolean("paused")) "Paper trading paused" else "Paper trading active")
                    if (!value.isNull("nav")) Text("Net asset value: " + value.optString("nav"))
                    if (!value.isNull("population")) Text("Traders: " + value.optString("population"))
                }
                val rows = when (module) {
                    "tracker" -> value?.optJSONArray("projects")
                    "trade" -> value?.optJSONArray("traders")
                    else -> value?.optJSONObject("registry")?.optJSONArray("agents")
                }
                JsonRows(rows) { item ->
                    val manifest = item.optJSONObject("manifest")
                    Text(manifest?.optString("name")?.takeIf { it.isNotBlank() }
                        ?: item.optString("name", item.optString("title", item.optString("id"))),
                        style = MaterialTheme.typography.titleMedium)
                    listOf("status", "state", "version", "objective", "strategy", "equity", "balance").forEach { field ->
                        if (!item.isNull(field)) Text(field.replaceFirstChar { it.uppercase() } + ": " + item.optString(field))
                    }
                }
                if (rows?.length() == 0) Text("No entries yet.")
                if (data != null && rows == null) Text("This release returned no compatible records.")
            }
        }
    }
}

private fun JSONArray.lines() = (0 until length()).joinToString("\n") { getString(it) }

@Composable
private fun JsonRows(array: JSONArray?, row: @Composable (JSONObject) -> Unit) {
    if (array != null) for (index in 0 until array.length()) {
        val value = array.optJSONObject(index) ?: continue
        row(value)
    }
}
