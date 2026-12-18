'use client';

import React, { useEffect, useState } from 'react';
import { X, Shield, Laptop, Trash2, Lock, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { buildSecureHeaders } from '@/lib/csrfClient';

interface DeviceSession {
    sessionId: string;
    deviceName: string;
    ipAddress: string;
    isCurrent: boolean;
    createdAt: string;
}

interface SecurityEventLog {
    id: string;
    eventType: string;
    ipAddress: string;
    details?: string;
    createdAt: string;
}

interface Props {
    open: boolean;
    onClose: () => void;
}

export default function SessionSecurityModal({ open, onClose }: Props) {
    const [sessions, setSessions] = useState<DeviceSession[]>([]);
    const [logs, setLogs] = useState<SecurityEventLog[]>([]);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Re-authentication prompt state
    const [showReauth, setShowReauth] = useState(false);
    const [reauthPassword, setReauthPassword] = useState('');
    const [reauthLoading, setReauthLoading] = useState(false);

    const loadSecurityData = async () => {
        setLoading(true);
        setError(null);
        try {
            const [sessRes, logRes] = await Promise.all([
                fetch('/api/auth/sessions', { credentials: 'include' }),
                fetch('/api/auth/security-logs', { credentials: 'include' }),
            ]);
            if (sessRes.ok) {
                const sessData = await sessRes.json();
                setSessions(sessData.sessions || []);
            }
            if (logRes.ok) {
                const logData = await logRes.json();
                setLogs(logData.logs || []);
            }
        } catch {
            setError('Failed to load security information.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (open) {
            loadSecurityData();
            setMessage(null);
            setError(null);
            setShowReauth(false);
        }
    }, [open]);

    if (!open) return null;

    const handleRevokeSession = async (sessionId: string) => {
        setError(null);
        setMessage(null);
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/auth/sessions', {
                method: 'DELETE',
                headers,
                credentials: 'include',
                body: JSON.stringify({ sessionId }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setMessage('Device signed out.');
                await loadSecurityData();
            } else {
                setError(data.message || 'Unable to revoke device.');
            }
        } catch {
            setError('Network error revoking device.');
        }
    };

    const handleRevokeAllOthers = async () => {
        setError(null);
        setMessage(null);
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/auth/sessions', {
                method: 'DELETE',
                headers,
                credentials: 'include',
                body: JSON.stringify({ revokeOthers: true }),
            });
            const data = await res.json();
            if (res.status === 403 && data.requireReauth) {
                setShowReauth(true);
                return;
            }
            if (res.ok && data.success) {
                setMessage(data.message || 'All other devices signed out.');
                await loadSecurityData();
            } else {
                setError(data.message || 'Unable to sign out other devices.');
            }
        } catch {
            setError('Network error.');
        }
    };

    const handleReauthSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setReauthLoading(true);
        setError(null);
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/auth/reauthenticate', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify({ password: reauthPassword }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setShowReauth(false);
                setReauthPassword('');
                await handleRevokeAllOthers();
            } else {
                setError(data.message || 'Re-authentication failed.');
            }
        } catch {
            setError('Network error during re-authentication.');
        } finally {
            setReauthLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm font-sans text-black">
            <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden border border-zinc-200">
                <div className="p-5 flex items-center justify-between border-b border-zinc-100">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-black text-white flex items-center justify-center">
                            <Shield className="w-4 h-4" />
                        </div>
                        <div>
                            <h2 className="text-base font-black text-black">Security & Active Devices</h2>
                            <p className="text-[11px] text-zinc-500">Manage sessions and review login activity</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 text-zinc-400 hover:text-black hover:bg-zinc-100 rounded-full transition"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
                    {message && (
                        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl font-medium flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>{message}</span>
                        </div>
                    )}
                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Re-authentication Prompt */}
                    {showReauth && (
                        <form
                            onSubmit={handleReauthSubmit}
                            className="p-4 bg-zinc-50 border border-zinc-200 rounded-xl space-y-3"
                        >
                            <div className="flex items-center gap-2 text-xs font-bold text-black">
                                <Lock className="w-4 h-4" />
                                <span>Re-enter your password to continue</span>
                            </div>
                            <input
                                type="password"
                                value={reauthPassword}
                                onChange={(e) => setReauthPassword(e.target.value)}
                                placeholder="Current password"
                                className="w-full bg-white border border-zinc-300 p-2.5 rounded-lg text-xs text-black focus:outline-none focus:ring-2 focus:ring-black"
                                required
                            />
                            <div className="flex gap-2">
                                <button
                                    type="submit"
                                    disabled={reauthLoading}
                                    className="flex-1 py-2 bg-black text-white text-xs font-bold rounded-lg hover:bg-zinc-800 transition"
                                >
                                    {reauthLoading ? 'Verifying...' : 'Verify & Sign Out Others'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowReauth(false)}
                                    className="px-3 py-2 bg-zinc-200 text-zinc-700 text-xs font-bold rounded-lg hover:bg-zinc-300 transition"
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    )}

                    {/* Active Devices Section */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                                Active Devices ({sessions.length})
                            </h3>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={loadSecurityData}
                                    className="p-1.5 text-zinc-500 hover:text-black rounded-lg hover:bg-zinc-100 transition"
                                    title="Refresh"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                                </button>
                                {sessions.length > 1 && (
                                    <button
                                        onClick={handleRevokeAllOthers}
                                        className="text-[11px] font-bold text-red-600 hover:underline"
                                    >
                                        Sign out all other devices
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="space-y-2">
                            {sessions.map((s) => (
                                <div
                                    key={s.sessionId}
                                    className="p-3 border border-zinc-200 rounded-xl flex items-center justify-between gap-3"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-8 h-8 rounded-lg bg-zinc-100 flex items-center justify-center shrink-0">
                                            <Laptop className="w-4 h-4 text-black" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-bold text-black truncate">
                                                    {s.deviceName}
                                                </span>
                                                {s.isCurrent && (
                                                    <span className="text-[10px] font-bold px-1.5 py-0.5 bg-black text-white rounded">
                                                        This device
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-[11px] text-zinc-500">
                                                IP: {s.ipAddress} · {new Date(s.createdAt).toLocaleString()}
                                            </div>
                                        </div>
                                    </div>
                                    {!s.isCurrent && (
                                        <button
                                            onClick={() => handleRevokeSession(s.sessionId)}
                                            className="p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                                            title="Revoke device"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Recent Security Events Section */}
                    {logs.length > 0 && (
                        <div className="space-y-2 pt-3 border-t border-zinc-100">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                                Recent Security Activity
                            </h3>
                            <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                {logs.slice(0, 8).map((log) => (
                                    <div
                                        key={log.id}
                                        className="p-2.5 bg-zinc-50 rounded-lg flex items-center justify-between text-[11px]"
                                    >
                                        <div className="min-w-0">
                                            <span className="font-bold text-black">{log.eventType}</span>
                                            {log.details && (
                                                <p className="text-zinc-500 truncate">{log.details}</p>
                                            )}
                                        </div>
                                        <span className="text-zinc-400 shrink-0 ml-2">
                                            {new Date(log.createdAt).toLocaleDateString()}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
