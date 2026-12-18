import { NextResponse } from 'next/server';
import { rideServerManager } from '@/lib/rideStateServer';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { RideModel } from '@/models/Ride';
import { RideStatus } from '@/types/ride';

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const csrfOk = await verifyCsrfRequest(request);
        if (!csrfOk) {
            return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
        }

        const session = await getAuthSessionFromRequest();
        if (!session) {
            return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
        }

        const { id: rideId } = await context.params;
        const body = await request.json();
        const { status, driverLocation, pinCode } = body as {
            status: RideStatus;
            driverLocation?: { lat: number; lng: number };
            pinCode?: string;
        };

        if (!status) {
            return NextResponse.json({ success: false, message: 'Status field is required' }, { status: 400 });
        }

        const conn = await connectToDatabase();
        if (conn) {
            const ride = await RideModel.findOne({ id: rideId });
            if (!ride) {
                return NextResponse.json({ success: false, message: 'Ride session not found' }, { status: 404 });
            }

            const isParticipant =
                ride.passengerId === session.userId ||
                ride.driverId === session.userId ||
                session.role === 'admin';

            if (!isParticipant) {
                return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
            }

            if (status !== 'CANCELLED' && status !== 'IDLE' && ride.driverId !== session.userId && session.role !== 'admin') {
                return NextResponse.json(
                    { success: false, message: 'Only the assigned driver can advance trip state.' },
                    { status: 403 }
                );
            }

            if (status === 'IN_TRIP' && pinCode && pinCode !== ride.pinCode) {
                return NextResponse.json(
                    { success: false, message: 'Invalid 4-digit passenger PIN.' },
                    { status: 400 }
                );
            }

            ride.status = status;
            if (status === 'CANCELLED') ride.cancelledBy = session.userId;
            if (status === 'IN_TRIP') ride.pinVerified = true;
            if (driverLocation) ride.driverLocation = driverLocation;
            await ride.save();

            rideServerManager.updateRideStatus(rideId, status, driverLocation);
            return NextResponse.json({
                success: true,
                message: `Ride status updated to ${status}`,
                ride: ride.toObject(),
            });
        }

        const updatedRide = rideServerManager.updateRideStatus(rideId, status, driverLocation);
        if (!updatedRide) {
            return NextResponse.json({ success: false, message: 'Ride session not found' }, { status: 404 });
        }

        return NextResponse.json({
            success: true,
            message: `Ride status updated to ${status}`,
            ride: updatedRide,
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Error updating status' },
            { status: 500 }
        );
    }
}
