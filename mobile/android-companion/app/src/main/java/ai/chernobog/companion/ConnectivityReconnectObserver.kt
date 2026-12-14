package ai.chernobog.companion

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

object ConnectivityReconnectObserver {
    private val networkAvailable = MutableStateFlow<Boolean?>(null)
    val hasNetwork = networkAvailable.asStateFlow()

    @Volatile
    private var started =
        false

    private var callback:
        ConnectivityManager.NetworkCallback? =
        null

    fun start(
        context: Context,
    ) {
        if (
            started
        ) {
            return
        }

        synchronized(
            this,
        ) {
            if (
                started
            ) {
                return
            }

            val applicationContext =
                context.applicationContext

            val connectivity =
                applicationContext
                    .getSystemService(
                        ConnectivityManager::class.java,
                    )
                    ?: return

            val networkCallback =
                object :
                    ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(
                        network: Network,
                    ) {
                        networkAvailable.value = true
                        HeartbeatScheduler
                            .enqueueImmediate(
                                applicationContext,
                            )

                        NotificationSyncScheduler
                            .enqueueNow(
                                applicationContext,
                            )

                        MobileRecoveryCoordinator.enqueue(
                            applicationContext,
                            MobileRecoveryCoordinator.Cause.NETWORK_AVAILABLE,
                        )
                    }

                    override fun onLost(network: Network) {
                        networkAvailable.value = connectivity.activeNetwork?.let { it != network } ?: false
                    }

                    override fun onCapabilitiesChanged(
                        network: Network,
                        networkCapabilities: NetworkCapabilities,
                    ) {
                        if (networkCapabilities.hasCapability(
                                NetworkCapabilities.NET_CAPABILITY_VALIDATED,
                            )) {
                            MobileRecoveryCoordinator.enqueue(
                                applicationContext,
                                MobileRecoveryCoordinator.Cause.NETWORK_VALIDATED,
                            )
                        }
                    }
                }

            connectivity
                .registerDefaultNetworkCallback(
                    networkCallback,
                )

            networkAvailable.value = connectivity.activeNetwork != null
            callback =
                networkCallback

            started =
                true
        }
    }
}
