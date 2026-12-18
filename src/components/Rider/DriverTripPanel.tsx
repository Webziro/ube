'use client';

import React, { useState } from 'react';
import { useRideStore } from '@/store/useRideStore';
import { useAuthStore } from '@/store/useAuthStore';
import { apiService } from '@/services/api';
import {
    Navigation,
    MapPin,
    CheckCircle2,
    Phone,
    MessageSquare,
    Key,
    ArrowRight,
    Lock,
} from 'lucide-react';

export default function DriverTripPanel() {
    const {
        status,
        pickup,
        dropoff,
        passengerInfo,
        driverArrived,
        startTrip,
        completeTrip,
    } = useRideStore();

    const { isAuthenticated, setAuthModalOpen } = useAuthStore();
    const [enteredPin, setEnteredPin] = useState('');
    const [pinError, setPinError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const passengerName = passengerInfo?.name || 'Ube Passenger';
    const passengerPhone = passengerInfo?.phone || '';
    const passengerRating = passengerInfo?.rating?.toFixed(2) || '5.00';
    const initials = passengerName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    const checkDriverAuth = (): boolean => {
        if (!isAuthenticated) {
            setAuthModalOpen(true, 'login', 'driver');
            return false;
        }
        return true;
    };

    const handleVerifyPinAndStart = async () => {
        if (!checkDriverAuth()) return;
        const cleanPin = enteredPin.trim();
        if (cleanPin.length !== 4) {
            setPinError('Please enter the 4-digit PIN shown on the passenger screen.');
            return;
        }

        setBusy(true);
        setPinError(null);
        const res = await apiService.updateStatus('IN_TRIP', undefined, cleanPin);
        setBusy(false);

        if (res.ok && res.success) {
            startTrip();
        } else {
            setPinError(res.message || 'Invalid 4-digit PIN. Verify with the passenger.');
        }
    };

    const handleDriverArrived = async () => {
        if (!checkDriverAuth()) return;
        setBusy(true);
        const res = await apiService.updateStatus('ARRIVED_AT_PICKUP');
        setBusy(false);
        if (res.ok) driverArrived();
    };

    const handleCompleteTrip = async () => {
        if (!checkDriverAuth()) return;
        setBusy(true);
        const res = await apiService.updateStatus('COMPLETED');
        setBusy(false);
        if (res.ok) completeTrip();
    };

    return (
        <div className="w-full bg-white border-t border-zinc-200 shadow-2xl p-5 flex flex-col gap-4">
            {!isAuthenticated && (
                <div className="bg-amber-50 border border-amber-300 p-2.5 rounded-lg flex items-center justify-between text-xs font-mono text-amber-900">
                    <div className="flex items-center gap-2">
                        <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Logged out: Sign in to verify PIN & complete trip</span>
                    </div>
                    <button
                        onClick={() => setAuthModalOpen(true, 'login', 'driver')}
                        className="px-2.5 py-1 bg-black text-white font-bold rounded text-[11px] uppercase"
                    >
                        Sign In
                    </button>
                </div>
            )}

            {/* Active Step Indicator */}
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
                <div>
                    <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest font-bold">
                        DRIVER NAVIGATION STEP
                    </div>
                    <h3 className="font-mono text-base font-black uppercase text-black">
                        {status === 'ACCEPTED' && 'Step 1: Navigating to Pickup'}
                        {status === 'ARRIVED_AT_PICKUP' && 'Step 2: Waiting for Passenger'}
                        {status === 'IN_TRIP' && 'Step 3: En Route to Destination'}
                    </h3>
                </div>
            </div>

            {/* Real Passenger Profile Strip */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-black text-white font-mono font-bold flex items-center justify-center text-sm border border-black">
                        {initials || 'UP'}
                    </div>
                    <div>
                        <div className="font-bold text-sm text-black flex items-center gap-1.5">
                            <span>{passengerName}</span>
                            <span className="text-xs text-amber-500 font-mono">★ {passengerRating}</span>
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500">Verified Passenger</div>
                    </div>
                </div>

                {passengerPhone && !passengerPhone.startsWith('google_') && (
                    <div className="flex items-center gap-2">
                        <a
                            href={`tel:${passengerPhone}`}
                            className="p-2 rounded bg-black text-white hover:bg-zinc-800 transition-colors"
                            title={`Call ${passengerName}`}
                        >
                            <Phone className="w-3.5 h-3.5" />
                        </a>
                        <a
                            href={`sms:${passengerPhone}`}
                            className="p-2 rounded bg-zinc-200 text-black hover:bg-zinc-300 transition-colors"
                            title={`SMS ${passengerName}`}
                        >
                            <MessageSquare className="w-3.5 h-3.5" />
                        </a>
                    </div>
                )}
            </div>

            {/* Target Address Card */}
            <div className="bg-zinc-950 text-white p-3.5 rounded-lg flex items-center justify-between border border-zinc-800">
                <div className="flex items-start gap-2.5">
                    {status === 'ACCEPTED' ? (
                        <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                        <Navigation className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                        <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest">
                            {status === 'ACCEPTED' ? 'PICKUP ADDRESS' : 'DROP OFF DESTINATION'}
                        </div>
                        <div className="text-xs font-bold text-white">
                            {status === 'ACCEPTED' ? pickup.name : dropoff.name}
                        </div>
                        <div className="text-[10px] text-zinc-400">
                            {status === 'ACCEPTED' ? pickup.address : dropoff.address}
                        </div>
                    </div>
                </div>
            </div>

            {/* Step Specific Action CTAs */}
            {status === 'ACCEPTED' && (
                <button
                    onClick={handleDriverArrived}
                    disabled={busy}
                    className="w-full py-3.5 bg-black hover:bg-zinc-800 disabled:opacity-50 text-white font-mono font-bold text-xs uppercase tracking-wider rounded-lg flex items-center justify-center gap-2 shadow-lg transition-all border border-black"
                >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    {busy ? 'UPDATING...' : 'I HAVE ARRIVED AT PICKUP'}
                </button>
            )}

            {status === 'ARRIVED_AT_PICKUP' && (
                <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                            <Key className="w-4 h-4 text-zinc-400 absolute left-3 top-3" />
                            <input
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                placeholder="Enter passenger 4-digit PIN"
                                value={enteredPin}
                                onChange={(e) => setEnteredPin(e.target.value.replace(/\D/g, ''))}
                                className={`w-full pl-9 pr-3 py-2.5 bg-zinc-50 border rounded-lg font-mono text-sm tracking-widest focus:outline-none focus:border-black ${
                                    pinError ? 'border-red-500' : 'border-zinc-300'
                                }`}
                            />
                        </div>
                        <button
                            onClick={handleVerifyPinAndStart}
                            disabled={busy}
                            className="py-2.5 px-5 bg-black hover:bg-zinc-800 disabled:opacity-50 text-white font-mono font-bold text-xs uppercase tracking-wider rounded-lg flex items-center gap-1.5 shadow-md border border-black"
                        >
                            <span>{busy ? '...' : 'START TRIP'}</span>
                            <ArrowRight className="w-4 h-4" />
                        </button>
                    </div>
                    {pinError && <p className="text-[11px] font-mono text-red-600">{pinError}</p>}
                </div>
            )}

            {status === 'IN_TRIP' && (
                <button
                    onClick={handleCompleteTrip}
                    disabled={busy}
                    className="w-full py-3.5 bg-black hover:bg-zinc-800 disabled:opacity-50 text-white font-mono font-bold text-xs uppercase tracking-wider rounded-lg flex items-center justify-center gap-2 shadow-lg transition-all border border-black"
                >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    {busy ? 'SETTLING FARE...' : 'COMPLETE TRIP & SETTLE FARE'}
                </button>
            )}
        </div>
    );
}
