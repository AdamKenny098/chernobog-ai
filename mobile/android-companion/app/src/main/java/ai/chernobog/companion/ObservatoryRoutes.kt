package ai.chernobog.companion

import java.net.URLEncoder
import java.nio.charset.StandardCharsets

private val observatoryDeviceId = Regex("[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
private val observatoryUnitName = Regex("[A-Za-z0-9_][A-Za-z0-9_@.:-]{0,150}\\.service")

internal const val OBSERVATORY_DEVICES = "observatory/devices"

internal fun observatoryDevicePath(device: String): String? =
    device.takeIf(observatoryDeviceId::matches)?.let { "$OBSERVATORY_DEVICES/$it" }

internal fun observatoryFilesPath(device: String): String? =
    observatoryDevicePath(device)?.let { "$it/files" }

internal fun observatoryServicePath(device: String, unit: String): String? =
    observatoryDevicePath(device)?.let { prefix ->
        unit.takeIf(observatoryUnitName::matches)?.let { "$prefix/services/$it" }
    }

internal fun observatoryContainerPath(device: String, id: String): String? =
    observatoryDevicePath(device)?.let { prefix ->
        id.takeIf { Regex("[a-f0-9]{64}").matches(it) }?.let { "$prefix/containers/$it" }
    }

internal fun observatoryManagementPath(device: String, resource: String, action: String, container: Boolean): String? {
    val verbs = if (container) setOf("start", "stop", "restart") else setOf("start", "stop", "restart", "enable", "disable")
    if (action !in verbs) return null
    val base = if (container) observatoryContainerPath(device, resource) else observatoryServicePath(device, resource)
    return base?.let { "$it/$action" }
}

internal fun observatoryFileMutationPath(device: String, root: String): String? =
    if (root == "managed-storage") observatoryFilesPath(device)?.let { "$it/$root/mutate" } else null

internal fun observatoryRecyclePath(device: String, root: String): String? =
    if (root == "managed-storage") observatoryFilesPath(device)?.let { "$it/$root/recycle" } else null

private val managedComponent = Regex("[A-Za-z0-9][A-Za-z0-9_. -]{0,127}")

internal fun observatoryFileOperationPath(device: String, root: String, action: String, components: List<String>): String? {
    val prefix = observatoryFilesPath(device) ?: return null
    if (root != "managed-storage" || action !in setOf("list", "metadata", "preview", "download", "scan") || components.size > 32 ||
        components.any { !managedComponent.matches(it) || it.endsWith(".") || it.endsWith(" ") } ||
        components.joinToString("/").length > 1024 || (action in setOf("preview", "download") && components.isEmpty())) return null
    val encoded = components.map { URLEncoder.encode(it, StandardCharsets.UTF_8.name()).replace("+", "%20") }
    return (listOf(prefix, root, action) + encoded).joinToString("/")
}

internal fun observatoryChunkPath(device: String, root: String, components: List<String>, offset: Long, revision: String): String? {
    val base = observatoryFileOperationPath(device, root, "download", components) ?: return null
    if (offset !in 0L..(1L shl 40) || !(revision == "-" && offset == 0L) && !Regex("[a-f0-9]{64}").matches(revision)) return null
    val prefix = observatoryFilesPath(device) + "/$root/"
    return prefix + "chunk/$offset/$revision/" + base.removePrefix(prefix + "download/")
}
