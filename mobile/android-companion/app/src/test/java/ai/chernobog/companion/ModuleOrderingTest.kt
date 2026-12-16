package ai.chernobog.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class ModuleOrderingTest {
    private val newest = listOf(Destination.Character, Destination.Cookbook, Destination.TradeHall)

    @Test
    fun restoresArrangementAndAppendsNewModules() {
        assertEquals(
            listOf(Destination.Cookbook, Destination.Character, Destination.TradeHall),
            restoreModuleOrder("Cookbook,Removed,Character,Cookbook", newest),
        )
        assertEquals(newest, restoreModuleOrder(null, newest))
    }

    @Test
    fun movesToDropIndexAndRejectsInvalidDrops() {
        assertEquals(newest.drop(1) + Destination.Character, moveModule(newest, Destination.Character, 2))
        assertEquals(listOf(Destination.TradeHall) + newest.take(2), moveModule(newest, Destination.TradeHall, 0))
        assertEquals(newest, moveModule(newest, Destination.Character, 9))
        assertEquals(newest, moveModule(newest, Destination.Diagnostics, 0))
    }
}
