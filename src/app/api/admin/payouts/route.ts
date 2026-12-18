import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { PayoutModel } from '@/models/Payout';
import { UserModel } from '@/models/User';
import { TransactionModel } from '@/models/Transaction';

export async function GET() {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
    }

    const payouts = await PayoutModel.find().sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({ success: true, payouts });
}

export async function PATCH(request: Request) {
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
    }

    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    try {
        const body = await request.json();
        const { payoutId, status, notes } = body;

        if (!payoutId || !['PAID', 'REJECTED', 'PROCESSING'].includes(status)) {
            return NextResponse.json({ success: false, message: 'Invalid payout update.' }, { status: 400 });
        }

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
        }

        const payout = await PayoutModel.findOne({ id: payoutId });
        if (!payout) {
            return NextResponse.json({ success: false, message: 'Payout not found.' }, { status: 404 });
        }

        const prevStatus = payout.status;
        payout.status = status;
        payout.processedBy = auth.session.userId;
        if (notes) payout.notes = String(notes);
        await payout.save();

        // Refund driver earnings if payout was rejected from PENDING/PROCESSING
        if (status === 'REJECTED' && (prevStatus === 'PENDING' || prevStatus === 'PROCESSING')) {
            await UserModel.updateOne(
                { id: payout.driverId },
                { $inc: { earnings: payout.amount } }
            );
            await TransactionModel.updateOne(
                { reference: payout.reference },
                { $set: { status: 'FAILED' } }
            );
        } else if (status === 'PAID') {
            await TransactionModel.updateOne(
                { reference: payout.reference },
                { $set: { status: 'SUCCESS' } }
            );
        }

        return NextResponse.json({
            success: true,
            message: `Payout marked as ${status}.`,
            payout: payout.toObject(),
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to update payout' },
            { status: 500 }
        );
    }
}
