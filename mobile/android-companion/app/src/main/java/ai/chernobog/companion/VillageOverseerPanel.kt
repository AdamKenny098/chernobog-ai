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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat

@Composable
internal fun VillageOverseerPanel(model: VillageOverseerViewModel, landscape: Boolean, openCore: () -> Unit, openGuidance: () -> Unit) {
    val state by model.state.collectAsState()
    Column(Modifier.fillMaxSize().padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("OVERSEER", modifier = Modifier.weight(1f), color = ChernobogAmberBright, style = MaterialTheme.typography.titleMedium)
            TextButton(onClick = openCore) { Text("Phone core") }
            TextButton(onClick = openGuidance) { Text("Quests") }
        }
        VillageAddress(compact = true) { origin ->
            LaunchedEffect(origin) { model.configure(origin) }
            DisposableEffect(origin) { onDispose { model.stop() } }
            if (landscape) {
                Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    VillageOverseerLog(state, Modifier.weight(1f).fillMaxHeight())
                    Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState())) {
                        VillageOverseerControls(model, state)
                    }
                }
            } else {
                VillageOverseerLog(state, Modifier.weight(1f).fillMaxWidth())
                VillageOverseerControls(model, state)
            }
        }
    }
}

@Composable
private fun VillageOverseerLog(state: VillageOverseerState, modifier: Modifier) {
    val scroll = rememberLazyListState()
    LaunchedEffect(state.turns.size) {
        if (state.turns.isNotEmpty()) scroll.scrollToItem(state.turns.lastIndex)
    }
    LazyColumn(modifier, state = scroll, verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(vertical = 8.dp)) {
        if (state.turns.isEmpty()) item {
            Text("Private Village Overseer session. This route does not request Vault access. Voice input and optional spoken replies use your configured phone-core speech service. History is kept in this app session only.", color = ChernobogMuted)
        }
        items(state.turns) { turn ->
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp)) {
                    Text(turn.role.uppercase(), color = ChernobogAmberBright, style = MaterialTheme.typography.labelSmall)
                    Text(turn.text)
                }
            }
        }
    }
}

@Composable
private fun VillageOverseerControls(model: VillageOverseerViewModel, state: VillageOverseerState) {
    val context = LocalContext.current
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) model.startRecording() else model.permissionDenied()
    }
    if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    Text(state.status, color = ChernobogMuted, style = MaterialTheme.typography.bodySmall)
    state.error?.let { Text(it, color = ChernobogDanger, style = MaterialTheme.typography.bodySmall) }
    OutlinedTextField(value = state.draft, onValueChange = model::draft,
        enabled = !state.busy && !state.recording, label = { Text("Message Overseer") },
        modifier = Modifier.fillMaxWidth(), maxLines = 3)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedButton(onClick = {
            if (state.recording) model.finishRecording()
            else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) model.startRecording()
            else permission.launch(Manifest.permission.RECORD_AUDIO)
        }, enabled = !state.busy, modifier = Modifier.weight(1f)) { Text(if (state.recording) "Stop & send" else "Microphone") }
        Button(onClick = model::send, enabled = !state.busy && !state.recording && state.draft.isNotBlank(),
            modifier = Modifier.weight(1f)) { Text("Send") }
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text("Spoken replies", modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
        Switch(checked = state.speak, onCheckedChange = model::speak)
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        TextButton(onClick = model::newSession, enabled = !state.busy && !state.recording) { Text("New session") }
        if (state.busy || state.recording || state.speaking) TextButton(onClick = model::stop) { Text("Interrupt") }
    }
}
