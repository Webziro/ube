import { create } from 'zustand';
import { buildSecureHeaders } from '@/lib/csrfClient';

export interface Transaction {
    id: string;
    type: 'CREDIT' | 'DEBIT';
    category?: string;
    amount: number;
    description: string;
    date: string;
    reference?: string;
    status: 'SUCCESS' | 'PENDING' | 'FAILED';
}

interface WalletState {
    balance: number;
    currency: string;
    transactions: Transaction[];
    paymentMethod: 'wallet' | 'paystack';
    isWalletModalOpen: boolean;
    loading: boolean;

    // Actions
    setPaymentMethod: (method: 'wallet' | 'paystack') => void;
    setWalletModalOpen: (open: boolean) => void;
    fetchWallet: () => Promise<void>;
    verifyPaystackTopUp: (reference: string) => Promise<{ success: boolean; message?: string }>;
    deductFunds: (amount: number, description: string) => boolean;
}

export const useWalletStore = create<WalletState>((set, get) => ({
    balance: 0,
    currency: 'NGN',
    paymentMethod: 'wallet',
    isWalletModalOpen: false,
    loading: false,
    transactions: [],

    setPaymentMethod: (method) => set({ paymentMethod: method }),

    setWalletModalOpen: (open) => {
        set({ isWalletModalOpen: open });
        if (open) {
            void get().fetchWallet();
        }
    },

    fetchWallet: async () => {
        set({ loading: true });
        try {
            const res = await fetch('/api/wallet', { credentials: 'include' });
            if (res.ok) {
                const data = await res.json();
                if (data.success) {
                    set({
                        balance: data.balance || 0,
                        currency: data.currency || 'NGN',
                        transactions: data.transactions || [],
                    });
                }
            }
        } catch {
            // Keep existing state on network error
        } finally {
            set({ loading: false });
        }
    },

    verifyPaystackTopUp: async (reference) => {
        try {
            const headers = await buildSecureHeaders();
            const res = await fetch('/api/wallet/verify', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify({ reference }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                await get().fetchWallet();
                return { success: true, message: data.message };
            }
            return { success: false, message: data.message || 'Payment verification failed.' };
        } catch {
            return { success: false, message: 'Network error verifying payment.' };
        }
    },

    // Optimistic local sync; authoritative debit happens server-side on COMPLETED
    deductFunds: (amount, description) => {
        const { balance, transactions } = get();
        const newTx: Transaction = {
            id: `tx_${Date.now()}`,
            type: 'DEBIT',
            amount,
            description,
            date: new Date().toLocaleString(),
            status: 'SUCCESS',
        };
        set({
            balance: Math.max(0, balance - amount),
            transactions: [newTx, ...transactions],
        });
        return true;
    },
}));
