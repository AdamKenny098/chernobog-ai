package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.dp
import java.time.Instant
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import org.json.JSONObject

private enum class SystemSection { Overview, Device, Connection }

@Composable
internal fun SystemHub(
    settings: @Composable () -> Unit,
    companion: @Composable () -> Unit,
    openDiagnostics: () -> Unit,
    openObservatory: () -> Unit,
    openFiles: () -> Unit,
) {
    var section by rememberSaveable { mutableStateOf(SystemSection.Overview) }
    if (section != SystemSection.Overview) {
        BackHandler { section = SystemSection.Overview }
        Column(Modifier.fillMaxSize()) {
            TextButton(onClick = { section = SystemSection.Overview }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text("Back to System")
            }
            Box(Modifier.weight(1f)) { if (section == SystemSection.Device) companion() else settings() }
        }
        return
    }

    val api = rememberFeatureRequests()
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        RenaissanceHeading("System")
        RenaissanceRow("Command Centre", "Registered devices and infrastructure", onOpen = openObservatory)
        RenaissanceRow("Files", "Managed filesystem roots", onOpen = openFiles)
        FeatureContent({ api.systemTelemetry() }) { report, refresh ->
            TelemetryOverview(report, refresh)
        }
        Text("Management", style = MaterialTheme.typography.titleMedium)
        RenaissanceRow("Services and inventory", onOpen = openDiagnostics)
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Application updates", style = MaterialTheme.typography.titleMedium)
                Text("Installed ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodySmall, color = ChernobogMuted)
            }
            MobileUpdateControl()
        }
        HorizontalDivider(color = ChernobogBorder)
        RenaissanceRow("Device and permissions", "Pairing, permissions and device health", onOpen = { section = SystemSection.Device })
        RenaissanceRow("Phone Core settings", "Connection and spoken replies", onOpen = { section = SystemSection.Connection })
        RenaissanceRow("Diagnostics", "Latest host observations", onOpen = openDiagnostics)
    }
}

private suspend fun FeatureRequests.systemTelemetry(): JSONObject = try {
    get("telemetry")
} catch (failure: GatewayFailure) {
    if (failure.reason != GatewayFailure.Reason.Missing) throw failure
    val snapshot = get("diagnostics")
    val host = snapshot.optJSONObject("host")
    val disk = host?.optJSONObject("storage")
    val current = JSONObject()
        .put("cpuPercent", host.number("cpuPercent"))
        .put("memoryPercent", usedPercent(host.number("memoryTotalBytes"), host.number("memoryFreeBytes")))
        .put("storagePercent", usedPercent(disk.number("totalBytes"), disk.number("availableBytes")))
        .put("uptimeSeconds", host.number("uptimeSeconds"))
        .put("networkInterfaceAvailable", host?.opt("networkInterfaceAvailable"))
    JSONObject().put("observedAt", snapshot.text("capturedAt")).put("current", current).put("storage", "unavailable")
}

private fun usedPercent(total: Double?, free: Double?): Double? =
    if (total != null && free != null && total > 0 && free in 0.0..total) 100 * (1 - free / total) else null

private data class MetricSample(val at: Long, val value: Double?)
private const val HourMillis = 3_600_000L

@Composable
private fun TelemetryOverview(report: JSONObject, refresh: () -> Unit) {
    val timestamp = report.text("observedAt")
    val captured = timestamp?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
    val current = report.optJSONObject("current")
    val samples = report.rows("samples")
    var now by remember(report) { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(report) {
        while (true) {
            delay(10_000)
            now = System.currentTimeMillis()
        }
    }
    val recent = captured != null && captured in (now - 120_000)..(now + 5_000)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            Text("Nitro", style = MaterialTheme.typography.titleMedium)
            Text(
                if (timestamp == null) "Observation time unavailable" else if (recent) "Observed $timestamp" else "Stale observation � $timestamp",
                color = if (recent) ChernobogMuted else ChernobogWarning, style = MaterialTheme.typography.bodySmall,
            )
        }
        TextButton(onClick = refresh) { Text("Refresh") }
    }
    val historyMessage = when (report.text("storage")) {
        "disabled" -> "History disabled"
        "unavailable" -> "History unavailable"
        else -> "Waiting for history"
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MetricCard("CPU", "cpuPercent", current, samples, captured, historyMessage, Modifier.weight(1f))
        MetricCard("RAM", "memoryPercent", current, samples, captured, historyMessage, Modifier.weight(1f))
    }
    RenaissanceRow("Storage", current.number("storagePercent")?.let { "${it.roundToInt()}% used" } ?: "Unavailable")
    val network = when (current?.takeUnless { it.isNull("networkInterfaceAvailable") }?.optBoolean("networkInterfaceAvailable")) {
        true -> "Interface observed"
        false -> "No active interface observed"
        null -> "Unavailable"
    }
    val received = current.number("receivedBytes")
    val sent = current.number("sentBytes")
    RenaissanceRow("Network", if (received != null && sent != null) {
        "${formatBytes(received)} received � ${formatBytes(sent)} sent"
    } else network)
    current.number("uptimeSeconds")?.takeIf { it >= 0 }?.let {
        RenaissanceRow("Uptime", if (it >= 3600) "${(it / 3600).toLong()} hours" else "${(it / 60).toLong()} minutes")
    }
}

private fun formatBytes(bytes: Double): String = when {
    bytes >= 1_073_741_824 -> String.format(java.util.Locale.getDefault(), "%.1f GiB", bytes / 1_073_741_824)
    bytes >= 1_048_576 -> String.format(java.util.Locale.getDefault(), "%.1f MiB", bytes / 1_048_576)
    else -> "${bytes.toLong()} B"
}

@Composable
private fun MetricCard(
    label: String,
    field: String,
    current: JSONObject?,
    samples: List<JSONObject>,
    end: Long?,
    historyMessage: String,
    modifier: Modifier,
) {
    val records = remember(samples, field, end) {
        if (end == null) emptyList() else samples.mapNotNull { item ->
            val time = item.text("observedAt")?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
            time?.takeIf { it in (end - HourMillis)..end }?.let {
                MetricSample(it, item.number(field)?.takeIf { value -> value in 0.0..100.0 })
            }
        }.sortedBy(MetricSample::at)
    }
    Surface(modifier, color = ChernobogCharcoal, shape = MaterialTheme.shapes.medium) {
        Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("$label � 1 hour", style = MaterialTheme.typography.labelMedium, color = ChernobogMuted)
            val percent = current.number(field)?.takeIf { it in 0.0..100.0 }
            Text(percent?.let { "${it.roundToInt()}%" } ?: "Unavailable", style = MaterialTheme.typography.titleLarge)
            if (end == null || records.count { it.value != null } < 2) {
                Text(historyMessage, style = MaterialTheme.typography.bodySmall, color = ChernobogMuted)
            } else {
                Canvas(Modifier.fillMaxWidth().height(64.dp)) {
                    var previous: MetricSample? = null
                    var previousPoint: Offset? = null
                    for (record in records) {
                        val point = record.value?.let {
                            Offset(((record.at - (end - HourMillis)).toDouble() / HourMillis).toFloat() * size.width,
                                (1 - it / 100).toFloat() * size.height)
                        }
                        if (point != null) {
                            if (previous != null && previousPoint != null && record.at - previous.at <= 120_000) {
                                drawLine(ChernobogAmberBright, previousPoint, point, 2.dp.toPx())
                            }
                            drawCircle(ChernobogAmberBright, 1.4.dp.toPx(), point)
                        }
                        previous = record
                        previousPoint = point
                    }
                }
            }
        }
    }
}


