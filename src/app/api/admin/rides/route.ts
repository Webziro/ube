import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { RideModel } from '@/models/Ride';
import { rideServerManager } from '@/lib/rideStateServer';

export async function GET() {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
    }

    const rides = await RideModel.find().sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({ success: true, rides });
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
        const { rideId, action } = body;

        if (!rideId || action !== 'FORCE_CANCEL') {
            return NextResponse.json({ success: false, message: 'Invalid ride action.' }, { status: 400 });
        }

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
        }

        const updated = await RideModel.findOneAndUpdate(
            { id: rideId },
            { $set: { status: 'CANCELLED', cancelledBy: auth.session.userId } },
            { new: true }
        ).lean();

        if (!updated) {
            return NextResponse.json({ success: false, message: 'Ride not found.' }, { status: 404 });
        }

        rideServerManager.cancelRide(rideId);
        return NextResponse.json({ success: true, message: 'Ride force-cancelled.', ride: updated });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to update ride' },
            { status: 500 }
        );
    }
}
