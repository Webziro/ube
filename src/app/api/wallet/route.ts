import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { TransactionModel } from '@/models/Transaction';

/**
 * GET /api/wallet
 * Returns the authenticated user's server-verified wallet balance & immutable ledger history
 */
export async function GET() {
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({
            success: true,
            balance: 0,
            currency: 'NGN',
            transactions: [],
        });
    }

    const [user, transactions] = await Promise.all([
        UserModel.findOne({ id: session.userId }).select('walletBalance').lean(),
        TransactionModel.find({ userId: session.userId })
            .sort({ createdAt: -1 })
            .limit(30)
            .lean(),
    ]);

    return NextResponse.json({
        success: true,
        balance: user?.walletBalance || 0,
        currency: 'NGN',
        transactions: transactions.map((tx) => ({
            id: tx.id,
            type: tx.type,
            category: tx.category,
            amount: tx.amount,
            description: tx.description,
            reference: tx.reference,
            status: tx.status,
            date: tx.createdAt ? new Date(tx.createdAt).toLocaleString() : '',
        })),
    });
}
