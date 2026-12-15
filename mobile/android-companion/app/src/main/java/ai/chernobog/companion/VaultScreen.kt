package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

private data class VaultCollection(val id: String, val name: String)
private data class VaultExcerpt(
    val title: String?, val body: String, val source: String?,
    val id: String?, val revision: Long?, val category: String?, val excerptOnly: Boolean,
)

@Composable
internal fun VaultScreen(targetProject: String?, onTargetConsumed: () -> Unit, openMemory: () -> Unit) {
    val api = rememberFeatureRequests()
    val scope = rememberCoroutineScope()
    var collections by remember { mutableStateOf(listOf<VaultCollection>()) }
    var lastProject by rememberSaveable { mutableStateOf<String?>(null) }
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
                    val requested = targetProject ?: lastProject
                    onTargetConsumed()
                    val match = collections.firstOrNull { it.id == requested }
                    if (match != null) {
                        val response = api.post("vault", JSONObject().put("action", "select").put("projectId", match.id))
                        selected = match
                        lastProject = match.id
                        excerpts = vaultExcerpts(response)
                    } else {
                        lastProject = null
                        if (targetProject != null) error = "The linked collection was not returned by the Vault."
                    }
                } else {
                    if (action == "select") {
                        selected = collection
                        lastProject = collection?.id
                    }
                    excerpts = vaultExcerpts(data)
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
        else if (!busy) { selected = null; lastProject = null; excerpts = null; error = null }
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
                excerpt.source?.let { RenaissanceRow("Source", it) }
                excerpt.id?.let { RenaissanceRow("Record ID", it, excerpt.revision?.let { revision -> "Revision " + revision }) }
                excerpt.category?.let { RenaissanceRow("Category", it) }
                if (excerpt.excerptOnly) Text("The Vault returned an excerpt.", color = ChernobogMuted)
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

private fun vaultExcerpts(data: JSONObject): List<VaultExcerpt> {
    val records = data.rows("records")
    return (records.ifEmpty { data.rows("snippets") }).mapNotNull { item ->
        val full = item.text("text") ?: item.text("body")
        val content = full ?: item.text("excerpt") ?: return@mapNotNull null
        VaultExcerpt(item.text("title"), content, item.text("source"),
            item.text("id") ?: item.text("memoryId"), item.number("revision")?.toLong(),
            item.text("category"), records.isEmpty() || full == null)
    }
}
