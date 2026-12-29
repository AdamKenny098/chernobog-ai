package ai.chernobog.companion

import org.junit.Assert.*
import org.junit.Test

class ObservatoryRoutesTest {
    @Test fun buildsRegistryScopedRoutes() {
        assertEquals("observatory/devices/nitro", observatoryDevicePath("nitro"))
        assertEquals("observatory/devices/nitro/files", observatoryFilesPath("nitro"))
        assertEquals("observatory/devices/nitro/services/docker.service", observatoryServicePath("nitro", "docker.service"))
    }

    @Test fun rejectsTraversalAndAlternativeEndpoints() {
        for (invalid in listOf("../etc", "a/b", "a%2fb", "nitro?x", "", "a".repeat(65))) {
            assertNull(observatoryDevicePath(invalid))
            assertNull(observatoryFilesPath(invalid))
        }
        for (invalid in listOf("--help.service", "../docker.service", "x/y.service", "x.service?foo", "a.socket", "x%2f.service")) {
            assertNull(observatoryServicePath("nitro", invalid))
        }
    }

    @Test fun managedFileReadRouteUsesEncodedLogicalComponentsOnly() {
        assertEquals("observatory/devices/nitro/files/managed-storage/list/Shared%20Documents",
            observatoryFileOperationPath("nitro", "managed-storage", "list", listOf("Shared Documents")))
        assertNull(observatoryFileOperationPath("nitro", "/etc", "list", emptyList()))
        assertNull(observatoryFileOperationPath("nitro", "managed-storage", "preview", listOf("..")))
        assertNull(observatoryFileOperationPath("nitro", "managed-storage", "upload", listOf("file.txt")))
        assertEquals("observatory/devices/nitro/files/managed-storage/download/readme.txt",
            observatoryFileOperationPath("nitro", "managed-storage", "download", listOf("readme.txt")))
    }
    @Test fun chunkRoutesRequireRevisionForResumption() {
        assertEquals("observatory/devices/nitro/files/managed-storage/chunk/0/-/a%20b.txt",
            observatoryChunkPath("nitro", "managed-storage", listOf("a b.txt"), 0, "-"))
        assertNull(observatoryChunkPath("nitro", "managed-storage", listOf("a.txt"), 1, "-"))
        assertNull(observatoryChunkPath("nitro", "managed-storage", listOf(".."), 0, "-"))
        assertNotNull(observatoryChunkPath("nitro", "managed-storage", listOf("a.txt"), 262144, "a".repeat(64)))
        assertEquals("observatory/devices/nitro/files/managed-storage/scan", observatoryFileOperationPath("nitro", "managed-storage", "scan", emptyList()))
    }
}
