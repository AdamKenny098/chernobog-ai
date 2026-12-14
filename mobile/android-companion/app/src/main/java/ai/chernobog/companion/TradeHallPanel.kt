package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.text.NumberFormat
import java.util.Currency
import java.util.Locale

internal data class PaperTrader(val name: String, val state: String, val strategy: String)
internal data class TradeSnapshot(val ready: Boolean, val paused: Boolean, val observed: Double,
    val population: Int, val cap: Int, val nav: Double?, val reserve: Double?, val traders: List<PaperTrader>) {
    fun fresh(now: Double): Boolean = freshTradeObservation(observed, now)
}
internal fun freshTradeObservation(observed: Double, now: Double): Boolean =
    observed.isFinite() && now - observed <= 180 && observed - now <= 30

internal fun parseTradeSnapshot(value: JSONObject, now: Double): TradeSnapshot {
    val traders = value.getJSONArray("traders")
    require(traders.length() <= 100) { "Too many traders" }
    fun amount(key: String): Double? {
        require(value.has(key)) { "Missing balance" }
        return if (value.isNull(key)) null else value.getDouble(key).also { require(it.isFinite()) }
    }
    val snapshot = TradeSnapshot(value.getBoolean("ready"), value.getBoolean("paused"),
        value.getDouble("observed"), value.getInt("population"), value.getInt("population_cap"),
        amount("nav"), amount("reserve"), (0 until traders.length()).map {
            val trader = traders.getJSONObject(it)
            PaperTrader(trader.getString("name"), trader.getString("state"), trader.getString("strategy"))
        })
    require(snapshot.population >= 0 && snapshot.cap >= snapshot.population) { "Invalid population" }
    require(snapshot.fresh(now)) { "Trade Hall snapshot is stale or has an invalid timestamp." }
    return snapshot
}
private fun euro(value: Double?): String = value?.let {
    NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IE")).apply { currency = Currency.getInstance("EUR") }.format(it)
} ?: "Unavailable"

@Composable
internal fun TradeHallPanel(back: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TextButton(onClick = back) { Text("Back to command centre") }
        Text("Trade Hall", style = MaterialTheme.typography.headlineMedium)
        Text("PAPER TRADING / READ ONLY", color = ChernobogAmberBright, style = MaterialTheme.typography.labelLarge)
        Text("Virtual capital only. No brokerage connection or trade execution from this screen.", color = ChernobogMuted)
        VillageAddress { origin -> TradeHallContent(origin) }
    }
}

@Composable
private fun TradeHallContent(origin: String) {
    var snapshot by remember { mutableStateOf<TradeSnapshot?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var now by remember { mutableStateOf(System.currentTimeMillis() / 1000.0) }
    val scope = rememberCoroutineScope()
    suspend fun refresh() {
        busy = true
        snapshot = null
        error = null
        try {
            snapshot = withContext(Dispatchers.IO) {
                val value = VillageReadClient.get(origin, "/api/trade-hall")
                parseTradeSnapshot(value, System.currentTimeMillis() / 1000.0)
            }
            now = System.currentTimeMillis() / 1000.0
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = e.message ?: "Trade Hall unavailable" }
        finally { busy = false }
    }
    LaunchedEffect(origin) { refresh() }
    LaunchedEffect(Unit) { while (true) { delay(1000); now = System.currentTimeMillis() / 1000.0 } }
    Button(onClick = { scope.launch { refresh() } }, enabled = !busy) { Text("Refresh snapshot") }
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    error?.let { Text(it, color = ChernobogDanger) }
    snapshot?.let { data ->
        if (!data.fresh(now)) Text("Snapshot expired. Refresh for current values.", color = ChernobogDanger)
        else {
            val stamp = Instant.ofEpochSecond(data.observed.toLong()).atZone(ZoneId.systemDefault())
                .format(DateTimeFormatter.ofPattern("dd MMM HH:mm:ss z"))
            Text("Observed " + stamp, color = ChernobogMuted)
            Text(if (!data.ready) "Service degraded" else if (data.paused) "Trading paused" else "Service ready")
            Text("Population " + data.population + " / " + data.cap)
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Virtual trader net asset value", color = ChernobogMuted)
                    Text(euro(data.nav), style = MaterialTheme.typography.headlineMedium)
                    Text("Recruitment reserve (separate): " + euro(data.reserve))
                }
            }
            data.traders.forEach { trader ->
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp)) {
                        Text(trader.name, style = MaterialTheme.typography.titleMedium)
                        Text(trader.strategy + " / " + trader.state, color = ChernobogMuted)
                    }
                }
            }
        }
    }
}
