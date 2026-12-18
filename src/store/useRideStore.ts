import { create } from 'zustand';
import {
    RideStatus,
    LocationPoint,
    VehicleTier,
    RiderProfile,
    UserRole,
    TripReceipt,
} from '@/types/ride';
import { MOCK_DRIVER } from '@/constants/locations';
import { calculateDynamicFare } from '@/constants/pricing';

export function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
            Math.cos((lat2 * Math.PI) / 180) *
            Math.sin(dLon / 2) *
            Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c * 10) / 10;
}

export function calculateHeading(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const y = Math.sin(dLon) * Math.cos((lat2 * Math.PI) / 180);
    const x =
        Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
        Math.sin((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.cos(dLon);
    const brng = (Math.atan2(y, x) * 180) / Math.PI;
    return (brng + 360) % 360;
}

export function calculateFare(
    tierId: VehicleTier,
    distanceKm: number,
    durationMins?: number,
    location?: LocationPoint
): number {
    const duration = durationMins ?? Math.round(distanceKm * 3.5);
    return calculateDynamicFare(tierId, distanceKm, duration, location);
}

interface RideStoreState {
    rideId: string | null;
    status: RideStatus;
    activeRole: UserRole;
    pickup: LocationPoint;
    dropoff: LocationPoint;
    selectedTier: VehicleTier;
    estimatedFare: number;
    distanceKm: number;
    durationMins: number;
    passengerInfo: { id: string; name: string; phone: string; rating: number } | null;

    driverLocation: { lat: number; lng: number };
    driverHeading: number;
    driverIsOnline: boolean;
    driverProfile: RiderProfile;
    pinCode: string;
    driverEarnings: number;
    driverCompletedTrips: number;

    searchTimer: number;
    dispatchTimer: number;
    simSpeed: number;
    ratingModalOpen: boolean;
    lastReceipt: TripReceipt | null;

    setRole: (role: UserRole) => void;
    setPickup: (loc: LocationPoint) => void;
    setDropoff: (loc: LocationPoint) => void;
    setSelectedTier: (tier: VehicleTier) => void;
    requestRide: () => void;
    cancelRide: () => void;
    acceptDispatch: () => void;
    declineDispatch: () => void;
    driverArrived: () => void;
    startTrip: () => void;
    completeTrip: () => void;
    resetState: () => void;
    toggleDriverOnline: () => void;
    setSimSpeed: (speed: number) => void;
    tickRiderPosition: () => void;
    setRatingModalOpen: (open: boolean) => void;
    syncFromBroadcast: (partial: Partial<RideStoreState>) => void;
}

let syncChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
        syncChannel = new BroadcastChannel('ube_ride_sync');
    } catch {
        // Ignore if unsupported
    }
}

const INITIAL_DRIVER_LOC = { lat: 6.4385, lng: 3.4112 };

const emptyPickup: LocationPoint = {
    lat: 6.4281,
    lng: 3.4219,
    name: '',
    address: '',
};

const emptyDropoff: LocationPoint = {
    lat: 6.4474,
    lng: 3.4723,
    name: '',
    address: '',
};

export const useRideStore = create<RideStoreState>((set, get) => {
    const broadcastStateChange = (updates: Partial<RideStoreState>) => {
        if (syncChannel) {
            try {
                syncChannel.postMessage(updates);
            } catch {
                // Ignore
            }
        }
    };

    return {
        rideId: null,
        status: 'IDLE',
        activeRole: 'passenger',
        pickup: emptyPickup,
        dropoff: emptyDropoff,
        selectedTier: 'Ube Go',
        estimatedFare: 0,
        distanceKm: 0,
        durationMins: 0,
        passengerInfo: null,

        driverLocation: INITIAL_DRIVER_LOC,
        driverHeading: 45,
        driverIsOnline: true,
        driverProfile: MOCK_DRIVER,
        pinCode: '',
        driverEarnings: 0,
        driverCompletedTrips: 0,

        searchTimer: 15,
        dispatchTimer: 15,
        simSpeed: 1,
        ratingModalOpen: false,
        lastReceipt: null,

        setRole: (role) => set({ activeRole: role }),

        setPickup: (loc) => {
            const { dropoff, selectedTier } = get();
            const dist = calculateDistance(loc.lat, loc.lng, dropoff.lat, dropoff.lng);
            const duration = Math.round(dist * 3.5);
            const fare = calculateFare(selectedTier, dist, duration, loc);
            const updates = { pickup: loc, distanceKm: dist, durationMins: duration, estimatedFare: fare };
            set(updates);
            broadcastStateChange(updates);
        },

        setDropoff: (loc) => {
            const { pickup, selectedTier } = get();
            const dist = calculateDistance(pickup.lat, pickup.lng, loc.lat, loc.lng);
            const duration = Math.round(dist * 3.5);
            const fare = calculateFare(selectedTier, dist, duration, pickup);
            const updates = { dropoff: loc, distanceKm: dist, durationMins: duration, estimatedFare: fare };
            set(updates);
            broadcastStateChange(updates);
        },

        setSelectedTier: (tier) => {
            const { distanceKm, durationMins, pickup } = get();
            const fare = calculateFare(tier, distanceKm, durationMins, pickup);
            const updates = { selectedTier: tier, estimatedFare: fare };
            set(updates);
            broadcastStateChange(updates);
        },

        requestRide: () => {
            const updates = {
                status: 'SEARCHING' as RideStatus,
                searchTimer: 15,
                dispatchTimer: 15,
            };
            set(updates);
            broadcastStateChange(updates);
        },

        cancelRide: () => {
            const updates = {
                rideId: null,
                status: 'IDLE' as RideStatus,
                passengerInfo: null,
                driverLocation: INITIAL_DRIVER_LOC,
            };
            set(updates);
            broadcastStateChange(updates);
        },

        acceptDispatch: () => {
            const updates = { status: 'ACCEPTED' as RideStatus };
            set(updates);
            broadcastStateChange(updates);
        },

        declineDispatch: () => {
            const updates = { status: 'SEARCHING' as RideStatus, dispatchTimer: 15 };
            set(updates);
            broadcastStateChange(updates);
        },

        driverArrived: () => {
            const { pickup } = get();
            const updates = {
                status: 'ARRIVED_AT_PICKUP' as RideStatus,
                driverLocation: { lat: pickup.lat, lng: pickup.lng },
            };
            set(updates);
            broadcastStateChange(updates);
        },

        startTrip: () => {
            const updates = { status: 'IN_TRIP' as RideStatus };
            set(updates);
            broadcastStateChange(updates);
        },

        completeTrip: () => {
            const { estimatedFare, distanceKm, durationMins, driverEarnings, driverCompletedTrips, dropoff } =
                get();
            const receipt: TripReceipt = {
                baseFare: Math.round(estimatedFare * 0.35),
                distanceKm,
                durationMins,
                distanceFare: Math.round(estimatedFare * 0.55),
                serviceFee: Math.round(estimatedFare * 0.1),
                totalFare: estimatedFare,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            };

            const updates = {
                status: 'COMPLETED' as RideStatus,
                driverLocation: { lat: dropoff.lat, lng: dropoff.lng },
                driverEarnings: driverEarnings + estimatedFare,
                driverCompletedTrips: driverCompletedTrips + 1,
                ratingModalOpen: true,
                lastReceipt: receipt,
            };
            set(updates);
            broadcastStateChange(updates);
        },

        resetState: () => {
            const updates = {
                rideId: null,
                status: 'IDLE' as RideStatus,
                passengerInfo: null,
                driverLocation: INITIAL_DRIVER_LOC,
                driverHeading: 45,
                ratingModalOpen: false,
                lastReceipt: null,
                pinCode: '',
            };
            set(updates);
            broadcastStateChange(updates);
        },

        toggleDriverOnline: () => {
            const { driverIsOnline } = get();
            const updates = { driverIsOnline: !driverIsOnline };
            set(updates);
            broadcastStateChange(updates);
        },

        setSimSpeed: (speed) => set({ simSpeed: speed }),

        setRatingModalOpen: (open) => set({ ratingModalOpen: open }),

        tickRiderPosition: () => {
            // Live GPS streaming is now handled via navigator.geolocation.watchPosition in RiderDashboard
        },

        syncFromBroadcast: (partial) => {
            set((state) => ({ ...state, ...partial }));
        },
    };
});

if (syncChannel) {
    syncChannel.onmessage = (event) => {
        if (event.data) {
            useRideStore.getState().syncFromBroadcast(event.data);
        }
    };
}
