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
    val modules = listOf("Overseer" to Destination.Overseer, "Phone core" to Destination.PhoneCore, "Vault" to Destination.Vault, "Character" to Destination.Character, "Quest Log" to Destination.Quests,
        "Inner Circle" to Destination.InnerCircle, "Workshop" to Destination.Workshop, "Trade Hall" to Destination.TradeHall, "Reminders" to Destination.Reminders, "System" to Destination.System)
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        TextButton(onClick = { navigate(Destination.Home) }) { Text("Command centre") }
        Text("CYBERDECK / OPERATOR TERMINAL", color = ChernobogAmberBright, style = MaterialTheme.typography.titleLarge)
        Text(state.status, color = ChernobogMuted)
        Text("Rotate your device for side-rail navigation and split-screen communications.", style = MaterialTheme.typography.bodySmall)
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val columns = if (maxWidth >= 600.dp) 3 else 2
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                modules.chunked(columns).forEach { group ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        group.forEach { (label, destination) ->
                            OutlinedButton(onClick = { navigate(destination) }, modifier = Modifier.weight(1f)) { Text(label) }
                        }
                        repeat(columns - group.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
        Text("CHERNOBOG OS / " + BuildConfig.VERSION_NAME, color = ChernobogMuted)
    }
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
