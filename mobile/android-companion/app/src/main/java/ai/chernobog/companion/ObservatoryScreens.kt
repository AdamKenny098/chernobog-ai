package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.json.JSONArray

private val Phosphor = Color(0xFFA8E6AB)
private val TerminalBackground = Color(0xFF131A17)
private val TerminalPanel = Color(0xFF203028)
private val TerminalMuted = Color(0xFFB2C7B6)
private val TerminalWarning = Color(0xFFEAC486)

private enum class ObservatorySection(val label: String) {
    Overview("Overview"), Services("Services"), Containers("Containers"),
    Storage("Storage"), Network("Network"), Backups("Backups"),
}

@Composable
private fun ObservatoryTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Phosphor, onPrimary = TerminalBackground,
            secondary = Phosphor, onSecondary = TerminalBackground,
            surface = TerminalBackground, onSurface = Phosphor,
            background = TerminalBackground, onBackground = Phosphor,
            surfaceVariant = TerminalPanel, onSurfaceVariant = TerminalMuted,
            outline = TerminalMuted, error = TerminalWarning,
        ),
        typography = MaterialTheme.typography,
        shapes = MaterialTheme.shapes,
        content = content,
    )
}

@Composable
private fun TerminalHeader(title: String, detail: String? = null, back: (() -> Unit)? = null, refresh: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.headlineSmall, color = Phosphor)
            detail?.let { Text(it, color = TerminalMuted, style = MaterialTheme.typography.bodySmall) }
        }
        if (refresh != null) TextButton(onClick = refresh) { Text("Refresh") }
    }
    if (back != null) TextButton(onClick = back, modifier = Modifier.heightIn(min = 48.dp)) { Text("Back") }
}

@Composable
private fun TerminalLine(title: String, detail: String, action: (() -> Unit)? = null) {
    Surface(color = TerminalPanel, shape = MaterialTheme.shapes.small) {
        if (action == null) Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, color = Phosphor, style = MaterialTheme.typography.titleMedium)
            Text(detail, color = TerminalMuted, style = MaterialTheme.typography.bodySmall)
        } else TextButton(onClick = action, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) {
            Column(Modifier.weight(1f).padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(title, color = Phosphor, style = MaterialTheme.typography.titleMedium)
                Text(detail, color = TerminalMuted, style = MaterialTheme.typography.bodySmall)
            }
            Text("Open")
        }
    }
}

private fun terminalBytes(value: Double?): String = when {
    value == null || value < 0 -> "Unavailable"
    value >= 1_073_741_824 -> String.format(java.util.Locale.getDefault(), "%.1f GiB", value / 1_073_741_824)
    value >= 1_048_576 -> String.format(java.util.Locale.getDefault(), "%.1f MiB", value / 1_048_576)
    else -> "${value.toLong()} B"
}

private fun terminalDuration(value: Double?): String = when {
    value == null || value < 0 -> "Unavailable"
    value >= 86400 -> "${(value / 86400).toLong()}d ${(value % 86400 / 3600).toLong()}h"
    value >= 3600 -> "${(value / 3600).toLong()}h ${(value % 3600 / 60).toLong()}m"
    else -> "${(value / 60).toLong()}m"
}

private fun JSONObject?.values(key: String): String {
    val array = this?.optJSONArray(key) ?: return "Unavailable"
    return (0 until array.length()).mapNotNull { array.optString(it).takeIf(String::isNotBlank) }
        .joinToString(", ").ifBlank { "None listed" }
}

private fun JSONObject.stringList(key: String): List<String> {
    val array = optJSONArray(key) ?: return emptyList()
    return (0 until array.length()).mapNotNull { array.optString(it).takeIf(String::isNotBlank) }
}

@Composable
private fun ManagementActions(api: FeatureRequests, device: String, resource: String, container: Boolean, detail: JSONObject, refresh: () -> Unit) {
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<String?>(null) }
    val actions = detail.stringList("actions").filter { observatoryManagementPath(device, resource, it, container) != null }
    if (actions.isEmpty()) TerminalLine("Administration locked", "No exact management grants reported.")
    else Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("Authorized actions", color = Phosphor, style = MaterialTheme.typography.titleMedium)
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            items(actions) { action -> OutlinedButton(enabled = !busy, onClick = { pending = action }) { Text(action.replaceFirstChar { it.uppercase() }) } }
        }
        result?.let { Text(it, color = TerminalWarning) }
    }
    pending?.let { action ->
        AlertDialog(onDismissRequest = { pending = null }, title = { Text("Confirm $action") },
            text = { Text("$action $resource? The service state will need to be rechecked.") },
            confirmButton = { TextButton(onClick = {
                pending = null
                val route = observatoryManagementPath(device, resource, action, container) ?: return@TextButton
                busy = true
                scope.launch {
                    try {
                        val response = api.post(route, JSONObject())
                        result = when (response.text("status")) {
                            "succeeded" -> "Command completed. Refresh to confirm the new state."
                            "failed" -> "Command failed. Recheck before another operation."
                            else -> "Outcome uncertain. Recheck before retrying."
                        }
                    } catch (cancelled: CancellationException) { throw cancelled }
                    catch (_: Exception) { result = "Command not confirmed. Recheck the state before retrying." }
                    finally { busy = false }
                }
            }) { Text("Confirm") } },
            dismissButton = { TextButton(onClick = { pending = null }) { Text("Cancel") } })
    }
    if (result != null && !busy) TextButton(onClick = refresh) { Text("Recheck state") }
}

@Composable
internal fun ObservatoryScreen(openFiles: () -> Unit) = ObservatoryTheme {
    val api = rememberFeatureRequests()
    var device by rememberSaveable { mutableStateOf<String?>(null) }
    var service by rememberSaveable { mutableStateOf<String?>(null) }
    var containerId by rememberSaveable { mutableStateOf<String?>(null) }
    var section by rememberSaveable { mutableStateOf(ObservatorySection.Overview) }
    fun back() {
        if (service != null) service = null else if (containerId != null) containerId = null else { device = null; section = ObservatorySection.Overview }
    }
    BackHandler(enabled = device != null, onBack = ::back)
    Surface(Modifier.fillMaxSize(), color = TerminalBackground) {
        Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            val selected = device
            val unit = service
            val path = selected?.let(::observatoryDevicePath)
            if (selected == null || path == null) {
                TerminalHeader("Command Centre", "Registered infrastructure")
                FeatureContent({ api.get(OBSERVATORY_DEVICES) }) { report, refresh ->
                    val devices = report.rows("devices").filter { it.text("id")?.let(::observatoryDevicePath) != null }
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        item { TextButton(onClick = refresh) { Text("Refresh devices") } }
                        if (devices.isEmpty()) item { TerminalLine("No registered devices", "No device metadata returned.") }
                        items(devices) { entry ->
                            val id = entry.text("id") ?: return@items
                            TerminalLine(entry.text("name") ?: id, entry.text("type") ?: "Registered device") { device = id }
                        }
                    }
                }
            } else if (unit != null) {
                TerminalHeader(unit, "Service inspection", back = ::back)
                val servicePath = observatoryServicePath(selected, unit)
                if (servicePath == null) TerminalLine("Invalid service", "Refresh the registry.")
                else key(servicePath) {
                    FeatureContent({ api.get(servicePath) }) { detail, refresh ->
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            item { TextButton(onClick = refresh) { Text("Refresh service") } }
                            item { TerminalLine("Status", listOfNotNull(detail.text("state"), detail.text("substate"), detail.text("result")).joinToString(" / ").ifBlank { "Unavailable" }) }
                            item { TerminalLine("Boot", detail.text("boot") ?: "Unavailable") }
                            item { TerminalLine("Memory", terminalBytes(detail.number("memoryBytes"))) }
                            item { TerminalLine("CPU time", detail.number("cpuTimeNanoseconds")?.let { "${(it / 1e9).toLong()}s cumulative" } ?: "Unavailable") }
                            item { TerminalLine("Uptime", terminalDuration(detail.number("uptimeSeconds"))) }
                            item { TerminalLine("Restarts", detail.number("restarts")?.toLong()?.toString() ?: "Unavailable") }
                            item { TerminalLine("Requires", detail.optJSONObject("dependencies").values("requires")) }
                            item { TerminalLine("Wants", detail.optJSONObject("dependencies").values("wants")) }
                            item { Text("Observed state history", color = Phosphor, style = MaterialTheme.typography.titleMedium) }
                            val history = detail.optJSONObject("history")
                            if (history.text("status") != "observed") item { TerminalLine("History unavailable", "No recorded observations.") }
                            else {
                                item { Text(history.text("note") ?: "", color = TerminalMuted, style = MaterialTheme.typography.bodySmall) }
                                items(history.rows("observations").takeLast(20).asReversed()) { entry ->
                                    TerminalLine(entry.text("state") ?: "Unknown", entry.text("observedAt") ?: "Time unavailable")
                                }
                                item { Text("Observed state changes", color = Phosphor, style = MaterialTheme.typography.titleMedium) }
                                val incidents = history.rows("incidents")
                                if (incidents.isEmpty()) item { TerminalLine("No changes reported", "Not proof of continuous uptime.") }
                                items(incidents.takeLast(30).asReversed()) { entry ->
                                    TerminalLine("${entry.text("previous") ?: "Unknown"} → ${entry.text("state") ?: "Unknown"}", entry.text("observedAt") ?: "Time unavailable")
                                }
                            }
                            item {
                                val config = detail.optJSONObject("configuration")
                                TerminalLine("Safe configuration properties", "Restart: ${config.text("restartPolicy") ?: "Unavailable"}\nProtectSystem: ${config.text("protectSystem") ?: "Unavailable"}\nProtectHome: ${config.text("protectHome") ?: "Unavailable"}\nNoNewPrivileges: ${config.text("noNewPrivileges") ?: "Unavailable"}")
                            }
                            item { ManagementActions(api, selected, unit, false, detail, refresh) }
                            item { TerminalLine("Journal event metadata", detail.optJSONObject("journal").text("status") ?: "Unavailable") }
                            items(detail.optJSONObject("journal").rows("entries").takeLast(50).asReversed()) { event ->
                                TerminalLine("Severity " + (event.number("priority")?.toInt()?.toString() ?: "?"), event.text("observedAt") ?: "Unknown time")
                            }
                            item { Text("Refresh service for recent events. Raw messages are restricted.", color = TerminalMuted) }
                            item { LiveJournalEvents(api, servicePath) }
                        }
                    }
                }
            } else if (containerId != null) {
                val identifier = containerId ?: return@Column
                val route = observatoryContainerPath(selected, identifier)
                TerminalHeader("Container", "Observed Docker resource", back = ::back)
                if (route == null) TerminalLine("Invalid container", "Refresh the inventory.")
                else key(route) {
                    FeatureContent({ api.get(route) }) { detail, refresh ->
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            item { TerminalHeader(detail.text("name") ?: "Container", detail.text("observedAt"), refresh = refresh) }
                            item { TerminalLine("Status", detail.text("state") ?: "Unavailable") }
                            item { TerminalLine("CPU", detail.number("cpuPercent")?.let { "$it%" } ?: "Unavailable") }
                            item { TerminalLine("Memory", terminalBytes(detail.number("memoryBytes"))) }
                            item { TerminalLine("Process count", detail.number("pids")?.toInt()?.toString() ?: "Unavailable") }
                            item { ManagementActions(api, selected, identifier, true, detail, refresh) }
                            item { TerminalLine("Restart policy", detail.text("restartPolicy") ?: "Unavailable") }
                            item { TerminalLine("Restart count", detail.number("restartCount")?.toInt()?.toString() ?: "Unavailable") }
                            item { TerminalLine("Started", detail.text("startedAt") ?: "Unavailable") }
                            item { TerminalLine("Health check", detail.text("health") ?: "Unavailable") }
                            item { Text("Sampled container history", color = Phosphor) }
                            val history = detail.optJSONObject("history")
                            if (history.text("status") != "observed") item { TerminalLine("History unavailable", "No recorded observations.") }
                            items(history.rows("observations").takeLast(20).asReversed()) { entry ->
                                TerminalLine(entry.text("state") ?: "Unknown", (entry.text("observedAt") ?: "Unknown time") + " / CPU " + (entry.number("cpuPercent")?.toString() ?: "?") + "% / " + terminalBytes(entry.number("memoryBytes")))
                            }
                            item { TerminalLine("Raw logs and configuration", "Restricted.") }
                        }
                    }
                }
            } else key(selected) {
                TerminalHeader(selected.uppercase(), "Infrastructure observations", back = ::back)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(ObservatorySection.entries.toList()) { choice ->
                        FilterChip(selected = section == choice, onClick = { section = choice }, label = { Text(choice.label) })
                    }
                }
                FeatureContent({ api.get(path) }) { report, refresh ->
                    val observed = report.text("observedAt") ?: "Unavailable"
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                        item { TerminalHeader(section.label, "Observed: $observed", refresh = refresh) }
                        when (section) {
                            ObservatorySection.Overview -> {
                                val host = report.optJSONObject("host")
                                item { TerminalLine("CPU", host.number("cpuPercent")?.toInt()?.let { "$it%" } ?: "Unavailable") }
                                item { TerminalLine("Memory", "${terminalBytes(host.number("memoryFreeBytes"))} free / ${terminalBytes(host.number("memoryTotalBytes"))}") }
                                item { TerminalLine("Uptime", terminalDuration(host.number("uptimeSeconds"))) }
                                item { TerminalLine("Files", "Managed and restricted roots", openFiles) }
                            }
                            ObservatorySection.Services -> {
                                val registry = report.optJSONObject("services")
                                if (registry.text("status") != "observed") item { TerminalLine("Unavailable", "Service inventory could not be collected.") }
                                else {
                                    val entries = registry.rows("entries")
                                    if (entries.isEmpty()) item { TerminalLine("No services", "No services were reported.") }
                                    items(entries) { entry ->
                                        val name = entry.text("name") ?: return@items
                                        val detail = listOfNotNull(entry.text("state"), entry.text("substate"), entry.text("boot")).joinToString(" / ").ifBlank { "Status unavailable" }
                                        TerminalLine(name, detail, if (observatoryServicePath(selected, name) != null) ({ service = name }) else null)
                                    }
                                }
                            }
                            ObservatorySection.Containers -> {
                                val registry = report.optJSONObject("containers")
                                if (registry.text("status") != "observed") item { TerminalLine("Unavailable", "Scoped Docker inventory collector is not enabled.") }
                                else {
                                    val entries = registry.rows("entries")
                                    if (entries.isEmpty()) item { TerminalLine("No containers", "No containers were reported.") }
                                    items(entries) { entry ->
                                        val cpu = entry.number("cpuPercent")?.let { String.format(java.util.Locale.getDefault(), "%.1f%% CPU", it) } ?: "CPU unavailable"
                                        val id = entry.text("id")
                                        TerminalLine(entry.text("name") ?: "Container", "${entry.text("state") ?: "Status unavailable"} · $cpu · ${terminalBytes(entry.number("memoryBytes"))}",
                                            if (id?.let { observatoryContainerPath(selected, it) } != null) ({ containerId = id }) else null)
                                    }
                                }
                            }
                            ObservatorySection.Storage -> {
                                val registry = report.optJSONObject("storage")
                                if (registry.text("status") != "observed") item { TerminalLine("Unavailable", "Drive and partition inventory could not be collected.") }
                                else {
                                    val entries = registry.rows("entries")
                                    if (entries.isEmpty()) item { TerminalLine("No drives", "No block devices were reported.") }
                                    items(entries) { entry ->
                                        val used = entry.number("usedPercent")?.toInt()?.let { "$it% used" } ?: "Usage unavailable"
                                        TerminalLine(entry.text("name") ?: "Device", "${entry.text("type") ?: "Unknown type"} · ${terminalBytes(entry.number("sizeBytes"))} · $used\n${entry.values("mounts")} · ${terminalBytes(entry.number("availableBytes"))} free")
                                        TerminalLine("Device state", entry.text("operationalState") ?: "Unavailable")
                                        if (entry.text("type") == "disk") TerminalLine("SMART health check", (entry.optJSONObject("health").text("status") ?: "Not measured") + " / " + (entry.optJSONObject("health").text("observedAt") ?: "No fresh receipt"))
                                    }
                                }
                            }
                            ObservatorySection.Network -> {
                                val network = report.optJSONObject("network")
                                val interfaces = network?.optJSONObject("interfaces")
                                val listeners = network?.optJSONObject("listeners")
                                item { Text("Interfaces", color = Phosphor, style = MaterialTheme.typography.titleMedium) }
                                if (interfaces.text("status") != "observed") item { TerminalLine("Unavailable", "Interface information was not observed.") }
                                else items(interfaces.rows("entries")) { entry ->
                                    TerminalLine(entry.text("name") ?: "Interface", entry.rows("addresses").mapNotNull { it.text("address") }.joinToString(", ").ifBlank { "No address reported" })
                                }
                                item { Text("Listening ports", color = Phosphor, style = MaterialTheme.typography.titleMedium) }
                                if (listeners.text("status") != "observed") item { TerminalLine("Unavailable", "Listening ports were not observed.") }
                                else items(listeners.rows("entries")) { entry ->
                                    TerminalLine("${entry.text("protocol")?.uppercase() ?: "PORT"} ${entry.number("port")?.toInt() ?: ""}", "Listening")
                                }
                            }
                            ObservatorySection.Backups -> {
                                val backups = report.optJSONObject("backups")
                                item { Text("Live backup execution status", color = Phosphor) }
                                items(backups.rows("liveJobs")) { entry ->
                                    TerminalLine(entry.text("id") ?: "Backup", (entry.text("outcome") ?: "Unknown") + "\nLast: " + (entry.text("lastRun") ?: "Unknown") + "\nNext: " + (entry.text("nextRun") ?: "Unknown") + "\nCoverage and recovery require separate evidence.")
                                }
                                item { Text("Reviewed snapshot and recovery evidence", color = Phosphor) }
                                if (backups.text("status") != "receipt_reported") item { TerminalLine("Backup evidence unavailable", "No trusted backup receipt was reported.") }
                                else {
                                    item { Text("Evidence recorded: " + (backups.text("observedAt") ?: "Unknown"), color = TerminalMuted) }
                                    val entries = backups.rows("entries")
                                    if (entries.isEmpty()) item { TerminalLine("No jobs", "No backup jobs were reported.") }
                                    items(entries) { entry ->
                                        val recovery = if (entry.optBoolean("recoveryVerified")) "Isolated checksum-matched restore reported" else "Recovery not verified"
                                        TerminalLine(entry.text("id") ?: "Backup job", "${entry.text("outcome") ?: "Unknown"} · $recovery\nLast run: ${entry.text("lastRun") ?: "Unknown"}\nNext run: ${entry.text("nextRun") ?: "Unknown"}\nVerified coverage: ${entry.values("coverage")}\nSnapshot: ${entry.text("snapshotAt") ?: "Unknown"}\nRestore evidence: ${entry.optJSONObject("recovery").text("verifiedAt") ?: "Not verified"}")
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun ObservatoryFilesScreen() = ObservatoryTheme {
    val api = rememberFeatureRequests()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var device by rememberSaveable { mutableStateOf<String?>(null) }
    var rootId by rememberSaveable { mutableStateOf<String?>(null) }
    var parts by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var preview by rememberSaveable { mutableStateOf<String?>(null) }
    var search by rememberSaveable { mutableStateOf("") }
    var scanMode by remember { mutableStateOf<String?>(null) }
    var grid by rememberSaveable { mutableStateOf(false) }
    var sort by rememberSaveable { mutableStateOf("Name") }
    var writable by rememberSaveable { mutableStateOf(false) }
    var largeUpload by rememberSaveable { mutableStateOf(false) }
    var recycle by rememberSaveable { mutableStateOf(false) }
    var selection by remember { mutableStateOf(emptyList<String>()) }
    var form by remember { mutableStateOf<FileForm?>(null) }
    var mutationBusy by remember { mutableStateOf(false) }
    var mutationStatus by remember { mutableStateOf<String?>(null) }
    var revision by remember { mutableIntStateOf(0) }
    val uploadPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null && writable) scope.launch {
            try {
                val data = withContext(Dispatchers.IO) {
                    val out = java.io.ByteArrayOutputStream()
                    context.contentResolver.openInputStream(uri)?.use { input ->
                        val buffer = ByteArray(8192)
                        while (true) {
                            val n = input.read(buffer)
                            if (n < 0) break
                            require(out.size() + n <= 262144)
                            out.write(buffer, 0, n)
                        }
                    } ?: error("No input stream")
                    val name = context.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                        if (it.moveToFirst()) it.getString(0) else null
                    } ?: "upload.txt"
                    out.toByteArray() to name
                }
                form = FileForm("upload", upload = data.first, uploadName = data.second)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { mutationStatus = "Upload unavailable or exceeds 256 KiB." }
        }
    }
    fun submit(commands: List<JSONObject>) {
        val selected = device ?: return
        val root = rootId ?: return
        val route = observatoryFileMutationPath(selected, root) ?: return
        if (!writable || mutationBusy || commands.isEmpty()) return
        form = null
        mutationBusy = true
        scope.launch {
            var completed = 0
            try {
                for (command in commands) {
                    val response = api.post(route, command)
                    if (response.text("status") != "succeeded") break
                    completed++
                }
                mutationStatus = if (completed == commands.size) "$completed operation(s) confirmed." else "$completed of ${commands.size} confirmed. Recheck before retrying."
                if (completed == commands.size && commands.any { it.text("action") in setOf("rename", "move", "trash") }) preview = null
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { mutationStatus = "$completed of ${commands.size} confirmed. Result unavailable; recheck before retrying." }
            finally { mutationBusy = false; selection = emptyList(); revision++ }
        }
    }
    fun back() {
        if (mutationBusy) return
        search = ""
        selection = emptyList()
        when {
            scanMode != null -> scanMode = null
            recycle -> recycle = false
            preview != null -> preview = null
            parts.isNotEmpty() -> parts = ArrayList(parts.dropLast(1))
            rootId != null -> { rootId = null; writable = false }
            else -> device = null
        }
    }
    BackHandler(enabled = device != null, onBack = ::back)
    Surface(Modifier.fillMaxSize(), color = TerminalBackground) {
        Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            val selected = device
            val path = selected?.let(::observatoryFilesPath)
            if (selected == null || path == null) {
                TerminalHeader("Files", "Select a registered device")
                FeatureContent({ api.get(OBSERVATORY_DEVICES) }) { report, refresh ->
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        item { TextButton(onClick = refresh) { Text("Refresh devices") } }
                        val entries = report.rows("devices").filter { it.text("id")?.let(::observatoryFilesPath) != null }
                        if (entries.isEmpty()) item { TerminalLine("No registered devices", "No device metadata returned.") }
                        items(entries) { entry ->
                            val id = entry.text("id") ?: return@items
                            TerminalLine(entry.text("name") ?: id, "Filesystem roots") { device = id }
                        }
                    }
                }
            } else if (rootId == null) key(selected) {
                TerminalHeader("Files / ${selected.uppercase()}", "Filesystem root permissions", back = ::back)
                FeatureContent({ api.get(path) }) { report, refresh ->
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        item { TextButton(onClick = refresh) { Text("Refresh roots") } }
                        item { Text(report.text("note") ?: "Root permissions unavailable.", color = TerminalWarning) }
                        items(report.rows("roots")) { root ->
                            val status = when {
                                root.text("status") == "restricted" -> "Restricted"
                                root.optBoolean("writable") -> "Managed read/write"
                                root.optBoolean("readable") -> "Readable"
                                else -> "Locked — not verified"
                            }
                            val id = root.text("id")
                            TerminalLine(root.text("path") ?: "Root", status,
                                if (root.optBoolean("readable") && id == "managed-storage") ({ rootId = id; writable = root.optBoolean("writable"); largeUpload = root.optBoolean("largeUpload") }) else null)
                        }
                    }
                }
            } else {
                val root = rootId ?: return@Column
                val file = preview
                val operation = if (recycle) observatoryRecyclePath(selected, root)
                else if (scanMode != null) observatoryFileOperationPath(selected, root, "scan", if (scanMode == "all") emptyList() else parts)
                else observatoryFileOperationPath(selected, root, if (file == null) "list" else "preview",
                    if (file == null) parts else parts + file)
                TerminalHeader(if (recycle) "Recycle bin" else if (file == null) "Managed storage" else file, (listOf("/") + parts).joinToString(" / ").replace("/ /", "/"), back = ::back)
                if (mutationBusy) LinearProgressIndicator(Modifier.fillMaxWidth())
                mutationStatus?.let { Text(it, color = TerminalWarning, style = MaterialTheme.typography.bodySmall) }
                if (file != null && !recycle) key(selected, root, parts.joinToString("/"), file) {
                    ObservatoryChunkDownload(api, selected, root, parts + file)
                }
                if (operation == null) TerminalLine("Restricted", "The requested path is not a managed path.")
                else key(operation, revision) {
                    FeatureContent({ api.get(operation) }) { report, refresh ->
                        if (scanMode != null) {
                            LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                item { TerminalLine(if (scanMode == "all") "Managed-root search" else "Folder size", terminalBytes(report.number("logicalBytes")) + if (report.optBoolean("truncated")) " (partial, visible files only)" else " (visible files)") }
                                item { OutlinedTextField(value = search, onValueChange = { search = it.take(128) }, label = { Text("Filter paths") }, singleLine = true) }
                                item { TextButton(onClick = refresh) { Text("Refresh scan") } }
                                items(report.rows("entries").filter { it.stringList("components").joinToString("/").contains(search, true) }) { entry ->
                                    val components = entry.stringList("components")
                                    TerminalLine(components.joinToString("/"), entry.text("kind") ?: "Entry") {
                                        if (components.isNotEmpty()) {
                                            if (entry.text("kind") == "directory") parts = ArrayList(components)
                                            else { parts = ArrayList(components.dropLast(1)); preview = components.last() }
                                            scanMode = null; search = ""; selection = emptyList()
                                        }
                                    }
                                }
                            }
                        } else if (recycle) {
                            LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                item { TextButton(onClick = refresh) { Text("Refresh recycle bin") } }
                                if (report.optBoolean("truncated")) item { Text("Recycle result limited.", color = TerminalWarning) }
                                val entries = report.rows("entries")
                                if (entries.isEmpty()) item { TerminalLine("Recycle bin empty", "No complete recoverable records returned.") }
                                items(entries) { entry ->
                                    val id = entry.text("trashId") ?: return@items
                                    TerminalLine(entry.stringList("parts").joinToString("/"), entry.text("kind") ?: "Recycled entry")
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        OutlinedButton(enabled = !mutationBusy, onClick = { form = FileForm("restore", trashId = id) }) { Text("Restore") }
                                        if (entry.text("kind") == "file") OutlinedButton(enabled = !mutationBusy, onClick = { form = FileForm("purge", trashId = id) }) { Text("Permanently delete") }
                                    }
                                }
                            }
                        } else if (file != null) {
                            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                                item { TextButton(onClick = refresh) { Text("Refresh preview") } }
                                item { Text(terminalBytes(report.number("sizeBytes")), color = TerminalMuted) }
                                if (writable && report.has("text") && report.text("sha256") != null) item {
                                    OutlinedButton(enabled = !mutationBusy, onClick = { form = FileForm("edit", parts + file, report.optString("text"), report.text("sha256")) }) { Text("Edit text") }
                                }
                                item {
                                    Surface(color = TerminalPanel, shape = MaterialTheme.shapes.small) {
                                        Text(report.text("text") ?: if (report.has("text")) "(Empty file)" else "Preview unavailable",
                                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                                            style = MaterialTheme.typography.bodyMedium.copy(fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace),
                                            color = Phosphor)
                                    }
                                }
                            }
                        } else {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                item { TextButton(onClick = { scanMode = "all"; search = ""; selection = emptyList() }) { Text("Search managed root") } }
                                item { TextButton(onClick = { scanMode = "folder"; search = ""; selection = emptyList() }) { Text("Folder size") } }
                            }
                            if (writable) {
                                if (largeUpload) key(parts.joinToString("/")) { ObservatoryLargeUpload(api, selected, root, parts) { revision++ } }
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    item { OutlinedButton(enabled = !mutationBusy, onClick = { form = FileForm("mkdir") }) { Text("New folder") } }
                                    item { OutlinedButton(enabled = !mutationBusy, onClick = { form = FileForm("create") }) { Text("New text file") } }
                                    item { OutlinedButton(enabled = !mutationBusy, onClick = { uploadPicker.launch(arrayOf("*/*")) }) { Text("Upload") } }
                                    item { OutlinedButton(enabled = !mutationBusy, onClick = { recycle = true; selection = emptyList() }) { Text("Recycle bin") } }
                                }
                                if (selection.isNotEmpty()) LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    item { TextButton(onClick = { selection = emptyList() }) { Text("Clear ${selection.size}") } }
                                    if (selection.size == 1) {
                                        val source = parts + selection[0]
                                        items(listOf("rename", "move", "compress")) { action ->
                                            OutlinedButton(enabled = !mutationBusy, onClick = { form = FileForm(action, source) }) { Text(action.replaceFirstChar { it.uppercase() }) }
                                        }
                                    }
                                    item { OutlinedButton(enabled = !mutationBusy, onClick = { form = FileForm("trash", batch = selection.map { parts + it }) }) { Text("Recycle ${selection.size}") } }
                                }
                            }
                            OutlinedTextField(value = search, onValueChange = { search = it.take(128) }, label = { Text("Find in folder") },
                                singleLine = true, modifier = Modifier.fillMaxWidth())
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                FilterChip(selected = !grid, onClick = { grid = false }, label = { Text("List") })
                                FilterChip(selected = grid, onClick = { grid = true }, label = { Text("Grid") })
                                TextButton(onClick = { sort = when (sort) { "Name" -> "Size"; "Size" -> "Modified"; else -> "Name" } }) { Text("Sort: $sort") }
                                TextButton(onClick = refresh) { Text("Refresh") }
                            }
                            if (report.optBoolean("truncated")) Text("Directory result limited; not all entries are shown.", color = TerminalWarning)
                            val entries = report.rows("entries").filter { it.text("name")?.contains(search, ignoreCase = true) == true }
                            val ordered = when (sort) {
                                "Size" -> entries.sortedByDescending { it.number("sizeBytes") ?: -1.0 }
                                "Modified" -> entries.sortedByDescending { it.number("modifiedMs") ?: -1.0 }
                                else -> entries.sortedBy { it.text("name")?.lowercase() }
                            }.sortedBy { it.text("kind") != "directory" }
                            fun action(entry: JSONObject): (() -> Unit)? {
                                val name = entry.text("name") ?: return null
                                return when (entry.text("kind")) {
                                    "directory" -> { { if (!mutationBusy) { parts = ArrayList(parts + name); search = ""; selection = emptyList() } } }
                                    "file" -> { { if (!mutationBusy) { preview = name; selection = emptyList() } } }
                                    else -> null
                                }
                            }
                            @Composable fun Entry(entry: JSONObject) {
                                val description = when (entry.text("kind")) {
                                    "directory" -> "Directory"
                                    "restricted" -> "Restricted"
                                    else -> terminalBytes(entry.number("sizeBytes"))
                                }
                                val name = entry.text("name")
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    if (writable && name != null && entry.text("kind") != "restricted") Checkbox(
                                        checked = name in selection, enabled = !mutationBusy, onCheckedChange = { checked ->
                                            selection = if (checked) (selection + name).distinct().take(100) else selection - name
                                        })
                                    Box(Modifier.weight(1f)) { TerminalLine(name ?: "Entry", description, action(entry)) }
                                }
                            }
                            if (ordered.isEmpty()) TerminalLine("No entries", if (search.isBlank()) "No visible entries returned." else "No matching entries in the result.")
                            else if (grid) LazyVerticalGrid(columns = GridCells.Adaptive(140.dp), modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                gridItems(ordered) { Entry(it) }
                            } else LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                items(ordered) { Entry(it) }
                            }
                        }
                    }
                }
            }
        }
    }
    form?.let { FileMutationForm(it, parts, { form = null }, ::submit) }
}
