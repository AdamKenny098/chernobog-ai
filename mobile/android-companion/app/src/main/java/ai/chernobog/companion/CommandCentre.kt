package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.format.DateTimeFormatter

@Composable
internal fun CommandCentre(navigate: (Destination) -> Unit) {
    val api = rememberFeatureRequests()
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Column {
            RenaissanceHeading("Command Centre", LocalDate.now().format(DateTimeFormatter.ofPattern("EEEE, d MMMM")))
            Button(
                onClick = { navigate(Destination.Overseer) },
                modifier = Modifier.fillMaxWidth().padding(top = 12.dp).heightIn(min = 48.dp),
            ) { Text("Open Overseer") }
        }
        Column {
            FeatureContent({ api.get("progression") }) { profile, _ ->
                val level = profile.number("level")?.toInt()
                val earned = profile.number("levelXp")
                val required = profile.number("nextLevelXp")
                val owner = profile.text("characterId")
                val role = profile.text("className") ?: "Class unselected"
                val description = if (owner == null) role else "Village owner · " + role
                RenaissanceRow(level?.let { "Level $it" } ?: "Character", description, onOpen = { navigate(Destination.Character) })
                if (earned != null && required != null && required > 0) {
                    RenaissanceProgress("${earned.toInt()} / ${required.toInt()} XP", (earned / required).toFloat())
                }
                val next = profile.rows("quests").firstOrNull { !it.optBoolean("completed") }
                RenaissanceRow(
                    next.text("title") ?: next.text("name") ?: "Quest Log",
                    if (next == null) "No outstanding quests reported" else "Outstanding objective",
                    onOpen = { navigate(Destination.Quests) },
                )
            }
        }
        Column {
            Text("Operations", style = MaterialTheme.typography.titleLarge)
            FeatureContent({ api.get("tracker") }) { tracker, _ ->
                val projects = tracker.optJSONArray("projects")
                RenaissanceRow("Workshop", projects?.let { "${it.length()} projects reported" }, onOpen = { navigate(Destination.Workshop) })
            }
            FeatureContent({
                try {
                    val sample = api.get("companion-health")
                    val observedAt = sample.text("observedAt")
                    HomeObservation(
                        reportedStatus = sample.text("status") ?: "unknown",
                        observedAt = observedAt,
                        freshnessSeconds = sample.number("freshnessSeconds")?.toLong(),
                    )
                } catch (failure: GatewayFailure) {
                    if (failure.reason != GatewayFailure.Reason.Missing) throw failure
                    val sample = api.get("diagnostics")
                    HomeObservation(
                        reportedStatus = if (sample.rows("warnings").isEmpty()) "unknown" else "degraded",
                        observedAt = sample.text("capturedAt"),
                        freshnessSeconds = 120,
                    )
                }
            }) { observation, refresh ->
                var now by remember(observation) { mutableLongStateOf(System.currentTimeMillis()) }
                LaunchedEffect(observation) {
                    while (true) {
                        kotlinx.coroutines.delay(30_000)
                        now = System.currentTimeMillis()
                    }
                }
                RenaissanceRow("Nitro host", observation.label(now))
                TextButton(onClick = refresh) { Text("Refresh health") }
            }
            TextButton(onClick = { navigate(Destination.Diagnostics) }) { Text("Open Host Diagnostics") }
            RenaissanceRow("Reminders", onOpen = { navigate(Destination.Reminders) })
        }
        Column {
            RenaissanceRow("Vault", onOpen = { navigate(Destination.Vault) })
            RenaissanceRow("All modules", onOpen = { navigate(Destination.Modules) })
        }
    }
}

@Composable
internal fun SystemHub(settings: @Composable () -> Unit, companion: @Composable () -> Unit) {
    var section by rememberSaveable { mutableStateOf("System") }
    if (section == "System") {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            RenaissanceHeading("System", "Chernobog Mobile " + BuildConfig.VERSION_NAME)
            RenaissanceRow("Device and security", "Pairing, permissions and device health", onOpen = { section = "Device" })
            RenaissanceRow("Phone Core settings", "Legacy connection and spoken replies", onOpen = { section = "Connection" })
            MobileUpdateControl()
        }
    } else {
        androidx.activity.compose.BackHandler { section = "System" }
        Column(Modifier.fillMaxSize()) {
            TextButton(onClick = { section = "System" }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Back to System") }
            Box(Modifier.weight(1f)) { if (section == "Device") companion() else settings() }
        }
    }
}
