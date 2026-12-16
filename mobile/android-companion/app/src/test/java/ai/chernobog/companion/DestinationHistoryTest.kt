package ai.chernobog.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class DestinationHistoryTest {
    @Test
    fun detailKeepsParentForAndroidBack() {
        val parent = primaryHistory(Destination.Modules)
        val feature = openDestination(parent, Destination.Vault)
        val detail = openDestination(feature, Destination.OwnerMemory)

        assertEquals(listOf("Home", "Modules", "Vault", "OwnerMemory"), detail)
        assertEquals(feature, detail.dropLast(1))
    }

    @Test
    fun existingDestinationPopsAndPrimaryNavigationResetsContext() {
        val history = listOf("Home", "Modules", "Vault", "OwnerMemory")

        assertEquals(listOf("Home", "Modules", "Vault"), openDestination(history, Destination.Vault))
        assertEquals(listOf("Home", "System"), primaryHistory(Destination.System))
        assertEquals(listOf("Home"), primaryHistory(Destination.Home))
    }

    @Test
    fun overseerRemainsAContextualDestinationAndRestoredStacksKeepTheirPrimaryTab() {
        assertEquals(listOf(Destination.Home, Destination.Modules, Destination.System), primaryDestinations)
        assertEquals(listOf("Home", "Overseer"), openDestination(primaryHistory(Destination.Home), Destination.Overseer))
        assertEquals(Destination.Home, currentPrimary(listOf("Home", "Overseer", "PhoneCore")))
        assertEquals(Destination.System, currentPrimary(listOf("Home", "System", "Diagnostics", "Overseer")))
        assertEquals(Destination.Home, currentPrimary(listOf("Overseer", "PhoneCore")))
    }
}
