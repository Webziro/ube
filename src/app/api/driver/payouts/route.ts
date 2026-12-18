import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { PayoutModel } from '@/models/Payout';
import { TransactionModel } from '@/models/Transaction';

export async function GET() {
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: true, earnings: 0, payouts: [] });
    }

    const [user, payouts] = await Promise.all([
        UserModel.findOne({ id: session.userId }).select('earnings').lean(),
        PayoutModel.find({ driverId: session.userId }).sort({ createdAt: -1 }).limit(30).lean(),
    ]);

    return NextResponse.json({
        success: true,
        earnings: user?.earnings || 0,
        payouts,
    });
}

export async function POST(request: Request) {
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
    }

    const session = await getAuthSessionFromRequest();
    if (!session || (session.role !== 'driver' && session.role !== 'admin')) {
        return NextResponse.json({ success: false, message: 'Driver authentication required.' }, { status: 403 });
    }

    try {
        const body = await request.json();
        const amount = Math.round(Number(body.amount) || 0);
        const bankName = String(body.bankName || '').trim();
        const accountNumber = String(body.accountNumber || '').trim();
        const accountName = String(body.accountName || '').trim();

        if (amount < 1000 || !bankName || !accountNumber || !accountName) {
            return NextResponse.json(
                { success: false, message: 'Minimum payout is ₦1,000 and full bank details are required.' },
                { status: 400 }
            );
        }

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable.' }, { status: 503 });
        }

        // Atomic balance check & debit prevents double-withdrawal race conditions
        const updatedDriver = await UserModel.findOneAndUpdate(
            { id: session.userId, earnings: { $gte: amount } },
            { $inc: { earnings: -amount } },
            { new: true }
        );

        if (!updatedDriver) {
            return NextResponse.json(
                { success: false, message: 'Insufficient available earnings for this cashout.' },
                { status: 400 }
            );
        }

        const reference = `ube_payout_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const payout = await PayoutModel.create({
            id: `pay_${Date.now()}`,
            driverId: session.userId,
            amount,
            bankName,
            accountNumber,
            accountName,
            reference,
            status: 'PENDING',
        });

        await TransactionModel.create({
            id: `tx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            userId: session.userId,
            type: 'DEBIT',
            category: 'PAYOUT',
            amount,
            reference,
            description: `Cashout request to ${bankName} (${accountNumber})`,
            status: 'PENDING',
        });

        return NextResponse.json({
            success: true,
            message: 'Cashout request submitted for settlement.',
            payout,
            remainingEarnings: updatedDriver.earnings || 0,
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Payout request failed' },
            { status: 500 }
        );
    }
}
