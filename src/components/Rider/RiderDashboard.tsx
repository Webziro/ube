'use client';

import React, { useEffect, useState, useRef } from 'react';
import { useRideStore } from '@/store/useRideStore';
import { useAuthStore } from '@/store/useAuthStore';
import { buildSecureHeaders } from '@/lib/csrfClient';
import MapEngine from '@/components/Map/MapEngine';
import DispatchModal from './DispatchModal';
import DriverTripPanel from './DriverTripPanel';
import EarningsWidget from './EarningsWidget';
import TripCompletedModal from '@/components/User/TripCompletedModal';
import { ShieldCheck, AlertTriangle, X, Bell, Upload } from 'lucide-react';

function playDispatchChime() {
    try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const notes = [880, 1174.66, 1318.5];
        notes.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.18, ctx.currentTime + i * 0.14);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.28);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(ctx.currentTime + i * 0.14);
            osc.stop(ctx.currentTime + i * 0.14 + 0.3);
        });
    } catch {
        // Browser autoplay policy may block audio before first click
    }
}

export default function RiderDashboard() {
    const { status, rideId, pickup, dropoff, ratingModalOpen, driverIsOnline, syncFromBroadcast } = useRideStore();
    const { isAuthenticated, currentUser } = useAuthStore();

    const [kycStatus, setKycStatus] = useState<string>('PENDING');
    const [showKycModal, setShowKycModal] = useState(false);
    const [licenseNumber, setLicenseNumber] = useState('');
    const [ninNumber, setNinNumber] = useState('');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [passportPhotoUrl, setPassportPhotoUrl] = useState('');
    const [kycCity, setKycCity] = useState<'Lagos' | 'Abuja'>('Lagos');
    const [kycSaving, setKycSaving] = useState(false);
    const [kycMsg, setKycMsg] = useState<string | null>(null);
    const [rideNotice, setRideNotice] = useState<string | null>(null);
    const lastNotifiedRideId = useRef<string | null>(null);

    // Load driver KYC profile from MongoDB
    useEffect(() => {
        if (!isAuthenticated) return;
        fetch('/api/driver/profile', { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (data?.success && data.profile) {
                    setKycStatus(data.profile.kycStatus || 'PENDING');
                    if (data.profile.licenseNumber) setLicenseNumber(data.profile.licenseNumber);
                    if (data.profile.ninNumber) setNinNumber(data.profile.ninNumber);
                    if (data.profile.phoneNumber) setPhoneNumber(data.profile.phoneNumber);
                    if (data.profile.passportPhotoUrl) setPassportPhotoUrl(data.profile.passportPhotoUrl);
                    if (data.profile.city === 'Abuja' || data.profile.city === 'Lagos') {
                        setKycCity(data.profile.city);
                    }
                } else if (currentUser?.phone && !currentUser.phone.startsWith('google_')) {
                    setPhoneNumber(currentUser.phone);
                }
            })
            .catch(() => {});
    }, [isAuthenticated, currentUser?.phone]);

    // Ring notification bell & display area notice whenever a new SEARCHING ride arrives
    useEffect(() => {
        if (status === 'SEARCHING' && driverIsOnline) {
            const key = rideId || `${pickup.name}-${dropoff.name}`;
            if (lastNotifiedRideId.current !== key) {
                lastNotifiedRideId.current = key;
                playDispatchChime();
                setRideNotice(`New ride request nearby: ${pickup.name || 'Pickup'} → ${dropoff.name || 'Destination'}`);
            }
        } else if (status === 'IDLE') {
            setRideNotice(null);
            lastNotifiedRideId.current = null;
        }
    }, [status, rideId, pickup.name, dropoff.name, driverIsOnline]);

    // Stream real device GPS coordinates to backend 2dsphere index when online
    useEffect(() => {
        if (!isAuthenticated || !driverIsOnline || typeof navigator === 'undefined' || !navigator.geolocation) {
            return;
        }

        let lastSentAt = 0;
        const watchId = navigator.geolocation.watchPosition(
            async (pos) => {
                const { latitude: lat, longitude: lng } = pos.coords;
                syncFromBroadcast({ driverLocation: { lat, lng } });

                const now = Date.now();
                if (now - lastSentAt < 5000) return;
                lastSentAt = now;

                try {
                    const headers = await buildSecureHeaders();
                    await fetch('/api/driver/location', {
                        method: 'POST',
                        headers,
                        credentials: 'include',
                        body: JSON.stringify({ lat, lng }),
                    });
                } catch {
                    // Ignore transient GPS upload errors
                }
            },
            () => {},
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
        );

        return () => navigator.geolocation.clearWatch(watchId);
    }, [isAuthenticated, driverIsOnline, syncFromBroadcast]);

    const handlePassportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                setPassportPhotoUrl(reader.result);
            }
        };
        reader.readAsDataURL(file);
    };

    const handleKycSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!passportPhotoUrl) {
            setKycMsg('Please upload a passport photograph.');
            return;
        }
        setKycSaving(true);
        setKycMsg(null);
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/driver/profile', {
                method: 'PATCH',
                headers,
                credentials: 'include',
                body: JSON.stringify({
                    licenseNumber,
                    ninNumber,
                    phoneNumber,
                    passportPhotoUrl,
                    city: kycCity,
                }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setKycStatus(data.profile?.kycStatus || 'PENDING');
                setKycMsg('KYC submitted! Waiting for Admin approval.');
                setTimeout(() => setShowKycModal(false), 1200);
            } else {
                setKycMsg(data.message || 'Unable to save KYC details.');
            }
        } catch {
            setKycMsg('Network error saving KYC details.');
        } finally {
            setKycSaving(false);
        }
    };

    const hasIncomingRide = status === 'SEARCHING' && driverIsOnline;

    return (
        <div className="relative w-full h-full flex flex-col flex-1 bg-zinc-100 overflow-hidden">
            {/* Full-Bleed Map Canvas */}
            <div className="absolute inset-0 z-0">
                <MapEngine interactive={true} />
            </div>

            {/* Floating Driver Status, Ringing Bell & KYC Banner */}
            <div className="absolute top-16 left-4 right-4 z-10 pointer-events-none flex flex-col items-center gap-2">
                <div className="bg-black/90 backdrop-blur text-white text-xs font-mono px-4 py-2 rounded-full border border-zinc-700 shadow-xl flex items-center gap-3 pointer-events-auto">
                    <span
                        className={`w-2.5 h-2.5 rounded-full ${
                            driverIsOnline ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'
                        }`}
                    />
                    <span>DRIVER CONSOLE:</span>
                    <span className="font-bold">
                        {driverIsOnline ? 'ONLINE & READY' : 'OFFLINE'}
                    </span>

                    {/* Live Ride Notification Bell */}
                    <button
                        type="button"
                        onClick={() => playDispatchChime()}
                        className={`relative p-1.5 rounded-full transition ${
                            hasIncomingRide
                                ? 'bg-emerald-500 text-black animate-bounce'
                                : 'bg-zinc-800 text-zinc-300 hover:text-white'
                        }`}
                        title={hasIncomingRide ? 'Incoming ride request!' : 'Ride notifications active'}
                    >
                        <Bell className="w-3.5 h-3.5" />
                        {hasIncomingRide && (
                            <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                                1
                            </span>
                        )}
                    </button>
                </div>

                {rideNotice && (
                    <div className="bg-emerald-600 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xl flex items-center gap-2 pointer-events-auto animate-pulse">
                        <Bell className="w-4 h-4 shrink-0" />
                        <span>{rideNotice}</span>
                    </div>
                )}

                {isAuthenticated && kycStatus !== 'APPROVED' && (
                    <div className="bg-amber-950/95 text-amber-200 text-xs px-4 py-2 rounded-xl border border-amber-700 shadow-lg flex items-center gap-3 pointer-events-auto">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>
                            KYC Status: <strong>{kycStatus}</strong> — Submit KYC & get Admin approval to accept rides.
                        </span>
                        <button
                            onClick={() => setShowKycModal(true)}
                            className="px-2.5 py-1 bg-amber-400 text-black font-bold rounded-lg text-[11px] hover:bg-amber-300 transition"
                        >
                            Complete KYC
                        </button>
                    </div>
                )}
            </div>

            {/* Bottom Drawer Options */}
            <div className="absolute bottom-0 left-0 right-0 z-20 max-w-xl mx-auto">
                {status === 'IDLE' && <EarningsWidget />}
                {(status === 'ACCEPTED' || status === 'ARRIVED_AT_PICKUP' || status === 'IN_TRIP') && (
                    <DriverTripPanel />
                )}
            </div>

            {/* Dispatch Incoming Notification Modal — visible even before KYC approval, but Accept is gated */}
            {hasIncomingRide && (
                <DispatchModal kycStatus={kycStatus} onOpenKyc={() => setShowKycModal(true)} />
            )}

            {/* Ride Completed Notification & Summary Modal */}
            {ratingModalOpen && <TripCompletedModal />}

            {/* Driver KYC Submission Modal (Passport Photo + Phone + License + NIN) */}
            {showKycModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
                    <form
                        onSubmit={handleKycSubmit}
                        className="w-full max-w-md bg-white text-black rounded-2xl shadow-2xl p-6 space-y-3.5 border border-zinc-200 max-h-[90vh] overflow-y-auto"
                    >
                        <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                            <div className="flex items-center gap-2">
                                <ShieldCheck className="w-5 h-5 text-black" />
                                <h3 className="font-bold text-sm">Partner Driver KYC Verification</h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowKycModal(false)}
                                className="p-1 text-zinc-400 hover:text-black rounded-full"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {kycMsg && (
                            <div className="p-2.5 bg-zinc-100 border border-zinc-200 rounded-xl text-xs font-medium">
                                {kycMsg}
                            </div>
                        )}

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-zinc-700">Operating City</label>
                            <select
                                value={kycCity}
                                onChange={(e) => setKycCity(e.target.value as 'Lagos' | 'Abuja')}
                                className="w-full bg-zinc-100 border border-zinc-200 p-2.5 rounded-xl text-xs"
                            >
                                <option value="Lagos">Lagos</option>
                                <option value="Abuja">Abuja FCT</option>
                            </select>
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-zinc-700">Phone Number *</label>
                            <input
                                type="tel"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value)}
                                placeholder="+234 801 234 5678"
                                className="w-full bg-zinc-100 border border-zinc-200 p-2.5 rounded-xl text-xs"
                                required
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-zinc-700">Driver&apos;s License Number *</label>
                            <input
                                type="text"
                                value={licenseNumber}
                                onChange={(e) => setLicenseNumber(e.target.value)}
                                placeholder="e.g. FKJ-12345AA67"
                                className="w-full bg-zinc-100 border border-zinc-200 p-2.5 rounded-xl text-xs"
                                required
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-zinc-700">National Identification Number (NIN) *</label>
                            <input
                                type="text"
                                value={ninNumber}
                                onChange={(e) => setNinNumber(e.target.value)}
                                placeholder="11-digit NIN"
                                maxLength={11}
                                className="w-full bg-zinc-100 border border-zinc-200 p-2.5 rounded-xl text-xs"
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-zinc-700 block">Passport Photograph *</label>
                            <div className="flex items-center gap-3">
                                {passportPhotoUrl ? (
                                    <img
                                        src={passportPhotoUrl}
                                        alt="Passport preview"
                                        className="w-14 h-14 rounded-xl object-cover border border-zinc-300 shrink-0"
                                    />
                                ) : (
                                    <div className="w-14 h-14 rounded-xl bg-zinc-100 border border-dashed border-zinc-300 flex items-center justify-center shrink-0">
                                        <Upload className="w-4 h-4 text-zinc-400" />
                                    </div>
                                )}
                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handlePassportFileChange}
                                    className="text-xs text-zinc-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-black file:text-white hover:file:bg-zinc-800"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={kycSaving}
                            className="w-full py-3 bg-black text-white font-bold text-xs rounded-xl hover:bg-zinc-800 transition"
                        >
                            {kycSaving ? 'Submitting...' : 'Submit KYC for Admin Approval'}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}
