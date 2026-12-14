package ai.chernobog.companion

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat

@Composable
fun CompanionNavigation(model: ConversationViewModel, overseer: VillageOverseerViewModel, companion: @Composable () -> Unit) {
    var selected by rememberSaveable { mutableStateOf(0) }
    val state by model.state.collectAsState()
    val landscape = androidx.compose.ui.platform.LocalConfiguration.current.orientation ==
        android.content.res.Configuration.ORIENTATION_LANDSCAPE
    val navigate: (Int) -> Unit = { destination ->
        if (destination != selected) { model.stopAudio(); overseer.stop() }
        selected = destination
    }
    androidx.activity.compose.BackHandler(enabled = selected != 0) { navigate(0) }
    val titles = listOf("Home", "Overseer", "Vault", "System")
    val symbols = listOf("⌂", "◉", "◇", "⚙")
    val primary = if (selected == 12) 1 else if (selected > 3) 0 else selected
    Scaffold(
        topBar = {
            Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Text(if (landscape) "CHERNOBOG / CYBERDECK" else "CHERNOBOG OS",
                    modifier = Modifier.weight(1f), color = ChernobogAmberBright,
                    style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                MobileUpdateControl()
            }
        },
        containerColor = ChernobogBackground,
        bottomBar = {
            if (!landscape) NavigationBar(containerColor = ChernobogPanel) {
                titles.forEachIndexed { index, title ->
                    NavigationBarItem(selected = primary == index, onClick = { navigate(if (index == 1) 12 else index) },
                        icon = { Text(symbols[index]) }, label = { Text(title) })
                }
            }
        },
    ) { padding ->
        Row(Modifier.fillMaxSize().padding(padding).imePadding()) {
            if (landscape) {
                Surface(color = ChernobogPanel, modifier = Modifier.width(104.dp).fillMaxHeight()) {
                    Column(Modifier.verticalScroll(rememberScrollState()).padding(4.dp)) {
                        titles.forEachIndexed { index, title ->
                            if (primary == index) Button(onClick = { navigate(if (index == 1) 12 else index) }, modifier = Modifier.fillMaxWidth(),
                                contentPadding = PaddingValues(horizontal = 4.dp, vertical = 6.dp)) { Text(title) }
                            else TextButton(onClick = { navigate(if (index == 1) 12 else index) }, modifier = Modifier.fillMaxWidth(),
                                contentPadding = PaddingValues(horizontal = 4.dp, vertical = 6.dp)) { Text(title) }
                        }
                    }
                }
            }
            Box(Modifier.weight(1f).fillMaxHeight()) {
                when (selected) {
                    0 -> CommandCentre(state, navigate)
                    1 -> if (landscape) CyberdeckConversation(model, state) { navigate(3) }
                         else ConversationPanel(model, state) { navigate(3) }
                    2 -> UnifiedPanel("vault", "Vault", { navigate(0) }, { navigate(17) })
                    3 -> SystemHub(settings = { ConversationSettings(model, state) }, companion = companion)
                    4 -> UnifiedPanel("progression", "Character progression", { navigate(0) }, { navigate(18) })
                    18 -> LifeModule("Character", "View your existing character, progression, attributes and skills.", listOf("Character sheet" to "character-name", "Class and skills" to "life-class", "Attributes" to "life-attributes", "Achievements" to "life-achievements")) { navigate(0) }
                    5 -> LifeModule("Quest Log", "Complete daily and weekly quests through the existing server ledger. XP is awarded there, not on this phone.", listOf("Quest board" to "quest-log", "Vitality journal" to "life-vitality", "Chronicle" to "life-chronicle")) { navigate(0) }
                    6 -> LifeModule("Inner Circle", "Manage your commitments and shared goals. No inferred affection scores or automated messages.", listOf("Social Codex" to "life-social", "Companion / Theo" to "life-companion")) { navigate(0) }
                    7 -> UnifiedPanel("tracker", "Project tracker", { navigate(0) })
                    8 -> UnifiedPanel("trade", "Trade Hall", { navigate(0) })
                    9 -> CyberdeckPanel(state, navigate)
                    10 -> LifeModule("Overseer guidance", "Ask the Village Overseer about your current quests and progression.", listOf("Open quest guidance" to "life-overseer")) { navigate(0) }
                    11 -> ReminderControlPanel { navigate(0) }
                    12 -> UnifiedPanel("overseer", "Overseer", { navigate(0) }, { navigate(16) })
                    13 -> UnifiedPanel("village", "Village", { navigate(0) })
                    14 -> UnifiedPanel("diagnostics", "Host diagnostics", { navigate(0) })
                    15 -> UnifiedPanel("cookbook", "Cookbook", { navigate(0) })
                    16 -> VillageOverseerPanel(overseer, landscape, { navigate(1) }, { navigate(10) })
                    17 -> MemoryPanel()
                    else -> CommandCentre(state, navigate)
                }
            }
        }
    }
}

@Composable
private fun ConversationPanel(model: ConversationViewModel, state: ConversationState, settings: () -> Unit) {
    val context = LocalContext.current
    var requestContinuous by remember { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) { if (requestContinuous) model.startVoice() else model.startRecording() } else model.permissionDenied()
    }
    val scroll = rememberLazyListState()
    LaunchedEffect(state.turns.size, state.partialReply) { if (state.turns.isNotEmpty()) scroll.animateScrollToItem(state.turns.size - 1 + if (state.partialReply.isNotEmpty()) 1 else 0) }
    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth().padding(top = 18.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("CHERNOBOG VOICE & CHAT", color = ChernobogAmberBright, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("PHONE CORE / PRIVATE CONVERSATION", style = MaterialTheme.typography.labelSmall, color = ChernobogMuted)
            }
            TextButton(onClick = model::newConversation, enabled = !state.busy && !state.recording) { Text("New") }
        }
        if (state.voiceMode) {
            Surface(color = ChernobogPanelRaised, shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(if (state.muted) "◌" else if (state.speaking) "◉" else "◎", style = MaterialTheme.typography.displayMedium, color = ChernobogAmberBright)
                    Text("VOICE CONVERSATION", style = MaterialTheme.typography.labelMedium, color = ChernobogAmber)
                    Text(state.status, style = MaterialTheme.typography.bodyMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = model::muteVoice) { Text(if (state.muted) "Unmute" else "Mute") }
                        if (state.busy || state.speaking) OutlinedButton(onClick = model::interrupt) { Text("Interrupt") }
                        Button(onClick = model::stopAudio) { Text("End") }
                    }
                }
            }
        } else {
            OutlinedButton(onClick = {
                requestContinuous = true
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) model.startVoice()
                else permission.launch(Manifest.permission.RECORD_AUDIO)
            }, enabled = !state.busy && !state.recording, modifier = Modifier.fillMaxWidth()) { Text("Start voice conversation") }
        }
        if (state.turns.isEmpty() && state.partialReply.isEmpty()) {
            Column(Modifier.weight(1f).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Text("◉", color = ChernobogAmber, style = MaterialTheme.typography.displayLarge)
                Spacer(Modifier.height(18.dp))
                Text("A direct line to Chernobog", style = MaterialTheme.typography.titleMedium)
                Text("Type a message, or tap the microphone to speak.", modifier = Modifier.padding(12.dp), color = ChernobogMuted)
                TextButton(onClick = settings) { Text("Connection settings") }
            }
        } else {
            LazyColumn(state = scroll, modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 8.dp)) {
                items(state.turns) { turn ->
                    val owner = turn.role == "You"
                    Column(Modifier.fillMaxWidth(), horizontalAlignment = if (owner) Alignment.End else Alignment.Start) {
                        Text(turn.role.uppercase(), color = ChernobogMuted, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
                        Surface(shape = RoundedCornerShape(18.dp), color = if (owner) ChernobogPanelRaised else ChernobogPanel, tonalElevation = 2.dp, modifier = Modifier.widthIn(max = 420.dp)) {
                            Text(turn.text, modifier = Modifier.padding(16.dp), style = MaterialTheme.typography.bodyLarge)
                        }
                    }
                }
                if (state.partialReply.isNotEmpty()) item {
                    Surface(shape = RoundedCornerShape(18.dp), color = ChernobogPanel) {
                        Column(Modifier.padding(16.dp)) {
                            Text("CHERNOBOG • RESPONDING", style = MaterialTheme.typography.labelSmall, color = ChernobogAmber)
                            Text(state.partialReply, style = MaterialTheme.typography.bodyLarge)
                        }
                    }
                }
            }
        }
        state.error?.let { Text(it, color = ChernobogDanger, style = MaterialTheme.typography.bodySmall) }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (state.busy) CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp)
            Text(state.status, modifier = Modifier.weight(1f), color = ChernobogMuted, style = MaterialTheme.typography.labelMedium)
            if (state.speaking) TextButton(onClick = model::interrupt) { Text("Stop audio") }
        }
        OutlinedTextField(value = state.draft, onValueChange = model::draft, enabled = !state.busy && !state.recording,
            placeholder = { Text("Message Chernobog…") }, modifier = Modifier.fillMaxWidth(), maxLines = 4, shape = RoundedCornerShape(18.dp))
        Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedButton(onClick = {
                requestContinuous = false
                if (state.recording) model.finishRecording()
                else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) model.startRecording()
                else permission.launch(Manifest.permission.RECORD_AUDIO)
            }, enabled = !state.busy && !state.voiceMode, modifier = Modifier.weight(1f)) { Text(if (state.recording) "Stop & send" else "Microphone") }
            Button(onClick = model::send, enabled = !state.busy && !state.recording && state.draft.isNotBlank(), modifier = Modifier.weight(1f)) { Text("Send") }
        }
    }
}

@Composable
private fun ConversationSettings(model: ConversationViewModel, state: ConversationState) {
    var endpoint by rememberSaveable { mutableStateOf(model.endpoint) }
    var token by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
        Text("CONNECTION", color = ChernobogAmberBright, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text("Connect through Tailscale to your homelab. Conversation credentials are separate from companion device pairing.", color = ChernobogMuted)
        OutlinedTextField(value = endpoint, onValueChange = { endpoint = it }, label = { Text("Phone core HTTPS address") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), modifier = Modifier.fillMaxWidth(), enabled = !state.busy)
        OutlinedTextField(value = token, onValueChange = { token = it }, label = { Text("Access token") }, placeholder = { Text("Leave blank to keep saved token") },
            visualTransformation = PasswordVisualTransformation(), singleLine = true, modifier = Modifier.fillMaxWidth(), enabled = !state.busy)
        Button(onClick = { model.saveConnection(endpoint, token); token = "" }, enabled = !state.busy && !state.recording, modifier = Modifier.fillMaxWidth()) { Text("Save & test connection") }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) { Text("Spoken replies"); Text("Speech is generated on the Acer.", color = ChernobogMuted, style = MaterialTheme.typography.bodySmall) }
            Switch(checked = state.speakReplies, onCheckedChange = model::speakReplies)
        }
        Text("Voice mode detects speech and pauses automatically. Microphone capture stops on Mute, End, changing tabs or leaving the app. On devices with echo cancellation, speaking can interrupt a reply; otherwise tap Interrupt or use headphones. There is no background listening.", color = ChernobogMuted, style = MaterialTheme.typography.bodySmall)
        Text(state.status, color = ChernobogAmber)
        state.error?.let { Text(it, color = ChernobogDanger) }
    }
}
