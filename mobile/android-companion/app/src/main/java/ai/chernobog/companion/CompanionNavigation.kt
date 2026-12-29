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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat

private data class PrimaryDestination(val destination: Destination, val title: String, val icon: RenaissanceIcon)

private val primaryItems = primaryDestinations.map { destination ->
    val icon = when (destination) {
        Destination.Modules -> RenaissanceIcon.Modules
        Destination.System -> RenaissanceIcon.System
        else -> RenaissanceIcon.Home
    }
    PrimaryDestination(destination, destination.name, icon)
}

@Composable
fun CompanionNavigation(
    model: ConversationViewModel,
    overseer: VillageOverseerViewModel,
    pairedDeviceId: String?,
    companion: @Composable () -> Unit,
) {
    var history by rememberSaveable { mutableStateOf(arrayListOf(Destination.Home.name)) }
    val selected = Destination.valueOf(history.last())
    var vaultTarget by rememberSaveable { mutableStateOf<String?>(null) }
    val stateHolder = rememberSaveableStateHolder()
    val overseerConversation = remember(pairedDeviceId) { OverseerConversation() }
    val overseerScope = rememberCoroutineScope()
    val context = LocalContext.current
    var voicePermissionPending by rememberSaveable { mutableStateOf(false) }
    val voicePermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (voicePermissionPending && history.lastOrNull() == Destination.PhoneCore.name) {
            if (granted) model.startVoice() else model.permissionDenied()
        }
        voicePermissionPending = false
    }
    val state by model.state.collectAsState()
    val hasNetwork by ConnectivityReconnectObserver.hasNetwork.collectAsState()
    val landscape = androidx.compose.ui.platform.LocalConfiguration.current.orientation ==
        android.content.res.Configuration.ORIENTATION_LANDSCAPE
    fun leaveScreen() {
        voicePermissionPending = false
        model.stopAudio()
        overseer.stop()
    }
    fun back() {
        if (history.size > 1) {
            leaveScreen()
            history = ArrayList(history.dropLast(1))
        }
    }
    val navigate: (Destination) -> Unit = { destination ->
        if (destination != selected) {
            leaveScreen()
            history = openDestination(history, destination)
        }
    }
    fun openVoice() {
        navigate(Destination.PhoneCore)
        if (!model.voiceConfigured || ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED) {
            model.startVoice()
        } else {
            voicePermissionPending = true
            voicePermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }
    fun openPrimary(destination: Destination) {
        if (destination == selected) return
        leaveScreen()
        history = primaryHistory(destination)
    }
    androidx.activity.compose.BackHandler(enabled = history.size > 1, onBack = ::back)
    val primary = currentPrimary(history)
    Scaffold(
        topBar = {
            Column(Modifier.fillMaxWidth().statusBarsPadding()) {
                if (selected != Destination.Home) Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CompositionLocalProvider(LocalContentColor provides ChernobogBrandCrimson) {
                        RenaissanceGlyph(RenaissanceIcon.System)
                    }
                    Text(
                        if (landscape) "Chernobog Cyberdeck" else "Chernobog OS",
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                    )
                    if (selected != Destination.System && selected != Destination.Diagnostics) MobileUpdateControl()
                }
                if (hasNetwork == false) {
                    Surface(color = ChernobogCharcoal) {
                        Text(
                            "Device offline. Server actions require a connection.",
                            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                            color = ChernobogWarning,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
        },
        containerColor = ChernobogBackground,
        bottomBar = {
            if (!landscape) NavigationBar(containerColor = ChernobogCharcoal) {
                primaryItems.forEach { item ->
                    NavigationBarItem(
                        selected = primary == item.destination,
                        onClick = { openPrimary(item.destination) },
                        icon = { RenaissanceGlyph(item.icon) },
                        label = { Text(item.title) },
                        colors = NavigationBarItemDefaults.colors(
                            indicatorColor = ChernobogDeepCrimson,
                            selectedIconColor = ChernobogText,
                            selectedTextColor = ChernobogAmberBright,
                        ),
                    )
                }
            }
        },
    ) { padding ->
        Row(Modifier.fillMaxSize().padding(padding).imePadding()) {
            if (landscape) {
                Surface(color = ChernobogPanel, modifier = Modifier.width(104.dp).fillMaxHeight()) {
                    Column(Modifier.verticalScroll(rememberScrollState()).padding(4.dp)) {
                        primaryItems.forEach { item ->
                            FilterChip(
                                selected = primary == item.destination,
                                onClick = { openPrimary(item.destination) },
                                label = { Text(item.title) },
                                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                            )
                        }
                    }
                }
            }
            Box(Modifier.weight(1f).fillMaxHeight()) {
                stateHolder.SaveableStateProvider(selected.name) {
                    when (selected) {
                        Destination.Home -> PersonaHome(::openVoice, { navigate(Destination.Overseer) }, { navigate(Destination.Diagnostics) })
                        Destination.PhoneCore -> when {
                            state.voiceMode -> PhoneVoiceSession(model, state)
                            landscape -> CyberdeckConversation(model, state) { navigate(Destination.System) }
                            else -> ConversationPanel(model, state) { navigate(Destination.System) }
                        }
                        Destination.Vault -> VaultScreen(vaultTarget, { vaultTarget = null }) { navigate(Destination.OwnerMemory) }
                        Destination.System -> SystemHub(settings = { ConversationSettings(model, state) }, companion = companion, openDiagnostics = { navigate(Destination.Diagnostics) }, openObservatory = { navigate(Destination.Observatory) }, openFiles = { navigate(Destination.Files) })
                        Destination.Observatory -> ObservatoryScreen { navigate(Destination.Files) }
                        Destination.Files -> ObservatoryFilesScreen()
                        Destination.Character -> CharacterScreen { navigate(Destination.CharacterBrowser) }
                        Destination.CharacterBrowser -> LifeModule("Character", "View your existing character, progression, attributes and skills.", listOf("Character sheet" to "character-name", "Class and skills" to "life-class", "Attributes" to "life-attributes", "Achievements" to "life-achievements")) { back() }
                        Destination.Quests -> QuestScreen()
                        Destination.InnerCircle -> InnerCircleScreen { back() }
                        Destination.Workshop -> RenaissanceWorkshop { linked -> vaultTarget = linked; navigate(Destination.Vault) }
                        Destination.TradeHall -> RenaissanceTradeHall()
                        Destination.Cyberdeck -> CyberdeckPanel(state, navigate)
                        Destination.Guidance -> LifeModule("Overseer guidance", "Ask the Village Overseer about your current quests and progression.", listOf("Open quest guidance" to "life-overseer")) { back() }
                        Destination.Reminders -> ReminderControlPanel { back() }
                        Destination.Overseer -> OverseerScreen(
                            overseerConversation, overseerScope, ::openVoice, { navigate(Destination.ConversationArchive) },
                            { navigate(Destination.PhoneCore) }, { navigate(Destination.VillageConversation) },
                            { navigate(Destination.Guidance) },
                        )
                        Destination.ConversationArchive -> PhoneArchiveScreen(model, ::back)
                        Destination.Village -> RenaissanceVillage()
                        Destination.Diagnostics -> DiagnosticsScreen { navigate(Destination.Overseer) }
                        Destination.Cookbook -> CookbookScreen()
                        Destination.VillageConversation -> VillageOverseerPanel(overseer, landscape, { navigate(Destination.PhoneCore) }, { navigate(Destination.Guidance) })
                        Destination.OwnerMemory -> MemoryPanel()
                        Destination.Modules -> ModuleDirectory(navigate)
                    }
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
    LaunchedEffect(state.turns.size, state.partialReply) { val count = state.turns.size + if (state.partialReply.isNotEmpty()) 1 else 0; if (count > 0) scroll.scrollToItem(count - 1) }
    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth().padding(top = 18.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("CHERNOBOG VOICE & CHAT", color = ChernobogAmberBright, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("PHONE CORE / PRIVATE CONVERSATION", style = MaterialTheme.typography.labelSmall, color = ChernobogMuted)
            }
            TextButton(onClick = model::newConversation, enabled = !state.busy && !state.recording) { Text("New") }
        }
        OutlinedButton(onClick = {
            requestContinuous = true
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) model.startVoice()
            else permission.launch(Manifest.permission.RECORD_AUDIO)
        }, enabled = !state.busy && !state.recording, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
            Text("Start voice conversation")
        }
        if (state.turns.isEmpty() && state.partialReply.isEmpty()) {
            Column(Modifier.weight(1f).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                RenaissanceGlyph(RenaissanceIcon.Overseer, Modifier.size(64.dp))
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
                        Surface(shape = MaterialTheme.shapes.medium, color = if (owner) ChernobogPanelRaised else ChernobogPanel, tonalElevation = 2.dp, modifier = Modifier.widthIn(max = 420.dp)) {
                            Text(turn.text, modifier = Modifier.padding(16.dp), style = MaterialTheme.typography.bodyLarge)
                        }
                    }
                }
                if (state.partialReply.isNotEmpty()) item {
                    Surface(shape = MaterialTheme.shapes.medium, color = ChernobogPanel) {
                        Column(Modifier.padding(16.dp)) {
                            Text("CHERNOBOG  RESPONDING", style = MaterialTheme.typography.labelSmall, color = ChernobogAmber)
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
            placeholder = { Text("Message Chernobog.") }, modifier = Modifier.fillMaxWidth(), maxLines = 4, shape = MaterialTheme.shapes.medium)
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
private fun PhoneVoiceSession(model: ConversationViewModel, state: ConversationState) {
    var transcript by rememberSaveable { mutableStateOf(false) }
    androidx.activity.compose.BackHandler(onBack = model::stopAudio)
    val status = when {
        state.muted -> "Muted"
        state.speaking -> "Speaking"
        state.busy -> "Processing"
        else -> state.status
    }
    Column(
        Modifier.fillMaxSize().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            RenaissanceHeading("Overseer", "Continuous voice via Phone Core")
            OverseerHatch(Modifier.width(180.dp))
            Text(status, style = MaterialTheme.typography.headlineSmall)
            state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            TextButton(onClick = { transcript = !transcript }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(if (transcript) "Hide transcript" else "Show transcript")
            }
            if (transcript) {
                if (state.turns.isEmpty()) Text("No confirmed turns yet", color = ChernobogMuted)
                state.turns.takeLast(20).forEach { RenaissanceRow(it.role, it.text) }
            }
        }
        OutlinedButton(onClick = model::muteVoice, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
            Text(if (state.muted) "Unmute" else "Mute")
        }
        if (state.busy || state.speaking) OutlinedButton(
            onClick = model::interrupt, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) { Text("Interrupt") }
        Button(onClick = model::stopAudio, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
            Text("End conversation")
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


