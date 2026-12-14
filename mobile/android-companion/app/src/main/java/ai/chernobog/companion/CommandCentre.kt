package ai.chernobog.companion

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
internal fun CommandCentre(state: ConversationState, navigate: (Destination) -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("OPERATOR / 01", color = ChernobogMuted, style = MaterialTheme.typography.labelMedium)
        Text("OMEN", style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
        Text("Your personal command centre", color = ChernobogMuted)
        Surface(shape = RoundedCornerShape(16.dp), color = ChernobogPanelRaised,
            border = BorderStroke(1.dp, ChernobogBorder), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("THE OVERSEER", color = ChernobogAmberBright, style = MaterialTheme.typography.labelLarge)
                Text("Paired connection", style = MaterialTheme.typography.titleMedium)
                Button(onClick = { navigate(Destination.Overseer) }, modifier = Modifier.fillMaxWidth()) { Text("Open communication") }
            }
        }
        ModuleTile("Phone core", "Existing conversation & continuous voice", Modifier.fillMaxWidth()) { navigate(Destination.PhoneCore) }
        ModuleTile("Overseer guidance", "Village quest guidance", Modifier.fillMaxWidth()) { navigate(Destination.Guidance) }
        Text("ACTIVE MODULES", color = ChernobogMuted, style = MaterialTheme.typography.labelLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ModuleTile("Vault", "Memory & knowledge", Modifier.weight(1f)) { navigate(Destination.Vault) }
            ModuleTile("System", "Connection & device", Modifier.weight(1f)) { navigate(Destination.System) }
        }
        ModuleTile("Village", "Agents and service status", Modifier.fillMaxWidth()) { navigate(Destination.Village) }
        ModuleTile("Host diagnostics", "Nitro resources and service health", Modifier.fillMaxWidth()) { navigate(Destination.Diagnostics) }
        ModuleTile("Cookbook", "Personal recipes", Modifier.fillMaxWidth()) { navigate(Destination.Cookbook) }
        ModuleTile("Character", "Attributes, skills & progression", Modifier.fillMaxWidth()) { navigate(Destination.Character) }
        ModuleTile("Quest Log", "Objectives & habits", Modifier.fillMaxWidth()) { navigate(Destination.Quests) }
        ModuleTile("Inner Circle", "Relationships & commitments", Modifier.fillMaxWidth()) { navigate(Destination.InnerCircle) }
        ModuleTile("Workshop", "Shared projects & tasks", Modifier.fillMaxWidth()) { navigate(Destination.Workshop) }
        ModuleTile("Trade Hall", "Virtual capital & agent monitoring", Modifier.fillMaxWidth()) { navigate(Destination.TradeHall) }
        ModuleTile("Reminders", "Server-authorised notifications", Modifier.fillMaxWidth()) { navigate(Destination.Reminders) }
        ModuleTile("Cyberdeck", "Landscape operator terminal", Modifier.fillMaxWidth()) { navigate(Destination.Cyberdeck) }
        HorizontalDivider(color = ChernobogBorder)
        Text("CHERNOBOG OS / " + BuildConfig.VERSION_NAME, color = ChernobogMuted, style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun ModuleTile(name: String, description: String, modifier: Modifier, open: () -> Unit) {
    Surface(onClick = open, modifier = modifier, color = ChernobogPanelRaised,
        shape = RoundedCornerShape(12.dp), border = BorderStroke(1.dp, ChernobogBorder)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(name, color = ChernobogAmberBright, style = MaterialTheme.typography.titleMedium)
            Text(description, color = ChernobogMuted, style = MaterialTheme.typography.bodySmall)
            Text("OPEN", style = MaterialTheme.typography.labelSmall)
        }
    }
}

@Composable
internal fun SystemHub(settings: @Composable () -> Unit, companion: @Composable () -> Unit) {
    var device by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = !device, onClick = { device = false }, label = { Text("Connection") })
            FilterChip(selected = device, onClick = { device = true }, label = { Text("Device & pairing") })
        }
        Box(Modifier.weight(1f)) { if (device) companion() else settings() }
    }
}
