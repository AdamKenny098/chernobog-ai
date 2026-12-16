package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.*
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal data class OverseerMessage(val owner: Boolean, val text: String)

internal class OverseerConversation {
    var messages by mutableStateOf(listOf<OverseerMessage>())
    var draft by mutableStateOf("")
    var error by mutableStateOf<String?>(null)
    var busy by mutableStateOf(false)
    var connected by mutableStateOf(false)
}

@Composable
internal fun OverseerScreen(
    state: OverseerConversation,
    scope: kotlinx.coroutines.CoroutineScope,
    openVoice: () -> Unit,
    openArchive: () -> Unit,
    openPhone: () -> Unit,
    openVillage: () -> Unit,
    openGuidance: () -> Unit,
) {
    val api = rememberFeatureRequests()
    val list = rememberLazyListState()
    fun send(message: String? = null) {
        if (state.busy) return
        state.busy = true
        state.error = null
        scope.launch {
            try {
                val input = if (message == null) JSONObject().put("operation", "nitroDiagnostics")
                else JSONObject().put("message", message)
                val response = api.post("overseer", input).text("reply") ?: kotlin.error("Overseer returned no reply.")
                val turn = if (message == null) emptyList() else listOf(OverseerMessage(true, message))
                state.messages = (state.messages + turn + OverseerMessage(false, response)).takeLast(100)
                if (message != null && state.draft.trim() == message) state.draft = ""
                state.connected = true
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                state.connected = false
                state.error = featureMessage(failure)
            } finally {
                state.busy = false
            }
        }
    }
    LaunchedEffect(state.messages.size) { if (state.messages.isNotEmpty()) list.scrollToItem(state.messages.lastIndex) }
    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        RenaissanceHeading("Overseer", if (state.connected) "Last request succeeded" else "Paired gateway text")
        var services by remember { mutableStateOf(false) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PersonaAction("Voice mode", openVoice, Modifier.weight(1f))
            PersonaAction("Search archive", openArchive, Modifier.weight(1f))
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
            if (state.messages.isEmpty()) item { RenaissanceFeedback("Start a conversation", "Send a message or check Nitro status.") }
            items(state.messages) { turn ->
                Column(
                    Modifier.fillMaxWidth(),
                    horizontalAlignment = if (turn.owner) Alignment.End else Alignment.Start,
                ) {
                    Text(if (turn.owner) "You" else "Overseer", style = MaterialTheme.typography.labelMedium)
                    Surface(color = if (turn.owner) ChernobogPanelRaised else ChernobogPanel, shape = MaterialTheme.shapes.medium) {
                        Text(turn.text, Modifier.widthIn(max = 510.dp).padding(12.dp), style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        }
        if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { send() }, enabled = !state.busy, modifier = Modifier.weight(1f)) {
                Text("Check Nitro status")
            }
            TextButton(onClick = { services = true }, modifier = Modifier.weight(1f)) {
                Text("Conversation options")
            }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                state.draft, { state.draft = it.take(8000) }, enabled = !state.busy,
                placeholder = { Text("Message the Overseer") }, modifier = Modifier.weight(1f), maxLines = 4,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = {
                    if (state.draft.isNotBlank()) send(state.draft.trim())
                }),
            )
            Button(
                onClick = { send(state.draft.trim()) }, enabled = !state.busy && state.draft.isNotBlank(),
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text("Send") }
        }
    }
}
