'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Header from '@/components/Header';
import { useAuthStore } from '@/store/useAuthStore';
import { buildSecureHeaders } from '@/lib/csrfClient';
import {
    Shield,
    Users,
    Car,
    DollarSign,
    Activity,
    CheckCircle2,
    XCircle,
    RefreshCw,
    Sliders,
    AlertTriangle,
    Lock,
    UserCheck,
} from 'lucide-react';

type AdminTab = 'overview' | 'drivers' | 'rides' | 'riders' | 'admins' | 'pricing' | 'payouts';

export default function AdminDashboardPage() {
    const { currentUser, isAuthenticated, sessionChecked, login, logout } = useAuthStore();
    const [tab, setTab] = useState<AdminTab>('overview');
    const [loading, setLoading] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Direct inline Admin Sign-In form state
    const [adminEmail, setAdminEmail] = useState('');
    const [adminPassword, setAdminPassword] = useState('');
    const [adminLoginLoading, setAdminLoginLoading] = useState(false);
    const [adminLoginError, setAdminLoginError] = useState<string | null>(null);

    const [metrics, setMetrics] = useState<any>(null);
    const [drivers, setDrivers] = useState<any[]>([]);
    const [rides, setRides] = useState<any[]>([]);
    const [users, setUsers] = useState<any[]>([]);
    const [pricingRules, setPricingRules] = useState<any[]>([]);
    const [payouts, setPayouts] = useState<any[]>([]);

    const isAdmin = isAuthenticated && currentUser?.role === 'admin';

    const loadTabData = useCallback(async (targetTab: AdminTab) => {
        setLoading(true);
        setError(null);
        try {
            if (targetTab === 'overview') {
                const res = await fetch('/api/admin/overview', { credentials: 'include' });
                const data = await res.json();
                if (res.ok && data.success) {
                    setMetrics(data.metrics);
                } else {
                    setError(data.message || 'Unable to load overview');
                }
            } else if (targetTab === 'drivers') {
                const res = await fetch('/api/admin/drivers', { credentials: 'include' });
                const data = await res.json();
                if (res.ok && data.success) setDrivers(data.drivers || []);
            } else if (targetTab === 'rides') {
                const res = await fetch('/api/admin/rides', { credentials: 'include' });
                const data = await res.json();
                if (res.ok && data.success) setRides(data.rides || []);
            } else if (targetTab === 'riders' || targetTab === 'admins') {
                const res = await fetch('/api/admin/users', { credentials: 'include' });
                const data = await res.json();
                if (res.ok && data.success) setUsers(data.users || []);
            } else if (targetTab === 'pricing') {
                const res = await fetch('/api/admin/pricing', { credentials: 'include' });
                const data = await res.json();
                if (res.ok && data.success) setPricingRules(data.rules || []);
            } else if (targetTab === 'payouts') {
                const res = await fetch('/api/admin/payouts', { credentials: 'include' });
                const data = await res.json();
                if (res.ok && data.success) setPayouts(data.payouts || []);
            }
        } catch {
            setError('Failed to fetch admin data.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (isAdmin) {
            void loadTabData(tab);
        }
    }, [isAdmin, tab, loadTabData]);

    const handleDriverKyc = async (userId: string, kycStatus: 'APPROVED' | 'REJECTED' | 'SUSPENDED') => {
        setFeedback(null);
        setError(null);
        const headers = await buildSecureHeaders();
        const res = await fetch('/api/admin/drivers', {
            method: 'PATCH',
            headers,
            credentials: 'include',
            body: JSON.stringify({ userId, kycStatus }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
            setFeedback(data.message);
            await loadTabData('drivers');
        } else {
            setError(data.message || 'Failed to update driver');
        }
    };

    const handleAutoApproveAllDrivers = async () => {
        setFeedback(null);
        setError(null);
        const headers = await buildSecureHeaders();
        const res = await fetch('/api/admin/drivers', {
            method: 'PATCH',
            headers,
            credentials: 'include',
            body: JSON.stringify({ approveAllPending: true }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
            setFeedback(data.message);
            await loadTabData('drivers');
        } else {
            setError(data.message || 'Failed to auto-approve drivers');
        }
    };

    const handleUserSuspend = async (userId: string, isSuspended: boolean) => {
        setFeedback(null);
        setError(null);
        const headers = await buildSecureHeaders();
        const res = await fetch('/api/admin/users', {
            method: 'PATCH',
            headers,
            credentials: 'include',
            body: JSON.stringify({ userId, isSuspended }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
            setFeedback(data.message);
            await loadTabData(tab);
        } else {
            setError(data.message || 'Failed to update user');
        }
    };

    const handleForceCancelRide = async (rideId: string) => {
        setFeedback(null);
        setError(null);
        const headers = await buildSecureHeaders();
        const res = await fetch('/api/admin/rides', {
            method: 'PATCH',
            headers,
            credentials: 'include',
            body: JSON.stringify({ rideId, action: 'FORCE_CANCEL' }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
            setFeedback(data.message);
            await loadTabData('rides');
        } else {
            setError(data.message || 'Failed to cancel ride');
        }
    };

    const handleSavePricing = async (rule: any) => {
        setFeedback(null);
        setError(null);
        const headers = await buildSecureHeaders();
        const res = await fetch('/api/admin/pricing', {
            method: 'PUT',
            headers,
            credentials: 'include',
            body: JSON.stringify(rule),
        });
        const data = await res.json();
        if (res.ok && data.success) {
            setFeedback(`Saved pricing for ${rule.city} — ${rule.tier}`);
        } else {
            setError(data.message || 'Failed to save pricing');
        }
    };

    const handlePayoutStatus = async (payoutId: string, status: 'PAID' | 'REJECTED') => {
        setFeedback(null);
        setError(null);
        const headers = await buildSecureHeaders();
        const res = await fetch('/api/admin/payouts', {
            method: 'PATCH',
            headers,
            credentials: 'include',
            body: JSON.stringify({ payoutId, status }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
            setFeedback(data.message);
            await loadTabData('payouts');
        } else {
            setError(data.message || 'Failed to update payout');
        }
    };

    const handleAdminSignIn = async (e: React.FormEvent) => {
        e.preventDefault();
        setAdminLoginError(null);
        setAdminLoginLoading(true);
        const res = await login({
            phoneOrEmail: adminEmail.trim(),
            pin: adminPassword,
        });
        setAdminLoginLoading(false);
        if (!res.success) {
            setAdminLoginError(res.message || 'Invalid administrator credentials.');
        } else {
            const signedInUser = useAuthStore.getState().currentUser;
            if (signedInUser && signedInUser.role !== 'admin') {
                setAdminLoginError(
                    `Signed in as ${signedInUser.email}, but this account has role "${signedInUser.role}" (admin required).`
                );
            }
        }
    };

    const riderUsers = users.filter((u) => u.role === 'passenger');
    const adminUsers = users.filter((u) => u.role === 'admin');

    return (
        <main className="w-screen h-screen flex flex-col overflow-hidden bg-black text-white font-sans">
            <Header />

            <div className="flex-1 w-full overflow-y-auto mt-16 p-4 sm:p-6 lg:p-8">
                <div className="max-w-7xl mx-auto space-y-6">
                    {!sessionChecked ? (
                        <div className="py-20 text-center text-zinc-400 text-sm">Verifying admin session...</div>
                    ) : !isAdmin ? (
                        <div className="max-w-md mx-auto mt-16 bg-zinc-950 border border-zinc-800 rounded-2xl p-8 text-center space-y-4">
                            <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto">
                                <Lock className="w-6 h-6 text-white" />
                            </div>
                            <h1 className="text-xl font-black">Admin Sign In</h1>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                                Sign in with an administrator account to access Ube Operations.
                            </p>
                            {!isAuthenticated ? (
                                <form onSubmit={handleAdminSignIn} className="space-y-3 text-left pt-2">
                                    {adminLoginError && (
                                        <div className="p-2.5 bg-red-950/80 border border-red-700 text-red-300 text-xs rounded-xl">
                                            {adminLoginError}
                                        </div>
                                    )}
                                    <div>
                                        <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                                            Admin Email
                                        </label>
                                        <input
                                            type="email"
                                            value={adminEmail}
                                            onChange={(e) => setAdminEmail(e.target.value)}
                                            placeholder="ubeadmin@gmail.com"
                                            className="w-full bg-zinc-900 border border-zinc-700 rounded-xl p-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white"
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                                            Password
                                        </label>
                                        <input
                                            type="password"
                                            value={adminPassword}
                                            onChange={(e) => setAdminPassword(e.target.value)}
                                            placeholder="••••••••"
                                            className="w-full bg-zinc-900 border border-zinc-700 rounded-xl p-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white"
                                            required
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={adminLoginLoading}
                                        className="w-full py-3 bg-white text-black font-bold text-xs rounded-xl hover:bg-zinc-200 disabled:opacity-50 transition"
                                    >
                                        {adminLoginLoading ? 'Signing in...' : 'Sign in as Administrator'}
                                    </button>
                                </form>
                            ) : (
                                <div className="space-y-3 pt-2">
                                    <p className="text-[11px] font-mono text-amber-400">
                                        Currently signed in as {currentUser?.email} ({currentUser?.role}).
                                    </p>
                                    <button
                                        onClick={async () => {
                                            await logout();
                                            setAdminLoginError(null);
                                        }}
                                        className="w-full py-3 bg-white text-black font-bold text-xs rounded-xl hover:bg-zinc-200 transition"
                                    >
                                        Sign Out to Switch to Admin Account
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
                                <div>
                                    <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
                                        <Shield className="w-4 h-4" />
                                        <span>UBE OPERATIONS CONSOLE</span>
                                    </div>
                                    <h1 className="text-3xl font-black tracking-tight mt-1">Admin Dashboard</h1>
                                </div>

                                <button
                                    onClick={() => loadTabData(tab)}
                                    className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded-xl text-xs font-bold flex items-center gap-2 self-start"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                                    <span>Refresh</span>
                                </button>
                            </div>

                            {/* Navigation Tabs — Separate tabs for Driver KYC, Rider Users, and Admin Users */}
                            <div className="flex flex-wrap gap-2">
                                {(
                                    [
                                        { id: 'overview', label: 'Overview', icon: Activity },
                                        { id: 'drivers', label: 'Driver KYC Queue', icon: Car },
                                        { id: 'rides', label: 'Live Rides', icon: Shield },
                                        { id: 'riders', label: 'Rider Users', icon: Users },
                                        { id: 'admins', label: 'Admin Users', icon: UserCheck },
                                        { id: 'pricing', label: 'Pricing & Surge', icon: Sliders },
                                        { id: 'payouts', label: 'Driver Payouts', icon: DollarSign },
                                    ] as const
                                ).map((item) => {
                                    const Icon = item.icon;
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => {
                                                setFeedback(null);
                                                setError(null);
                                                setTab(item.id);
                                            }}
                                            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition ${
                                                tab === item.id
                                                    ? 'bg-white text-black border-white'
                                                    : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                                            }`}
                                        >
                                            <Icon className="w-3.5 h-3.5" />
                                            <span>{item.label}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            {feedback && (
                                <div className="p-3 bg-emerald-950/70 border border-emerald-700 text-emerald-300 text-xs rounded-xl flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    <span>{feedback}</span>
                                </div>
                            )}
                            {error && (
                                <div className="p-3 bg-red-950/70 border border-red-700 text-red-300 text-xs rounded-xl flex items-center gap-2">
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    <span>{error}</span>
                                </div>
                            )}

                            {/* TAB: OVERVIEW (Clean KPIs only — Security Audit Events removed) */}
                            {tab === 'overview' && metrics && (
                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                    {[
                                        { label: 'Total GMV', value: `₦${(metrics.totalGmv || 0).toLocaleString()}`, accent: 'text-emerald-400' },
                                        { label: 'Platform Revenue', value: `₦${(metrics.totalPlatformRevenue || 0).toLocaleString()}`, accent: 'text-emerald-400' },
                                        { label: 'Active Rides', value: metrics.activeRides, accent: 'text-white' },
                                        { label: 'Completed Rides', value: metrics.completedRides, accent: 'text-white' },
                                        { label: 'Rider Users', value: metrics.totalPassengers, accent: 'text-zinc-200' },
                                        { label: 'Online Drivers', value: `${metrics.onlineDrivers} / ${metrics.totalDrivers}`, accent: 'text-blue-400' },
                                        { label: 'Pending Driver KYC', value: metrics.pendingKycCount, accent: 'text-amber-400' },
                                        { label: 'Pending Payouts', value: metrics.pendingPayouts, accent: 'text-amber-400' },
                                    ].map((card) => (
                                        <div key={card.label} className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5">
                                            <div className="text-[11px] font-mono text-zinc-500 uppercase">{card.label}</div>
                                            <div className={`text-2xl font-mono font-black mt-1 ${card.accent}`}>{card.value}</div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* TAB: DRIVER KYC QUEUE */}
                            {tab === 'drivers' && (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between">
                                        <p className="text-xs text-zinc-400">
                                            Showing all registered drivers ({drivers.length})
                                        </p>
                                        <button
                                            onClick={handleAutoApproveAllDrivers}
                                            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs rounded-xl transition"
                                        >
                                            Auto-Approve All Pending Drivers
                                        </button>
                                    </div>

                                    {drivers.length === 0 ? (
                                        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-8 text-center text-xs text-zinc-500">
                                            No partner drivers registered yet.
                                        </div>
                                    ) : (
                                        drivers.map((d) => (
                                            <div
                                                key={d.userId}
                                                className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                                            >
                                                <div className="flex items-start gap-4">
                                                    {d.passportPhotoUrl ? (
                                                        <img
                                                            src={d.passportPhotoUrl}
                                                            alt="Driver passport"
                                                            className="w-16 h-16 rounded-xl object-cover border border-zinc-700 shrink-0"
                                                        />
                                                    ) : (
                                                        <div className="w-16 h-16 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-[10px] text-zinc-500 shrink-0">
                                                            No Photo
                                                        </div>
                                                    )}
                                                    <div className="space-y-1">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="font-bold text-sm">{d.user?.fullName || d.userId}</span>
                                                            <span
                                                                className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                                                                    d.kycStatus === 'APPROVED'
                                                                        ? 'bg-emerald-950 text-emerald-400'
                                                                        : 'bg-amber-950 text-amber-400'
                                                                }`}
                                                            >
                                                                {d.kycStatus}
                                                            </span>
                                                            <span className="text-[10px] font-mono text-zinc-400">{d.city}</span>
                                                        </div>
                                                        <div className="text-xs text-zinc-400 font-mono">
                                                            {d.user?.email} · Phone: {d.phoneNumber || d.user?.phone || 'Not provided'}
                                                        </div>
                                                        <div className="text-xs text-zinc-300 font-mono">
                                                            License: {d.licenseNumber || 'Pending'} · NIN: {d.ninNumber || 'Pending'}
                                                        </div>
                                                        <div className="text-xs text-zinc-400">
                                                            Vehicle: {d.vehicle?.color} {d.vehicle?.make} {d.vehicle?.model} ({d.vehicle?.plate}) — {d.vehicle?.tier}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex gap-2">
                                                    <button
                                                        onClick={() => handleDriverKyc(d.userId, 'APPROVED')}
                                                        className="px-3.5 py-2 bg-emerald-500 text-black text-xs font-bold rounded-xl hover:bg-emerald-400 transition"
                                                    >
                                                        Approve
                                                    </button>
                                                    <button
                                                        onClick={() => handleDriverKyc(d.userId, 'REJECTED')}
                                                        className="px-3.5 py-2 bg-zinc-800 text-zinc-200 text-xs font-bold rounded-xl hover:bg-zinc-700 transition"
                                                    >
                                                        Reject
                                                    </button>
                                                    <button
                                                        onClick={() => handleDriverKyc(d.userId, 'SUSPENDED')}
                                                        className="px-3.5 py-2 bg-red-600/80 text-white text-xs font-bold rounded-xl hover:bg-red-600 transition"
                                                    >
                                                        Suspend
                                                    </button>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}

                            {/* TAB: LIVE RIDES */}
                            {tab === 'rides' && (
                                <div className="space-y-3">
                                    {rides.length === 0 ? (
                                        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-8 text-center text-xs text-zinc-500">
                                            No rides recorded yet.
                                        </div>
                                    ) : (
                                        rides.map((r) => (
                                            <div
                                                key={r.id}
                                                className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                                            >
                                                <div className="space-y-1 text-xs font-mono">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-bold text-white">{r.id}</span>
                                                        <span className="px-2 py-0.5 bg-zinc-800 rounded text-emerald-400">{r.status}</span>
                                                        <span className="text-zinc-400">{r.city} · {r.selectedTier}</span>
                                                    </div>
                                                    <div className="text-zinc-300">
                                                        {r.pickup?.name} → {r.dropoff?.name}
                                                    </div>
                                                    <div className="text-zinc-500">
                                                        Fare: ₦{(r.estimatedFare || 0).toLocaleString()} · Fee: ₦{(r.platformFee || 0).toLocaleString()} · Passenger: {r.passengerId}
                                                    </div>
                                                </div>
                                                {['SEARCHING', 'ACCEPTED', 'ARRIVED_AT_PICKUP', 'IN_TRIP'].includes(r.status) && (
                                                    <button
                                                        onClick={() => handleForceCancelRide(r.id)}
                                                        className="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-xl hover:bg-red-500 transition flex items-center gap-1.5 self-start"
                                                    >
                                                        <XCircle className="w-3.5 h-3.5" />
                                                        <span>Force Cancel</span>
                                                    </button>
                                                )}
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}

                            {/* TAB: RIDER USERS */}
                            {tab === 'riders' && (
                                <div className="space-y-2">
                                    {riderUsers.length === 0 ? (
                                        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-8 text-center text-xs text-zinc-500">
                                            No rider accounts registered yet.
                                        </div>
                                    ) : (
                                        riderUsers.map((u) => (
                                            <div
                                                key={u.id}
                                                className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono"
                                            >
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-bold text-white">{u.fullName}</span>
                                                        <span className="px-2 py-0.5 bg-zinc-800 rounded uppercase text-[10px]">RIDER</span>
                                                        {u.isSuspended && (
                                                            <span className="px-2 py-0.5 bg-red-950 text-red-400 rounded text-[10px]">
                                                                SUSPENDED
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-zinc-400 mt-0.5">
                                                        {u.email} · {u.phone} · Wallet: ₦{(u.walletBalance || 0).toLocaleString()}
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => handleUserSuspend(u.id, !u.isSuspended)}
                                                    className={`px-3.5 py-2 rounded-xl font-bold text-xs transition ${
                                                        u.isSuspended
                                                            ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                                                            : 'bg-red-600/80 text-white hover:bg-red-600'
                                                    }`}
                                                >
                                                    {u.isSuspended ? 'Reinstate' : 'Suspend'}
                                                </button>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}

                            {/* TAB: ADMIN USERS */}
                            {tab === 'admins' && (
                                <div className="space-y-2">
                                    {adminUsers.map((u) => (
                                        <div
                                            key={u.id}
                                            className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex items-center justify-between text-xs font-mono"
                                        >
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-bold text-white">{u.fullName}</span>
                                                    <span className="px-2 py-0.5 bg-emerald-950 text-emerald-400 rounded uppercase text-[10px]">
                                                        ADMIN
                                                    </span>
                                                </div>
                                                <div className="text-zinc-400 mt-0.5">
                                                    {u.email} · {u.phone}
                                                </div>
                                            </div>
                                            <span className="text-[11px] text-zinc-500">Protected Role</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* TAB: PRICING & SURGE */}
                            {tab === 'pricing' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {pricingRules.map((rule, idx) => (
                                        <div
                                            key={`${rule.city}-${rule.tier}`}
                                            className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 space-y-3"
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="font-bold text-sm">
                                                    {rule.city} — {rule.tier}
                                                </span>
                                                <button
                                                    onClick={() => handleSavePricing(rule)}
                                                    className="px-3.5 py-1.5 bg-white text-black text-xs font-bold rounded-lg hover:bg-zinc-200 transition"
                                                >
                                                    Save
                                                </button>
                                            </div>
                                            <div className="grid grid-cols-3 gap-2 text-xs">
                                                {(
                                                    [
                                                        ['baseFare', 'Base (₦)'],
                                                        ['perKmRate', 'Per Km (₦)'],
                                                        ['perMinRate', 'Per Min (₦)'],
                                                        ['minFare', 'Min Fare (₦)'],
                                                        ['surgeMultiplier', 'Surge (x)'],
                                                        ['commissionPercent', 'Fee (%)'],
                                                    ] as const
                                                ).map(([field, label]) => (
                                                    <div key={field}>
                                                        <label className="text-[10px] text-zinc-500 block mb-1">{label}</label>
                                                        <input
                                                            type="number"
                                                            step={field === 'surgeMultiplier' ? '0.1' : '1'}
                                                            value={rule[field]}
                                                            onChange={(e) => {
                                                                const next = [...pricingRules];
                                                                next[idx] = { ...rule, [field]: Number(e.target.value) };
                                                                setPricingRules(next);
                                                            }}
                                                            className="w-full bg-black border border-zinc-700 rounded-lg p-2 text-xs text-white font-mono"
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* TAB: PAYOUTS */}
                            {tab === 'payouts' && (
                                <div className="space-y-3">
                                    {payouts.length === 0 ? (
                                        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-8 text-center text-xs text-zinc-500">
                                            No driver payout requests yet.
                                        </div>
                                    ) : (
                                        payouts.map((p) => (
                                            <div
                                                key={p.id}
                                                className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs font-mono"
                                            >
                                                <div>
                                                    <div className="font-bold text-white">
                                                        ₦{(p.amount || 0).toLocaleString()} → {p.bankName} ({p.accountNumber})
                                                    </div>
                                                    <div className="text-zinc-400">
                                                        {p.accountName} · Driver: {p.driverId} · Status: {p.status}
                                                    </div>
                                                </div>
                                                {p.status === 'PENDING' && (
                                                    <div className="flex gap-2">
                                                        <button
                                                            onClick={() => handlePayoutStatus(p.id, 'PAID')}
                                                            className="px-3.5 py-2 bg-emerald-500 text-black font-bold rounded-xl hover:bg-emerald-400"
                                                        >
                                                            Mark Paid
                                                        </button>
                                                        <button
                                                            onClick={() => handlePayoutStatus(p.id, 'REJECTED')}
                                                            className="px-3.5 py-2 bg-red-600/80 text-white font-bold rounded-xl hover:bg-red-600"
                                                        >
                                                            Reject & Refund
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </main>
    );
}
