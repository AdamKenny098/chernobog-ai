package ai.chernobog.companion

internal data class MobileRelease(val code: Long, val name: String, val hash: String, val file: String) {
    fun newerThan(installedCode: Long): Boolean = code > installedCode
}

internal fun validateMobileRelease(code: Any, name: String, hash: String, file: String): MobileRelease {
    val parsedCode = when (code) {
        is Int -> code.toLong()
        is Long -> code
        else -> error("Update manifest version code must be an integer.")
    }
    val normalisedHash = hash.lowercase()
    require(parsedCode in 1..Int.MAX_VALUE.toLong() &&
        name.isNotBlank() && name.length <= 64 && name.none(Char::isISOControl) &&
        normalisedHash.matches(Regex("[a-f0-9]{64}")) &&
        file.matches(Regex("[a-zA-Z0-9_-]{1,120}[.]apk"))) { "Invalid update manifest" }
    return MobileRelease(parsedCode, name, normalisedHash, file)
}
