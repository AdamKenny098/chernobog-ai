package ai.chernobog.companion

import java.time.Instant
import java.time.format.DateTimeParseException

internal data class HomeObservation(
    val reportedStatus: String,
    val observedAt: String?,
    val freshnessSeconds: Long?,
) {
    fun statusAt(nowMillis: Long): String {
        val captured = try {
            observedAt?.let { Instant.parse(it).toEpochMilli() }
        } catch (_: DateTimeParseException) {
            null
        } catch (_: ArithmeticException) {
            null
        }
        val allowedAge = freshnessSeconds?.takeIf { it in 1..600 }?.times(1000)
        if (captured == null || allowedAge == null || captured > nowMillis + 5000) return "unavailable"
        if (reportedStatus == "stale" || captured < nowMillis - allowedAge) return "stale"
        return reportedStatus
    }

    fun label(nowMillis: Long): String =
        when (statusAt(nowMillis)) {
            "unavailable" -> "Health unavailable"
            "stale" -> "Health observation is stale"
            "operational" -> "Observed services operational"
            "critical" -> "Critical service failure"
            "degraded" -> "Service warning reported"
            else -> "Health observation incomplete"
        }
}
