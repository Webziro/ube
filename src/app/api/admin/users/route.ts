import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { SessionModel } from '@/models/Session';

export async function GET() {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
    }

    const users = await UserModel.find()
        .select('id fullName email phone role rating totalTrips walletBalance earnings isSuspended driverStatus createdAt')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();

    return NextResponse.json({ success: true, users });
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
        const { userId, isSuspended } = body;

        if (!userId || typeof isSuspended !== 'boolean') {
            return NextResponse.json(
                { success: false, message: 'userId and boolean isSuspended are required.' },
                { status: 400 }
            );
        }

        if (userId === auth.session.userId) {
            return NextResponse.json(
                { success: false, message: 'You cannot suspend your own admin account.' },
                { status: 400 }
            );
        }

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
        }

        await UserModel.updateOne({ id: userId }, { $set: { isSuspended } });

        // Immediately revoke all active sessions if suspending
        if (isSuspended) {
            await SessionModel.updateMany({ userId }, { $set: { isActive: false } });
        }

        return NextResponse.json({
            success: true,
            message: isSuspended ? 'User suspended and sessions revoked.' : 'User reinstated.',
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to update user' },
            { status: 500 }
        );
    }
}
