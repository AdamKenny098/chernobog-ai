package ai.chernobog.companion

import androidx.compose.material3.*
import androidx.compose.runtime.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

@Composable
internal fun LiveJournalEvents(api: FeatureRequests, servicePath: String) {
    var enabled by remember { mutableStateOf(false) }
    var events by remember { mutableStateOf(emptyList<org.json.JSONObject>()) }
    var status by remember { mutableStateOf("") }
    LaunchedEffect(enabled, servicePath) {
        while (enabled) {
            try {
                val result = api.get("$servicePath/journal")
                status = result.text("status") ?: "Unavailable"
                events = result.rows("entries").takeLast(10).asReversed()
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { status = "Live metadata unavailable"; events = emptyList() }
            delay(10000)
        }
    }
    TextButton(onClick = { enabled = !enabled; if (!enabled) { events = emptyList(); status = "" } }) {
        Text(if (enabled) "Pause live event feed" else "Watch live event metadata")
    }
    if (enabled) {
        Text(status.ifBlank { "Requesting events..." }, style = MaterialTheme.typography.bodySmall)
        for (event in events) Text((event.text("observedAt") ?: "?") + " / severity " +
            (event.number("priority")?.toInt()?.toString() ?: "?"), style = MaterialTheme.typography.bodySmall)
    }
}
