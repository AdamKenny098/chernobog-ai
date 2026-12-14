package ai.chernobog.companion

import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal sealed interface FeatureResult<out T> {
    data object Loading : FeatureResult<Nothing>
    data class Content<T>(val value: T) : FeatureResult<T>
    data class Failure(val title: String, val message: String) : FeatureResult<Nothing>
}

internal fun JSONObject?.text(key: String): String? =
    this?.takeUnless { it.isNull(key) }?.optString(key)?.takeIf(String::isNotBlank)

internal fun JSONObject?.number(key: String): Double? =
    this?.takeUnless { it.isNull(key) }?.optDouble(key)?.takeIf(Double::isFinite)

internal fun JSONObject?.rows(key: String): List<JSONObject> {
    val items = this?.optJSONArray(key) ?: return emptyList()
    return (0 until items.length()).mapNotNull(items::optJSONObject)
}

internal class FeatureRequests(store: SecureCredentialStore) {
    private val credentials = store

    suspend fun get(path: String): JSONObject = request(path, "GET")
    suspend fun post(path: String, data: JSONObject): JSONObject = request(path, "POST", data)
    suspend fun request(path: String, method: String, data: JSONObject? = null): JSONObject =
        gateway(credentials, path, method, data) as? JSONObject ?: error("The module returned an unsupported response.")
}

@Composable
internal fun rememberFeatureRequests(): FeatureRequests {
    val context = LocalContext.current.applicationContext
    return remember(context) { FeatureRequests(SecureCredentialStore(context)) }
}

@Composable
internal fun <T> FeatureContent(read: suspend () -> T, content: @Composable (T, () -> Unit) -> Unit) {
    val scope = rememberCoroutineScope()
    val currentRead by rememberUpdatedState(read)
    var state by remember { mutableStateOf<FeatureResult<T>>(FeatureResult.Loading) }
    var running by remember { mutableStateOf(false) }
    fun load() {
        if (running) return
        running = true
        state = FeatureResult.Loading
        scope.launch {
            try {
                state = FeatureResult.Content(currentRead())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                val title = when ((failure as? GatewayFailure)?.reason) {
                    GatewayFailure.Reason.Pairing -> "Pairing required"
                    GatewayFailure.Reason.Permission -> "Owner access required"
                    GatewayFailure.Reason.RateLimited -> "Request limit reached"
                    else -> if (failure is java.io.IOException) "Connection unavailable" else "Content unavailable"
                }
                state = FeatureResult.Failure(title, featureMessage(failure))
            } finally {
                running = false
            }
        }
    }
    LaunchedEffect(Unit) { load() }
    when (val result = state) {
        FeatureResult.Loading -> LinearProgressIndicator(Modifier.fillMaxWidth())
        is FeatureResult.Failure -> RenaissanceFeedback(result.title, result.message, ::load)
        is FeatureResult.Content -> content(result.value, ::load)
    }
}

internal fun featureMessage(failure: Exception): String = when (failure) {
    is java.io.IOException -> "Check your network connection and try again."
    is org.json.JSONException -> "The service returned an unsupported response."
    is IllegalStateException -> failure.message ?: "The request could not be completed."
    else -> "The request could not be completed."
}
