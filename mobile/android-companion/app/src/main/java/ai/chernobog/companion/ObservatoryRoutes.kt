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

private val managedComponent = Regex("[A-Za-z0-9][A-Za-z0-9_. -]{0,127}")

internal fun observatoryFileOperationPath(device: String, root: String, action: String, components: List<String>): String? {
    val prefix = observatoryFilesPath(device) ?: return null
    if (root != "managed-storage" || action !in setOf("list", "metadata", "preview", "download") || components.size > 32 ||
        components.any { !managedComponent.matches(it) || it.endsWith(".") || it.endsWith(" ") } ||
        components.joinToString("/").length > 1024 || (action in setOf("preview", "download") && components.isEmpty())) return null
    val encoded = components.map { URLEncoder.encode(it, StandardCharsets.UTF_8.name()).replace("+", "%20") }
    return (listOf(prefix, root, action) + encoded).joinToString("/")
}

