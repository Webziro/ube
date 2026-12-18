import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { RideModel } from '@/models/Ride';
import { RideStatus } from '@/types/ride';

const HISTORY_STATUSES: RideStatus[] = ['COMPLETED', 'CANCELLED'];

/**
 * GET /api/rides/history
 * Returns the authenticated passenger's or driver's real persisted trip history from MongoDB
 */
export async function GET() {
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: true, rides: [] });
    }

    const filter =
        session.role === 'driver'
            ? { driverId: session.userId, status: { $in: HISTORY_STATUSES } }
            : { passengerId: session.userId, status: { $in: HISTORY_STATUSES } };

    const rides = await RideModel.find(filter)
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

    return NextResponse.json({
        success: true,
        rides,
    });
}
