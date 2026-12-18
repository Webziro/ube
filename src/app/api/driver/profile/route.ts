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

    let profile = await DriverProfileModel.findOne({ userId: session.userId }).lean();

    // Auto-create a PENDING DriverProfile for existing driver accounts that registered before KYC was added
    if (!profile && session.role === 'driver') {
        const user = await UserModel.findOne({ id: session.userId }).lean();
        const created = await DriverProfileModel.create({
            userId: session.userId,
            kycStatus: 'PENDING',
            vehicle: {
                make: user?.vehicle?.make || 'Toyota',
                model: user?.vehicle?.model || 'Corolla',
                color: user?.vehicle?.color || 'Black',
                plate: user?.vehicle?.plate || 'PENDING-KYC',
                tier: (user?.vehicle?.tier as any) || 'Ube Go',
            },
            isOnline: false,
            city: 'Lagos',
            location: { type: 'Point', coordinates: [3.4219, 6.4281] },
        });
        profile = created.toObject();
    }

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

        let profile = await DriverProfileModel.findOne({ userId: session.userId });
        if (!profile) {
            const user = await UserModel.findOne({ id: session.userId }).lean();
            profile = await DriverProfileModel.create({
                userId: session.userId,
                kycStatus: 'PENDING',
                vehicle: {
                    make: user?.vehicle?.make || 'Toyota',
                    model: user?.vehicle?.model || 'Corolla',
                    color: user?.vehicle?.color || 'Black',
                    plate: user?.vehicle?.plate || 'PENDING-KYC',
                    tier: (user?.vehicle?.tier as any) || 'Ube Go',
                },
                isOnline: false,
                city: city === 'Abuja' ? 'Abuja' : 'Lagos',
                location: { type: 'Point', coordinates: [3.4219, 6.4281] },
            });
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
