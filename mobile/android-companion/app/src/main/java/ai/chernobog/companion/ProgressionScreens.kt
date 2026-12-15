package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

private val attributes = listOf("strength", "perception", "endurance", "charisma", "intelligence", "agility", "luck")

private data class QuestEntry(val id: String, val title: String, val objective: String?, val xp: Int?, val completed: Boolean)
private fun JSONObject.quests() = rows("quests").mapNotNull { entry ->
    entry.text("id")?.let {
        QuestEntry(it, entry.text("title") ?: entry.text("name") ?: it,
            entry.text("description"), entry.number("xp")?.toInt(), entry.optBoolean("completed"))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CharacterScreen(openBrowser: () -> Unit) {
    var section by rememberSaveable { mutableStateOf("Attributes") }
    ProgressionFrame("Character", "Character data shared with Village") { profile, busy, submit ->
        val title = profile.text("className") ?: "Class unselected"
        val level = profile.number("level")?.toInt()
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            RenaissanceGlyph(RenaissanceIcon.System, Modifier.size(48.dp))
            Column(Modifier.weight(1f)) {
                Text(level?.let { "Level $it" } ?: "Level unavailable", style = MaterialTheme.typography.displaySmall)
                Text(title, style = MaterialTheme.typography.titleLarge)
            }
        }
        profile.number("totalXp")?.let { Text("${it.toInt()} total XP") }
        val earned = profile.number("levelXp")
        val next = profile.number("nextLevelXp")
        if (earned != null && next != null && next > 0) RenaissanceProgress("${earned.toInt()} / ${next.toInt()} XP", (earned / next).toFloat())
        profile.number("availableSkillPoints")?.let { Text("${it.toInt()} available skill points") }
        val tabs = listOf("Attributes", "Skills", "Vitality", "Achievements", "Chronicle")
        SecondaryScrollableTabRow(selectedTabIndex = tabs.indexOf(section).coerceAtLeast(0), edgePadding = 0.dp) {
            for (name in tabs) Tab(section == name, { section = name }, text = { Text(name) })
        }
        when (section) {
            "Skills" -> ClassControls(profile, busy, submit)
            "Vitality" -> VitalityControls(profile, busy, submit)
            "Achievements" -> {
                val achievements = profile.rows("achievements")
                if (achievements.isEmpty()) RenaissanceFeedback("Achievements unavailable", "Check the Village character page for the full record.")
                achievements.forEach {
                    RenaissanceRow(it.text("name") ?: "Achievement", it.text("description"),
                        if (it.optBoolean("earned")) "Earned" else "Locked")
                }
            }
            "Chronicle" -> {
                val chronicle = profile.optJSONObject("chronicle")
                val events = chronicle.rows("events")
                if (events.isEmpty()) RenaissanceFeedback("No Chronicle entries", "Village has not returned any recent entries.")
                events.forEach { entry ->
                    val quest = profile.quests().firstOrNull { it.id == entry.text("id") }
                    val provenance = listOfNotNull(entry.text("recorded_at"), entry.text("detail"),
                        entry.text("memory_id")?.let { "Vault record " + it }).joinToString(" · ")
                    RenaissanceRow(entry.text("title") ?: quest?.title ?: "Recorded quest", provenance,
                        entry.number("xp")?.let { "${it.toInt()} XP" })
                }
                if (chronicle?.optBoolean("hasOlder") == true) Text("Older entries are available in Village.", color = ChernobogMuted)
                profile.text("characterId")?.let { RenaissanceRow("Village owner character ID", it) }
            }
            else -> {
                var calibrating by rememberSaveable { mutableStateOf(false) }
                if (calibrating) {
                    CalibrationControls(profile, busy) { action -> submit(action) }
                    TextButton(onClick = { calibrating = false }) { Text("Close calibration") }
                } else {
                    val scores = profile.optJSONObject("attributes")
                    attributes.forEach { key ->
                        val score = scores.number(key)
                        val label = key.replaceFirstChar { it.uppercase() }
                        RenaissanceProgress(score?.let { "$label · ${it.toInt()}/10" } ?: "$label · Uncalibrated", score?.toFloat()?.div(10))
                    }
                    OutlinedButton(onClick = { calibrating = true }, enabled = !busy) { Text("Calibrate attributes") }
                }
            }
        }
        TextButton(onClick = openBrowser) { Text("Open Village character and achievements") }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun QuestScreen() {
    var filter by rememberSaveable { mutableStateOf("Active") }
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    BackHandler(enabled = selected != null) { selected = null }
    ProgressionFrame("Quest Log", "Objectives and recurring commitments") { profile, busy, submit ->
        val quests = profile.quests()
        val quest = quests.firstOrNull { it.id == selected }
        if (quest == null) {
            val hasRecurring = quests.any { it.id.startsWith("daily:") || it.id.startsWith("weekly:") }
            val filters = if (hasRecurring) listOf("Active", "Recurring", "Completed") else listOf("Active", "Completed")
            SecondaryScrollableTabRow(selectedTabIndex = filters.indexOf(filter).coerceAtLeast(0), edgePadding = 0.dp) {
                for (choice in filters) Tab(filter == choice, { filter = choice }, text = { Text(choice) })
            }
            val visible = quests.filter {
                when (filter) {
                    "Completed" -> it.completed
                    "Recurring" -> it.id.startsWith("daily:") || it.id.startsWith("weekly:")
                    else -> !it.completed
                }
            }
            if (visible.isEmpty()) RenaissanceFeedback("No quests here", "This view has no reported objectives.")
            visible.forEach {
                RenaissanceRow(it.title, it.objective, if (it.completed) "Completed" else it.xp?.let { xp -> "+$xp XP" }, onOpen = { selected = it.id })
            }
        } else {
            TextButton(onClick = { selected = null }) { Text("Back to quests") }
            Text(quest.title, style = MaterialTheme.typography.titleLarge)
            quest.objective?.let { Text(it) }
            quest.xp?.let { Text("Reward · $it XP") }
            if (quest.completed) Text("Completed", color = ChernobogSuccess)
            else Button(
                onClick = { submit(JSONObject().put("action", "completeQuest").put("id", quest.id)) },
                enabled = !busy, modifier = Modifier.heightIn(min = 48.dp),
            ) { Text("Complete quest") }
        }
    }
}

@Composable
private fun ProgressionFrame(
    title: String,
    subtitle: String,
    content: @Composable (JSONObject, Boolean, (JSONObject) -> Unit) -> Unit,
) {
    val gateway = rememberFeatureRequests()
    val scope = rememberCoroutineScope()
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        RenaissanceHeading(title, subtitle)
        FeatureContent({ gateway.get("progression") }) { initial, reload ->
            var current by remember(initial) { mutableStateOf(initial) }
            var busy by remember { mutableStateOf(false) }
            var feedback by remember { mutableStateOf<String?>(null) }
            TextButton(onClick = reload, enabled = !busy) { Text("Refresh") }
            feedback?.let { Text(it, color = ChernobogMuted) }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            content(current, busy) { body ->
                if (!busy) {
                    busy = true
                    feedback = null
                    scope.launch {
                        try {
                            current = gateway.post("progression", body)
                            feedback = "Saved on Village."
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (failure: Exception) {
                            feedback = featureMessage(failure)
                        } finally { busy = false }
                    }
                }
            }
        }
    }
}
