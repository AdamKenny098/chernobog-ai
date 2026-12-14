package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

private data class VaultCollection(val id: String, val name: String)
private data class VaultExcerpt(val title: String?, val body: String, val source: String?)

@Composable
internal fun VaultScreen(openMemory: () -> Unit) {
    val api = rememberFeatureRequests()
    val scope = rememberCoroutineScope()
    var collections by remember { mutableStateOf(listOf<VaultCollection>()) }
    var selected by remember { mutableStateOf<VaultCollection?>(null) }
    var record by remember { mutableStateOf<VaultExcerpt?>(null) }
    var excerpts by remember { mutableStateOf<List<VaultExcerpt>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    fun request(action: String, collection: VaultCollection? = selected) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try {
                val body = JSONObject().put("action", action)
                if (action == "select" || action == "browse") body.put("projectId", collection?.id)
                if (action == "search") body.put("query", query.trim())
                val data = api.post("vault", body)
                if (action == "list") {
                    collections = data.rows("projects").mapNotNull { item ->
                        item.text("id")?.let { VaultCollection(it, item.text("name") ?: it) }
                    }
                } else {
                    if (action == "select") selected = collection
                    excerpts = (data.rows("records").ifEmpty { data.rows("snippets") }).mapNotNull { item ->
                        val bodyText = item.text("text") ?: item.text("body") ?: item.text("excerpt")
                        bodyText?.let { VaultExcerpt(item.text("title"), it, item.text("source")) }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                error = featureMessage(failure)
            } finally { busy = false }
        }
    }
    LaunchedEffect(Unit) { request("list") }
    BackHandler(enabled = selected != null || record != null) {
        if (record != null) record = null
        else if (!busy) { selected = null; excerpts = null; error = null }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            RenaissanceHeading(record?.title ?: selected?.name ?: "Vault", "Knowledge library")
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
        val excerpt = record
        if (excerpt != null) {
            item {
                excerpt.source?.let { Text(it, color = ChernobogMuted) }
                Text(excerpt.body, style = MaterialTheme.typography.bodyLarge)
                TextButton(onClick = { record = null }) { Text("Back to collection") }
            }
        } else if (selected == null) {
            item {
                TextButton(onClick = openMemory) { Text("Owner-confirmed memory") }
                TextButton(onClick = { request("list") }, enabled = !busy) { Text("Refresh collections") }
                if (!busy && error == null && collections.isEmpty()) {
                    RenaissanceFeedback("No collections", "The Vault did not return any projects.")
                }
            }
            items(collections, key = { it.id }) { collection ->
                RenaissanceRow(collection.name, onOpen = { request("select", collection) })
            }
        } else {
            item {
                OutlinedTextField(query, { query = it.take(1000) }, label = { Text("Search Vault") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { request("search") }, enabled = !busy && query.trim().length >= 2) { Text("Search") }
                    OutlinedButton(onClick = { request("browse") }, enabled = !busy) { Text("Browse") }
                }
            }
            items(excerpts.orEmpty()) { item ->
                RenaissanceRow(item.title ?: item.body.take(90), item.source, onOpen = { record = item })
            }
            if (!busy && error == null && excerpts?.isEmpty() == true) {
                item { RenaissanceFeedback("No records returned", "Browse this collection or try another search.") }
            }
        }
    }
}
