package ai.chernobog.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.Role
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private data class Recipe(val id: String, val title: String, val ingredients: List<String>, val steps: List<String>)
private fun JSONArray?.entries(): List<String> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optString(it).takeIf(String::isNotBlank) }

private fun JSONObject.recipe(): Recipe {
    val id = text("id") ?: error("Recipe identity is missing.")
    require(id.matches(Regex("[0-9a-fA-F-]{36}"))) { "Recipe identity is invalid." }
    return Recipe(id, text("title") ?: error("Recipe title is missing."),
        optJSONArray("ingredients").entries(), optJSONArray("steps").entries())
}

@Composable
internal fun CookbookScreen() {
    val api = rememberFeatureRequests()
    val scope = rememberCoroutineScope()
    var query by rememberSaveable { mutableStateOf("") }
    var recipe by remember { mutableStateOf<Recipe?>(null) }
    var editor by remember { mutableStateOf(false) }
    var step by remember { mutableStateOf<Int?>(null) }
    var selectedIngredients by remember { mutableStateOf(emptySet<Int>()) }
    var busy by remember { mutableStateOf(false) }
    var feedback by remember { mutableStateOf<String?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }

    fun run(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        feedback = null
        scope.launch {
            try { action() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (failure: Exception) { feedback = featureMessage(failure) }
            finally { busy = false }
        }
    }

    fun back() {
        if (busy) return
        when {
            editor -> editor = false
            step != null -> step = null
            else -> { recipe = null; selectedIngredients = emptySet() }
        }
        feedback = null
    }
    BackHandler(enabled = editor || step != null || recipe != null, onBack = ::back)

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        RenaissanceHeading(if (editor) "Edit recipe" else recipe?.title ?: "Cookbook")
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        feedback?.let { Text(it, color = ChernobogMuted) }
        val current = recipe
        val index = step
        when {
            editor -> RecipeEditor(current, busy, ::back) { title, ingredients, steps ->
                val data = JSONObject().put("title", title).put("ingredients", JSONArray(ingredients)).put("steps", JSONArray(steps))
                run {
                    recipe = if (current == null) api.post("cookbook", data).recipe()
                    else api.request("cookbook/${current.id}", "PUT", data).recipe()
                    editor = false
                    selectedIngredients = emptySet()
                    reload++
                    feedback = "Recipe saved."
                }
            }
            current != null && index != null -> {
                LazyColumn(
                    Modifier.weight(1f).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        RenaissanceProgress("Step ${index + 1} of ${current.steps.size}", (index + 1f) / current.steps.size)
                        Text(current.steps[index], Modifier.padding(vertical = 12.dp), style = MaterialTheme.typography.headlineSmall)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { step = index - 1 }, enabled = index > 0) { Text("Previous") }
                    Button(onClick = { step = (index + 1).takeIf { it < current.steps.size } }) {
                        Text(if (index == current.steps.lastIndex) "Finish" else "Next")
                    }
                }
            }
            current != null -> {
                LazyColumn(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        TextButton(onClick = ::back, enabled = !busy) { Text("All recipes") }
                        Text("Ingredients", style = MaterialTheme.typography.titleLarge)
                    }
                    itemsIndexed(current.ingredients) { position, ingredient ->
                        val checked = position in selectedIngredients
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = 48.dp)
                                .toggleable(checked, role = Role.Checkbox, onValueChange = { value ->
                                    selectedIngredients = if (value) selectedIngredients + position else selectedIngredients - position
                                }),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(checked, onCheckedChange = null)
                            Text(ingredient, Modifier.padding(start = 12.dp))
                        }
                    }
                    item { Text("Instructions", style = MaterialTheme.typography.titleLarge) }
                    itemsIndexed(current.steps) { position, instruction ->
                        RenaissanceRow("Step ${position + 1}", instruction)
                    }
                    item {
                        Button(onClick = { step = 0 }, enabled = current.steps.isNotEmpty() && !busy) { Text("Start cooking") }
                        TextButton(onClick = { editor = true }, enabled = !busy) { Text("Edit") }
                        TextButton(onClick = { confirmDelete = true }, enabled = !busy) { Text("Delete") }
                    }
                }
            }
            else -> {
                OutlinedTextField(query, { query = it }, label = { Text("Find a recipe") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                Button(onClick = { editor = true }, enabled = !busy) { Text("New recipe") }
                key(reload) {
                    FeatureContent({ api.get("cookbook").rows("recipes").map(JSONObject::recipe) }) { recipes, refresh ->
                        val matches = recipes.filter { it.title.contains(query.trim(), ignoreCase = true) }
                        LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
                            item { TextButton(onClick = refresh, enabled = !busy) { Text("Refresh") } }
                            if (matches.isEmpty()) item {
                                RenaissanceFeedback("No recipes found", "Try another search or add a recipe.")
                            }
                            itemsIndexed(matches, key = { _, row -> row.id }) { _, row ->
                                RenaissanceRow(row.title, onOpen = {
                                    run { recipe = api.get("cookbook/${row.id}").recipe() }
                                })
                            }
                        }
                    }
                }
            }
        }
        if (confirmDelete && current != null) AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete ${current.title}?") },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = false
                    run {
                        api.request("cookbook/${current.id}", "DELETE")
                        recipe = null
                        selectedIngredients = emptySet()
                        reload++
                        feedback = "Recipe deleted."
                    }
                }) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun RecipeEditor(
    recipe: Recipe?,
    busy: Boolean,
    cancel: () -> Unit,
    save: (String, List<String>, List<String>) -> Unit,
) {
    var title by remember(recipe) { mutableStateOf(recipe?.title.orEmpty()) }
    val ingredients = remember(recipe) { (recipe?.ingredients ?: listOf("")).toMutableStateList() }
    val steps = remember(recipe) { (recipe?.steps ?: listOf("")).toMutableStateList() }
    val valid = title.trim().length in 1..140 && ingredients.any(String::isNotBlank) &&
        steps.any(String::isNotBlank) && (ingredients + steps).all { it.trim().length <= 1000 }
    LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item { OutlinedTextField(title, { title = it.take(140) }, label = { Text("Recipe name") }, enabled = !busy, modifier = Modifier.fillMaxWidth()) }
        for ((label, values) in listOf("Ingredient" to ingredients, "Step" to steps)) {
            item { Text(if (label == "Ingredient") "Ingredients" else "Instructions", style = MaterialTheme.typography.titleLarge) }
            itemsIndexed(values) { index, value ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value, { values[index] = it.take(1000) }, enabled = !busy,
                        label = { Text("$label ${index + 1}") }, modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { values.removeAt(index) }, enabled = !busy) { Text("Remove") }
                }
            }
            item { OutlinedButton(onClick = { values.add("") }, enabled = !busy && values.size < 100) { Text("Add ${label.lowercase()}") } }
        }
        item {
            Button(
                onClick = { save(title.trim(), ingredients.map(String::trim).filter(String::isNotEmpty), steps.map(String::trim).filter(String::isNotEmpty)) },
                enabled = valid && !busy,
            ) { Text("Save recipe") }
            TextButton(onClick = cancel, enabled = !busy) { Text("Cancel") }
        }
    }
}
