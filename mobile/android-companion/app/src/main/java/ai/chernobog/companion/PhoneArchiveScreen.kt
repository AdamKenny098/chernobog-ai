package ai.chernobog.companion

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
internal fun PhoneArchiveScreen(model: ConversationViewModel, back: () -> Unit) {
    var selection by rememberSaveable { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }
    var submitted by remember { mutableStateOf("") }
    var offset by remember { mutableIntStateOf(0) }
    var cursor by remember { mutableStateOf<Long?>(null) }
    fun goBack() {
        if (selection == null) back() else {
            selection = null
            cursor = null
        }
    }
    BackHandler(onBack = ::goBack)
    val selected = selection
    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        TextButton(onClick = ::goBack) { Text(if (selected == null) "Back to Overseer" else "Back to archive") }
        RenaissanceHeading("Conversation archive", "Phone Core history")
        if (selected == null) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(query, { query = it.take(160) }, singleLine = true,
                    modifier = Modifier.weight(1f), label = { Text("Search archive") })
                PersonaAction("Search", { submitted = query.trim(); offset = 0 })
            }
        }
        key(selected, submitted, offset, cursor) {
            DisposableEffect(Unit) { onDispose { model.closeArchive() } }
            FeatureContent({
                if (selected == null) model.readArchive("/api/conversations?q=${Uri.encode(submitted)}&offset=$offset")
                else model.readArchive("/api/conversation?session=${Uri.encode(selected)}" +
                    (cursor?.let { "&before=$it" } ?: ""))
            }) { page, _ ->
                LazyColumn(Modifier.weight(1f)) {
                    if (selected == null) {
                        val sessions = page.rows("sessions")
                        if (sessions.isEmpty()) item { Text("No archived conversations found.") }
                        items(sessions) { session ->
                            session.text("id")?.let { id ->
                                RenaissanceRow("Conversation", session.text("lastRecordedAt") ?: "Date unavailable",
                                    onOpen = { cursor = null; selection = id })
                            }
                        }
                    } else {
                        val turns = page.rows("turns")
                        if (turns.isEmpty()) item { Text("This page has no messages.") }
                        items(turns) { turn ->
                            RenaissanceRow(if (turn.text("role") == "user") "You" else "Overseer", turn.text("content"))
                        }
                    }
                }
                if (selected == null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (offset > 0) TextButton(onClick = { offset = (offset - 40).coerceAtLeast(0) }) { Text("Previous page") }
                        page.number("nextOffset")?.toInt()?.takeIf { it > offset && it <= 10000 }?.let { next ->
                            TextButton(onClick = { offset = next }) { Text("Next page") }
                        }
                    }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (cursor != null) TextButton(onClick = { cursor = null }) { Text("Latest messages") }
                        page.number("nextBefore")?.toLong()?.takeIf { it > 0 && (cursor?.let { before -> it < before } ?: true) }?.let { next ->
                            TextButton(onClick = { cursor = next }) { Text("Earlier messages") }
                        }
                    }
                }
            }
        }
    }
}
