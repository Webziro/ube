'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { UserRoleType, VehicleInfo } from '@/types/auth';
import { buildSecureHeaders } from '@/lib/csrfClient';
import { X, Mail, Phone, ArrowRight, ChevronDown, Eye, EyeOff, CheckCircle2 } from 'lucide-react';

declare global {
    interface Window {
        google?: {
            accounts?: {
                id?: {
                    initialize: (config: {
                        client_id: string;
                        callback: (response: { credential?: string }) => void;
                    }) => void;
                    renderButton: (
                        parent: HTMLElement,
                        options: Record<string, string | number>
                    ) => void;
                };
            };
        };
    }
}

export default function AuthModal() {
    const {
        authModalOpen,
        authModalTab,
        authModalRole,
        setAuthModalOpen,
        login,
        loginWithGoogle,
        register,
    } = useAuthStore();

    const googleButtonRef = useRef<HTMLDivElement>(null);
    const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

    const [tab, setTab] = useState<'login' | 'register' | 'forgot'>(authModalTab || 'login');
    const [role, setRole] = useState<UserRoleType>(authModalRole || 'passenger');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Form inputs
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [resetSent, setResetSent] = useState(false);
    const [resetMessage, setResetMessage] = useState<string | null>(null);
    const [resetOtp, setResetOtp] = useState('');
    const [newResetPassword, setNewResetPassword] = useState('');
    const [resetCompleted, setResetCompleted] = useState(false);

    // Driver vehicle details
    const [make, setMake] = useState('Toyota');
    const [model, setModel] = useState('Camry');
    const [color, setColor] = useState('Black');
    const [plate, setPlate] = useState('');
    const [tier, setTier] = useState<VehicleInfo['tier']>('Ube Comfort');

    // Initialize real Google Identity Services button when NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured
    useEffect(() => {
        if (!authModalOpen || tab === 'forgot' || !googleClientId) return;

        const initGoogle = () => {
            if (!window.google?.accounts?.id || !googleButtonRef.current) return;
            googleButtonRef.current.innerHTML = '';
            window.google.accounts.id.initialize({
                client_id: googleClientId,
                callback: async (response) => {
                    if (!response.credential) return;
                    setLoading(true);
                    setError(null);
                    const res = await loginWithGoogle(response.credential, role);
                    setLoading(false);
                    if (!res.success) {
                        setError(res.message || 'Google sign-in failed.');
                    }
                },
            });
            window.google.accounts.id.renderButton(googleButtonRef.current, {
                theme: 'outline',
                size: 'large',
                width: 360,
                text: tab === 'login' ? 'signin_with' : 'signup_with',
            });
        };

        if (window.google?.accounts?.id) {
            initGoogle();
            return;
        }

        const existingScript = document.getElementById('google-gsi-client');
        if (!existingScript) {
            const script = document.createElement('script');
            script.id = 'google-gsi-client';
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.defer = true;
            script.onload = initGoogle;
            document.body.appendChild(script);
        } else {
            existingScript.addEventListener('load', initGoogle);
            return () => existingScript.removeEventListener('load', initGoogle);
        }
    }, [authModalOpen, tab, role, googleClientId, loginWithGoogle]);

    if (!authModalOpen) return null;

    const validatePasswordComplexity = (pass: string): { valid: boolean; message?: string } => {
        if (!pass) return { valid: false, message: 'Password is required' };
        if (pass.length < 7) {
            return { valid: false, message: 'Password must be at least 7 characters long.' };
        }
        if (!/[A-Z]/.test(pass)) {
            return { valid: false, message: 'Password must contain at least 1 uppercase letter (A-Z).' };
        }
        if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pass)) {
            return { valid: false, message: 'Password must contain at least 1 special character (e.g. @, #, $, !).' };
        }
        return { valid: true };
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (tab === 'forgot') {
            if (!email.trim()) {
                setError('Please enter your email address');
                return;
            }
            setLoading(true);
            try {
                const headers = await buildSecureHeaders();
                if (!resetSent) {
                    const res = await fetch('/api/auth/forgot-password', {
                        method: 'POST',
                        headers,
                        credentials: 'include',
                        body: JSON.stringify({ email: email.trim() }),
                    });
                    const data = await res.json();
                    if (res.ok && data.success) {
                        setResetMessage(data.message);
                        setResetSent(true);
                    } else {
                        setError(data.message || 'Unable to process recovery request.');
                    }
                } else {
                    const val = validatePasswordComplexity(newResetPassword);
                    if (!val.valid) {
                        setError(val.message || 'Invalid new password');
                        setLoading(false);
                        return;
                    }
                    const res = await fetch('/api/auth/reset-password', {
                        method: 'POST',
                        headers,
                        credentials: 'include',
                        body: JSON.stringify({
                            email: email.trim(),
                            otp: resetOtp.trim(),
                            newPassword: newResetPassword,
                        }),
                    });
                    const data = await res.json();
                    if (res.ok && data.success) {
                        setResetCompleted(true);
                    } else {
                        setError(data.message || 'Invalid or expired recovery code.');
                    }
                }
            } catch {
                setError('Network error. Please try again.');
            } finally {
                setLoading(false);
            }
            return;
        }

        if (!email.trim() || !password) {
            setError('Email and password are required.');
            return;
        }

        if (tab === 'register') {
            const val = validatePasswordComplexity(password);
            if (!val.valid) {
                setError(val.message || 'Invalid password format');
                return;
            }
            if (!name.trim() || !phone.trim()) {
                setError('Full name and phone number are required.');
                return;
            }
            if (role === 'driver' && !plate.trim()) {
                setError('Vehicle plate number is required for driver registration.');
                return;
            }
        }

        setLoading(true);

        if (tab === 'login') {
            const res = await login({
                phoneOrEmail: email.trim(),
                pin: password,
            });
            setLoading(false);
            if (!res.success) setError(res.message || 'Invalid credentials');
        } else {
            const vehicle: VehicleInfo | undefined =
                role === 'driver'
                    ? { make, model, color, plate: plate.trim().toUpperCase(), tier }
                    : undefined;

            const res = await register({
                name: name.trim(),
                email: email.trim(),
                phone: phone.trim(),
                password,
                role,
                vehicle,
            });
            setLoading(false);
            if (!res.success) setError(res.message || 'Registration failed');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in font-sans text-black">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden relative border border-zinc-200">
                <div className="p-6 flex items-center justify-between border-b border-zinc-100">
                    <div>
                        <div className="text-2xl font-black tracking-tight text-black">Ube</div>
                        <p className="text-xs text-zinc-500 mt-1">
                            {tab === 'forgot'
                                ? 'Reset your password'
                                : tab === 'login'
                                    ? 'Sign in to your Ube account'
                                    : 'Create your Ube account'}
                        </p>
                    </div>
                    <button
                        onClick={() => setAuthModalOpen(false)}
                        className="p-2 text-zinc-400 hover:text-black hover:bg-zinc-100 rounded-full transition"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {tab !== 'forgot' && (
                    <div className="flex border-b border-zinc-100 bg-zinc-50/50">
                        <button
                            type="button"
                            onClick={() => {
                                setError(null);
                                setTab('login');
                            }}
                            className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 ${tab === 'login'
                                ? 'border-black text-black bg-white'
                                : 'border-transparent text-zinc-400 hover:text-zinc-600'
                                }`}
                        >
                            Log in
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setError(null);
                                setTab('register');
                            }}
                            className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 ${tab === 'register'
                                ? 'border-black text-black bg-white'
                                : 'border-transparent text-zinc-400 hover:text-zinc-600'
                                }`}
                        >
                            Sign up
                        </button>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                    {tab === 'forgot' ? (
                        resetCompleted ? (
                            <div className="py-6 text-center space-y-4">
                                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                                    <CheckCircle2 className="w-8 h-8" />
                                </div>
                                <h3 className="text-lg font-bold text-black">Password Updated</h3>
                                <p className="text-xs text-zinc-600">
                                    Your password has been reset and all prior sessions were signed out.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setResetSent(false);
                                        setResetCompleted(false);
                                        setResetOtp('');
                                        setNewResetPassword('');
                                        setTab('login');
                                    }}
                                    className="w-full py-3 bg-black text-white font-bold text-xs rounded-xl hover:bg-zinc-800 transition"
                                >
                                    Back to Login
                                </button>
                            </div>
                        ) : resetSent ? (
                            <div className="space-y-4">
                                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl font-medium">
                                    {resetMessage ||
                                        'If an account exists for that email address, a 6-digit recovery code has been sent.'}
                                </div>

                                {error && (
                                    <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
                                        {error}
                                    </div>
                                )}

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-zinc-700 block">
                                        6-Digit Recovery Code (Expires in 15m)
                                    </label>
                                    <input
                                        type="text"
                                        value={resetOtp}
                                        onChange={(e) => setResetOtp(e.target.value)}
                                        placeholder="123456"
                                        maxLength={6}
                                        className="w-full bg-zinc-100 border border-zinc-200 p-3 rounded-xl text-xs text-black tracking-widest font-bold placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-black"
                                        required
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-zinc-700 block">
                                        New Password
                                    </label>
                                    <input
                                        type="password"
                                        value={newResetPassword}
                                        onChange={(e) => setNewResetPassword(e.target.value)}
                                        placeholder="••••••••"
                                        className="w-full bg-zinc-100 border border-zinc-200 p-3 rounded-xl text-xs text-black placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-black"
                                        required
                                    />
                                    <p className="text-[10px] text-zinc-500">
                                        7+ chars, 1 uppercase letter, and 1 special character.
                                    </p>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full py-3.5 bg-black text-white font-bold text-xs rounded-xl hover:bg-zinc-800 transition"
                                >
                                    {loading ? 'Updating Password...' : 'Reset Password'}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setResetSent(false);
                                        setError(null);
                                        setTab('login');
                                    }}
                                    className="w-full text-center text-xs font-bold text-zinc-500 hover:text-black transition"
                                >
                                    Back to Login
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="text-xs text-zinc-600">
                                    Enter your registered email address below to receive a 6-digit recovery code.
                                </div>

                                {error && (
                                    <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
                                        {error}
                                    </div>
                                )}

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-zinc-700 block">Email Address</label>
                                    <div className="relative">
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder="name@example.com"
                                            className="w-full bg-zinc-100 border border-zinc-200 p-3 rounded-xl text-xs text-black placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-black pr-10"
                                            required
                                        />
                                        <Mail className="w-4 h-4 text-zinc-400 absolute right-3.5 top-3.5" />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full py-3.5 bg-black hover:bg-zinc-800 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-lg"
                                >
                                    {loading ? 'Sending...' : 'Send Recovery Code'}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setTab('login')}
                                    className="w-full text-center text-xs font-bold text-zinc-500 hover:text-black transition"
                                >
                                    Cancel and Back to Login
                                </button>
                            </div>
                        )
                    ) : (
                        <>
                            {error && (
                                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
                                    {error}
                                </div>
                            )}

                            {googleClientId && (
                                <div className="space-y-3">
                                    <div ref={googleButtonRef} className="w-full flex justify-center min-h-[40px]" />
                                    <div className="flex items-center text-zinc-400 text-xs">
                                        <div className="flex-1 border-t border-zinc-200" />
                                        <span className="px-3 font-medium">or continue with email</span>
                                        <div className="flex-1 border-t border-zinc-200" />
                                    </div>
                                </div>
                            )}

                            {tab === 'register' && (
                                <>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-zinc-700 block">Account Type</label>
                                        <div className="relative">
                                            <select
                                                value={role}
                                                onChange={(e) => setRole(e.target.value as UserRoleType)}
                                                className="w-full bg-zinc-100 border border-zinc-200 p-3 rounded-xl text-sm font-semibold text-black appearance-none focus:outline-none focus:ring-2 focus:ring-black pr-10 cursor-pointer"
                                            >
                                                <option value="passenger">User / Rider (Get a ride)</option>
                                                <option value="driver">Partner Driver (Drive & Earn)</option>
                                            </select>
                                            <ChevronDown className="w-4 h-4 text-zinc-500 absolute right-3.5 top-3.5 pointer-events-none" />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-zinc-700 block">Full Name</label>
                                        <input
                                            type="text"
                                            value={name}
                                            onChange={(e) => setName(e.target.value)}
                                            placeholder="Chinedu Okafor"
                                            className="w-full bg-zinc-100 border border-zinc-200 p-3 rounded-xl text-xs text-black placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-black"
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-zinc-700 block">Phone Number</label>
                                        <div className="relative">
                                            <input
                                                type="tel"
                                                value={phone}
                                                onChange={(e) => setPhone(e.target.value)}
                                                placeholder="+234 801 234 5678"
                                                className="w-full bg-zinc-100 border border-zinc-200 p-3 rounded-xl text-xs text-black placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-black pr-10"
                                                required
                                            />
                                            <Phone className="w-4 h-4 text-zinc-400 absolute right-3.5 top-3.5" />
                                        </div>
                                    </div>
                                </>
                            )}

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-zinc-700 block">
                                    {tab === 'login' ? 'Email or Phone Number' : 'Email Address'}
                                </label>
                                <div className="relative">
                                    <input
                                        type={tab === 'login' ? 'text' : 'email'}
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        placeholder="name@example.com"
                                        className="w-full bg-zinc-100 border border-zinc-200 p-3 rounded-xl text-xs text-black placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-black pr-10"
                                        required
                                    />
                                    <Mail className="w-4 h-4 text-zinc-400 absolute right-3.5 top-3.5" />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <div className="flex justify-between items-center">
                                    <label className="text-xs font-bold text-zinc-700 block">Password</label>
                                    {tab === 'login' && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setError(null);
                                                setResetSent(false);
                                                setResetCompleted(false);
                                                setTab('forgot');
                                            }}
                                            className="text-[11px] font-bold text-black hover:underline"
                                        >
                                            Forgot password?
                                        </button>
                                    )}
                                </div>

                                <div className="relative">
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="••••••••"
                                        className="w-full bg-zinc-100 border border-zinc-200 p-3 rounded-xl text-xs text-black placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-black pr-10"
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3.5 top-3 text-zinc-400 hover:text-black transition"
                                        title={showPassword ? 'Hide Password' : 'Show Password'}
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                                {tab === 'register' && (
                                    <p className="text-[10px] text-zinc-500 font-medium">
                                        7+ characters with at least 1 uppercase letter and 1 special character.
                                    </p>
                                )}
                            </div>

                            {tab === 'register' && role === 'driver' && (
                                <div className="space-y-3 pt-3 border-t border-zinc-100">
                                    <span className="text-xs font-bold text-zinc-800 block">
                                        Vehicle Information (Requires Admin KYC Approval)
                                    </span>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[10px] font-bold text-zinc-500">Make</label>
                                            <input
                                                type="text"
                                                value={make}
                                                onChange={(e) => setMake(e.target.value)}
                                                className="w-full bg-zinc-100 border border-zinc-200 p-2.5 text-xs text-black rounded-lg"
                                                required
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-zinc-500">Model</label>
                                            <input
                                                type="text"
                                                value={model}
                                                onChange={(e) => setModel(e.target.value)}
                                                className="w-full bg-zinc-100 border border-zinc-200 p-2.5 text-xs text-black rounded-lg"
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[10px] font-bold text-zinc-500">Color</label>
                                            <input
                                                type="text"
                                                value={color}
                                                onChange={(e) => setColor(e.target.value)}
                                                className="w-full bg-zinc-100 border border-zinc-200 p-2.5 text-xs text-black rounded-lg"
                                                required
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-zinc-500">Plate Number</label>
                                            <input
                                                type="text"
                                                value={plate}
                                                onChange={(e) => setPlate(e.target.value)}
                                                placeholder="LAG-550-AB"
                                                className="w-full bg-zinc-100 border border-zinc-200 p-2.5 text-xs text-black rounded-lg uppercase"
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-zinc-500">Service Tier</label>
                                        <select
                                            value={tier}
                                            onChange={(e) => setTier(e.target.value as VehicleInfo['tier'])}
                                            className="w-full bg-zinc-100 border border-zinc-200 p-2.5 text-xs text-black rounded-lg"
                                        >
                                            <option value="Ube Go">Ube Go</option>
                                            <option value="Ube Comfort">Ube Comfort</option>
                                            <option value="Ube Exec">Ube Exec</option>
                                            <option value="Ube XL">Ube XL</option>
                                        </select>
                                    </div>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full py-3.5 bg-black hover:bg-zinc-800 text-white font-bold text-sm rounded-xl transition flex items-center justify-center gap-2 mt-4 shadow-lg"
                            >
                                {loading ? (
                                    <span>Processing...</span>
                                ) : (
                                    <>
                                        <span>{tab === 'login' ? 'Log in' : 'Sign up'}</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </>
                                )}
                            </button>
                        </>
                    )}
                </form>
            </div>
        </div>
    );
}
