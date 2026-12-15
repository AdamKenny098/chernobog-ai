package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.util.UUID

private data class CircleEntry(val id: String, val title: String, val person: String, val detail: String, val completed: Boolean)

@Composable
internal fun InnerCircleScreen(back: () -> Unit) {
    var browser by rememberSaveable { mutableStateOf(false) }
    if (browser) {
        BackHandler { browser = false }
        LifeModule("Inner Circle", "Open your existing Village session.",
            listOf("Social Codex" to "life-social", "Companion dashboard · Theo" to "life-companion")) { browser = false }
        return
    }
    val api = rememberFeatureRequests()
    var board by rememberSaveable { mutableStateOf("social") }
    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        RenaissanceHeading("Inner Circle", "Commitments and shared goals")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(board == "social", { board = "social" }, label = { Text("Social Codex") })
            FilterChip(board == "companion", { board = "companion" }, label = { Text("Theo") })
        }
        Row {
            TextButton(onClick = back) { Text("Back") }
            TextButton(onClick = { browser = true }) { Text("Open in Village") }
        }
        FeatureContent({ api.get("relationships") }) { initial, refresh ->
            key(board) { CircleBoard(board, initial, api, refresh) }
        }
    }
}

@Composable
private fun CircleBoard(board: String, initial: JSONObject, api: FeatureRequests, refresh: () -> Unit) {
    val scope = rememberCoroutineScope()
    var snapshot by remember(initial) { mutableStateOf(initial) }
    var problem by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<CircleEntry?>(null) }
    var remove by remember { mutableStateOf<CircleEntry?>(null) }
    fun submit(input: JSONObject, after: () -> Unit = {}) {
        if (saving) return
        saving = true
        problem = null
        scope.launch {
            try {
                snapshot = api.post("relationships", input.put("board", board))
                after()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                problem = featureMessage(failure)
            } finally { saving = false }
        }
    }
    val entries = snapshot.rows("entries").filter { it.text("board") == board }.mapNotNull { item ->
        item.text("entry_id")?.let { id ->
            CircleEntry(id, item.text("title").orEmpty(), item.text("person").orEmpty(),
                item.text("detail").orEmpty(), item.optInt("completed") == 1)
        }
    }
    LazyColumn(Modifier.fillMaxSize()) {
        item {
            problem?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            Row {
                Button(onClick = { editing = CircleEntry(UUID.randomUUID().toString(), "", "", "", false) }, enabled = !saving) {
                    Text(if (board == "companion") "New shared goal" else "New commitment")
                }
                TextButton(onClick = refresh, enabled = !saving) { Text("Refresh") }
            }
            if (entries.isEmpty()) RenaissanceFeedback("No entries", "Add something you want to follow through on.")
        }
        items(entries, key = { it.id }) { row ->
            RenaissanceRow(row.title, listOf(row.person, row.detail).filter(String::isNotBlank).joinToString(" · "),
                if (row.completed) "Done" else "Open")
            Row {
                TextButton(onClick = {
                    submit(JSONObject().put("action", "status").put("entryId", row.id)
                        .put("entryAction", if (row.completed) "reopen" else "complete"))
                }, enabled = !saving) { Text(if (row.completed) "Reopen" else "Complete") }
                TextButton(onClick = { editing = row }, enabled = !saving) { Text("Edit") }
                TextButton(onClick = { remove = row }, enabled = !saving) { Text("Delete") }
            }
        }
    }
    editing?.let { entry ->
        var title by remember(entry) { mutableStateOf(entry.title) }
        var person by remember(entry) { mutableStateOf(entry.person) }
        var detail by remember(entry) { mutableStateOf(entry.detail) }
        val exists = entries.any { it.id == entry.id }
        AlertDialog(
            onDismissRequest = { if (!saving) editing = null },
            title = { Text(if (exists) "Edit entry" else "New entry") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    OutlinedTextField(title, { title = it.take(120) }, label = { Text("Title") }, enabled = !saving)
                    if (board == "social") OutlinedTextField(person, { person = it.take(80) }, label = { Text("Person") }, enabled = !saving)
                    OutlinedTextField(detail, { detail = it.take(500) }, label = { Text("Details") }, enabled = !saving)
                    problem?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
            },
            confirmButton = {
                Button(enabled = !saving && title.isNotBlank() && (board != "social" || person.isNotBlank()), onClick = {
                    submit(JSONObject().put("action", if (exists) "update" else "create").put("entryId", entry.id)
                        .put("title", title).put("person", person).put("detail", detail)) { editing = null }
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { editing = null }, enabled = !saving) { Text("Cancel") } },
        )
    }
    remove?.let { entry ->
        AlertDialog(
            onDismissRequest = { if (!saving) remove = null },
            title = { Text("Delete entry?") },
            text = { Text(problem ?: entry.title) },
            confirmButton = {
                Button(onClick = {
                    submit(JSONObject().put("action", "status").put("entryId", entry.id)
                        .put("entryAction", "delete").put("confirmDelete", "yes")) { remove = null }
                }, enabled = !saving) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { remove = null }, enabled = !saving) { Text("Cancel") } },
        )
    }
}
