import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { rideServerManager } from '@/lib/rideStateServer';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { RideModel } from '@/models/Ride';
import { UserModel } from '@/models/User';
import { TransactionModel } from '@/models/Transaction';
import { RideStatus } from '@/types/ride';

const ACTIVE_STATUSES: RideStatus[] = ['SEARCHING', 'ACCEPTED', 'ARRIVED_AT_PICKUP', 'IN_TRIP'];

export async function POST(request: Request) {
    try {
        const csrfOk = await verifyCsrfRequest(request);
        if (!csrfOk) {
            return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
        }

        const session = await getAuthSessionFromRequest();
        if (!session) {
            return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
        }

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
            const ride = await RideModel.findOne({
                $or: [{ passengerId: session.userId }, { driverId: session.userId }],
                status: { $in: ACTIVE_STATUSES },
            }).sort({ updatedAt: -1 });

            if (!ride) {
                if (status === 'CANCELLED' || status === 'IDLE') {
                    rideServerManager.cancelRide('active');
                    return NextResponse.json({ success: true, message: 'Ride cleared' });
                }
                return NextResponse.json({ success: false, message: 'No active ride session found' }, { status: 404 });
            }

            if (status === 'CANCELLED' || status === 'IDLE') {
                ride.status = 'CANCELLED';
                ride.cancelledBy = session.userId;
                await ride.save();
                rideServerManager.cancelRide(ride.id);
                return NextResponse.json({
                    success: true,
                    message: 'Ride cancelled and synced',
                });
            }

            // Only assigned driver (or admin) can advance trip states
            if (ride.driverId !== session.userId && session.role !== 'admin') {
                return NextResponse.json(
                    { success: false, message: 'Only the assigned driver can update trip progress.' },
                    { status: 403 }
                );
            }

            // Enforce PIN check when starting trip if pinCode is provided
            if (status === 'IN_TRIP' && pinCode && pinCode !== ride.pinCode) {
                return NextResponse.json(
                    { success: false, message: 'Invalid 4-digit passenger PIN.' },
                    { status: 400 }
                );
            }

            ride.status = status;
            if (status === 'IN_TRIP') {
                ride.pinVerified = true;
            }
            if (driverLocation) {
                ride.driverLocation = driverLocation;
            }

            // Financial settlement on COMPLETED
            if (status === 'COMPLETED' && ride.paymentStatus !== 'PAID') {
                const totalFare = ride.estimatedFare;
                const platformFee = ride.platformFee || Math.round(totalFare * 0.2);
                const driverPayout = ride.driverPayout || totalFare - platformFee;

                ride.receipt = {
                    baseFare: Math.round(totalFare * 0.35),
                    distanceCharge: Math.round(totalFare * 0.65),
                    totalFare,
                    distanceKm: ride.distanceKm,
                    durationMins: ride.durationMins,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                };
                ride.paymentStatus = 'PAID';

                // Deduct passenger wallet & credit driver earnings + increment trip counts
                await UserModel.updateOne(
                    { id: ride.passengerId },
                    { $inc: { walletBalance: -totalFare, totalTrips: 1 } }
                );

                if (ride.driverId) {
                    await UserModel.updateOne(
                        { id: ride.driverId },
                        { $inc: { earnings: driverPayout, totalTrips: 1 } }
                    );
                }

                // Immutable ledger records
                const txBase = `ride_settle_${ride.id}_${crypto.randomBytes(3).toString('hex')}`;
                await TransactionModel.create([
                    {
                        id: `tx_${Date.now()}_p`,
                        userId: ride.passengerId,
                        type: 'DEBIT',
                        category: 'RIDE_FARE',
                        amount: totalFare,
                        reference: `${txBase}_passenger`,
                        rideId: ride.id,
                        description: `Ride Fare (${ride.selectedTier}: ${ride.pickup.name} → ${ride.dropoff.name})`,
                        status: 'SUCCESS',
                    },
                    ...(ride.driverId
                        ? [
                              {
                                  id: `tx_${Date.now()}_d`,
                                  userId: ride.driverId,
                                  type: 'CREDIT' as const,
                                  category: 'DRIVER_EARNING' as const,
                                  amount: driverPayout,
                                  reference: `${txBase}_driver`,
                                  rideId: ride.id,
                                  description: `Trip Payout (${ride.selectedTier}, net of ₦${platformFee} fee)`,
                                  status: 'SUCCESS' as const,
                              },
                          ]
                        : []),
                ]);
            }

            await ride.save();
            rideServerManager.updateRideStatus(ride.id, status, driverLocation);

            return NextResponse.json({
                success: true,
                message: `Ride status updated to ${status}`,
                ride: ride.toObject(),
            });
        }

        // Dev fallback when DB is not connected
        if (status === 'CANCELLED' || status === 'IDLE') {
            rideServerManager.cancelRide('active');
            return NextResponse.json({ success: true, message: 'Ride cancelled' });
        }

        const updatedRide = rideServerManager.updateRideStatus('active', status, driverLocation);
        if (!updatedRide) {
            return NextResponse.json({ success: false, message: 'No active ride session found' }, { status: 404 });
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
