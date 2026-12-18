'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRideStore } from '@/store/useRideStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useWalletStore } from '@/store/useWalletStore';
import { apiService } from '@/services/api';
import ProfileMenu from '@/components/Auth/ProfileMenu';
import AuthModal from '@/components/Auth/AuthModal';
import SessionSecurityModal from '@/components/Auth/SessionSecurityModal';
import WalletModal from '@/components/Wallet/WalletModal';
import { Car, Globe, HelpCircle, ClipboardList, ChevronDown, Shield, X } from 'lucide-react';

export default function Header() {
    const router = useRouter();
    const { activeRole, setRole, resetState } = useRideStore();
    const { isAuthenticated, currentUser, loginAlert, dismissLoginAlert, setAuthModalOpen, checkSession } =
        useAuthStore();
    const [mounted, setMounted] = useState(false);
    const [securityModalOpen, setSecurityModalOpen] = useState(false);

    useEffect(() => {
        setMounted(true);
        void checkSession();
    }, [checkSession]);

    // Start realtime gateway, restore active ride, and load wallet whenever user becomes authenticated
    useEffect(() => {
        if (isAuthenticated) {
            void useWalletStore.getState().fetchWallet();
            apiService.initRealtimeGateway();
        } else if (mounted) {
            useRideStore.getState().resetState();
        }
    }, [isAuthenticated, mounted]);

    return (
        <>
            <header className="fixed top-0 left-0 right-0 z-30 h-16 bg-white text-black px-4 lg:px-8 flex items-center justify-between border-b border-zinc-200 shadow-sm font-sans">
                {/* LEFT: Ube Brand & Standard Navigation Links */}
                <div className="flex items-center gap-8 h-full">
                    <Link
                        href="/"
                        onClick={() => {
                            if (!isAuthenticated) {
                                resetState();
                            }
                        }}
                        className="text-2xl font-black tracking-tight text-black hover:opacity-80 transition"
                    >
                        Ube
                    </Link>

                    {!isAuthenticated ? (
                        <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-zinc-800">
                            {activeRole !== 'driver' && (
                                <Link href="/rider" className="hover:text-black transition-colors">
                                    Ride
                                </Link>
                            )}
                            <Link href="/driver" className="hover:text-black transition-colors">
                                Earn / Driver
                            </Link>
                            <a href="#business" className="hover:text-black transition-colors">
                                Business
                            </a>
                            <a href="#eats" className="hover:text-black transition-colors">
                                Ube Foods
                            </a>
                            <div className="relative group cursor-pointer flex items-center gap-1 hover:text-black transition-colors">
                                <span>About</span>
                                <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
                            </div>
                        </nav>
                    ) : (
                        <nav className="flex items-center gap-6 h-full">
                            {currentUser?.role === 'admin' && (
                                <Link
                                    href="/admin"
                                    className="flex items-center gap-2 h-full border-b-2 border-black font-bold text-sm text-black px-1"
                                >
                                    <Shield className="w-4 h-4" />
                                    <span>Admin Ops</span>
                                </Link>
                            )}
                            {currentUser?.role === 'driver' || activeRole === 'driver' ? (
                                <button
                                    onClick={() => {
                                        setRole('driver');
                                        router.push('/driver');
                                    }}
                                    className="flex items-center gap-2 h-full border-b-2 border-black font-bold text-sm text-black px-1"
                                >
                                    <span>Driver Console</span>
                                </button>
                            ) : (
                                <button
                                    onClick={() => {
                                        setRole('passenger');
                                        router.push('/');
                                    }}
                                    className="flex items-center gap-2 h-full border-b-2 border-black font-bold text-sm text-black px-1"
                                >
                                    <Car className="w-4 h-4" />
                                    <span>Ride</span>
                                </button>
                            )}
                        </nav>
                    )}
                </div>

                {/* RIGHT: EN, Help, Activity, Security & Auth Profile */}
                <div className="flex items-center gap-3">
                    {!isAuthenticated ? (
                        <>
                            <button className="hidden sm:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 rounded-full transition">
                                <Globe className="w-4 h-4 text-zinc-500" />
                                <span>EN</span>
                            </button>

                            <button className="hidden sm:flex items-center gap-1 px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 rounded-full transition">
                                <HelpCircle className="w-4 h-4 text-zinc-500" />
                                <span>Help</span>
                            </button>

                            <button
                                onClick={() => setAuthModalOpen(true, 'login', 'passenger')}
                                className="px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-100 rounded-full transition-colors"
                            >
                                Log in
                            </button>

                            <button
                                onClick={() => setAuthModalOpen(true, 'register', 'passenger')}
                                className="px-4 py-2 text-xs font-bold bg-black text-white hover:bg-zinc-800 rounded-full transition-colors shadow-sm"
                            >
                                Sign up
                            </button>
                        </>
                    ) : (
                        <div className="flex items-center gap-2.5">
                            <button
                                onClick={() => setSecurityModalOpen(true)}
                                className="hidden sm:flex items-center gap-1.5 bg-zinc-100 hover:bg-zinc-200 text-black px-3.5 py-2 rounded-full text-xs font-bold transition-all"
                                title="Active Devices & Security"
                            >
                                <Shield className="w-3.5 h-3.5 text-black" />
                                <span>Devices</span>
                            </button>

                            <Link
                                href={activeRole === 'driver' ? '/driver/history' : '/rider/history'}
                                className="flex items-center gap-1.5 bg-zinc-100 hover:bg-zinc-200 text-black px-4 py-2 rounded-full text-xs font-bold transition-all"
                            >
                                <ClipboardList className="w-4 h-4 text-black" />
                                <span>Activity</span>
                            </Link>

                            {mounted && <ProfileMenu />}
                        </div>
                    )}
                </div>
            </header>

            {loginAlert && (
                <div className="fixed top-20 right-4 z-40 max-w-sm bg-black text-white p-4 rounded-2xl shadow-2xl border border-zinc-800 flex items-start gap-3 font-sans">
                    <Shield className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold">New Login Notification</p>
                        <p className="text-[11px] text-zinc-300 mt-0.5">{loginAlert.message}</p>
                        <button
                            onClick={() => {
                                dismissLoginAlert();
                                setSecurityModalOpen(true);
                            }}
                            className="text-[11px] font-bold text-white underline mt-1.5"
                        >
                            Review active devices
                        </button>
                    </div>
                    <button
                        onClick={dismissLoginAlert}
                        className="text-zinc-400 hover:text-white transition"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            <AuthModal />
            <SessionSecurityModal open={securityModalOpen} onClose={() => setSecurityModalOpen(false)} />
            <WalletModal />
        </>
    );
}
