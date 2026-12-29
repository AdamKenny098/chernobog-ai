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

@Composable
internal fun ObservatoryScreen(openFiles: () -> Unit) = ObservatoryTheme {
    val api = rememberFeatureRequests()
    var device by rememberSaveable { mutableStateOf<String?>(null) }
    var service by rememberSaveable { mutableStateOf<String?>(null) }
    var section by rememberSaveable { mutableStateOf(ObservatorySection.Overview) }
    fun back() {
        if (service != null) service = null else { device = null; section = ObservatorySection.Overview }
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
                                    TerminalLine("${entry.text("previous") ?: "Unknown"}  ${entry.text("state") ?: "Unknown"}", entry.text("observedAt") ?: "Time unavailable")
                                }
                            }
                            item { TerminalLine("Administration locked", "Service changes, logs and configuration inspection are not enabled.") }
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
                                        TerminalLine(entry.text("name") ?: "Container", "${entry.text("state") ?: "Status unavailable"} � $cpu � ${terminalBytes(entry.number("memoryBytes"))}")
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
                                        TerminalLine(entry.text("name") ?: "Device", "${entry.text("type") ?: "Unknown type"} � ${terminalBytes(entry.number("sizeBytes"))} � $used\n${entry.values("mounts")} � ${terminalBytes(entry.number("availableBytes"))} free")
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
                                if (backups.text("status") != "receipt_reported") item { TerminalLine("Backup evidence unavailable", "No trusted backup receipt was reported.") }
                                else {
                                    val entries = backups.rows("entries")
                                    if (entries.isEmpty()) item { TerminalLine("No jobs", "No backup jobs were reported.") }
                                    items(entries) { entry ->
                                        val recovery = if (entry.optBoolean("recoveryVerified")) "Isolated recovery evidence reported" else "Recovery not verified"
                                        TerminalLine(entry.text("id") ?: "Backup job", "${entry.text("outcome") ?: "Unknown"} � $recovery\nLast run: ${entry.text("lastRun") ?: "Unknown"}\nNext run: ${entry.text("nextRun") ?: "Unknown"}\nCoverage: ${entry.values("coverage")}")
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
    var pendingBytes by remember { mutableStateOf<ByteArray?>(null) }
    var downloadBusy by remember { mutableStateOf(false) }
    var downloadStatus by remember { mutableStateOf<String?>(null) }
    var downloadJob by remember { mutableStateOf<Job?>(null) }
    val saveFile = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        val bytes = pendingBytes
        pendingBytes = null
        if (uri == null || bytes == null) {
            downloadBusy = false
            downloadStatus = "Download cancelled."
        } else scope.launch {
            try {
                withContext(Dispatchers.IO) {
                    context.contentResolver.openOutputStream(uri, "w")?.use { it.write(bytes) } ?: error("No output stream")
                }
                downloadStatus = "File saved."
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                downloadStatus = "Saving failed. Check the selected file location."
            } finally { downloadBusy = false }
        }
    }
    var device by rememberSaveable { mutableStateOf<String?>(null) }
    var rootId by rememberSaveable { mutableStateOf<String?>(null) }
    var parts by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var preview by rememberSaveable { mutableStateOf<String?>(null) }
    var search by rememberSaveable { mutableStateOf("") }
    var grid by rememberSaveable { mutableStateOf(false) }
    var sort by rememberSaveable { mutableStateOf("Name") }
    fun back() {
        downloadJob?.cancel()
        search = ""
        when {
            preview != null -> preview = null
            parts.isNotEmpty() -> parts = ArrayList(parts.dropLast(1))
            rootId != null -> rootId = null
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
                                root.optBoolean("readable") -> "Readable"
                                else -> "Locked - not verified"
                            }
                            val id = root.text("id")
                            TerminalLine(root.text("path") ?: "Root", status,
                                if (root.optBoolean("readable") && id == "managed-storage") ({ rootId = id }) else null)
                        }
                    }
                }
            } else {
                val root = rootId ?: return@Column
                val file = preview
                val operation = observatoryFileOperationPath(selected, root, if (file == null) "list" else "preview",
                    if (file == null) parts else parts + file)
                TerminalHeader(if (file == null) "Managed storage" else file, (listOf("/") + parts).joinToString(" / ").replace("/ /", "/"), back = ::back)
                if (file != null) {
                    val downloadPath = observatoryFileOperationPath(selected, root, "download", parts + file)
                    OutlinedButton(enabled = downloadPath != null && !downloadBusy, onClick = {
                        if (downloadPath == null) return@OutlinedButton
                        downloadBusy = true
                        downloadStatus = "Requesting file."
                        downloadJob = scope.launch {
                            try {
                                val result = api.get(downloadPath)
                                val encoded = result.optString("base64", "")
                                require(result.has("base64") && result.text("name") == file && encoded.length <= 349528)
                                val bytes = java.util.Base64.getDecoder().decode(encoded)
                                require(bytes.size <= 262144 && result.number("sizeBytes") == bytes.size.toDouble())
                                pendingBytes = bytes
                                downloadStatus = "Choose where to save."
                                saveFile.launch(file)
                            } catch (cancelled: CancellationException) {
                                pendingBytes = null
                                downloadBusy = false
                                downloadStatus = "Download cancelled."
                                throw cancelled
                            } catch (_: Exception) {
                                pendingBytes = null
                                downloadBusy = false
                                downloadStatus = "Download unavailable. Small-file limit: 256 KiB."
                            }
                        }
                    }) { Text(if (downloadBusy) "Downloading." else "Download (up to 256 KiB)") }
                    if (downloadBusy && downloadJob?.isActive == true) TextButton(onClick = { downloadJob?.cancel() }) { Text("Cancel download") }
                    downloadStatus?.let { Text(it, color = TerminalMuted, style = MaterialTheme.typography.bodySmall) }
                }
                if (operation == null) TerminalLine("Restricted", "The requested path is not a managed path.")
                else key(operation) {
                    FeatureContent({ api.get(operation) }) { report, refresh ->
                        if (file != null) {
                            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                                item { TextButton(onClick = refresh) { Text("Refresh preview") } }
                                item { Text(terminalBytes(report.number("sizeBytes")), color = TerminalMuted) }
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
                                    "directory" -> { { parts = ArrayList(parts + name); search = "" } }
                                    "file" -> { { preview = name } }
                                    else -> null
                                }
                            }
                            @Composable fun Entry(entry: JSONObject) {
                                val description = when (entry.text("kind")) {
                                    "directory" -> "Directory"
                                    "restricted" -> "Restricted"
                                    else -> terminalBytes(entry.number("sizeBytes"))
                                }
                                TerminalLine(entry.text("name") ?: "Entry", description, action(entry))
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
}

