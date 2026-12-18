import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { DriverProfileModel } from '@/models/DriverProfile';
import { validateOperatingGeofence } from '@/lib/geofence';

/**
 * POST /api/driver/location
 * Streams real driver GPS coordinates into MongoDB 2dsphere index for live geospatial matching
 */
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
        const lat = Number(body.lat);
        const lng = Number(body.lng);

        const zone = validateOperatingGeofence({ lat, lng });
        if (!zone.allowed || !zone.city) {
            return NextResponse.json(
                { success: false, message: 'GPS location outside Lagos/Abuja operating zones.' },
                { status: 400 }
            );
        }

        const conn = await connectToDatabase();
        if (conn) {
            await DriverProfileModel.updateOne(
                { userId: session.userId },
                {
                    $set: {
                        city: zone.city,
                        location: { type: 'Point', coordinates: [lng, lat] },
                        lastLocationAt: new Date(),
                    },
                }
            );
        }

        return NextResponse.json({ success: true, city: zone.city, lat, lng });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Location update failed' },
            { status: 500 }
        );
    }
}
