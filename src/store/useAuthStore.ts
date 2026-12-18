import { create } from 'zustand';
import { UserProfile, UserRoleType, LoginPayload, RegisterPayload, LoginAlert } from '@/types/auth';
import { buildSecureHeaders } from '@/lib/csrfClient';

interface AuthStoreState {
    currentUser: UserProfile | null;
    isAuthenticated: boolean;
    sessionChecked: boolean;
    authModalOpen: boolean;
    authModalTab: 'login' | 'register';
    authModalRole: UserRoleType;
    loginAlert: LoginAlert | null;

    // Actions
    setAuthModalOpen: (open: boolean, tab?: 'login' | 'register', role?: UserRoleType) => void;
    checkSession: () => Promise<void>;
    login: (payload: LoginPayload) => Promise<{ success: boolean; message?: string }>;
    loginWithGoogle: (credential: string, role: UserRoleType) => Promise<{ success: boolean; message?: string }>;
    register: (payload: RegisterPayload) => Promise<{ success: boolean; message?: string }>;
    logout: () => Promise<void>;
    dismissLoginAlert: () => void;
}

/**
 * Auth store — intentionally keeps NO JWT in localStorage.
 * Authentication state is backed strictly by HTTP-Only, Secure, SameSite cookies
 * verified on the server via /api/auth/me.
 */
export const useAuthStore = create<AuthStoreState>()((set) => ({
    currentUser: null,
    isAuthenticated: false,
    sessionChecked: false,
    authModalOpen: false,
    authModalTab: 'login',
    authModalRole: 'passenger',
    loginAlert: null,

    setAuthModalOpen: (open, tab = 'login', role = 'passenger') => {
        set({ authModalOpen: open, authModalTab: tab, authModalRole: role });
    },

    checkSession: async () => {
        try {
            // Bootstrap CSRF cookie & verify HTTP-Only session cookie with server
            const res = await fetch('/api/auth/me', {
                method: 'GET',
                credentials: 'include',
            });
            if (res.ok) {
                const data = await res.json();
                if (data.success && data.user) {
                    set({
                        currentUser: data.user,
                        isAuthenticated: true,
                        sessionChecked: true,
                    });
                    return;
                }
            }
            set({ currentUser: null, isAuthenticated: false, sessionChecked: true });
        } catch {
            set({ currentUser: null, isAuthenticated: false, sessionChecked: true });
        }
    },

    login: async (payload) => {
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (res.ok && data.success && data.session) {
                set({
                    currentUser: data.session.user,
                    isAuthenticated: true,
                    sessionChecked: true,
                    authModalOpen: false,
                    loginAlert: data.loginAlert || null,
                });
                return { success: true };
            }
            return { success: false, message: data.message || 'Login failed' };
        } catch {
            return { success: false, message: 'Network error. Please try again.' };
        }
    },

    loginWithGoogle: async (credential, role) => {
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/auth/google', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify({ credential, role }),
            });
            const data = await res.json();
            if (res.ok && data.success && data.session) {
                set({
                    currentUser: data.session.user,
                    isAuthenticated: true,
                    sessionChecked: true,
                    authModalOpen: false,
                    loginAlert: data.loginAlert || null,
                });
                return { success: true };
            }
            return { success: false, message: data.message || 'Google sign-in failed' };
        } catch {
            return { success: false, message: 'Network error during Google sign-in.' };
        }
    },

    register: async (payload) => {
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/auth/register', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (res.ok && data.success && data.session) {
                set({
                    currentUser: data.session.user,
                    isAuthenticated: true,
                    sessionChecked: true,
                    authModalOpen: false,
                });
                return { success: true };
            }
            return { success: false, message: data.message || 'Registration failed' };
        } catch {
            return { success: false, message: 'Network error. Please try again.' };
        }
    },

    logout: async () => {
        try {
            const headers = await buildSecureHeaders();
            await fetch('/api/auth/logout', {
                method: 'POST',
                headers,
                credentials: 'include',
            });
        } catch {
            // Proceed with local state cleanup even if network fails
        }
        set({
            currentUser: null,
            isAuthenticated: false,
            loginAlert: null,
        });
    },

    dismissLoginAlert: () => set({ loginAlert: null }),
}));
