'use client';

import React, { useState, useEffect } from 'react';
import { useRideStore } from '@/store/useRideStore';
import { useAuthStore } from '@/store/useAuthStore';
import { apiService } from '@/services/api';
import { VehicleTier } from '@/types/ride';
import MapEngine from '@/components/Map/MapEngine';
import UberLandingPage from '@/components/Landing/UberLandingPage';
import SearchingOverlay from './SearchingOverlay';
import TripActiveDrawer from './TripActiveDrawer';
import TripCompletedModal from './TripCompletedModal';
import ChooseRiderModal, { RiderInfo } from './ChooseRiderModal';
import DateTimePickerModal from './DateTimePickerModal';
import {
    Clock,
    User as UserIcon,
    ChevronDown,
    Search as SearchIcon,
    Key,
    Sparkles,
    Car,
    Star,
    Award,
    ArrowUpDown,
    AlertCircle,
} from 'lucide-react';

import { calculateDynamicFare } from '@/constants/pricing';
import LocationAutocompleteInput from './LocationAutocompleteInput';

export default function UserDashboard() {
    const {
        status,
        ratingModalOpen,
        pickup,
        setPickup,
        dropoff,
        setDropoff,
        selectedTier,
        setSelectedTier,
        distanceKm,
        durationMins,
        pinCode,
        requestRide,
    } = useRideStore();
    const { isAuthenticated, setAuthModalOpen } = useAuthStore();

    const [pickupQuery, setPickupQuery] = useState(pickup.name || '');
    const [dropoffQuery, setDropoffQuery] = useState(dropoff.name || '');
    const [bookingError, setBookingError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const [isRiderModalOpen, setIsRiderModalOpen] = useState(false);
    const [isDateModalOpen, setIsDateModalOpen] = useState(false);
    const [riderInfo, setRiderInfo] = useState<RiderInfo>({
        isForSelf: true,
        name: 'Me',
        phone: '',
    });
    const [pickupTimeLabel, setPickupTimeLabel] = useState('Pickup now');

    useEffect(() => {
        if (pickup.name) setPickupQuery(pickup.name);
    }, [pickup.name]);

    useEffect(() => {
        if (dropoff.name) setDropoffQuery(dropoff.name);
    }, [dropoff.name]);

    const handleSwapLocations = () => {
        const tempName = pickupQuery;
        const tempLoc = pickup;
        setPickupQuery(dropoffQuery);
        setPickup(dropoff);
        setDropoffQuery(tempName);
        setDropoff(tempLoc);
    };

    const rideTiers: {
        id: VehicleTier;
        name: string;
        tag: string;
        price: number;
        eta: string;
        seats: string;
        icon: React.ElementType;
    }[] = [
        {
            id: 'Ube Go',
            name: 'Ube Go',
            tag: 'Popular & Fast',
            price: calculateDynamicFare('Ube Go', distanceKm, durationMins, pickup),
            eta: '3 mins away',
            seats: '4 Seats',
            icon: Car,
        },
        {
            id: 'Ube Comfort',
            name: 'Ube Comfort',
            tag: 'Top Rated Drivers',
            price: calculateDynamicFare('Ube Comfort', distanceKm, durationMins, pickup),
            eta: '2 mins away',
            seats: '4 Seats',
            icon: Star,
        },
        {
            id: 'Ube Exec',
            name: 'Ube Exec',
            tag: 'Luxury Sedans',
            price: calculateDynamicFare('Ube Exec', distanceKm, durationMins, pickup),
            eta: '5 mins away',
            seats: '4 Seats',
            icon: Award,
        },
    ];

    const handleSearchRide = async () => {
        setBookingError(null);
        if (!isAuthenticated) {
            setAuthModalOpen(true, 'login', 'passenger');
            return;
        }

        if (!pickupQuery.trim()) {
            setBookingError('Please select a pickup location in Lagos or Abuja.');
            return;
        }

        if (!dropoffQuery.trim()) {
            setBookingError('Please enter a dropoff destination.');
            return;
        }

        setSubmitting(true);
        const computedFare = calculateDynamicFare(selectedTier, distanceKm, durationMins, pickup);

        const res = await apiService.requestRide({
            pickup: { lat: pickup.lat, lng: pickup.lng, name: pickupQuery, address: pickup.address || pickupQuery },
            dropoff: { lat: dropoff.lat, lng: dropoff.lng, name: dropoffQuery, address: dropoff.address || dropoffQuery },
            selectedTier,
            estimatedFare: computedFare,
            distanceKm,
        });
        setSubmitting(false);

        if (res?.success) {
            requestRide();
        } else {
            setBookingError(res?.message || 'Unable to request ride. Please verify your pickup and dropoff.');
        }
    };

    if (!isAuthenticated) {
        return (
            <UberLandingPage
                onStartBooking={() => setAuthModalOpen(true, 'login', 'passenger')}
            />
        );
    }

    return (
        <div className="w-full h-[calc(100vh-4rem)] bg-white overflow-hidden font-sans text-black flex flex-col p-4 md:p-6 lg:p-8">
            <div className="max-w-7xl w-full mx-auto flex-1 grid grid-cols-1 md:grid-cols-12 gap-6 h-full items-stretch">
                {/* LEFT: "Get a ride" Card / Ride State Card */}
                <div className="md:col-span-5 lg:col-span-4 flex flex-col gap-4 z-10 overflow-y-auto">
                    {status === 'IDLE' && (
                        <div className="bg-white border border-zinc-200/80 rounded-3xl p-6 shadow-xl flex flex-col gap-4 animate-in fade-in duration-300">
                            <h2 className="text-3xl font-black text-black tracking-tight">Get a ride</h2>

                            {bookingError && (
                                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium flex items-center gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0" />
                                    <span>{bookingError}</span>
                                </div>
                            )}

                            <LocationAutocompleteInput
                                value={pickupQuery}
                                onChange={(val) => {
                                    setBookingError(null);
                                    setPickupQuery(val);
                                }}
                                onSelectLocation={(loc) => {
                                    setBookingError(null);
                                    setPickupQuery(loc.name);
                                    setPickup(loc);
                                }}
                                placeholder="Pickup location (Lagos / Abuja)"
                                iconType="pickup"
                            />

                            <LocationAutocompleteInput
                                value={dropoffQuery}
                                onChange={(val) => {
                                    setBookingError(null);
                                    setDropoffQuery(val);
                                }}
                                onSelectLocation={(loc) => {
                                    setBookingError(null);
                                    setDropoffQuery(loc.name);
                                    setDropoff(loc);
                                }}
                                placeholder="Dropoff location (Lagos / Abuja)"
                                iconType="dropoff"
                                rightAction={
                                    <button
                                        type="button"
                                        onClick={handleSwapLocations}
                                        className="p-1.5 rounded-full bg-black text-white hover:bg-zinc-800 transition"
                                        title="Swap pickup and dropoff"
                                    >
                                        <ArrowUpDown className="w-3.5 h-3.5" />
                                    </button>
                                }
                            />

                            <div className="flex items-center gap-2 pt-1">
                                <button
                                    onClick={() => setIsDateModalOpen(true)}
                                    className="bg-zinc-100 hover:bg-zinc-200 px-4 py-2.5 rounded-2xl text-xs font-bold text-black flex items-center gap-2 transition"
                                >
                                    <Clock className="w-3.5 h-3.5 text-black" />
                                    <span>{pickupTimeLabel}</span>
                                    <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
                                </button>

                                <button
                                    onClick={() => setIsRiderModalOpen(true)}
                                    className="bg-zinc-100 hover:bg-zinc-200 px-4 py-2.5 rounded-2xl text-xs font-bold text-black flex items-center gap-2 transition"
                                >
                                    <UserIcon className="w-3.5 h-3.5 text-black" />
                                    <span>
                                        {riderInfo.isForSelf ? 'For me' : `For ${riderInfo.name.split(' ')[0]}`}
                                    </span>
                                    <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
                                </button>
                            </div>

                            <div className="space-y-2 pt-2 border-t border-zinc-100">
                                <div className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                                    Choose Ride Option
                                </div>
                                <div className="space-y-2">
                                    {rideTiers.map((tier) => {
                                        const isSelected = selectedTier === tier.id;
                                        const IconComp = tier.icon;
                                        return (
                                            <div
                                                key={tier.id}
                                                onClick={() => setSelectedTier(tier.id)}
                                                className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${
                                                    isSelected
                                                        ? 'border-2 border-black bg-black text-white shadow-md'
                                                        : 'border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-black'
                                                }`}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div
                                                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold ${
                                                            isSelected
                                                                ? 'bg-zinc-800 text-white'
                                                                : 'bg-zinc-200 text-black'
                                                        }`}
                                                    >
                                                        <IconComp className="w-5 h-5" />
                                                    </div>
                                                    <div>
                                                        <div className="font-bold text-sm leading-tight">
                                                            {tier.name}
                                                        </div>
                                                        <div
                                                            className={`text-xs font-medium ${
                                                                isSelected ? 'text-zinc-300' : 'text-zinc-500'
                                                            }`}
                                                        >
                                                            {tier.tag} • {tier.eta} • {tier.seats}
                                                        </div>
                                                    </div>
                                                </div>
                                                <span className="font-bold text-base">₦{tier.price.toLocaleString()}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <button
                                onClick={handleSearchRide}
                                disabled={submitting}
                                className="w-full py-4 bg-black hover:bg-zinc-800 disabled:opacity-50 text-white font-bold text-base rounded-2xl transition shadow-lg mt-2 flex items-center justify-center gap-2"
                            >
                                <SearchIcon className="w-4 h-4" />
                                <span>{submitting ? 'Dispatching...' : `Request ${selectedTier}`}</span>
                            </button>
                        </div>
                    )}

                    {status === 'SEARCHING' && <SearchingOverlay />}

                    {(status === 'ACCEPTED' ||
                        status === 'ARRIVED_AT_PICKUP' ||
                        status === 'IN_TRIP') && (
                        <div className="bg-white border border-zinc-200 rounded-3xl p-5 shadow-xl space-y-4 animate-in fade-in duration-300">
                            <TripActiveDrawer />
                        </div>
                    )}
                </div>

                {/* RIGHT: Map Canvas with Rounded Corners */}
                <div className="md:col-span-7 lg:col-span-8 relative rounded-3xl overflow-hidden border border-zinc-200/80 shadow-lg min-h-[400px] h-full">
                    <div className="absolute inset-0 z-0">
                        <MapEngine interactive={true} />
                    </div>

                    {status === 'ARRIVED_AT_PICKUP' && (
                        <div className="absolute top-4 left-4 right-4 z-10 flex justify-center pointer-events-none">
                            <div className="bg-amber-400 text-black font-mono text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 border border-black animate-bounce pointer-events-auto">
                                <Key className="w-4 h-4 shrink-0" />
                                <span>Driver Arrived! Share PIN with Driver: </span>
                                <span className="bg-black text-amber-400 px-2.5 py-0.5 rounded tracking-widest text-sm font-bold">
                                    {pinCode}
                                </span>
                            </div>
                        </div>
                    )}

                    {status === 'IN_TRIP' && (
                        <div className="absolute top-4 left-4 right-4 z-10 flex justify-center pointer-events-none">
                            <div className="bg-black text-white font-mono text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 border border-zinc-700 animate-pulse pointer-events-auto">
                                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                                <span>Trip in Progress to {dropoff.name}</span>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <ChooseRiderModal
                isOpen={isRiderModalOpen}
                onClose={() => setIsRiderModalOpen(false)}
                onSelectRider={(rider) => setRiderInfo(rider)}
                currentRider={riderInfo}
            />

            <DateTimePickerModal
                isOpen={isDateModalOpen}
                onClose={() => setIsDateModalOpen(false)}
                onSelectDateTime={(dateTimeStr) => setPickupTimeLabel(dateTimeStr)}
            />

            {ratingModalOpen && <TripCompletedModal />}
        </div>
    );
}
