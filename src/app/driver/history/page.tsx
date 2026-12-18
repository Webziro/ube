'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import { useAuthStore } from '@/store/useAuthStore';
import { buildSecureHeaders } from '@/lib/csrfClient';
import { History, ArrowLeft, Star, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

interface DriverRide {
    id: string;
    pickup: { name: string };
    dropoff: { name: string };
    selectedTier: string;
    status: string;
    estimatedFare: number;
    driverPayout?: number;
    platformFee?: number;
    distanceKm: number;
    durationMins: number;
    createdAt?: string;
}

interface PayoutItem {
    id: string;
    amount: number;
    bankName: string;
    accountNumber: string;
    status: string;
    createdAt: string;
}

export default function DriverHistoryPage() {
    const { currentUser, isAuthenticated } = useAuthStore();
    const [rides, setRides] = useState<DriverRide[]>([]);
    const [payouts, setPayouts] = useState<PayoutItem[]>([]);
    const [availableEarnings, setAvailableEarnings] = useState(0);
    const [loading, setLoading] = useState(true);

    // Cashout form state
    const [showCashout, setShowCashout] = useState(false);
    const [amount, setAmount] = useState('');
    const [bankName, setBankName] = useState('');
    const [accountNumber, setAccountNumber] = useState('');
    const [accountName, setAccountName] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const loadDriverData = async () => {
        if (!isAuthenticated) {
            setLoading(false);
            return;
        }
        try {
            const [histRes, payRes] = await Promise.all([
                fetch('/api/rides/history', { credentials: 'include' }),
                fetch('/api/driver/payouts', { credentials: 'include' }),
            ]);
            if (histRes.ok) {
                const hData = await histRes.json();
                setRides(hData.rides || []);
            }
            if (payRes.ok) {
                const pData = await payRes.json();
                setAvailableEarnings(pData.earnings || 0);
                setPayouts(pData.payouts || []);
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadDriverData();
    }, [isAuthenticated]);

    const handleCashout = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        setFeedback(null);
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/driver/payouts', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify({
                    amount: Number(amount),
                    bankName,
                    accountNumber,
                    accountName,
                }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setFeedback({ type: 'ok', text: data.message });
                setShowCashout(false);
                setAmount('');
                await loadDriverData();
            } else {
                setFeedback({ type: 'err', text: data.message || 'Cashout failed' });
            }
        } catch {
            setFeedback({ type: 'err', text: 'Network error submitting cashout.' });
        } finally {
            setSubmitting(false);
        }
    };

    const completedRides = rides.filter((r) => r.status === 'COMPLETED');

    return (
        <main className="w-screen h-screen flex flex-col overflow-hidden bg-black text-white selection:bg-white selection:text-black">
            <Header />

            <div className="flex-1 w-full overflow-y-auto mt-16 p-4 sm:p-6 lg:p-8">
                <div className="max-w-5xl mx-auto space-y-8">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-zinc-800 pb-6">
                        <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
                                <Link href="/driver" className="hover:text-white flex items-center gap-1 transition">
                                    <ArrowLeft className="w-3.5 h-3.5" />
                                    <span>Back to Driver Console</span>
                                </Link>
                                <span>/</span>
                                <span className="text-white font-bold">Driver History & Earnings</span>
                            </div>
                            <h1 className="text-3xl font-black tracking-tight text-white flex items-center gap-3">
                                <span>Driver Dispatch History</span>
                                <span className="text-xs font-mono bg-blue-950 border border-blue-800 px-2.5 py-1 rounded-full text-blue-400 font-bold">
                                    Partner Driver Log
                                </span>
                            </h1>
                        </div>

                        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center gap-4">
                            <div>
                                <div className="text-[10px] font-mono text-zinc-400 uppercase font-bold">
                                    Available Payout Balance
                                </div>
                                <div className="text-lg font-mono font-bold text-emerald-400">
                                    ₦{availableEarnings.toLocaleString()}
                                </div>
                            </div>
                            <button
                                onClick={() => setShowCashout((v) => !v)}
                                className="px-4 py-2 bg-emerald-400 text-black font-mono text-xs font-bold rounded-xl hover:bg-emerald-300 transition shadow"
                            >
                                Cashout
                            </button>
                        </div>
                    </div>

                    {feedback && (
                        <div
                            className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 border ${
                                feedback.type === 'ok'
                                    ? 'bg-emerald-950/80 border-emerald-700 text-emerald-300'
                                    : 'bg-red-950/80 border-red-700 text-red-300'
                            }`}
                        >
                            {feedback.type === 'ok' ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                            ) : (
                                <AlertCircle className="w-4 h-4 shrink-0" />
                            )}
                            <span>{feedback.text}</span>
                        </div>
                    )}

                    {showCashout && (
                        <form
                            onSubmit={handleCashout}
                            className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3"
                        >
                            <div className="sm:col-span-2 text-sm font-bold text-white">
                                Request Bank Payout (Min ₦1,000)
                            </div>
                            <input
                                type="number"
                                min={1000}
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                placeholder="Amount (NGN)"
                                className="bg-black border border-zinc-700 rounded-xl p-2.5 text-xs text-white"
                                required
                            />
                            <input
                                type="text"
                                value={bankName}
                                onChange={(e) => setBankName(e.target.value)}
                                placeholder="Bank Name (e.g. GTBank, Access)"
                                className="bg-black border border-zinc-700 rounded-xl p-2.5 text-xs text-white"
                                required
                            />
                            <input
                                type="text"
                                value={accountNumber}
                                onChange={(e) => setAccountNumber(e.target.value)}
                                placeholder="10-Digit Account Number"
                                className="bg-black border border-zinc-700 rounded-xl p-2.5 text-xs text-white"
                                required
                            />
                            <input
                                type="text"
                                value={accountName}
                                onChange={(e) => setAccountName(e.target.value)}
                                placeholder="Account Holder Name"
                                className="bg-black border border-zinc-700 rounded-xl p-2.5 text-xs text-white"
                                required
                            />
                            <div className="sm:col-span-2 flex gap-2">
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="px-5 py-2.5 bg-emerald-400 text-black text-xs font-bold rounded-xl hover:bg-emerald-300 transition"
                                >
                                    {submitting ? 'Submitting...' : 'Submit Payout Request'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowCashout(false)}
                                    className="px-4 py-2.5 bg-zinc-800 text-zinc-300 text-xs font-bold rounded-xl"
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-1">
                            <div className="text-xs font-mono text-zinc-400">Completed Dispatches</div>
                            <div className="text-2xl font-mono font-black text-white">{completedRides.length}</div>
                        </div>
                        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-1">
                            <div className="text-xs font-mono text-zinc-400">Available Earnings</div>
                            <div className="text-2xl font-mono font-black text-emerald-400">
                                ₦{availableEarnings.toLocaleString()}
                            </div>
                        </div>
                        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-1">
                            <div className="text-xs font-mono text-zinc-400">Driver Rating</div>
                            <div className="text-2xl font-mono font-black text-amber-400 flex items-center gap-1.5">
                                <span>{currentUser?.rating?.toFixed(2) || '5.00'}</span>
                                <Star className="w-5 h-5 fill-amber-400" />
                            </div>
                        </div>
                    </div>

                    {payouts.length > 0 && (
                        <div className="space-y-3">
                            <h2 className="text-base font-bold text-white">Recent Payout Requests</h2>
                            <div className="space-y-2">
                                {payouts.map((p) => (
                                    <div
                                        key={p.id}
                                        className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 flex items-center justify-between text-xs font-mono"
                                    >
                                        <div>
                                            <div className="text-white font-bold">
                                                {p.bankName} — {p.accountNumber}
                                            </div>
                                            <div className="text-zinc-500">
                                                {new Date(p.createdAt).toLocaleString()}
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-emerald-400 font-bold">
                                                ₦{p.amount.toLocaleString()}
                                            </div>
                                            <div className="text-[10px] text-zinc-400">{p.status}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="space-y-4">
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">
                            <History className="w-5 h-5 text-blue-400" />
                            <span>Completed Dispatch Logs</span>
                        </h2>

                        {loading ? (
                            <div className="py-12 flex items-center justify-center text-zinc-400 gap-2 text-sm">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Loading dispatch logs...</span>
                            </div>
                        ) : rides.length === 0 ? (
                            <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-10 text-center text-sm text-zinc-400">
                                No completed dispatches recorded yet.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {rides.map((trip) => (
                                    <div
                                        key={trip.id}
                                        className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-3"
                                    >
                                        <div className="flex items-center justify-between border-b border-zinc-800 pb-3 text-xs font-mono">
                                            <span className="font-bold text-white">{trip.id}</span>
                                            <span className="text-emerald-400 font-black">
                                                Net Payout: ₦
                                                {(trip.driverPayout ?? trip.estimatedFare).toLocaleString()}
                                            </span>
                                        </div>
                                        <div className="text-xs text-zinc-300 space-y-1">
                                            <div>Pickup: {trip.pickup?.name}</div>
                                            <div>Dropoff: {trip.dropoff?.name}</div>
                                            <div className="text-zinc-500 font-mono">
                                                {trip.distanceKm} km · {trip.durationMins} mins · {trip.status}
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
