package ai.chernobog.companion

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp

internal enum class RenaissanceIcon {
    Home, Overseer, Modules, System
}

@Composable
internal fun RenaissanceGlyph(icon: RenaissanceIcon, modifier: Modifier = Modifier) {
    val ink = LocalContentColor.current
    Canvas(modifier.size(24.dp)) {
        fun outline(vararg coordinates: Float) {
            val shape = Path()
            shape.moveTo(coordinates[0] * size.width, coordinates[1] * size.height)
            for (index in 2 until coordinates.size step 2) {
                shape.lineTo(coordinates[index] * size.width, coordinates[index + 1] * size.height)
            }
            shape.close()
            drawPath(shape, ink, style = Stroke(width = 1.6.dp.toPx()))
        }
        when (icon) {
            RenaissanceIcon.Home -> outline(.12f,.46f,.5f,.12f,.88f,.46f,.88f,.86f,.62f,.86f,.62f,.59f,.38f,.59f,.38f,.86f,.12f,.86f)
            RenaissanceIcon.Overseer -> {
                val eye = Path().apply {
                    moveTo(size.width * .08f, center.y)
                    quadraticTo(center.x, -size.height * .08f, size.width * .92f, center.y)
                    quadraticTo(center.x, size.height * 1.08f, size.width * .08f, center.y)
                    close()
                }
                drawPath(eye, ink, style = Stroke(1.6.dp.toPx()))
                drawCircle(ink, size.width * .11f, Offset(center.x, center.y), style = Stroke(1.6.dp.toPx()))
            }
            RenaissanceIcon.Modules -> {
                outline(.12f,.12f,.42f,.12f,.42f,.42f,.12f,.42f)
                outline(.58f,.12f,.88f,.12f,.88f,.42f,.58f,.42f)
                outline(.12f,.58f,.42f,.58f,.42f,.88f,.12f,.88f)
                outline(.58f,.58f,.88f,.58f,.88f,.88f,.58f,.88f)
            }
            RenaissanceIcon.System -> {
                outline(.5f,.1f,.86f,.3f,.86f,.7f,.5f,.9f,.14f,.7f,.14f,.3f)
                outline(.5f,.34f,.66f,.5f,.5f,.66f,.34f,.5f)
            }
        }
    }
}

@Composable
internal fun RenaissanceHeading(title: String, subtitle: String? = null) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(title, style = MaterialTheme.typography.headlineMedium)
        subtitle?.let { Text(it, color = ChernobogMuted, style = MaterialTheme.typography.bodyMedium) }
    }
}

@Composable
internal fun RenaissanceRow(
    title: String,
    detail: String? = null,
    trailing: String? = null,
    onOpen: (() -> Unit)? = null,
) {
    val interaction = if (onOpen == null) Modifier else Modifier.clickable(onClick = onOpen)
    Row(
        Modifier.fillMaxWidth().then(interaction).heightIn(min = 48.dp).padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            detail?.let { Text(it, color = ChernobogMuted, style = MaterialTheme.typography.bodyMedium) }
        }
        trailing?.let { Text(it, style = MaterialTheme.typography.labelLarge) }
    }
    HorizontalDivider(color = ChernobogBorder)
}

@Composable
internal fun RenaissanceProgress(label: String, fraction: Float?) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge)
        if (fraction != null && fraction.isFinite()) {
            LinearProgressIndicator(
                progress = { fraction.coerceIn(0f, 1f) },
                modifier = Modifier.fillMaxWidth(),
                trackColor = ChernobogPanelRaised,
            )
        }
    }
}

@Composable
internal fun RenaissanceFeedback(title: String, detail: String, retry: (() -> Unit)? = null) {
    Surface(color = ChernobogCharcoal, shape = MaterialTheme.shapes.medium) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(detail, color = ChernobogMuted)
            if (retry != null) OutlinedButton(onClick = retry, modifier = Modifier.heightIn(min = 48.dp)) {
                Text("Try again")
            }
        }
    }
}
