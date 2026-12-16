package ai.chernobog.companion

import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

internal data class PersonaIncident(val component: String, val observedAt: String?, val critical: Boolean)
internal data class PersonaHealth(val observation: HomeObservation, val incidents: List<PersonaIncident>)

internal suspend fun FeatureRequests.personaHealth(): PersonaHealth = try {
    val sample = get("companion-health")
    PersonaHealth(
        HomeObservation(sample.text("status") ?: "unknown", sample.text("observedAt"),
            sample.number("freshnessSeconds")?.toLong()),
        sample.rows("incidents").mapNotNull { item ->
            item.text("component")?.let { PersonaIncident(it, item.text("observedAt"), item.text("severity") == "critical") }
        },
    )
} catch (failure: GatewayFailure) {
    if (failure.reason != GatewayFailure.Reason.Missing) throw failure
    val sample = get("diagnostics")
    val time = sample.text("capturedAt")
    val incidents = sample.rows("warnings").mapNotNull { item ->
        item.text("name")?.let { PersonaIncident(it, time, critical = false) }
    }
    PersonaHealth(HomeObservation(if (incidents.isEmpty()) "unknown" else "degraded", time, 120), incidents)
}

@Composable
internal fun OverseerHatch(modifier: Modifier = Modifier) {
    Image(
        painterResource(R.drawable.persona_hatch),
        contentDescription = "Overseer vault hatch",
        modifier = modifier.aspectRatio(1f),
    )
}

@Composable
internal fun PersonaHome(openVoice: () -> Unit, openText: () -> Unit, openDiagnostics: () -> Unit) {
    val api = rememberFeatureRequests()
    Column(Modifier.fillMaxSize()) {
        Surface(color = ChernobogBackground) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 18.dp).heightIn(min = 48.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Chernobog", style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.weight(1f))
                TextButton(onClick = openDiagnostics) { Text("Nitro status") }
            }
        }
        HorizontalDivider(color = ChernobogBorder)
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val hatchSize = minOf(248.dp, maxWidth * .72f, maxHeight * .74f)
            Column(
                Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("OVERSEER", color = ChernobogAmberBright, style = MaterialTheme.typography.labelMedium)
                OverseerHatch(
                    Modifier.width(hatchSize).combinedClickable(
                        role = Role.Button,
                        onClickLabel = "Start voice",
                        onLongClickLabel = "Open text",
                        onLongClick = openText,
                        onClick = openVoice,
                    ),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PersonaAction("Start voice", openVoice, Modifier.weight(1f))
                    PersonaAction("Open text", openText, Modifier.weight(1f))
                }
                Text(
                    "Welcome back.",
                    style = MaterialTheme.typography.headlineSmall,
                    textAlign = TextAlign.Center,
                )
                FeatureContent(api::personaHealth) { health, refresh ->
                    HealthSummary(health, refresh, openDiagnostics)
                }
            }
        }
    }
}

@Composable
internal fun PersonaAction(label: String, action: () -> Unit, modifier: Modifier = Modifier) {
    OutlinedButton(
        onClick = action,
        modifier = modifier.heightIn(min = 48.dp),
        shape = MaterialTheme.shapes.medium,
        border = androidx.compose.foundation.BorderStroke(1.dp, ChernobogDeepCrimson),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = ChernobogPanel, contentColor = ChernobogText),
    ) { Text(label, textAlign = TextAlign.Center) }
}

@Composable
private fun HealthSummary(health: PersonaHealth, refresh: () -> Unit, openDiagnostics: () -> Unit) {
    var now by remember(health) { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(health) {
        while (true) {
            delay(10_000)
            now = System.currentTimeMillis()
        }
    }
    val status = health.observation.statusAt(now)
    var expanded by rememberSaveable { mutableStateOf(false) }
    val incidents = if (status == "degraded" || status == "critical") health.incidents.distinctBy { it.component } else emptyList()
    val summary = when {
        incidents.size == 1 -> "One service needs your attention."
        incidents.size > 1 -> "${incidents.size} services need your attention."
        else -> health.observation.label(now)
    }
    Text(summary, color = ChernobogMuted, textAlign = TextAlign.Center)
    Column {
        HorizontalDivider(color = ChernobogBorder)
        Row(
            Modifier.fillMaxWidth().clickable(
                role = Role.Button,
                onClickLabel = if (expanded) "Collapse health details" else "Expand health details",
                onClick = { expanded = !expanded },
            ).heightIn(min = 48.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("System health", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            Text(healthStatusLabel(status), color = healthStatusColor(status))
        }
        for (incident in incidents.sortedByDescending { it.critical }.take(3)) {
            HorizontalDivider(color = ChernobogBorder)
            Row(
                Modifier.fillMaxWidth().padding(vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(incident.component, style = MaterialTheme.typography.titleMedium)
                    Text(incident.observedAt?.let { "Observed $it" } ?: "Observation time unavailable",
                        color = ChernobogMuted, style = MaterialTheme.typography.bodySmall)
                }
                PersonaAction("Inspect", openDiagnostics)
            }
        }
        if (expanded || status == "stale") {
            Text(
                health.observation.observedAt?.let { "Observed $it" } ?: "Observation time unavailable",
                color = ChernobogMuted, style = MaterialTheme.typography.bodySmall,
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = refresh) { Text("Refresh health") }
            }
        }
    }
}

internal fun healthStatusLabel(status: String) = when (status) {
    "operational" -> "Operational"
    "degraded" -> "Degraded"
    "critical" -> "Critical"
    "stale" -> "Stale"
    "unknown" -> "Partial"
    else -> "Unavailable"
}

internal fun healthStatusColor(status: String): Color = when (status) {
    "operational" -> ChernobogSuccess
    "degraded", "stale" -> ChernobogWarning
    "critical" -> ChernobogDanger
    else -> ChernobogMuted
}
