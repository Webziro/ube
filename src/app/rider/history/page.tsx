'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import { useAuthStore } from '@/store/useAuthStore';
import { useWalletStore } from '@/store/useWalletStore';
import { History, ArrowLeft, Star, Loader2 } from 'lucide-react';

interface PersistedRide {
    id: string;
    city: string;
    pickup: { name: string; address: string };
    dropoff: { name: string; address: string };
    selectedTier: string;
    status: string;
    estimatedFare: number;
    distanceKm: number;
    durationMins: number;
    paymentMethod?: string;
    createdAt?: string;
}

export default function RiderHistoryPage() {
    const { currentUser, isAuthenticated } = useAuthStore();
    const { balance, setWalletModalOpen, fetchWallet } = useWalletStore();
    const [rides, setRides] = useState<PersistedRide[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!isAuthenticated) {
            setLoading(false);
            return;
        }
        void fetchWallet();
        fetch('/api/rides/history', { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (data?.success && Array.isArray(data.rides)) {
                    setRides(data.rides);
                }
            })
            .finally(() => setLoading(false));
    }, [isAuthenticated, fetchWallet]);

    const completedRides = rides.filter((r) => r.status === 'COMPLETED');
    const totalSpent = completedRides.reduce((sum, item) => sum + (item.estimatedFare || 0), 0);

    return (
        <main className="w-screen h-screen flex flex-col overflow-hidden bg-black text-white selection:bg-white selection:text-black">
            <Header />

            <div className="flex-1 w-full overflow-y-auto mt-16 p-4 sm:p-6 lg:p-8">
                <div className="max-w-5xl mx-auto space-y-8">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-zinc-800 pb-6">
                        <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
                                <Link href="/rider" className="hover:text-white flex items-center gap-1 transition">
                                    <ArrowLeft className="w-3.5 h-3.5" />
                                    <span>Back to Rider App</span>
                                </Link>
                                <span>/</span>
                                <span className="text-white font-bold">Trip History</span>
                            </div>
                            <h1 className="text-3xl font-black tracking-tight text-white flex items-center gap-3">
                                <span>Passenger Trip History</span>
                                <span className="text-xs font-mono bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded-full text-emerald-400 font-bold">
                                    {rides.length} Trips
                                </span>
                            </h1>
                        </div>

                        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center gap-4">
                            <div>
                                <div className="text-[10px] font-mono text-zinc-400 uppercase font-bold">
                                    Wallet Balance
                                </div>
                                <div className="text-lg font-mono font-bold text-emerald-400">
                                    ₦{balance.toLocaleString()}
                                </div>
                            </div>
                            <button
                                onClick={() => setWalletModalOpen(true)}
                                className="px-4 py-2 bg-white text-black font-mono text-xs font-bold rounded-xl hover:bg-zinc-200 transition shadow"
                            >
                                Top Up
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-1">
                            <div className="text-xs font-mono text-zinc-400">Completed Rides</div>
                            <div className="text-2xl font-mono font-black text-white">{completedRides.length}</div>
                        </div>
                        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-1">
                            <div className="text-xs font-mono text-zinc-400">Total Spent</div>
                            <div className="text-2xl font-mono font-black text-emerald-400">
                                ₦{totalSpent.toLocaleString()}
                            </div>
                        </div>
                        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-1">
                            <div className="text-xs font-mono text-zinc-400">Passenger Rating</div>
                            <div className="text-2xl font-mono font-black text-amber-400 flex items-center gap-1.5">
                                <span>{currentUser?.rating?.toFixed(2) || '5.00'}</span>
                                <Star className="w-5 h-5 fill-amber-400" />
                            </div>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">
                            <History className="w-5 h-5 text-amber-400" />
                            <span>Persisted Trip Records</span>
                        </h2>

                        {loading ? (
                            <div className="py-12 flex items-center justify-center text-zinc-400 gap-2 text-sm">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Loading trip history...</span>
                            </div>
                        ) : rides.length === 0 ? (
                            <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-10 text-center text-sm text-zinc-400">
                                {isAuthenticated
                                    ? 'You have not completed any rides yet.'
                                    : 'Please log in to view your trip history.'}
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {rides.map((trip) => (
                                    <div
                                        key={trip.id}
                                        className="bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 rounded-2xl p-5 transition space-y-4 shadow-xl"
                                    >
                                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                                            <div className="flex items-center gap-2">
                                                <span
                                                    className={`w-2.5 h-2.5 rounded-full ${
                                                        trip.status === 'COMPLETED' ? 'bg-emerald-400' : 'bg-red-400'
                                                    }`}
                                                />
                                                <span className="font-mono text-xs font-bold text-white">{trip.id}</span>
                                                <span className="text-xs text-zinc-500">•</span>
                                                <span className="text-xs font-mono text-zinc-400">
                                                    {trip.createdAt ? new Date(trip.createdAt).toLocaleString() : ''}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 font-mono text-xs">
                                                <span className="bg-zinc-800 border border-zinc-700 px-2.5 py-0.5 rounded text-zinc-300 font-bold">
                                                    {trip.selectedTier}
                                                </span>
                                                <span className="text-emerald-400 font-black text-sm">
                                                    ₦{(trip.estimatedFare || 0).toLocaleString()}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                                            <div className="md:col-span-8 space-y-2">
                                                <div className="flex items-start gap-3">
                                                    <div className="flex flex-col items-center pt-1">
                                                        <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 border border-black" />
                                                        <div className="w-0.5 h-6 bg-zinc-700 my-0.5" />
                                                        <div className="w-2.5 h-2.5 bg-white border border-black" />
                                                    </div>
                                                    <div className="space-y-1 text-xs">
                                                        <div className="font-semibold text-white">{trip.pickup?.name}</div>
                                                        <div className="font-semibold text-zinc-300">{trip.dropoff?.name}</div>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="md:col-span-4 flex flex-col sm:items-end justify-center text-xs font-mono text-zinc-400 space-y-1">
                                                <div>
                                                    Status: <strong className="text-white">{trip.status}</strong>
                                                </div>
                                                <div>
                                                    Dist / Time:{' '}
                                                    <strong className="text-white">
                                                        {trip.distanceKm} km ({trip.durationMins} mins)
                                                    </strong>
                                                </div>
                                                <div className="text-emerald-400 font-bold uppercase">
                                                    {trip.paymentMethod || 'wallet'}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </main>
    );
}
