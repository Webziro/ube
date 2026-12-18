import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { TransactionModel } from '@/models/Transaction';

/**
 * POST /api/wallet/verify
 * Verifies a Paystack transaction reference strictly server-side before crediting walletBalance
 */
export async function POST(request: Request) {
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
    }

    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
        return NextResponse.json(
            { success: false, message: 'Payment gateway is not configured on the server.' },
            { status: 503 }
        );
    }

    try {
        const body = await request.json();
        const reference = String(body.reference || '').trim();
        if (!reference) {
            return NextResponse.json({ success: false, message: 'Payment reference is required.' }, { status: 400 });
        }

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable.' }, { status: 503 });
        }

        // Idempotency check
        const existingTx = await TransactionModel.findOne({ reference });
        if (existingTx) {
            const user = await UserModel.findOne({ id: session.userId }).select('walletBalance').lean();
            return NextResponse.json({
                success: true,
                alreadyProcessed: true,
                balance: user?.walletBalance || 0,
            });
        }

        // Verify with Paystack API server-side
        const verifyRes = await fetch(
            `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
            {
                headers: {
                    Authorization: `Bearer ${secretKey}`,
                },
            }
        );

        const verifyData = await verifyRes.json();
        if (!verifyRes.ok || !verifyData.status || verifyData.data?.status !== 'success') {
            return NextResponse.json(
                { success: false, message: 'Paystack transaction verification failed.' },
                { status: 400 }
            );
        }

        const amountInNaira = Math.round((Number(verifyData.data.amount) || 0) / 100);
        if (amountInNaira <= 0) {
            return NextResponse.json({ success: false, message: 'Invalid transaction amount.' }, { status: 400 });
        }

        await TransactionModel.create({
            id: `tx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            userId: session.userId,
            type: 'CREDIT',
            category: 'TOPUP',
            amount: amountInNaira,
            currency: verifyData.data.currency || 'NGN',
            reference,
            description: 'Paystack Card Top-Up',
            status: 'SUCCESS',
        });

        const updatedUser = await UserModel.findOneAndUpdate(
            { id: session.userId },
            { $inc: { walletBalance: amountInNaira } },
            { new: true }
        )
            .select('walletBalance')
            .lean();

        return NextResponse.json({
            success: true,
            amount: amountInNaira,
            balance: updatedUser?.walletBalance || 0,
            message: `₦${amountInNaira.toLocaleString()} credited to your Ube Wallet.`,
        });
    } catch (error: any) {
        if (error?.code === 11000) {
            return NextResponse.json({ success: true, alreadyProcessed: true });
        }
        return NextResponse.json(
            { success: false, message: error.message || 'Verification failed' },
            { status: 500 }
        );
    }
}
