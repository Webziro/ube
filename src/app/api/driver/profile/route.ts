import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { DriverProfileModel } from '@/models/DriverProfile';
import { UserModel } from '@/models/User';

export async function GET() {
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: true, profile: null });
    }

    const profile = await DriverProfileModel.findOne({ userId: session.userId }).lean();
    return NextResponse.json({ success: true, profile });
}

export async function PATCH(request: Request) {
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
        const { licenseNumber, ninNumber, isOnline, city, bankAccount } = body;

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
        }

        const profile = await DriverProfileModel.findOne({ userId: session.userId });
        if (!profile) {
            return NextResponse.json({ success: false, message: 'Driver profile not found' }, { status: 404 });
        }

        if (typeof isOnline === 'boolean') {
            if (isOnline && profile.kycStatus !== 'APPROVED' && process.env.NODE_ENV === 'production') {
                return NextResponse.json(
                    { success: false, message: 'KYC approval is required before going online.' },
                    { status: 403 }
                );
            }
            profile.isOnline = isOnline;
        }

        if (licenseNumber) profile.licenseNumber = String(licenseNumber).trim();
        if (ninNumber) profile.ninNumber = String(ninNumber).trim();
        if (city === 'Lagos' || city === 'Abuja') profile.city = city;
        if (bankAccount) profile.bankAccount = bankAccount;

        await profile.save();
        await UserModel.updateOne(
            { id: session.userId },
            { $set: { driverStatus: profile.kycStatus === 'REJECTED' ? 'SUSPENDED' : profile.kycStatus } }
        );

        return NextResponse.json({ success: true, profile: profile.toObject() });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to update driver profile' },
            { status: 500 }
        );
    }
}
