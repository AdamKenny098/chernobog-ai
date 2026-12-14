package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

private data class OverseerMessage(val owner: Boolean, val text: String)

@Composable
internal fun OverseerScreen(openPhone: () -> Unit, openVillage: () -> Unit, openGuidance: () -> Unit) {
    val api = rememberFeatureRequests()
    val scope = rememberCoroutineScope()
    var messages by remember { mutableStateOf(listOf<OverseerMessage>()) }
    var draft by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var connected by remember { mutableStateOf(false) }
    val list = rememberLazyListState()
    fun send(message: String? = null) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try {
                val input = if (message == null) JSONObject().put("operation", "nitroDiagnostics")
                else JSONObject().put("message", message)
                val response = api.post("overseer", input).text("reply") ?: kotlin.error("Overseer returned no reply.")
                val turn = if (message == null) emptyList() else listOf(OverseerMessage(true, message))
                messages = (messages + turn + OverseerMessage(false, response)).takeLast(100)
                if (message != null) draft = ""
                connected = true
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                connected = false
                error = featureMessage(failure)
            } finally {
                busy = false
            }
        }
    }
    LaunchedEffect(messages.size) { if (messages.isNotEmpty()) list.scrollToItem(messages.lastIndex) }
    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        RenaissanceHeading("Overseer", if (connected) "Last request succeeded" else "Paired gateway text")
        var services by remember { mutableStateOf(false) }
        TextButton(onClick = { services = true }, modifier = Modifier.heightIn(min = 48.dp)) {
            Text("Voice and conversation options")
        }
        if (services) AlertDialog(
            onDismissRequest = { services = false },
            title = { Text("Conversation options") },
            text = {
                Column {
                    RenaissanceRow("Phone Core", "Continuous voice and streaming chat", onOpen = { services = false; openPhone() })
                    RenaissanceRow("Village Overseer", "Village conversation and push-to-talk", onOpen = { services = false; openVillage() })
                    RenaissanceRow("Quest guidance", onOpen = { services = false; openGuidance() })
                }
            },
            confirmButton = { TextButton(onClick = { services = false }) { Text("Close") } },
        )
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (messages.isEmpty()) item { RenaissanceFeedback("Start a conversation", "Send a message or check Nitro status.") }
            items(messages) { turn ->
                Column(
                    Modifier.fillMaxWidth(),
                    horizontalAlignment = if (turn.owner) Alignment.End else Alignment.Start,
                ) {
                    Text(if (turn.owner) "You" else "Overseer", style = MaterialTheme.typography.labelMedium)
                    Surface(color = if (turn.owner) ChernobogPanelRaised else ChernobogCharcoal, shape = MaterialTheme.shapes.medium) {
                        Text(turn.text, Modifier.widthIn(max = 510.dp).padding(12.dp), style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        }
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        TextButton(onClick = { send() }, enabled = !busy, modifier = Modifier.heightIn(min = 48.dp)) { Text("Check Nitro status") }
        OutlinedTextField(
            draft, { draft = it.take(8000) }, enabled = !busy,
            label = { Text("Message Overseer") }, modifier = Modifier.fillMaxWidth(), maxLines = 4,
        )
        Button(
            onClick = { send(draft.trim()) }, enabled = !busy && draft.isNotBlank(),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) { Text("Send") }
    }
}
