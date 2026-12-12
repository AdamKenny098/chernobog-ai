package ai.chernobog.companion

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.work.WorkInfo
import androidx.work.WorkManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

@Composable
internal fun ReminderControlPanel(back: () -> Unit) {
    val context = LocalContext.current
    val credentials = remember { SecureCredentialStore(context.applicationContext) }
    var enrolled by remember { mutableStateOf(false) }
    var allowed by remember { mutableStateOf(false) }
    var schedule by remember { mutableStateOf("Not checked") }
    var immediate by remember { mutableStateOf("Not checked") }
    var message by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    suspend fun refresh(enqueue: Boolean = false) {
        busy = true
        message = null
        try {
            enrolled = !credentials.savedDeviceId().isNullOrBlank() &&
                credentials.savedEndpoint().isNotBlank() && !credentials.savedToken().isNullOrBlank()
            allowed = ReminderNotificationPresenter.canPresent(context)
            if (enqueue) {
                if (!enrolled) message = "Pair this phone first."
                else if (!allowed) message = "Android notifications or Do Not Disturb currently block delivery."
                else {
                    ReminderDeliveryScheduler.ensurePeriodic(context)
                    ReminderDeliveryScheduler.enqueueNow(context)
                    message = "Reminder check requested. Android controls when it runs; delivery is not guaranteed."
                }
            }
            val states = withContext(Dispatchers.IO) {
                val manager = WorkManager.getInstance(context.applicationContext)
                fun state(name: String): String {
                    val items = manager.getWorkInfosForUniqueWork(name).get(5, TimeUnit.SECONDS)
                    return items.firstOrNull { !it.state.isFinished }?.state?.name
                        ?: if (items.isEmpty()) "NOT SCHEDULED" else "NO ACTIVE WORK"
                }
                state("chernobog-reminder-delivery-periodic-v1") to state("chernobog-reminder-delivery-once-v1")
            }
            schedule = states.first
            immediate = states.second
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { schedule = "UNKNOWN"; immediate = "UNKNOWN"; message = "Unable to inspect reminder configuration." }
        finally { busy = false }
    }
    LaunchedEffect(Unit) { refresh() }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TextButton(onClick = back) { Text("Back to command centre") }
        Text("Reminders", style = MaterialTheme.typography.headlineMedium)
        Text("Server-authorised reminders", color = ChernobogAmberBright)
        Text("Device pairing: " + if (enrolled) "Configured" else "Not configured")
        Text("Local notification gate: " + if (allowed) "Open" else "Blocked / not checked")
        Text("Periodic work: " + schedule)
        Text("Immediate work: " + immediate)
        Text("Existing reminders are pulled by WorkManager approximately every 15 minutes or later. Do Not Disturb, Android permission and server approval remain mandatory. No background microphone or new message generation is enabled.", color = ChernobogMuted)
        Button(enabled = !busy && enrolled && allowed, onClick = { scope.launch { refresh(true) } },
            modifier = Modifier.fillMaxWidth()) { Text("Request reminder check") }
        OutlinedButton(enabled = !busy, onClick = { scope.launch { refresh() } },
            modifier = Modifier.fillMaxWidth()) { Text("Refresh diagnostics") }
        OutlinedButton(onClick = {
            try { context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)) }
            catch (_: Exception) { message = "Open Android notification settings manually." }
        }, modifier = Modifier.fillMaxWidth()) { Text("Android notification settings") }
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        message?.let { Text(it, color = ChernobogMuted) }
    }
}
