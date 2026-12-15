package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Currency
import java.util.Locale

@Composable
internal fun DataScreen(
    title: String,
    path: String,
    subtitle: String? = null,
    draw: LazyListScope.(JSONObject, () -> Unit) -> Unit,
) {
    val api = rememberFeatureRequests()
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp)) {
            RenaissanceHeading(title, subtitle)
        }
        FeatureContent({ api.get(path) }) { snapshot, refresh ->
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item {
                    TextButton(onClick = refresh, modifier = Modifier.heightIn(min = 48.dp)) { Text("Refresh") }
                }
                draw(snapshot, refresh)
            }
        }
    }
}

private data class ProjectView(
    val id: String, val name: String, val version: String?, val objective: String?,
    val vault: String?, val vaultProjectId: String?, val lifecycle: String?, val nextAction: String?, val tasks: List<Pair<String, String?>>,
)

private fun projects(snapshot: JSONObject) = snapshot.rows("projects").mapNotNull { item ->
    val id = item.text("id") ?: return@mapNotNull null
    ProjectView(
        id, item.text("name") ?: item.text("title") ?: id, item.text("version"), item.text("objective"),
        item.optJSONObject("vaultLink").text("state"), item.optJSONObject("vaultLink").text("projectId"), item.text("lifecycle"), item.text("nextAction"),
        item.rows("cards").mapNotNull { card ->
            card.text("title")?.let { it to (card.text("details") ?: card.text("lane")) }
        },
    )
}

@Composable
internal fun RenaissanceWorkshop(openVault: (String?) -> Unit) {
    val api = rememberFeatureRequests()
    var edit by remember { mutableStateOf<WorkshopEdit?>(null) }
    var projectId by rememberSaveable { mutableStateOf<String?>(null) }
    var lifecycle by rememberSaveable { mutableStateOf<String?>(null) }
    BackHandler(enabled = projectId != null) { projectId = null }
    edit?.let { active ->
        WorkshopEditor(active, api, onDismiss = { edit = null }, onSaved = { id ->
            edit = null
            projectId = id
            active.refresh()
        })
    }
    DataScreen("Workshop", "tracker", "Project Tracker") { snapshot, refresh ->
        val projects = projects(snapshot)
        val project = projects.firstOrNull { it.id == projectId }
        if (project == null) {
            item { OutlinedButton(onClick = { edit = WorkshopEdit(snapshot, null, refresh) }) { Text("New project") } }
            val states = projects.mapNotNull { it.lifecycle }.distinct().sorted()
            if (states.isNotEmpty()) item {
                Column {
                    FilterChip(lifecycle == null, { lifecycle = null }, label = { Text("All projects") })
                    states.forEach { state ->
                        FilterChip(lifecycle == state, { lifecycle = state }, label = { Text(state) })
                    }
                }
            }
            val visible = projects.filter { lifecycle == null || it.lifecycle == lifecycle }
            if (visible.isEmpty()) item { RenaissanceFeedback("No projects", "This view has no reported project entries.") }
            items(visible, key = { it.id }) {
                val summary = listOfNotNull(it.lifecycle, it.objective).joinToString(" · ")
                RenaissanceRow(it.name, summary, it.version, onOpen = { projectId = it.id })
            }
        } else {
            item {
                RenaissanceHeading(project.name, project.version)
                project.objective?.let { Text(it) }
                project.nextAction?.let { RenaissanceRow("Next action", it) }
                project.vault?.let { Text("Vault link · $it", color = ChernobogMuted) }
                TextButton(onClick = { edit = WorkshopEdit(snapshot, project.id, refresh) }) { Text("Edit project") }
                TextButton(onClick = { openVault(project.vaultProjectId) }) {
                    Text(if (project.vaultProjectId == null) "Open Vault" else "Open linked collection")
                }
                TextButton(onClick = { projectId = null }) { Text("All projects") }
            }
            if (project.tasks.isNotEmpty()) item { Text("Work cards", style = MaterialTheme.typography.titleLarge) }
            items(project.tasks) { RenaissanceRow(it.first, it.second) }
        }
    }
}

private data class TraderView(val id: String, val name: String, val strategy: String?, val state: String?)

private fun euros(amount: Double?): String = amount?.let {
    NumberFormat.getCurrencyInstance(Locale.getDefault()).apply { currency = Currency.getInstance("EUR") }.format(it)
} ?: "Unavailable"

@Composable
internal fun RenaissanceTradeHall() {
    val api = rememberFeatureRequests()
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    var control by remember { mutableStateOf<Pair<Boolean, () -> Unit>?>(null) }
    val scope = rememberCoroutineScope()
    var controlBusy by remember { mutableStateOf(false) }
    var controlError by remember { mutableStateOf<String?>(null) }
    control?.let { (paused, refresh) ->
        val label = if (paused) "Pause paper trading" else "Resume paper trading"
        AlertDialog(
            onDismissRequest = { if (!controlBusy) control = null },
            title = { Text(label + "?") },
            text = { Text(controlError ?: "This changes the Trade Hall control for all paper traders.") },
            confirmButton = {
                Button(enabled = !controlBusy, onClick = {
                    controlBusy = true
                    controlError = null
                    scope.launch {
                        try {
                            val result = api.post("trade-details", JSONObject().put("action", "control")
                                .put("confirm", true).put("paused", paused))
                            check(result.optBoolean("paperOnly") && result.has("paused") && result.optBoolean("paused") == paused) {
                                "Trade Hall did not confirm the requested state."
                            }
                            control = null
                            refresh()
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (failure: Exception) {
                            controlError = featureMessage(failure)
                        } finally { controlBusy = false }
                    }
                }) { Text(label) }
            },
            dismissButton = { TextButton(enabled = !controlBusy, onClick = { control = null }) { Text("Cancel") } },
        )
    }
    BackHandler(enabled = selected != null) { selected = null }
    DataScreen("Trade Hall", "trade", "Paper trading · virtual capital") { snapshot, refresh ->
        val traders = snapshot.rows("traders").mapNotNull { row ->
            row.text("id")?.let { TraderView(it, row.text("name") ?: it, row.text("strategy"), row.text("state")) }
        }
        val trader = traders.firstOrNull { it.id == selected }
        if (trader != null) {
            item {
                RenaissanceHeading(trader.name, trader.strategy)
                RenaissanceRow("Trader state", trader.state ?: "Unknown")
                FeatureContent({ api.get("trade-details") }) { report, _ ->
                    val detail = report.rows("traders").firstOrNull { it.text("id") == trader.id }
                    if (!report.optBoolean("paperOnly") || detail == null) {
                        RenaissanceFeedback("Details unavailable", "The valid paper-trading report did not include this trader.")
                    } else {
                        RenaissanceRow("Net asset value", euros(detail.number("nav_eur")))
                        RenaissanceRow("Available cash", euros(detail.number("cash_eur")))
                        RenaissanceRow("Reported profit and loss", euros(detail.number("pnl_eur")))
                        RenaissanceRow("Realised profit and loss", euros(detail.number("realized_eur")))
                        detail.number("fills")?.let { RenaissanceRow("Reported fills", it.toInt().toString()) }
                    }
                }
                Text("Paper performance", style = MaterialTheme.typography.titleMedium)
                FeatureContent({ api.post("trade-details", JSONObject().put("action", "performance").put("traderId", trader.id)) }) { report, _ ->
                    if (report.optBoolean("paperOnly")) {
                        report.number("returnPercent")?.let { RenaissanceRow("Reported return", percentages(it)) }
                        PaperObservations(report)
                    }
                }
                Text("Recent paper ledger", style = MaterialTheme.typography.titleMedium)
                FeatureContent({ api.post("trade-details", JSONObject().put("action", "history").put("traderId", trader.id)) }) { report, _ ->
                    val rows = if (report.optBoolean("paperOnly")) report.rows("entries") else emptyList()
                    if (rows.isEmpty()) Text("No ledger entries returned.", color = ChernobogMuted)
                    rows.forEach { row ->
                        val time = row.number("timestamp")?.toLong()?.let { seconds ->
                            runCatching { Instant.ofEpochSecond(seconds).toString() }.getOrNull()
                        }
                        RenaissanceRow(row.text("kind") ?: "Ledger entry", time, row.text("symbol"))
                    }
                }
                TextButton(onClick = { selected = null }) { Text("All traders") }
            }
        } else {
            item {
                Text(euros(snapshot.number("nav")), style = MaterialTheme.typography.displaySmall)
                Text("Trader net asset value", color = ChernobogMuted)
                RenaissanceRow("Recruitment reserve", euros(snapshot.number("reserve")))
                val observation = snapshot.number("observed")
                val now = System.currentTimeMillis() / 1000.0
                val state = when {
                    observation == null -> "Unknown"
                    !freshTradeObservation(observation, now) -> "Stale"
                    snapshot.optBoolean("paused") -> "Paused"
                    snapshot.optBoolean("ready") -> "Active"
                    else -> "Unavailable"
                }
                val time = snapshot.number("observed")?.toLong()?.let { seconds ->
                    runCatching { DateTimeFormatter.ofPattern("d MMM HH:mm").withZone(ZoneId.systemDefault()).format(Instant.ofEpochSecond(seconds)) }.getOrNull()
                }
                RenaissanceRow("Trading state", time?.let { "Observed $it" }, state)
                if (state == "Paused" || state == "Active") {
                    OutlinedButton(onClick = { controlError = null; control = (state == "Active") to refresh }) {
                        Text(if (state == "Active") "Pause paper trading" else "Resume paper trading")
                    }
                }
                snapshot.number("population")?.let { Text("${it.toInt()} traders", style = MaterialTheme.typography.titleMedium) }
            }
            items(traders, key = { it.id }) { row ->
                RenaissanceRow(row.name, row.strategy, row.state, onOpen = { selected = row.id })
            }
        }
    }
}

private fun percentages(value: Double): String = String.format(Locale.getDefault(), "%+.2f%%", value)

@Composable
private fun PaperObservations(report: JSONObject) {
    val points = report.rows("observations").mapNotNull { item ->
        val timestamp = item.number("timestamp")?.toLong() ?: return@mapNotNull null
        val percent = item.number("returnPercent") ?: return@mapNotNull null
        timestamp to percent
    }.distinctBy { it.first }.sortedBy { it.first }
    if (points.size < 2) {
        Text("Insufficient aligned observations for a return chart.", color = ChernobogMuted)
        return
    }
    val start = points.first().first
    val duration = (points.last().first - start).toDouble()
    val low = minOf(0.0, points.minOf { it.second })
    val high = maxOf(0.0, points.maxOf { it.second })
    val range = (high - low).coerceAtLeast(0.01)
    Canvas(Modifier.fillMaxWidth().padding(8.dp).height(96.dp)) {
        fun heightAt(value: Double) = size.height * (1 - ((value - low) / range).toFloat())
        val zero = heightAt(0.0)
        drawLine(ChernobogBorder, Offset(0f, zero), Offset(size.width, zero))
        for ((time, value) in points) {
            val x = ((time - start) / duration).toFloat() * size.width
            drawCircle(ChernobogAmberBright, 2.dp.toPx(), Offset(x, heightAt(value)))
        }
    }
    Text("${points.size} observed returns · ${percentages(points.first().second)} to ${percentages(points.last().second)}",
        color = ChernobogMuted, style = MaterialTheme.typography.bodySmall)
}

private data class VillageAgent(val name: String, val role: String?, val district: String?, val state: String?)

@Composable
internal fun RenaissanceVillage() {
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    BackHandler(enabled = selected != null) { selected = null }
    DataScreen("Village", "village", "Districts and agents") { snapshot, _ ->
        val native = snapshot.optJSONObject("registry").rows("agents").mapNotNull { row ->
            val manifest = row.optJSONObject("manifest") ?: return@mapNotNull null
            manifest.text("name")?.let {
                VillageAgent(it, manifest.text("role"), manifest.optJSONObject("building").text("type"),
                    row.optJSONObject("state").text("status") ?: row.text("status"))
            }
        }
        val external = snapshot.optJSONObject("externalRegistry").rows("agents").mapNotNull { row ->
            row.text("name")?.let { VillageAgent(it, row.text("role"), row.text("building"), row.text("lifecycle")) }
        }
        val agents = native + external
        val agent = agents.firstOrNull { it.name == selected }
        if (agent != null) item {
            RenaissanceHeading(agent.name, agent.role)
            RenaissanceRow("District", agent.district ?: "Assignment unavailable")
            RenaissanceRow("Agent state", agent.state ?: "Unknown")
            TextButton(onClick = { selected = null }) { Text("District overview") }
        }
        else {
            item {
                Surface(color = ChernobogCharcoal, shape = MaterialTheme.shapes.medium) {
                    Image(
                        painter = painterResource(R.drawable.village_temple),
                        contentDescription = "Chernobog Village Temple artwork",
                        modifier = Modifier.fillMaxWidth().height(150.dp).padding(10.dp),
                        contentScale = ContentScale.Fit,
                    )
                }
            }
            if (agents.isEmpty()) item { RenaissanceFeedback("No agents listed", "Refresh to check the registry again.") }
            agents.groupBy { it.district ?: "District unavailable" }.forEach { (district, members) ->
                item { Text(district.replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.titleLarge, color = ChernobogAmberBright) }
                items(members) { RenaissanceRow(it.name, it.role, it.state, onOpen = { selected = it.name }) }
            }
        }
    }
}
