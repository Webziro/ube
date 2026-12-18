import { NextResponse } from 'next/server';
import { rideServerManager } from '@/lib/rideStateServer';
import { connectToDatabase } from '@/lib/mongodb';
import { DriverProfileModel } from '@/models/DriverProfile';

/**
 * GET /api/drivers/nearby?lat=6.4281&lng=3.4219
 * Queries live online, KYC-approved drivers via MongoDB 2dsphere geospatial index
 */
export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const lat = Number(searchParams.get('lat')) || 6.4281;
    const lng = Number(searchParams.get('lng')) || 3.4219;

    const conn = await connectToDatabase();
    if (conn) {
        try {
            const liveDrivers = await DriverProfileModel.find({
                isOnline: true,
                kycStatus: 'APPROVED',
                location: {
                    $nearSphere: {
                        $geometry: { type: 'Point', coordinates: [lng, lat] },
                        $maxDistance: 15000, // 15 km radius
                    },
                },
            })
                .limit(15)
                .lean();

            if (liveDrivers.length > 0) {
                return NextResponse.json({
                    success: true,
                    source: 'live_geospatial',
                    count: liveDrivers.length,
                    drivers: liveDrivers.map((d) => ({
                        id: d.userId,
                        lat: d.location.coordinates[1],
                        lng: d.location.coordinates[0],
                        tier: d.vehicle.tier,
                        plate: d.vehicle.plate,
                        city: d.city,
                    })),
                });
            }
        } catch {
            // Fallback below if 2dsphere index not yet built
        }
    }

    const drivers = rideServerManager.getNearbyDrivers();
    return NextResponse.json({
        success: true,
        source: 'fallback',
        count: drivers.length,
        drivers,
    });
}
