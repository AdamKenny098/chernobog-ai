package ai.chernobog.companion

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat

@Composable
internal fun CyberdeckPanel(state: ConversationState, navigate: (Destination) -> Unit) {
    val api = rememberFeatureRequests()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 520.dp
        if (wide) {
            Row(Modifier.fillMaxSize().padding(16.dp), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState())) {
                    RenaissanceHeading("Cyberdeck", "Nitro host")
                    CyberdeckMetrics(api, navigate)
                }
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState())) {
                    CyberdeckActions(state, navigate)
                }
            }
        } else {
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                RenaissanceHeading("Cyberdeck")
                CyberdeckActions(state, navigate)
                CyberdeckMetrics(api, navigate)
            }
        }
    }
}

@Composable
private fun CyberdeckActions(state: ConversationState, navigate: (Destination) -> Unit) {
    RenaissanceHeading("Communications", state.status)
    Button(
        onClick = { navigate(Destination.Overseer) },
        modifier = Modifier.fillMaxWidth().padding(top = 12.dp).heightIn(min = 48.dp),
    ) { Text("Open Overseer") }
    RenaissanceRow("Phone Core", "Continuous voice", onOpen = { navigate(Destination.PhoneCore) })
    RenaissanceRow("Quest Log", "Current objectives", onOpen = { navigate(Destination.Quests) })
    RenaissanceRow("Module directory", onOpen = { navigate(Destination.Modules) })
}

@Composable
private fun CyberdeckMetrics(api: FeatureRequests, navigate: (Destination) -> Unit) {
    FeatureContent({ api.get("diagnostics") }) { sample, _ ->
        val host = sample.optJSONObject("host")
        val cpu = host.number("cpuPercent")
        RenaissanceProgress(
            cpu?.let { "CPU · ${it.toInt()}%" } ?: "CPU · Unknown",
            cpu?.toFloat()?.div(100),
        )
        host.number("uptimeSeconds")?.let { RenaissanceRow("Uptime", "${(it / 3600).toInt()} hours") }
        sample.text("capturedAt")?.let { Text("Observed $it", color = ChernobogMuted, style = MaterialTheme.typography.bodySmall) }
    }
    RenaissanceRow("Host Diagnostics", onOpen = { navigate(Destination.Diagnostics) })
}

@Composable
internal fun CyberdeckConversation(model: ConversationViewModel, state: ConversationState, settings: () -> Unit) {
    val context = LocalContext.current
    var continuous by remember { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) { if (continuous) model.startVoice() else model.startRecording() } else model.permissionDenied()
    }
    fun beginVoice(mode: Boolean) {
        continuous = mode
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            if (mode) model.startVoice() else model.startRecording()
        } else permission.launch(Manifest.permission.RECORD_AUDIO)
    }
    val listState = rememberLazyListState()
    LaunchedEffect(state.turns.size, state.partialReply) {
        val count = state.turns.size + if (state.partialReply.isNotEmpty()) 1 else 0
        if (count > 0) listState.scrollToItem(count - 1)
    }
    Row(Modifier.fillMaxSize().padding(10.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1.15f).fillMaxHeight()) {
            Text("COMMUNICATION LOG", color = ChernobogAmberBright, style = MaterialTheme.typography.labelLarge)
            LazyColumn(state = listState, modifier = Modifier.weight(1f).fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 8.dp)) {
                if (state.turns.isEmpty() && state.partialReply.isEmpty()) item { Text("No messages yet.", color = ChernobogMuted) }
                items(state.turns) { turn ->
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(10.dp)) {
                            Text(turn.role.uppercase(), color = ChernobogMuted, style = MaterialTheme.typography.labelSmall)
                            Text(turn.text)
                        }
                    }
                }
                if (state.partialReply.isNotEmpty()) item {
                    Text("CHERNOBOG / RESPONDING", color = ChernobogAmberBright, style = MaterialTheme.typography.labelSmall)
                    Text(state.partialReply)
                }
            }
        }
        Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("CONTROL", color = ChernobogAmberBright, style = MaterialTheme.typography.labelLarge)
            Text(state.status, color = ChernobogMuted)
            if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            state.error?.let { Text(it, color = ChernobogDanger, style = MaterialTheme.typography.bodySmall) }
            OutlinedTextField(value = state.draft, onValueChange = model::draft,
                enabled = !state.busy && !state.recording, label = { Text("Message") },
                modifier = Modifier.fillMaxWidth(), maxLines = 3)
            Button(onClick = model::send, enabled = !state.busy && !state.recording && state.draft.isNotBlank(),
                modifier = Modifier.fillMaxWidth()) { Text("Send") }
            if (state.voiceMode) {
                OutlinedButton(onClick = model::muteVoice, modifier = Modifier.fillMaxWidth()) { Text(if (state.muted) "Unmute" else "Mute") }
                OutlinedButton(onClick = model::stopAudio, modifier = Modifier.fillMaxWidth()) { Text("End voice") }
            } else {
                OutlinedButton(onClick = { beginVoice(true) }, enabled = !state.busy && !state.recording,
                    modifier = Modifier.fillMaxWidth()) { Text("Start voice") }
                OutlinedButton(onClick = { if (state.recording) model.finishRecording() else beginVoice(false) },
                    enabled = !state.busy, modifier = Modifier.fillMaxWidth()) { Text(if (state.recording) "Stop & send" else "Record message") }
            }
            if (state.busy || state.speaking) TextButton(onClick = model::interrupt) { Text("Interrupt") }
            TextButton(onClick = model::newConversation, enabled = !state.busy && !state.recording) { Text("New conversation") }
            TextButton(onClick = settings) { Text("Connection settings") }
        }
    }
}
