'use client';

import React, { useState, useEffect } from 'react';
import { useWalletStore } from '@/store/useWalletStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useRideStore } from '@/store/useRideStore';
import {
    Wallet,
    X,
    CreditCard,
    ArrowDownRight,
    ArrowUpRight,
    CheckCircle2,
    ShieldCheck,
    AlertCircle,
    Eye,
    EyeOff,
} from 'lucide-react';

declare global {
    interface Window {
        PaystackPop?: any;
    }
}

export default function WalletModal() {
    const {
        balance,
        transactions,
        isWalletModalOpen,
        setWalletModalOpen,
        verifyPaystackTopUp,
        fetchWallet,
    } = useWalletStore();
    const { currentUser } = useAuthStore();
    const { activeRole } = useRideStore();
    const [amount, setAmount] = useState<number>(5000);
    const [customAmount, setCustomAmount] = useState<string>('');
    const [isProcessing, setIsProcessing] = useState<boolean>(false);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [hideBalance, setHideBalance] = useState<boolean>(false);

    const isDriver = currentUser?.role === 'driver' || activeRole === 'driver';

    useEffect(() => {
        if (typeof window !== 'undefined' && !window.PaystackPop) {
            const script = document.createElement('script');
            script.src = 'https://js.paystack.co/v1/inline.js';
            script.async = true;
            document.body.appendChild(script);
        }
    }, []);

    useEffect(() => {
        if (isWalletModalOpen) {
            void fetchWallet();
            setErrorMessage(null);
            setSuccessMessage(null);
        }
    }, [isWalletModalOpen, fetchWallet]);

    if (!isWalletModalOpen) return null;

    const selectedAmount = customAmount ? parseFloat(customAmount) || 0 : amount;

    const handlePaystackTopUp = () => {
        if (isDriver) {
            setErrorMessage('Drivers cannot fund wallets directly. Earnings are credited automatically from completed trips.');
            return;
        }
        if (selectedAmount < 500) {
            setErrorMessage('Minimum top-up amount is ₦500.');
            return;
        }
        setErrorMessage(null);
        setSuccessMessage(null);

        const publicKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || '';
        const isValidKey =
            (publicKey.startsWith('pk_test_') || publicKey.startsWith('pk_live_')) &&
            !publicKey.includes('demo') &&
            !publicKey.includes('<');

        if (!window.PaystackPop || !isValidKey) {
            setErrorMessage('Paystack payment gateway is not configured for this environment.');
            return;
        }

        if (!currentUser?.email) {
            setErrorMessage('Please sign in to fund your Ube Wallet.');
            return;
        }

        setIsProcessing(true);
        const reference = `ube_topup_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

        try {
            const handler = window.PaystackPop.setup({
                key: publicKey,
                email: currentUser.email,
                amount: Math.round(selectedAmount * 100),
                currency: 'NGN',
                ref: reference,
                metadata: {
                    custom_fields: [
                        {
                            display_name: 'Passenger Name',
                            variable_name: 'passenger_name',
                            value: currentUser.name,
                        },
                    ],
                },
                callback: function (response: { reference?: string }) {
                    void (async () => {
                        const verifyRes = await verifyPaystackTopUp(response?.reference || reference);
                        setIsProcessing(false);
                        if (verifyRes.success) {
                            setCustomAmount('');
                            setAmount(5000);
                            setSuccessMessage(
                                verifyRes.message ||
                                    `₦${selectedAmount.toLocaleString()} credited to your Ube Wallet!`
                            );
                            // Automatically close payment modal after brief confirmation
                            setTimeout(() => {
                                setSuccessMessage(null);
                                setWalletModalOpen(false);
                            }, 1200);
                        } else {
                            setErrorMessage(verifyRes.message || 'Server payment verification failed.');
                        }
                    })();
                },
                onClose: function () {
                    setIsProcessing(false);
                },
            });
            handler.openIframe();
        } catch {
            setIsProcessing(false);
            setErrorMessage('Unable to launch Paystack checkout. Please try again.');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-md overflow-hidden text-white shadow-2xl flex flex-col max-h-[90vh]">
                <div className="p-4 border-b border-zinc-900 flex items-center justify-between bg-zinc-900/40">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
                            <Wallet className="w-4 h-4 text-emerald-400" />
                        </div>
                        <div>
                            <h2 className="text-sm font-bold tracking-tight">UBE Wallet & Payments</h2>
                            <p className="text-[11px] text-zinc-400">Cashless Paystack Ledger</p>
                        </div>
                    </div>
                    <button
                        onClick={() => setWalletModalOpen(false)}
                        className="p-1.5 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white transition"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-5 flex-1">
                    {successMessage && (
                        <div className="p-3 bg-emerald-950/80 border border-emerald-700/60 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                            <span>{successMessage}</span>
                        </div>
                    )}

                    {errorMessage && (
                        <div className="p-3 bg-red-950/80 border border-red-700/60 rounded-xl text-red-300 text-xs flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                            <span>{errorMessage}</span>
                        </div>
                    )}

                    {/* Balance Card with Hide/Unhide Eye Toggle */}
                    <div className="bg-gradient-to-br from-zinc-900 to-black p-5 rounded-2xl border border-zinc-800 relative overflow-hidden">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                                Available Balance
                            </span>
                            <button
                                type="button"
                                onClick={() => setHideBalance((prev) => !prev)}
                                className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition flex items-center gap-1 text-[10px] font-mono"
                                title={hideBalance ? 'Show balance' : 'Hide balance'}
                            >
                                {hideBalance ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                <span>{hideBalance ? 'Show' : 'Hide'}</span>
                            </button>
                        </div>
                        <div className="text-3xl font-mono font-bold text-white tracking-tight">
                            {hideBalance
                                ? '₦••••••••'
                                : `₦${balance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`}
                        </div>
                        <div className="mt-3 flex items-center gap-2 text-[11px] text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Cashless Digital Wallet • Paystack Verified</span>
                        </div>
                    </div>

                    {/* Top-up Options: Passengers ONLY (Drivers cannot fund wallet; cash is not allowed) */}
                    {!isDriver && !successMessage && (
                        <div>
                            <label className="text-xs font-semibold text-zinc-300 mb-2 block">
                                Top-Up Amount (NGN)
                            </label>
                            <div className="grid grid-cols-3 gap-2 mb-3">
                                {[2000, 5000, 10000].map((preset) => (
                                    <button
                                        key={preset}
                                        type="button"
                                        onClick={() => {
                                            setAmount(preset);
                                            setCustomAmount('');
                                        }}
                                        className={`py-2 px-3 rounded-xl border text-xs font-mono font-bold transition ${
                                            amount === preset && !customAmount
                                                ? 'bg-white text-black border-white'
                                                : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                                        }`}
                                    >
                                        ₦{preset.toLocaleString()}
                                    </button>
                                ))}
                            </div>

                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 font-mono text-xs">
                                    ₦
                                </span>
                                <input
                                    type="number"
                                    min={500}
                                    placeholder="Custom amount (min ₦500)"
                                    value={customAmount}
                                    onChange={(e) => setCustomAmount(e.target.value)}
                                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl py-2.5 pl-7 pr-3 text-xs text-white font-mono focus:outline-none focus:border-white transition"
                                />
                            </div>

                            <button
                                onClick={handlePaystackTopUp}
                                disabled={isProcessing || selectedAmount < 500}
                                className="w-full mt-3 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition"
                            >
                                {isProcessing ? (
                                    <span>Verifying with Paystack...</span>
                                ) : (
                                    <>
                                        <CreditCard className="w-4 h-4" />
                                        <span>Fund ₦{selectedAmount.toLocaleString()} via Paystack</span>
                                    </>
                                )}
                            </button>
                        </div>
                    )}

                    {isDriver && (
                        <div className="p-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-400">
                            Partner driver accounts are cashless payout accounts. Trip earnings are credited automatically upon ride completion — visit <strong>Activity</strong> to cash out to your bank.
                        </div>
                    )}

                    <div>
                        <h3 className="text-xs font-semibold text-zinc-400 mb-2">Recent Transactions</h3>
                        <div className="space-y-2">
                            {transactions.length === 0 ? (
                                <p className="text-xs text-zinc-500 italic py-2">No transactions recorded yet.</p>
                            ) : (
                                transactions.slice(0, 8).map((tx) => (
                                    <div
                                        key={tx.id}
                                        className="p-3 bg-zinc-900/60 border border-zinc-900 rounded-xl flex items-center justify-between"
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div
                                                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                                                    tx.type === 'CREDIT'
                                                        ? 'bg-emerald-950 text-emerald-400'
                                                        : 'bg-zinc-800 text-zinc-300'
                                                }`}
                                            >
                                                {tx.type === 'CREDIT' ? (
                                                    <ArrowDownRight className="w-4 h-4" />
                                                ) : (
                                                    <ArrowUpRight className="w-4 h-4" />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-xs font-medium text-white truncate">
                                                    {tx.description}
                                                </div>
                                                <div className="text-[10px] text-zinc-500">{tx.date}</div>
                                            </div>
                                        </div>
                                        <div
                                            className={`text-xs font-mono font-bold shrink-0 ml-2 ${
                                                tx.type === 'CREDIT' ? 'text-emerald-400' : 'text-zinc-300'
                                            }`}
                                        >
                                            {tx.type === 'CREDIT' ? '+' : '-'}₦
                                            {tx.amount.toLocaleString()}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>

                <div className="p-3 bg-zinc-900/60 border-t border-zinc-900 text-center">
                    <span className="text-[10px] text-zinc-500 font-mono flex items-center justify-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-500" />
                        256-bit PCI-DSS Compliant Payment Gateway via Paystack
                    </span>
                </div>
            </div>
        </div>
    );
}
