package ai.chernobog.companion

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.edit

private data class LauncherModule(val destination: Destination, val label: String, val color: Long, val art: Int? = null)

private val modules = listOf(
    LauncherModule(Destination.Character, "Character", 0xFFefb76f, R.drawable.persona_character),
    LauncherModule(Destination.Cookbook, "Cookbook", 0xFFdd8e78, R.drawable.persona_cookbook),
    LauncherModule(Destination.TradeHall, "Trade Hall", 0xFF9dce95, R.drawable.persona_trade_hall),
    LauncherModule(Destination.Vault, "Vault", 0xFFa7a5d5),
    LauncherModule(Destination.Quests, "Quest Log", 0xFFdabc7c),
    LauncherModule(Destination.InnerCircle, "Inner Circle", 0xFFe9a1aa),
    LauncherModule(Destination.Reminders, "Reminders", 0xFF86bdbe),
    LauncherModule(Destination.Workshop, "Workshop", 0xFFcc9074),
    LauncherModule(Destination.Village, "Village", 0xFFac9fcf),
    LauncherModule(Destination.Diagnostics, "Diagnostics", 0xFF9ba9c0),
    LauncherModule(Destination.Cyberdeck, "Cyberdeck", 0xFFacf0c1),
    LauncherModule(Destination.System, "System", 0xFFbca8ad),
    LauncherModule(Destination.Files, "Files", 0xFFa8e6ab),
)
private val modulesByDestination = modules.associateBy(LauncherModule::destination)

@Composable
internal fun ModuleDirectory(navigate: (Destination) -> Unit) {
    val context = LocalContext.current
    val prefs = remember(context) { context.getSharedPreferences("persona_launcher", Context.MODE_PRIVATE) }
    var order by remember(prefs) { mutableStateOf(restoreModuleOrder(prefs.getString("order", null), modules.map { it.destination })) }
    var arranging by rememberSaveable { mutableStateOf(false) }
    var selected by rememberSaveable { mutableStateOf<Destination?>(null) }
    var landing by remember { mutableStateOf<Destination?>(null) }
    val grid = rememberLazyGridState()
    fun finish() { arranging = false; selected = null; landing = null }
    fun move(module: Destination, index: Int) {
        val updated = moveModule(order, module, index)
        if (updated != order) {
            order = updated
            prefs.edit { putString("order", updated.joinToString(",") { it.name }) }
        }
    }
    BackHandler(enabled = arranging, onBack = ::finish)
    val selectedModule = selected?.let(modulesByDestination::get)
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Modules", style = MaterialTheme.typography.headlineSmall)
                Text(
                    if (arranging) "Hold and drag, or select a module to move it." else "Touch and hold an icon to arrange",
                    color = ChernobogMuted, style = MaterialTheme.typography.bodySmall,
                )
            }
            TextButton(onClick = { if (arranging) finish() else arranging = true }) {
                Text(if (arranging) "Done" else "Arrange")
            }
        }
        if (arranging) {
            val destination = selectedModule?.destination
            val position = destination?.let(order::indexOf) ?: -1
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                TextButton(
                    onClick = { destination?.let { move(it, position - 1) } },
                    enabled = position > 0,
                ) { Text("Move earlier") }
                TextButton(
                    onClick = { destination?.let { move(it, position + 1) } },
                    enabled = position in 0 until order.lastIndex,
                ) { Text("Move later") }
            }
        }
        val dragModifier = if (arranging) Modifier.pointerInput(grid, order) {
            fun tileAt(point: Offset): Destination? = grid.layoutInfo.visibleItemsInfo.firstOrNull { item ->
                point.x >= item.offset.x && point.x < item.offset.x + item.size.width &&
                    point.y >= item.offset.y && point.y < item.offset.y + item.size.height
            }?.key?.let { key -> order.firstOrNull { it.name == key } }
            var start: Destination? = null
            var point = Offset.Zero
            detectDragGesturesAfterLongPress(
                onDragStart = { location ->
                    start = tileAt(location)
                    selected = start
                    landing = start
                    point = location
                },
                onDrag = { change, amount ->
                    change.consume()
                    point += amount
                    landing = tileAt(point)
                },
                onDragCancel = { landing = null },
                onDragEnd = {
                    val destination = start
                    val index = landing?.let(order::indexOf) ?: -1
                    if (destination != null) move(destination, index)
                    landing = null
                },
            )
        } else Modifier
        LazyVerticalGrid(
            columns = GridCells.Fixed(4),
            state = grid,
            modifier = Modifier.fillMaxSize().then(dragModifier),
            contentPadding = PaddingValues(vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            items(order, key = { it.name }) { destination ->
                val module = modulesByDestination.getValue(destination)
                LauncherTile(
                    module, selected == destination || landing == destination,
                    onOpen = { if (arranging) selected = destination else navigate(destination) },
                    onArrange = if (arranging) null else ({
                        selected = destination
                        arranging = true
                    }),
                )
            }
        }
    }
}

@Composable
private fun LauncherTile(module: LauncherModule, highlighted: Boolean, onOpen: () -> Unit, onArrange: (() -> Unit)?) {
    Column(
        Modifier.fillMaxWidth().combinedClickable(
            onClick = onOpen, role = Role.Button, onLongClick = onArrange,
            onLongClickLabel = if (onArrange == null) null else "Arrange modules",
        ).semantics { selected = highlighted }.padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Surface(
            modifier = Modifier.size(56.dp),
            color = Color(module.color),
            shape = RoundedCornerShape(15.dp),
            border = if (highlighted) androidx.compose.foundation.BorderStroke(3.dp, ChernobogBrandCrimson) else null,
        ) {
            Box(contentAlignment = Alignment.Center) {
                val art = module.art
                if (art != null) Image(painterResource(art), null, Modifier.size(37.dp))
                else LauncherGlyph(module.destination, Modifier.size(32.dp))
            }
        }
        Text(module.label, textAlign = TextAlign.Center, style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
private fun LauncherGlyph(destination: Destination, modifier: Modifier) {
    val ink = Color(0xFF171014)
    Canvas(modifier) {
        val scale = size.width / 32
        fun polyline(vararg xy: Int) {
            val path = Path().apply {
                moveTo(xy[0] * scale, xy[1] * scale)
                for (i in 2 until xy.size step 2) lineTo(xy[i] * scale, xy[i + 1] * scale)
            }
            drawPath(path, ink, style = Stroke(width = 2 * scale))
        }
        when (destination) {
            Destination.Vault -> { polyline(7, 7, 25, 7, 25, 25, 7, 25, 7, 7); drawCircle(ink, 3 * scale, style = Stroke(2 * scale)) }
            Destination.Quests -> { polyline(8, 5, 24, 5, 24, 27, 8, 27, 8, 5); polyline(11, 12, 14, 15, 20, 9); polyline(11, 21, 21, 21) }
            Destination.InnerCircle -> { drawCircle(ink, 7 * scale, Offset(12 * scale, 16 * scale), style = Stroke(2 * scale)); drawCircle(ink, 7 * scale, Offset(20 * scale, 16 * scale), style = Stroke(2 * scale)) }
            Destination.Reminders -> { polyline(6, 23, 9, 20, 9, 13, 12, 8, 20, 8, 23, 13, 23, 20, 26, 23, 6, 23); polyline(13, 26, 19, 26) }
            Destination.Workshop -> { polyline(6, 25, 16, 15, 13, 12, 18, 7, 26, 10, 22, 14, 18, 14, 9, 27, 6, 25) }
            Destination.Village -> { polyline(4, 17, 16, 6, 28, 17, 25, 17, 25, 26, 7, 26, 7, 17); polyline(13, 26, 13, 19, 19, 19, 19, 26) }
            Destination.Diagnostics -> { polyline(4, 18, 10, 18, 14, 7, 19, 25, 23, 15, 28, 15) }
            Destination.Cyberdeck -> { polyline(5, 8, 27, 8, 27, 22, 5, 22, 5, 8); polyline(6, 26, 26, 26); polyline(10, 12, 14, 15, 10, 18) }
            else -> { polyline(16, 5, 26, 11, 26, 21, 16, 27, 6, 21, 6, 11, 16, 5); drawCircle(ink, 4 * scale, style = Stroke(2 * scale)) }
        }
    }
}


