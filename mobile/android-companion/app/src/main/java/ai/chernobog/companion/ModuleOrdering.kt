package ai.chernobog.companion

internal fun restoreModuleOrder(saved: String?, available: List<Destination>): List<Destination> {
    val byName = available.associateBy(Destination::name)
    return (saved.orEmpty().split(',').mapNotNull(byName::get) + available).distinct()
}

internal fun moveModule(order: List<Destination>, module: Destination, toIndex: Int): List<Destination> {
    if (module !in order || toIndex !in order.indices || order[toIndex] == module) return order
    return order.toMutableList().apply {
        remove(module)
        add(toIndex, module)
    }
}
