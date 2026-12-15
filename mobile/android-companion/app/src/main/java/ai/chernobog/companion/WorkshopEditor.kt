package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal data class WorkshopEdit(val board: JSONObject, val projectId: String?, val refresh: () -> Unit)

private val workshopLifecycles = listOf("Unclassified", "Planned", "Active", "Paused", "Completed", "Archived")

@Composable
internal fun WorkshopEditor(
    edit: WorkshopEdit,
    api: FeatureRequests,
    onDismiss: () -> Unit,
    onSaved: (String) -> Unit,
) {
    val existing = edit.board.rows("projects").firstOrNull { it.text("id") == edit.projectId }
    val id = remember(edit) { edit.projectId ?: UUID.randomUUID().toString() }
    var name by remember(edit) { mutableStateOf(existing.text("name").orEmpty()) }
    var objective by remember(edit) { mutableStateOf(existing.text("objective").orEmpty()) }
    var version by remember(edit) { mutableStateOf(existing.text("version").orEmpty()) }
    var lifecycle by remember(edit) { mutableStateOf(existing.text("lifecycle") ?: "Unclassified") }
    var selectStatus by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        title = { Text(if (existing == null) "New project" else "Edit project") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(name, { name = it.take(100) }, label = { Text("Name") }, enabled = !saving)
                OutlinedTextField(objective, { objective = it.take(240) }, label = { Text("Objective") }, enabled = !saving)
                OutlinedTextField(version, { version = it.take(48) }, label = { Text("Project version") }, enabled = !saving)
                Box {
                    OutlinedButton(onClick = { selectStatus = true }, enabled = !saving) { Text("Status · $lifecycle") }
                    DropdownMenu(expanded = selectStatus, onDismissRequest = { selectStatus = false }) {
                        workshopLifecycles.forEach { status ->
                            DropdownMenuItem(text = { Text(status) }, onClick = { lifecycle = status; selectStatus = false })
                        }
                    }
                }
                problem?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            Button(
                enabled = !saving && name.isNotBlank() && objective.isNotBlank(),
                onClick = {
                    saving = true
                    problem = null
                    scope.launch {
                        try {
                            val board = JSONObject(edit.board.toString())
                            val projects = board.getJSONArray("projects")
                            val updated = if (edit.projectId == null) {
                                JSONObject().put("id", id).put("kind", "Project").put("highlight", "")
                                    .put("implemented", "").put("cards", JSONArray()).also { projects.put(it) }
                            } else {
                                board.rows("projects").first { it.text("id") == edit.projectId }
                            }
                            updated.put("name", name.trim()).put("objective", objective.trim())
                                .put("version", version.trim()).put("lifecycle", lifecycle)
                            api.request("tracker", "PUT", board)
                            onSaved(id)
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (failure: Exception) {
                            problem = featureMessage(failure)
                        } finally {
                            saving = false
                        }
                    }
                },
            ) { Text(if (saving) "Saving…" else "Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !saving) { Text("Close") } },
    )
}
