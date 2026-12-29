package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64

internal data class FileForm(
    val action: String,
    val source: List<String> = emptyList(),
    val text: String = "",
    val hash: String? = null,
    val upload: ByteArray? = null,
    val uploadName: String = "",
    val trashId: String? = null,
    val batch: List<List<String>> = emptyList(),
)

private val namePattern = Regex("[A-Za-z0-9][A-Za-z0-9_. -]{0,127}")
internal fun logicalFileParts(value: String): List<String>? {
    val parts = value.split("/")
    return parts.takeIf { it.size <= 32 && value.length <= 1024 &&
        it.all { namePattern.matches(it) && !it.endsWith(".") && !it.endsWith(" ") } }
}

@Composable
internal fun FileMutationForm(form: FileForm, current: List<String>, close: () -> Unit, submit: (List<JSONObject>) -> Unit) {
    val needsName = form.action in setOf("mkdir", "create", "upload", "rename", "move", "compress")
    val initial = when (form.action) {
        "rename", "move" -> form.source.joinToString("/")
        "compress" -> (current + (form.source.lastOrNull().orEmpty() + ".zip")).joinToString("/")
        "upload" -> (current + form.uploadName).joinToString("/")
        else -> if (current.isEmpty()) "" else current.joinToString("/") + "/"
    }
    var path by remember(form) { mutableStateOf(initial) }
    var body by remember(form) { mutableStateOf(form.text) }
    val destination = logicalFileParts(path)
    val valid = (!needsName || destination != null) && (form.action !in setOf("create", "edit") || body.toByteArray(Charsets.UTF_8).size <= 262144) &&
        (form.action != "edit" || form.hash != null) && (form.action != "upload" || form.upload != null)
    AlertDialog(
        onDismissRequest = close,
        title = { Text(when (form.action) { "trash" -> "Move to recycle bin"; "purge" -> "Permanently delete"; "edit" -> "Edit text"; else -> form.action.replaceFirstChar { it.uppercase() } }) },
        text = {
            Column(Modifier.heightIn(max = 440.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (form.source.isNotEmpty()) Text("Source: /" + form.source.joinToString("/"))
                if (form.action == "trash") Text("Move ${form.batch.size.takeIf { it > 0 } ?: 1} item(s) to the recycle bin? This is not a permanent deletion.")
                if (form.action == "purge") Text("Permanently remove this recycled file? This cannot be undone.")
                if (form.action == "restore") Text("Restore to the recorded original path without overwriting an existing item.")
                if (needsName) OutlinedTextField(path, { path = it.take(1024) }, label = { Text("Managed-root relative path") }, singleLine = true)
                if (form.action in setOf("create", "edit")) OutlinedTextField(body, { if (it.toByteArray(Charsets.UTF_8).size <= 262144) body = it },
                    label = { Text("UTF-8 text") }, minLines = 5, maxLines = 12)
                if (form.action == "edit") Text("Save checks the original content hash and does not restart services.")
                if (form.action == "upload") Text("Selected file: ${form.upload?.size ?: 0} bytes")
            }
        },
        confirmButton = { TextButton(enabled = valid, onClick = {
            fun command(action: String, parts: List<String>): JSONObject = JSONObject().put("action", action).put("parts", JSONArray(parts))
            val commands = if (form.action == "trash" && form.batch.isNotEmpty()) form.batch.map { command("trash", it) } else listOf(
                when (form.action) {
                    "mkdir" -> command("mkdir", destination!!)
                    "create" -> command("create", destination!!).put("content", Base64.getEncoder().encodeToString(body.toByteArray(Charsets.UTF_8)))
                    "upload" -> command("upload", destination!!).put("content", Base64.getEncoder().encodeToString(form.upload!!))
                    "edit" -> command("edit", form.source).put("content", Base64.getEncoder().encodeToString(body.toByteArray(Charsets.UTF_8))).put("expectedSha256", form.hash)
                    "rename", "move", "compress" -> command(form.action, form.source).put("destination", JSONArray(destination!!))
                    "restore" -> JSONObject().put("action", "restore").put("trashId", form.trashId)
                    "purge" -> JSONObject().put("action", "purge").put("trashId", form.trashId).put("confirm", form.trashId)
                    else -> command("trash", form.source)
                }
            )
            submit(commands)
        }) { Text("Confirm") } },
        dismissButton = { TextButton(onClick = close) { Text("Cancel") } },
    )
}
