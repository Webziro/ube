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

    // Fetch ALL driver users AND all DriverProfiles so newly registered drivers ALWAYS appear
    const [profiles, driverUsers] = await Promise.all([
        DriverProfileModel.find().sort({ createdAt: -1 }).limit(100).lean(),
        UserModel.find({ role: 'driver' })
            .select('id fullName email phone rating totalTrips earnings vehicle driverStatus avatarUrl createdAt')
            .sort({ createdAt: -1 })
            .limit(100)
            .lean(),
    ]);

    const profileMap = new Map(profiles.map((p) => [p.userId, p]));
    const userMap = new Map(driverUsers.map((u) => [u.id, u]));

    // Ensure every driver user has a row even if DriverProfile wasn't created yet
    const merged: any[] = [];
    const seen = new Set<string>();

    for (const p of profiles) {
        seen.add(p.userId);
        merged.push({
            ...p,
            user: userMap.get(p.userId) || null,
        });
    }

    for (const u of driverUsers) {
        if (!seen.has(u.id)) {
            merged.push({
                userId: u.id,
                kycStatus: u.driverStatus === 'APPROVED' ? 'APPROVED' : 'PENDING',
                phoneNumber: u.phone,
                passportPhotoUrl: u.avatarUrl,
                city: 'Lagos',
                vehicle: u.vehicle || { make: 'Pending', model: '', color: '', plate: 'PENDING', tier: 'Ube Go' },
                user: u,
            });
        }
    }

    return NextResponse.json({
        success: true,
        drivers: merged,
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
        const { userId, kycStatus, reviewNotes, approveAllPending } = body;

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
        }

        if (approveAllPending) {
            const pendingProfiles = await DriverProfileModel.find({ kycStatus: 'PENDING' }).select('userId').lean();
            const ids = pendingProfiles.map((p) => p.userId);
            await DriverProfileModel.updateMany(
                { kycStatus: 'PENDING' },
                { $set: { kycStatus: 'APPROVED', reviewedBy: auth.session.userId } }
            );
            await UserModel.updateMany(
                { role: 'driver', driverStatus: { $ne: 'APPROVED' } },
                { $set: { driverStatus: 'APPROVED' } }
            );
            return NextResponse.json({
                success: true,
                message: `Auto-approved ${ids.length} pending driver(s).`,
            });
        }

        if (!userId || !['APPROVED', 'REJECTED', 'SUSPENDED', 'PENDING'].includes(kycStatus)) {
            return NextResponse.json(
                { success: false, message: 'Valid userId and kycStatus are required.' },
                { status: 400 }
            );
        }

        const user = await UserModel.findOne({ id: userId }).lean();
        const updated = await DriverProfileModel.findOneAndUpdate(
            { userId },
            {
                $set: {
                    kycStatus,
                    reviewNotes: reviewNotes || '',
                    reviewedBy: auth.session.userId,
                    ...(kycStatus !== 'APPROVED' ? { isOnline: false } : {}),
                },
                $setOnInsert: {
                    userId,
                    city: 'Lagos',
                    vehicle: user?.vehicle || { make: 'Toyota', model: 'Corolla', color: 'Black', plate: 'LAG-000', tier: 'Ube Go' },
                    location: { type: 'Point', coordinates: [3.4219, 6.4281] },
                },
            },
            { new: true, upsert: true }
        ).lean();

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
