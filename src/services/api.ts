import { useRideStore } from '@/store/useRideStore';
import { useWalletStore } from '@/store/useWalletStore';
import { LocationPoint, VehicleTier, RideStatus } from '@/types/ride';
import { buildSecureHeaders } from '@/lib/csrfClient';

class ApiService {
    private sseSource: EventSource | null = null;
    private pollingInterval: NodeJS.Timeout | null = null;

    public initRealtimeGateway() {
        if (typeof window === 'undefined') return;

        // 0. Immediately restore any active ride from MongoDB (survives page refresh!)
        const initRole = useRideStore.getState().activeRole;
        const initUrl = initRole === 'driver' ? '/api/rides/active?mode=driver' : '/api/rides/active';
        fetch(initUrl, { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (data?.success && data.ride) {
                    this.syncRideFromServer(data.ride);
                }
            })
            .catch(() => {});

        // 1. Initialize EventSource SSE Gateway
        if (!this.sseSource) {
            try {
                this.sseSource = new EventSource('/api/gateway');

                this.sseSource.onmessage = (event) => {
                    try {
                        const data = JSON.parse(event.data);

                        if (data.event === 'CONNECTED') {
                            if (data.activeRide) {
                                // Only sync if there's a real active ride on the server
                                this.syncRideFromServer(data.activeRide);
                            }
                        } else if (data.event === 'RIDE_REQUESTED' && data.payload) {
                            this.syncRideFromServer(data.payload);
                        } else if (data.event === 'DISPATCH_ACCEPTED' && data.payload) {
                            this.syncRideFromServer(data.payload);
                        } else if (data.event === 'RIDE_STATUS_UPDATED' && data.payload) {
                            this.syncRideFromServer(data.payload);
                        } else if (data.event === 'RIDE_CANCELLED') {
                            useRideStore.getState().resetState();
                        }
                    } catch (err) {
                        console.error('SSE Message parse error:', err);
                    }
                };

                this.sseSource.onerror = () => {
                    // Gateway reconnecting silently
                };
            } catch (e) {
                console.error('Failed to initialize SSE Gateway:', e);
            }
        }

        // 2. Start HTTP Polling — drivers poll while online & IDLE to receive incoming dispatches;
        // passengers poll whenever a ride is in progress.
        if (!this.pollingInterval) {
            this.pollingInterval = setInterval(async () => {
                try {
                    const rideState = useRideStore.getState();
                    const isDriverListening =
                        rideState.activeRole === 'driver' && rideState.driverIsOnline;

                    if (!isDriverListening && rideState.status === 'IDLE') return;

                    const activeUrl =
                        rideState.activeRole === 'driver'
                            ? '/api/rides/active?mode=driver'
                            : '/api/rides/active';
                    const res = await fetch(activeUrl, { credentials: 'include' });
                    if (res.ok) {
                        const data = await res.json();
                        if (data.success && data.ride) {
                            this.syncRideFromServer(data.ride);
                        } else if (data.success && !data.ride && rideState.status !== 'IDLE' && rideState.status !== 'COMPLETED') {
                            // Server has no active ride (e.g. cancelled by the other party)
                            rideState.resetState();
                        }
                    }
                } catch {
                    // Ignore network polling glitches
                }
            }, 2000);
        }
    }

    private syncRideFromServer(ride: any) {
        if (!ride) return;
        const store = useRideStore.getState();

        const newStatus = ride.status as RideStatus;
        if (newStatus === 'CANCELLED' || newStatus === 'IDLE') {
            store.resetState();
            return;
        }

        const isNowCompleted = newStatus === 'COMPLETED' && store.status !== 'COMPLETED';

        store.syncFromBroadcast({
            rideId: ride.id || store.rideId,
            status: newStatus,
            pickup: ride.pickup,
            dropoff: ride.dropoff,
            selectedTier: ride.selectedTier,
            estimatedFare: ride.estimatedFare,
            distanceKm: ride.distanceKm,
            durationMins: ride.durationMins,
            driverLocation: ride.driverLocation || store.driverLocation,
            driverProfile: ride.driverInfo || store.driverProfile,
            passengerInfo: ride.passengerInfo || store.passengerInfo,
            pinCode: ride.pinCode || store.pinCode,
            lastReceipt: ride.receipt
                ? {
                      baseFare: ride.receipt.baseFare ?? Math.round((ride.receipt.totalFare || 0) * 0.35),
                      distanceFare: ride.receipt.distanceFare ?? ride.receipt.distanceCharge ?? Math.round((ride.receipt.totalFare || 0) * 0.55),
                      serviceFee: ride.receipt.serviceFee ?? Math.round((ride.receipt.totalFare || 0) * 0.1),
                      totalFare: ride.receipt.totalFare ?? ride.estimatedFare,
                      distanceKm: ride.receipt.distanceKm ?? ride.distanceKm,
                      durationMins: ride.receipt.durationMins ?? ride.durationMins,
                      timestamp: ride.receipt.timestamp ?? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  }
                : store.lastReceipt,
            ratingModalOpen: newStatus === 'COMPLETED',
        });

        // Deduct fare from wallet if ride just completed
        if (isNowCompleted && ride.estimatedFare) {
            const walletStore = useWalletStore.getState();
            if (walletStore.paymentMethod === 'wallet') {
                walletStore.deductFunds(ride.estimatedFare, `Ride Fare (${ride.selectedTier})`);
            }
        }
    }

    public async requestRide(params: {
        pickup: LocationPoint;
        dropoff: LocationPoint;
        selectedTier: VehicleTier;
        estimatedFare: number;
        distanceKm: number;
    }) {
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/rides/request', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify(params),
            });
            const data = await res.json();
            if (data.ride) {
                this.syncRideFromServer(data.ride);
            }
            return data;
        } catch (e) {
            console.error('API requestRide fallback to local store action', e);
            useRideStore.getState().requestRide();
            return { success: true };
        }
    }

    public async acceptDispatch(rideId?: string) {
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch(`/api/rides/${rideId || 'active'}/accept`, {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify({}),
            });
            const data = await res.json();
            if (res.ok && data.ride) {
                this.syncRideFromServer(data.ride);
            }
            return { ...data, ok: res.ok };
        } catch {
            return { success: false, ok: false, message: 'Network error accepting dispatch.' };
        }
    }

    public async updateStatus(
        status: RideStatus,
        driverLocation?: { lat: number; lng: number },
        pinCode?: string
    ) {
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/rides/active/status', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify({ status, driverLocation, pinCode }),
            });
            const data = await res.json();
            if (res.ok && data.ride) {
                this.syncRideFromServer(data.ride);
            }
            return { ...data, ok: res.ok };
        } catch {
            return { success: false, ok: false, message: 'Network error updating trip status.' };
        }
    }

    public async cancelRide() {
        try {
            const headers = await buildSecureHeaders();
            await fetch('/api/rides/active/status', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify({ status: 'CANCELLED' }),
            });
        } catch (e) {
            console.error('Cancel ride API failed:', e);
        }
        useRideStore.getState().resetState();
    }
}

export const apiService = new ApiService();
