package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Column
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import org.json.JSONObject
import kotlin.math.roundToInt

private data class ServiceObservation(val name: String, val status: String, val scope: String, val detail: JSONObject)

@Composable
internal fun DiagnosticsScreen(openOverseer: () -> Unit) {
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    var issuesOnly by rememberSaveable { mutableStateOf(false) }
    BackHandler(enabled = selected != null) { selected = null }
    val context = LocalContext.current
    @Suppress("DEPRECATION")
    val installed = remember(context) { context.packageManager.getPackageInfo(context.packageName, 0) }
    Column {
    RenaissanceRow("Installed application", installed.versionName ?: "Unknown", "Code " + installed.longVersionCode)
    MobileUpdateControl()
    DataScreen("Host Diagnostics", "diagnostics", "Nitro host observations") { sample, _ ->
        val observed = sample.optJSONObject("services")
        val services = listOf("system", "user").flatMap { scope ->
            observed.rows(scope).mapNotNull { row ->
                row.text("name")?.let { ServiceObservation(it, row.text("state") ?: "Unknown", scope, row) }
            }
        } + sample.rows("staleServices").mapNotNull { row ->
            row.text("name")?.let { ServiceObservation(it, "Stale", row.text("scope") ?: "Unknown", row) }
        }
        val selectedService = services.firstOrNull { "${it.scope}/${it.name}" == selected }
        if (selectedService != null) item {
            RenaissanceHeading(selectedService.name, selectedService.scope)
            RenaissanceRow("State", selectedService.status)
            RenaissanceRow("Last observation", selectedService.detail.text("lastSeen") ?: sample.text("capturedAt") ?: "Unknown")
            selectedService.detail.text("version")?.let { RenaissanceRow("Version", it) }
            selectedService.detail.text("directory")?.let { RenaissanceRow("Working directory", it) }
            selectedService.detail.text("substate")?.let { RenaissanceRow("Service substate", it) }
            selectedService.detail.number("restarts")?.let { RenaissanceRow("Restarts", it.toInt().toString()) }
            selectedService.detail.rows("dependencyStates").forEach { dep ->
                RenaissanceRow(dep.text("name") ?: "Dependency", dep.text("state") ?: "Unknown")
            }
            TextButton(onClick = { selected = null }) { Text("All services") }
        } else {
            item {
                sample.number("gatewayVersion")?.let { RenaissanceRow("Gateway API", "Version " + it.toInt()) }
                sample.text("capturedAt")?.let { Text("Observed $it", color = ChernobogMuted) }
                val host = sample.optJSONObject("host")
                val disk = host?.optJSONObject("storage")
                Utilisation("CPU", host.number("cpuPercent")?.div(100))
                Utilisation("Memory", utilisation(host.number("memoryTotalBytes"), host.number("memoryFreeBytes")))
                Utilisation("Storage", utilisation(disk.number("totalBytes"), disk.number("availableBytes")))
                val available = disk.number("availableBytes")
                if (available != null) Text("${(available / 1073741824).roundToInt()} GiB free", color = ChernobogMuted)
                host.number("uptimeSeconds")?.let { RenaissanceRow("Uptime", "${(it / 3600).toInt()} hours") }
                if (host?.has("networkInterfaceAvailable") == true && !host.isNull("networkInterfaceAvailable")) {
                    RenaissanceRow("Network", if (host.optBoolean("networkInterfaceAvailable")) "Interface observed" else "No active interface observed")
                }
                host.rows("temperatures").forEach { reading ->
                    RenaissanceRow(reading.text("zone") ?: "Temperature", reading.number("celsius")?.let { "$it °C" })
                }
                sample.rows("warnings").forEach { warning ->
                    RenaissanceRow(warning.text("name") ?: "Host warning", warning.text("type")?.replace('_', ' '), "Review")
                }
                if (sample.rows("warnings").isNotEmpty()) TextButton(onClick = openOverseer) { Text("Open Overseer diagnostics") }
            }
            item {
                Text("Gateway upstream observations", style = MaterialTheme.typography.titleLarge)
                sample.rows("upstreams").forEach { upstream ->
                    RenaissanceRow(upstream.text("name") ?: "Upstream", upstream.text("lastSuccess"), upstream.text("state"))
                }
                Text("Declared inventory", style = MaterialTheme.typography.titleLarge)
                sample.rows("declaredServices").forEach { declaration ->
                    val port = declaration.number("port")?.toInt()
                    RenaissanceRow(declaration.text("name") ?: "Service", declaration.text("storage"),
                        port?.let { "Port $it" })
                }
                Text("Services", style = MaterialTheme.typography.titleLarge)
                FilterChip(issuesOnly, { issuesOnly = !issuesOnly }, label = { Text("Issues only") })
                for (scope in listOf("system", "user")) {
                    if (observed?.isNull(scope) != false) Text("$scope service observations unavailable", color = ChernobogMuted)
                }
            }
            items(services.filter { !issuesOnly || it.status != "active" }) {
                RenaissanceRow(it.name, it.scope, it.status, onOpen = { selected = "${it.scope}/${it.name}" })
            }
            item {
                Text("Listening TCP ports", style = MaterialTheme.typography.titleLarge)
                if (sample.isNull("tcpListeners")) Text("Listener details unavailable", color = ChernobogMuted)
            }
            items(sample.rows("tcpListeners")) { listener ->
                val processes = listener.rows("processes").mapNotNull { it.text("name") }.distinct()
                RenaissanceRow("Port " + (listener.number("port")?.toInt()?.toString() ?: "unknown"),
                    processes.joinToString().ifEmpty { "Process ownership unavailable" })
            }
            item {
                Text("Backup receipts", style = MaterialTheme.typography.titleLarge)
                val receipts = sample.optJSONObject("backups").rows("entries")
                if (receipts.isEmpty()) Text("No backup receipt reported", color = ChernobogMuted)
                receipts.forEach { RenaissanceRow(it.text("service") ?: "Backup", it.text("checkedAt"), it.text("integrity")) }
            }
        }
    }
    }
}

private fun utilisation(total: Double?, free: Double?): Double? =
    if (total != null && free != null && total > 0) ((total - free) / total).coerceIn(0.0, 1.0) else null

@Composable
private fun Utilisation(label: String, fraction: Double?) {
    RenaissanceProgress(fraction?.let { "$label · ${(it * 100).roundToInt()}%" } ?: "$label · Unknown", fraction?.toFloat())
}
