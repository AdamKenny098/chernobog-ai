package ai.chernobog.companion

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

val ChernobogBackground = Color(0xFF121012)
val ChernobogPanel = Color(0xFF35191C)
val ChernobogPanelRaised = Color(0xFF412B31)
val ChernobogAmber = Color(0xFFFF858E)
val ChernobogAmberBright = Color(0xFFFFA0A7)
val ChernobogText = Color(0xFFF3E7E8)
val ChernobogMuted = Color(0xFFB5B5B5)
val ChernobogBorder = Color(0xFF684951)
val ChernobogSuccess = Color(0xFF73CA93)
val ChernobogDanger = Color(0xFFFF9C80)
internal val ChernobogCharcoal = Color(0xFF1E1419)
internal val ChernobogDeepCrimson = Color(0xFF8E2634)
internal val ChernobogBrandCrimson = Color(0xFFD93642)
internal val ChernobogWarning = Color(0xFFE7AD55)

private val colors = darkColorScheme(
    primary = ChernobogAmber,
    onPrimary = ChernobogBackground,
    primaryContainer = ChernobogPanelRaised,
    onPrimaryContainer = ChernobogAmberBright,
    secondary = ChernobogAmberBright,
    background = ChernobogBackground,
    onBackground = ChernobogText,
    surface = ChernobogBackground,
    onSurface = ChernobogText,
    surfaceVariant = ChernobogPanelRaised,
    onSurfaceVariant = ChernobogMuted,
    outline = Color(0xFF9A7B84),
    outlineVariant = ChernobogBorder,
    error = ChernobogDanger,
)

private fun type(size: Int, line: Int, weight: FontWeight = FontWeight.Normal) = TextStyle(
    fontFamily = FontFamily.SansSerif,
    fontSize = size.sp,
    lineHeight = line.sp,
    fontWeight = weight,
)

private val typography = Typography(
    displayLarge = type(48, 52, FontWeight.Black),
    displayMedium = type(42, 48, FontWeight.ExtraBold),
    displaySmall = type(36, 42, FontWeight.ExtraBold),
    headlineMedium = type(30, 36, FontWeight.Bold).copy(fontFamily = FontFamily.Monospace),
    headlineSmall = type(24, 30, FontWeight.Bold).copy(fontFamily = FontFamily.Monospace),
    titleLarge = type(22, 28, FontWeight.Bold),
    titleMedium = type(17, 24, FontWeight.SemiBold),
    bodyLarge = type(16, 24),
    bodyMedium = type(14, 21),
    bodySmall = type(13, 19),
    labelLarge = type(14, 20, FontWeight.SemiBold),
    labelMedium = type(12, 17, FontWeight.SemiBold),
)

private val shapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(8.dp),
    large = RoundedCornerShape(12.dp),
    extraLarge = RoundedCornerShape(16.dp),
)

@Composable
fun ChernobogTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = colors, typography = typography, shapes = shapes, content = content)
}
