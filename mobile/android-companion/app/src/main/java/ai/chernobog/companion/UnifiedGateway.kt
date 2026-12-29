package ai.chernobog.companion

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal class GatewayFailure(val reason: Reason, message: String) : IllegalStateException(message) {
    enum class Reason { Pairing, Permission, Rejected, Conflict, Missing, RateLimited, Service }
}

internal suspend fun gateway(store: SecureCredentialStore, path: String, method: String, body: JSONObject?) =
    withContext(Dispatchers.IO) {
        val token = store.savedToken() ?: throw GatewayFailure(GatewayFailure.Reason.Pairing, "Pair this device in System first.")
        val endpoint = EndpointPolicy.apiUrl(store.savedEndpoint(), "/api/unification/v1/" + path)
        val connection = URL(endpoint).openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 10000
            connection.readTimeout = if (path == "overseer") 125000 else if (method == "POST" && path.startsWith("observatory/")) 40000 else 15000
            connection.requestMethod = method
            connection.setRequestProperty("Authorization", "Bearer " + token)
            connection.setRequestProperty("Accept", "application/json")
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            when (connection.responseCode) {
                in 200..299 -> Unit
                401 -> throw GatewayFailure(GatewayFailure.Reason.Pairing, "Pairing expired. Reconnect in System.")
                403 -> throw GatewayFailure(GatewayFailure.Reason.Permission, "This paired device needs owner access on Nitro.")
                400 -> throw GatewayFailure(GatewayFailure.Reason.Rejected, "The module rejected that action. Check the values or refresh and try again.")
                409 -> throw GatewayFailure(GatewayFailure.Reason.Conflict, "The board changed. Close the editor and refresh before applying your changes.")
                404 -> throw GatewayFailure(GatewayFailure.Reason.Missing, "This module or record is unavailable.")
                429 -> throw GatewayFailure(GatewayFailure.Reason.RateLimited, "Too many requests. Try again in a minute.")
                else -> throw GatewayFailure(GatewayFailure.Reason.Service, "The module could not complete the request.")
            }
            val output = java.io.ByteArrayOutputStream()
            connection.inputStream.use { input ->
                val buffer = ByteArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    require(output.size() + count <= 1100000) { "Response exceeds the app limit." }
                    output.write(buffer, 0, count)
                }
            }
            val bytes = output.toByteArray()
            JSONObject(String(bytes, Charsets.UTF_8)).get("data")
        } finally { connection.disconnect() }
    }

