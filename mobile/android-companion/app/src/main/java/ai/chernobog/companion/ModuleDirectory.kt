package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

private val directory = mapOf(
    "Personal" to listOf("Character" to Destination.Character, "Quest Log" to Destination.Quests,
        "Inner Circle" to Destination.InnerCircle, "Reminders" to Destination.Reminders),
    "Knowledge" to listOf("Vault" to Destination.Vault, "Cookbook" to Destination.Cookbook),
    "Operations" to listOf("Workshop" to Destination.Workshop, "Trade Hall" to Destination.TradeHall,
        "Village" to Destination.Village),
    "Infrastructure" to listOf("Host Diagnostics" to Destination.Diagnostics, "System" to Destination.System,
        "Cyberdeck" to Destination.Cyberdeck),
)

@Composable
internal fun ModuleDirectory(navigate: (Destination) -> Unit) {
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item { RenaissanceHeading("Modules") }
        directory.forEach { (category, destinations) ->
            item(category) {
                Text(category, style = MaterialTheme.typography.titleLarge)
                destinations.forEach { (label, destination) ->
                    RenaissanceRow(label, onOpen = { navigate(destination) })
                }
            }
        }
    }
}
