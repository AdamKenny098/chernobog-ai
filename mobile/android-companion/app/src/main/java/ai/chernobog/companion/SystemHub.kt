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
