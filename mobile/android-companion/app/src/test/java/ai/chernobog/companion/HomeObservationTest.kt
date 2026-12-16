package ai.chernobog.companion

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Test

class HomeObservationTest {
    private val observedAt = "2026-12-16T08:00:00Z"
    private val now = Instant.parse(observedAt).toEpochMilli()

    @Test
    fun onlyFreshExplicitHealthIsOperational() {
        val observation = HomeObservation("operational", observedAt, 120)
        assertEquals("Observed services operational", observation.label(now))
        assertEquals("Health observation is stale", observation.label(now + 120_001))
        assertEquals("Health unavailable", observation.label(now - 5_001))
        assertEquals("Health observation incomplete", observation.copy(reportedStatus = "unknown").label(now))
    }

    @Test
    fun malformedAndUnknownReadingsCannotBecomeHealthy() {
        assertEquals("Health unavailable", HomeObservation("operational", "bad", 120).label(now))
        assertEquals("Health unavailable", HomeObservation("operational", observedAt, null).label(now))
        assertEquals("Critical service failure", HomeObservation("critical", observedAt, 120).label(now))
    }
}
