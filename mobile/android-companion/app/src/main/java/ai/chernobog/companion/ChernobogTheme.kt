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

val ChernobogBackground = Color(0xFF090A0C)
val ChernobogPanel = Color(0xFF1B1F25)
val ChernobogPanelRaised = Color(0xFF272C34)
val ChernobogAmber = Color(0xFFE04B5A)
val ChernobogAmberBright = Color(0xFFFF8390)
val ChernobogText = Color(0xFFDCE0E5)
val ChernobogMuted = Color(0xFF9BA3AE)
val ChernobogBorder = Color(0xFF39414B)
val ChernobogSuccess = Color(0xFF57B881)
val ChernobogDanger = Color(0xFFFF857E)
internal val ChernobogCharcoal = Color(0xFF111317)
internal val ChernobogDeepCrimson = Color(0xFF8C1726)
internal val ChernobogWarning = Color(0xFFD7A64C)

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
    outline = Color(0xFF788391),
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
    headlineMedium = type(30, 36, FontWeight.Bold),
    headlineSmall = type(24, 30, FontWeight.Bold),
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
