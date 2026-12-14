package ai.chernobog.companion

import androidx.compose.runtime.Composable

@Composable
internal fun InnerCircleScreen(back: () -> Unit) {
    LifeModule(
        "Inner Circle",
        "Profiles and commitments currently open in the Village. Use the existing Village session to manage them.",
        listOf("Social Codex" to "life-social", "Companion dashboard · Theo" to "life-companion"),
        back,
    )
}
