package ai.chernobog.companion

import org.junit.Assert.*
import org.junit.Test

class VillageIntegrationTest {
    @Test fun sharedLifeAddressIsExact() {
        assertEquals("https://village.example:10445/life-system?from=android#quest-log",
            VillageLinks.life("https://village.example:10445/", "quest-log"))
    }

    @Test fun insecureOrAmbiguousOriginsAreRejected() {
        listOf("http://village.example", "https://user@village.example",
            "https://village.example/api", "https://village.example?q=1",
            "https://village.example#fragment", "https://village.example:99999").forEach { origin ->
            assertThrows(IllegalArgumentException::class.java) { VillageLinks.origin(origin) }
        }
        assertThrows(IllegalArgumentException::class.java) {
            VillageLinks.life("https://village.example", "../other")
        }
    }

    @Test fun tradeFreshnessRejectsOldAndFutureData() {
        fun snapshot(timestamp: Double) = TradeSnapshot(true, false, timestamp, 0, 5, null, null, emptyList())
        assertTrue(snapshot(820.0).fresh(1000.0))
        assertFalse(snapshot(819.0).fresh(1000.0))
        assertTrue(snapshot(1030.0).fresh(1000.0))
        assertFalse(snapshot(1031.0).fresh(1000.0))
        assertFalse(snapshot(Double.NaN).fresh(1000.0))
    }
}
