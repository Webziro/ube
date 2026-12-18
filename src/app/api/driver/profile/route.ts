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

    if (!profile && session.role === 'driver') {
        const user = await UserModel.findOne({ id: session.userId }).lean();
        const created = await DriverProfileModel.create({
            userId: session.userId,
            kycStatus: 'PENDING',
            phoneNumber: user?.phone || '',
            vehicle: {
                make: user?.vehicle?.make || 'Toyota',
                model: user?.vehicle?.model || 'Corolla',
                color: user?.vehicle?.color || 'Black',
                plate: user?.vehicle?.plate || 'PENDING-KYC',
                tier: (user?.vehicle?.tier as any) || 'Ube Go',
            },
            isOnline: true,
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
        return NextResponse.json(
            { success: false, message: 'Session security token expired. Please refresh the page and try again.' },
            { status: 403 }
        );
    }

    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Please sign in first.' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const { licenseNumber, ninNumber, phoneNumber, passportPhotoUrl, isOnline, city, bankAccount } = body;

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
                phoneNumber: phoneNumber || user?.phone || '',
                passportPhotoUrl: passportPhotoUrl || '',
                vehicle: {
                    make: user?.vehicle?.make || 'Toyota',
                    model: user?.vehicle?.model || 'Corolla',
                    color: user?.vehicle?.color || 'Black',
                    plate: user?.vehicle?.plate || 'PENDING-KYC',
                    tier: (user?.vehicle?.tier as any) || 'Ube Go',
                },
                isOnline: true,
                city: city === 'Abuja' ? 'Abuja' : 'Lagos',
                location: { type: 'Point', coordinates: [3.4219, 6.4281] },
            });
        }

        if (typeof isOnline === 'boolean') {
            profile.isOnline = isOnline;
        }
        if (licenseNumber) profile.licenseNumber = String(licenseNumber).trim();
        if (ninNumber) profile.ninNumber = String(ninNumber).trim();
        if (phoneNumber) profile.phoneNumber = String(phoneNumber).trim();
        if (passportPhotoUrl) profile.passportPhotoUrl = String(passportPhotoUrl);
        if (city === 'Lagos' || city === 'Abuja') profile.city = city;
        if (bankAccount) profile.bankAccount = bankAccount;

        await profile.save();

        const userUpdates: Record<string, unknown> = {
            driverStatus: profile.kycStatus === 'REJECTED' ? 'SUSPENDED' : profile.kycStatus,
        };
        if (phoneNumber) userUpdates.phone = String(phoneNumber).trim();
        if (passportPhotoUrl) userUpdates.avatarUrl = String(passportPhotoUrl);

        await UserModel.updateOne({ id: session.userId }, { $set: userUpdates });

        return NextResponse.json({ success: true, profile: profile.toObject() });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to update driver KYC' },
            { status: 500 }
        );
    }
}
