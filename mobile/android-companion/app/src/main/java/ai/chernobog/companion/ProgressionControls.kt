package ai.chernobog.companion

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject

@Composable
internal fun ClassControls(progress: JSONObject, busy: Boolean, submit: (JSONObject) -> Unit) {
    var classChoice by remember { mutableStateOf<Pair<String, String>?>(null) }
    Text("Class and skills", style = MaterialTheme.typography.titleMedium)
    val selectedClass = progress.text("className")
    val unlocked = progress.optJSONArray("skills")
    val unlockedIds = if (unlocked == null) emptySet() else
        (0 until unlocked.length()).map { unlocked.optString(it) }.toSet()
    val availableIds = progress.rows("availableSkills").mapNotNull { it.text("id") }.toSet()
    ProgressionRows(progress, "classes") { candidate ->
        val name = candidate.getString("name")
        val selectable = progress.optBoolean("classSelectionAvailable")
        RenaissanceRow(
            name, candidate.text("description"),
            when {
                selectedClass == name -> "Selected"
                selectable -> "Available"
                else -> "Locked"
            },
            onOpen = if (selectable && !busy) ({ classChoice = candidate.getString("id") to name }) else null,
        )
        if (selectedClass == name) ProgressionRows(candidate, "skills") { skill ->
            val id = skill.text("id")
            RenaissanceRow(
                skill.text("name") ?: "Skill",
                skill.text("description"),
                when {
                    id != null && id in unlockedIds -> "Unlocked"
                    id != null && id in availableIds -> "Available"
                    else -> "Locked"
                },
            )
        }
    }
    ProgressionRows(progress, "availableSkills") { skill ->
        TextButton(enabled = !busy, onClick = {
            submit(JSONObject().put("action", "unlockSkill").put("id", skill.getString("id")))
        }) { Text("Unlock " + skill.optString("name")) }
    }
    classChoice?.let { (id, name) ->
        AlertDialog(onDismissRequest = { classChoice = null },
            title = { Text("Choose $name?") },
            text = { Text("Your selected class is permanent.") },
            confirmButton = { TextButton(onClick = {
                classChoice = null
                submit(JSONObject().put("action", "chooseClass").put("id", id).put("confirm", true))
            }) { Text("Confirm") } },
            dismissButton = { TextButton(onClick = { classChoice = null }) { Text("Cancel") } })
    }

}

@Composable
internal fun CalibrationControls(progress: JSONObject, busy: Boolean, submit: (JSONObject) -> Unit) {
    Text("Attribute calibration", style = MaterialTheme.typography.titleMedium)
    val keys = listOf("strength", "perception", "endurance", "charisma", "intelligence", "agility", "luck")
    val scores = remember(progress) {
        mutableStateMapOf<String, String>().apply {
            keys.forEach { key -> put(key, progress.optJSONObject("attributes")?.optString(key).orEmpty()) }
        }
    }
    for (key in keys) OutlinedTextField(
        value = scores[key].orEmpty(), onValueChange = { scores[key] = it.take(2) },
        label = { Text(key.replaceFirstChar { it.uppercase() } + " (1–10)") },
        singleLine = true, modifier = Modifier.fillMaxWidth(),
    )
    Button(enabled = !busy && keys.all { (scores[it]?.toIntOrNull() ?: 0) in 1..10 }, onClick = {
        val values = JSONObject()
        keys.forEach { values.put(it, scores[it]?.toIntOrNull()) }
        submit(JSONObject().put("action", "calibrate").put("scores", values))
    }) { Text("Save calibration") }

}

@Composable
internal fun VitalityControls(progress: JSONObject, busy: Boolean, submit: (JSONObject) -> Unit) {
    var deleteVitality by remember { mutableStateOf(false) }
    Text("Vitality · " + progress.optString("today"), style = MaterialTheme.typography.titleMedium)
    val logged = progress.optJSONObject("vitality")
    val values = remember(progress) { mutableStateMapOf(
        "exercise" to if (logged?.isNull("exercise_minutes") == false) logged.optString("exercise_minutes") else "",
        "meals" to if (logged?.isNull("meals") == false) logged.optString("meals") else "",
        "sleep" to if (logged?.isNull("sleep_minutes") == false) (logged.optInt("sleep_minutes") / 60.0).toString() else "",
        "recovery" to if (logged?.isNull("recovery") == false) logged.optString("recovery") else "",
    ) }
    for ((key, label) in listOf("exercise" to "Exercise minutes", "meals" to "Meals", "sleep" to "Sleep hours", "recovery" to "Recovery (1–5)"))
        OutlinedTextField(values[key].orEmpty(), { values[key] = it.take(7) }, label = { Text(label) }, singleLine = true)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(enabled = !busy && values.values.any { it.isNotBlank() }, onClick = {
            val input = JSONObject().put("action", "saveVitality")
            values.forEach { (key, value) -> input.put(key, value) }
            submit(input)
        }) { Text("Save vitality") }
        if (logged != null) TextButton(enabled = !busy, onClick = { deleteVitality = true }) { Text("Delete") }
    }
    if (deleteVitality) AlertDialog(
        onDismissRequest = { deleteVitality = false }, title = { Text("Delete today’s vitality log?") },
        confirmButton = { TextButton(onClick = {
            deleteVitality = false
            submit(JSONObject().put("action", "deleteVitality").put("confirm", true))
        }) { Text("Delete") } },
        dismissButton = { TextButton(onClick = { deleteVitality = false }) { Text("Cancel") } },
    )
}

@Composable
private fun ProgressionRows(value: JSONObject, key: String, row: @Composable (JSONObject) -> Unit) {
    val items = value.optJSONArray(key) ?: return
    for (index in 0 until items.length()) {
        items.optJSONObject(index)?.let { row(it) }
    }
}

@Composable
internal fun ProgressionControls(progress: JSONObject, busy: Boolean, submit: (JSONObject) -> Unit) {
    Text("Level " + progress.optInt("level"))
    ProgressionRows(progress, "quests") { quest ->
        Text(quest.optString("title", quest.optString("id")))
        if (!quest.optBoolean("completed")) {
            TextButton(
                enabled = !busy,
                onClick = { submit(JSONObject().put("action", "completeQuest").put("id", quest.getString("id"))) },
            ) { Text("Mark complete") }
        }
    }
    ClassControls(progress, busy, submit)
    CalibrationControls(progress, busy, submit)
    VitalityControls(progress, busy, submit)
}
