package ai.chernobog.companion

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val ChernobogBackground =
    Color(0xFF0B0B0F)

val ChernobogPanel =
    Color(0xFF15151B)

val ChernobogPanelRaised =
    Color(0xFF202029)

val ChernobogAmber =
    Color(0xFFC85B70)

val ChernobogAmberBright =
    Color(0xFFF19AA9)

val ChernobogText =
    Color(0xFFE8E8ED)

val ChernobogMuted =
    Color(0xFFA9A9B5)

val ChernobogBorder =
    Color(0xFF41343E)

val ChernobogSuccess =
    Color(0xFF64C88A)

val ChernobogDanger =
    Color(0xFFE35A4F)

private val ChernobogColors =
    darkColorScheme(
        primary =
            ChernobogAmber,
        onPrimary =
            Color(0xFF19090D),
        secondary =
            ChernobogAmberBright,
        background =
            ChernobogBackground,
        onBackground =
            ChernobogText,
        surface =
            ChernobogPanel,
        onSurface =
            ChernobogText,
        surfaceVariant =
            ChernobogPanelRaised,
        onSurfaceVariant =
            ChernobogMuted,
        outline =
            ChernobogBorder,
        error =
            ChernobogDanger,
    )

@Composable
fun ChernobogTheme(
    content:
        @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme =
            ChernobogColors,
        content =
            content,
    )
}
