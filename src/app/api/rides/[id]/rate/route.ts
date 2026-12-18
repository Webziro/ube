import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { RideModel } from '@/models/Ride';
import { RatingModel } from '@/models/Rating';
import { UserModel } from '@/models/User';

/**
 * POST /api/rides/[id]/rate
 * Submit a 1-5 star rating for a completed ride (updates target user's average rating)
 */
export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
    }

    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id: rideId } = await context.params;
        const body = await request.json();
        const stars = Number(body.stars);
        const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 500) : '';

        if (!Number.isFinite(stars) || stars < 1 || stars > 5) {
            return NextResponse.json(
                { success: false, message: 'Rating must be between 1 and 5 stars.' },
                { status: 400 }
            );
        }

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: true, message: 'Rating recorded (dev mode)' });
        }

        const ride = await RideModel.findOne({ id: rideId });
        if (!ride || ride.status !== 'COMPLETED') {
            return NextResponse.json(
                { success: false, message: 'Completed ride not found.' },
                { status: 404 }
            );
        }

        const isPassenger = ride.passengerId === session.userId;
        const isDriver = ride.driverId === session.userId;

        if (!isPassenger && !isDriver) {
            return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
        }

        const toUserId = isPassenger ? ride.driverId : ride.passengerId;
        if (!toUserId) {
            return NextResponse.json({ success: false, message: 'No target user to rate.' }, { status: 400 });
        }

        await RatingModel.create({
            id: `rat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            rideId,
            fromUserId: session.userId,
            toUserId,
            roleOfTarget: isPassenger ? 'driver' : 'passenger',
            stars,
            comment,
        });

        // Recalculate target user's average rating
        const target = await UserModel.findOne({ id: toUserId });
        if (target) {
            const prevCount = target.ratingCount || 0;
            const newCount = prevCount + 1;
            const newAvg =
                Math.round((((target.rating || 5) * prevCount + stars) / newCount) * 100) / 100;
            await UserModel.updateOne(
                { id: toUserId },
                { $set: { rating: newAvg, ratingCount: newCount } }
            );
        }

        await RideModel.updateOne(
            { id: rideId },
            { $set: isPassenger ? { ratedByPassenger: true } : { ratedByDriver: true } }
        );

        return NextResponse.json({ success: true, message: 'Rating submitted successfully.' });
    } catch (error: any) {
        if (error?.code === 11000) {
            return NextResponse.json(
                { success: false, message: 'You have already rated this ride.' },
                { status: 409 }
            );
        }
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to submit rating' },
            { status: 500 }
        );
    }
}
