'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/useAuthStore';
import { useRideStore } from '@/store/useRideStore';
import { useWalletStore } from '@/store/useWalletStore';
import {
    User,
    Wallet as WalletIcon,
    ClipboardList,
    Shield,
    ChevronDown,
    ChevronUp,
    Eye,
    EyeOff,
} from 'lucide-react';

export default function ProfileMenu() {
    const { currentUser, isAuthenticated, logout, setAuthModalOpen } = useAuthStore();
    const { activeRole } = useRideStore();
    const { balance, setWalletModalOpen } = useWalletStore();
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [hideBalance, setHideBalance] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    if (!isAuthenticated || !currentUser) {
        return (
            <div className="flex items-center gap-2">
                <button
                    onClick={() => setAuthModalOpen(true, 'login')}
                    className="px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-100 rounded-full transition-colors"
                >
                    Log in
                </button>
                <button
                    onClick={() => setAuthModalOpen(true, 'register')}
                    className="px-4 py-2 text-xs font-bold bg-black text-white hover:bg-zinc-800 rounded-full transition-colors shadow-sm"
                >
                    Sign up
                </button>
            </div>
        );
    }

    const isDriver = activeRole === 'driver' || currentUser.role === 'driver';
    const isAdmin = currentUser.role === 'admin';

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="flex items-center gap-1.5 p-1 rounded-full hover:bg-zinc-100 transition-all"
            >
                <div className="w-9 h-9 rounded-full bg-zinc-200 text-zinc-600 flex items-center justify-center overflow-hidden border border-zinc-300">
                    {currentUser.avatar ? (
                        <img
                            src={currentUser.avatar}
                            alt={currentUser.name}
                            className="w-full h-full object-cover"
                        />
                    ) : (
                        <User className="w-5 h-5 text-zinc-500" />
                    )}
                </div>
                {dropdownOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-black font-bold" />
                ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-black font-bold" />
                )}
            </button>

            {dropdownOpen && (
                <div className="absolute right-0 mt-2 w-[320px] bg-white border border-zinc-200 text-black shadow-2xl rounded-2xl p-5 z-50 font-sans animate-in fade-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between pb-4 border-b border-zinc-100">
                        <div className="space-y-0.5 min-w-0">
                            <h3 className="text-xl font-bold text-black tracking-tight leading-tight truncate">
                                {currentUser.name}
                            </h3>
                            <span className="text-xs text-zinc-500 font-medium block truncate">
                                {currentUser.email}
                            </span>
                            <span className="text-[10px] font-mono uppercase text-zinc-400">
                                {isAdmin ? 'Administrator' : isDriver ? 'Partner Driver' : 'Rider Account'}
                            </span>
                        </div>
                        <div className="w-12 h-12 rounded-full bg-zinc-200 text-zinc-400 flex items-center justify-center overflow-hidden border border-zinc-300 shrink-0">
                            {currentUser.avatar ? (
                                <img
                                    src={currentUser.avatar}
                                    alt={currentUser.name}
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <User className="w-6 h-6 text-zinc-400" />
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 my-4">
                        <button
                            onClick={() => {
                                setDropdownOpen(false);
                                setWalletModalOpen(true);
                            }}
                            className="bg-zinc-100 hover:bg-zinc-200 rounded-2xl p-3 flex flex-col items-center justify-center gap-1.5 transition text-black font-bold text-xs"
                        >
                            <WalletIcon className="w-5 h-5 text-black" />
                            <span>Wallet</span>
                        </button>

                        <Link
                            href={isDriver ? '/driver/history' : '/rider/history'}
                            onClick={() => setDropdownOpen(false)}
                            className="bg-zinc-100 hover:bg-zinc-200 rounded-2xl p-3 flex flex-col items-center justify-center gap-1.5 transition text-black font-bold text-xs"
                        >
                            <ClipboardList className="w-5 h-5 text-black" />
                            <span>Activity</span>
                        </Link>
                    </div>

                    <div className="bg-zinc-100 hover:bg-zinc-200/80 rounded-2xl p-4 flex items-center justify-between transition my-3">
                        <div
                            onClick={() => {
                                setDropdownOpen(false);
                                setWalletModalOpen(true);
                            }}
                            className="flex-1 cursor-pointer"
                        >
                            <span className="text-sm font-semibold text-black block">Ube Cash</span>
                            <span className="text-base font-bold text-black">
                                {hideBalance
                                    ? 'NGN ••••••'
                                    : `NGN ${balance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setHideBalance((prev) => !prev);
                            }}
                            className="p-2 rounded-xl bg-white hover:bg-zinc-50 text-zinc-600 hover:text-black transition"
                            title={hideBalance ? 'Show balance' : 'Hide balance'}
                        >
                            {hideBalance ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        </button>
                    </div>

                    {isAdmin && (
                        <Link
                            href="/admin"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-3 p-3 hover:bg-zinc-50 rounded-xl text-sm font-semibold text-black transition border-t border-zinc-100"
                        >
                            <Shield className="w-4 h-4 text-black" />
                            <span>Admin Operations Console</span>
                        </Link>
                    )}

                    <button
                        onClick={async () => {
                            useRideStore.getState().resetState();
                            await logout();
                            setDropdownOpen(false);
                        }}
                        className="w-full py-3 mt-3 bg-zinc-100 hover:bg-zinc-200 text-red-600 font-bold text-sm rounded-xl transition text-center"
                    >
                        Sign out
                    </button>
                </div>
            )}
        </div>
    );
}
