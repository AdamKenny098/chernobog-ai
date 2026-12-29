package ai.chernobog.companion

internal enum class Destination {
    Home, PhoneCore, Vault, System, Character, Quests, InnerCircle, Workshop, TradeHall,
    Cyberdeck, Guidance, Reminders, Overseer, Village, Diagnostics, Cookbook, VillageConversation,
    OwnerMemory, CharacterBrowser, Modules, ConversationArchive, Observatory, Files,
}

internal fun openDestination(history: List<String>, destination: Destination): ArrayList<String> {
    val index = history.indexOf(destination.name)
    return if (index >= 0) ArrayList(history.take(index + 1)) else ArrayList(history + destination.name)
}

internal val primaryDestinations = listOf(Destination.Home, Destination.Modules, Destination.System)

internal fun currentPrimary(history: List<String>): Destination =
    history.asReversed().firstNotNullOfOrNull { name ->
        primaryDestinations.firstOrNull { it.name == name }
    } ?: Destination.Home

internal fun primaryHistory(destination: Destination): ArrayList<String> {
    require(destination in primaryDestinations)
    return if (destination == Destination.Home) arrayListOf(destination.name)
    else arrayListOf(Destination.Home.name, destination.name)
}


