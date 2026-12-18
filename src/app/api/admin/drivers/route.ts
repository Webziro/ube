import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { DriverProfileModel } from '@/models/DriverProfile';
import { UserModel } from '@/models/User';

export async function GET() {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
    }

    const profiles = await DriverProfileModel.find().sort({ createdAt: -1 }).limit(100).lean();
    const userIds = profiles.map((p) => p.userId);
    const users = await UserModel.find({ id: { $in: userIds } })
        .select('id fullName email phone rating totalTrips earnings')
        .lean();
    const userMap = new Map(users.map((u) => [u.id, u]));

    return NextResponse.json({
        success: true,
        drivers: profiles.map((p) => ({
            ...p,
            user: userMap.get(p.userId) || null,
        })),
    });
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
        const { userId, kycStatus, reviewNotes } = body;

        if (!userId || !['APPROVED', 'REJECTED', 'SUSPENDED', 'PENDING'].includes(kycStatus)) {
            return NextResponse.json(
                { success: false, message: 'Valid userId and kycStatus are required.' },
                { status: 400 }
            );
        }

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
        }

        const updated = await DriverProfileModel.findOneAndUpdate(
            { userId },
            {
                $set: {
                    kycStatus,
                    reviewNotes: reviewNotes || '',
                    reviewedBy: auth.session.userId,
                    ...(kycStatus !== 'APPROVED' ? { isOnline: false } : {}),
                },
            },
            { new: true }
        ).lean();

        if (!updated) {
            return NextResponse.json({ success: false, message: 'Driver profile not found.' }, { status: 404 });
        }

        await UserModel.updateOne(
            { id: userId },
            {
                $set: {
                    driverStatus: kycStatus === 'REJECTED' ? 'SUSPENDED' : kycStatus,
                },
            }
        );

        return NextResponse.json({
            success: true,
            message: `Driver status updated to ${kycStatus}`,
            driver: updated,
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to update driver' },
            { status: 500 }
        );
    }
}
