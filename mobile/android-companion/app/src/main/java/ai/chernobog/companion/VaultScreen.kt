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
    val id: String?, val revision: Long?, val category: String?, val updatedAt: String?, val excerptOnly: Boolean,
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
    var nextOffset by remember { mutableStateOf<Int?>(null) }
    var query by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    fun request(action: String, collection: VaultCollection? = selected, offset: Int = 0) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            suspend fun loadRecords(target: VaultCollection) = api.post(
                "vault", JSONObject().put("action", "browse").put("projectId", target.id).put("offset", 0),
            )
            fun setRecords(data: JSONObject, append: Boolean) {
                val rows = vaultExcerpts(data)
                excerpts = if (append) (excerpts.orEmpty() + rows).distinct() else rows
                nextOffset = data.number("nextOffset")?.toInt()?.takeIf { it > offset }
            }
            suspend fun select(target: VaultCollection) {
                val result = api.post("vault", JSONObject().put("action", "select").put("projectId", target.id))
                check(result.text("projectId") == null || result.text("projectId") == target.id) {
                    "Vault selected a different collection."
                }
                selected = target
                lastProject = target.id
                query = ""
                excerpts = null
                nextOffset = null
                setRecords(loadRecords(target), false)
            }
            try {
                when (action) {
                    "status" -> {
                        val data = try {
                            api.post("vault", JSONObject().put("action", "status"))
                        } catch (failure: GatewayFailure) {
                            if (failure.reason != GatewayFailure.Reason.Rejected) throw failure
                            api.post("vault", JSONObject().put("action", "list"))
                        }
                        collections = data.rows("projects").mapNotNull { item ->
                            item.text("id")?.let { VaultCollection(it, item.text("name") ?: it) }
                        }
                        val requested = targetProject ?: lastProject
                        onTargetConsumed()
                        val match = collections.firstOrNull { it.id == requested }
                        if (match != null) select(match)
                        else {
                            lastProject = null
                            if (targetProject != null) error = "The linked collection was not returned by the Vault."
                        }
                    }
                    "select" -> if (collection != null) select(collection)
                    "browse" -> if (collection != null) {
                        val input = JSONObject().put("action", action).put("projectId", collection.id).put("offset", offset)
                        setRecords(api.post("vault", input), offset > 0)
                    }
                    "search" -> if (collection != null) {
                        val input = JSONObject().put("action", action).put("projectId", collection.id).put("query", query.trim())
                        excerpts = vaultExcerpts(api.post("vault", input))
                        nextOffset = null
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                error = featureMessage(failure)
            } finally { busy = false }
        }
    }
    LaunchedEffect(Unit) { request("status") }
    BackHandler(enabled = selected != null || record != null) {
        if (record != null) record = null
        else if (!busy) { selected = null; lastProject = null; excerpts = null; nextOffset = null; error = null }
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
                excerpt.updatedAt?.let { RenaissanceRow("Updated", it) }
                if (excerpt.excerptOnly) Text("The Vault returned an excerpt.", color = ChernobogMuted)
                Text(excerpt.body, style = MaterialTheme.typography.bodyLarge)
                TextButton(onClick = { record = null }) { Text("Back to collection") }
            }
        } else if (selected == null) {
            item {
                TextButton(onClick = openMemory) { Text("Owner-confirmed memory") }
                TextButton(onClick = { request("status") }, enabled = !busy) { Text("Refresh collections") }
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
            nextOffset?.let { offset ->
                item { TextButton(onClick = { request("browse", offset = offset) }, enabled = !busy) { Text("Load more records") } }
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
        val citation = item.optJSONObject("citation")
        VaultExcerpt(item.text("title"), content, citation.text("sourceRef") ?: item.text("source"),
            citation.text("memoryId") ?: item.text("id") ?: item.text("memoryId"),
            (citation.number("revision") ?: item.number("revision"))?.toLong(),
            item.text("category"), citation.text("updatedAt") ?: item.text("updatedAt"), records.isEmpty() || full == null)
    }
}
