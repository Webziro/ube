import { NextResponse } from 'next/server';
import { rideServerManager } from '@/lib/rideStateServer';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { RideModel } from '@/models/Ride';
import { DriverProfileModel } from '@/models/DriverProfile';

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const csrfOk = await verifyCsrfRequest(request);
        if (!csrfOk) {
            return NextResponse.json(
                { success: false, message: 'Invalid security token. Please refresh and try again.' },
                { status: 403 }
            );
        }

        const session = await getAuthSessionFromRequest();
        if (!session) {
            return NextResponse.json(
                { success: false, message: 'Authentication required to accept dispatch.' },
                { status: 401 }
            );
        }

        if (session.role !== 'driver' && session.role !== 'admin') {
            return NextResponse.json(
                { success: false, message: 'Only partner drivers can accept ride dispatches.' },
                { status: 403 }
            );
        }

        const { id: rideId } = await context.params;
        const conn = await connectToDatabase();

        if (conn) {
            // Verify driver KYC status in production
            if (process.env.NODE_ENV === 'production') {
                const profile = await DriverProfileModel.findOne({ userId: session.userId });
                if (profile && profile.kycStatus !== 'APPROVED') {
                    return NextResponse.json(
                        {
                            success: false,
                            message: 'Your driver KYC is pending admin approval before accepting trips.',
                        },
                        { status: 403 }
                    );
                }
            }

            // Atomic claim prevents race condition where two drivers accept the same ride
            const filter =
                rideId === 'active'
                    ? { status: 'SEARCHING' as const }
                    : { id: rideId, status: 'SEARCHING' as const };

            const updatedRide = await RideModel.findOneAndUpdate(
                filter,
                {
                    $set: {
                        driverId: session.userId,
                        status: 'ACCEPTED',
                    },
                },
                { new: true, sort: { createdAt: -1 } }
            ).lean();

            if (!updatedRide) {
                return NextResponse.json(
                    { success: false, message: 'Ride not found or already accepted by another driver.' },
                    { status: 404 }
                );
            }

            rideServerManager.acceptDispatch(updatedRide.id, session.userId);

            return NextResponse.json({
                success: true,
                message: 'Dispatch accepted by driver',
                ride: updatedRide,
            });
        }

        const updatedRide = rideServerManager.acceptDispatch(rideId, session.userId);
        if (!updatedRide) {
            return NextResponse.json(
                { success: false, message: 'Ride not found or already accepted' },
                { status: 404 }
            );
        }

        return NextResponse.json({
            success: true,
            message: 'Dispatch accepted by driver',
            ride: updatedRide,
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Error accepting dispatch' },
            { status: 500 }
        );
    }
}
