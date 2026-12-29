package ai.chernobog.companion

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

