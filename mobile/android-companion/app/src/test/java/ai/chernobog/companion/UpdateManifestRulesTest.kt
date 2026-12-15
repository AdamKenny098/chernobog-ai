package ai.chernobog.companion

import org.junit.Assert.*
import org.junit.Test

class UpdateManifestRulesTest {
    private val hash = "AB".repeat(32)

    @Test
    fun acceptsAnIntCodeButDoesNotOfferStaleOrEqualUpdates() {
        val candidate = validateMobileRelease(14, "3.2.0", hash, "chernobog-14.apk")
        assertEquals(hash.lowercase(), candidate.hash)
        assertTrue(candidate.newerThan(13))
        assertFalse(candidate.newerThan(14))
        assertFalse(candidate.newerThan(15))
    }

    @Test
    fun rejectsAmbiguousCodesAndManifestFilePaths() {
        for (code in listOf("14", 14.0, -1, Long.MAX_VALUE)) {
            assertThrows(RuntimeException::class.java) {
                validateMobileRelease(code, "3.2.0", hash, "candidate.apk")
            }
        }
        for (path in listOf("../candidate.apk", "/candidate.apk", "candidate.apk?x=1", "https://example.test/a.apk")) {
            assertThrows(IllegalArgumentException::class.java) {
                validateMobileRelease(14, "3.2.0", hash, path)
            }
        }
        assertThrows(IllegalArgumentException::class.java) {
            validateMobileRelease(14, "3.2.0", "badhash", "candidate.apk")
        }
    }
    @Test
    fun boundedReaderAcceptsTheLimitAndRejectsOversize() {
        val exact = ByteArray(16_384) { 1 }
        assertArrayEquals(exact, readMobileManifestBytes(exact.inputStream()))
        assertThrows(IllegalArgumentException::class.java) {
            readMobileManifestBytes(ByteArray(16_385).inputStream())
        }
    }
}
