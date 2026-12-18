import { NextResponse } from 'next/server';
import { rideServerManager } from '@/lib/rideStateServer';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { RideModel } from '@/models/Ride';
import { UserModel } from '@/models/User';
import { DriverProfileModel } from '@/models/DriverProfile';
import { RideStatus } from '@/types/ride';

const ACTIVE_STATUSES: RideStatus[] = ['SEARCHING', 'ACCEPTED', 'ARRIVED_AT_PICKUP', 'IN_TRIP'];

async function enrichRide(ride: any) {
    if (!ride) return null;
    const ids = [ride.passengerId, ride.driverId].filter(Boolean);
    if (ids.length === 0) return ride;

    const users = await UserModel.find({ id: { $in: ids } })
        .select('id fullName phone rating totalTrips avatarUrl vehicle')
        .lean();
    const map = new Map(users.map((u) => [u.id, u]));

    const passenger = map.get(ride.passengerId);
    const driver = ride.driverId ? map.get(ride.driverId) : null;

    return {
        ...ride,
        passengerInfo: passenger
            ? {
                  id: passenger.id,
                  name: passenger.fullName,
                  phone: passenger.phone,
                  rating: passenger.rating || 5.0,
              }
            : null,
        driverInfo: driver
            ? {
                  id: driver.id,
                  name: driver.fullName,
                  phone: driver.phone,
                  rating: driver.rating || 5.0,
                  totalTrips: driver.totalTrips || 0,
                  avatar:
                      driver.avatarUrl ||
                      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=250',
                  vehicle: driver.vehicle || {
                      make: 'Toyota',
                      model: 'Camry',
                      color: 'Black',
                      plate: 'LAG-001-UB',
                  },
              }
            : null,
    };
}

/**
 * GET /api/rides/active
 * Returns the authenticated user's own active ride enriched with real driver/passenger info
 */
export async function GET(request: Request) {
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const isDriverView = session.role === 'driver' || searchParams.get('mode') === 'driver';

    const conn = await connectToDatabase();
    if (conn) {
        if (isDriverView) {
            let ride = await RideModel.findOne({
                driverId: session.userId,
                status: { $in: ['ACCEPTED', 'ARRIVED_AT_PICKUP', 'IN_TRIP'] as RideStatus[] },
            })
                .sort({ updatedAt: -1 })
                .lean();

            if (!ride) {
                // Prefer incoming SEARCHING rides in the driver's city, falling back to any active SEARCHING ride
                const driverProfile = await DriverProfileModel.findOne({ userId: session.userId })
                    .select('city')
                    .lean();
                if (driverProfile?.city) {
                    ride = await RideModel.findOne({ status: 'SEARCHING' as const, city: driverProfile.city })
                        .sort({ createdAt: -1 })
                        .lean();
                }
                if (!ride) {
                    ride = await RideModel.findOne({ status: 'SEARCHING' as const })
                        .sort({ createdAt: -1 })
                        .lean();
                }
            }

            return NextResponse.json({ success: true, ride: await enrichRide(ride) });
        }

        const ride = await RideModel.findOne({
            passengerId: session.userId,
            status: { $in: ACTIVE_STATUSES },
        })
            .sort({ updatedAt: -1 })
            .lean();

        return NextResponse.json({ success: true, ride: await enrichRide(ride) });
    }

    const activeRide = rideServerManager.getActiveRide();
    return NextResponse.json({ success: true, ride: activeRide });
}

/**
 * DELETE /api/rides/active
 * Cancels only the authenticated user's own active ride (requires CSRF)
 */
export async function DELETE(request: Request) {
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
    }

    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const conn = await connectToDatabase();
    if (conn) {
        await RideModel.updateMany(
            {
                $or: [{ passengerId: session.userId }, { driverId: session.userId }],
                status: { $in: ACTIVE_STATUSES },
            },
            { $set: { status: 'CANCELLED', cancelledBy: session.userId } }
        );
    }

    rideServerManager.cancelRide('active');
    return NextResponse.json({ success: true, message: 'Active ride cancelled' });
}
