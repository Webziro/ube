import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { rideServerManager } from '@/lib/rideStateServer';
import { calculateDynamicFare } from '@/constants/pricing';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { validateOperatingGeofence, computeRouteDistanceKm } from '@/lib/geofence';
import { connectToDatabase } from '@/lib/mongodb';
import { RideModel } from '@/models/Ride';
import { PricingRuleModel } from '@/models/PricingRule';
import { VehicleTier } from '@/types/ride';

const ALLOWED_TIERS: VehicleTier[] = ['Ube Go', 'Ube Comfort', 'Ube Exec', 'Ube XL'];

export async function POST(request: Request) {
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
                { success: false, message: 'Authentication required to request a ride.' },
                { status: 401 }
            );
        }

        const body = await request.json();
        const { pickup, dropoff, selectedTier, paymentMethod } = body;

        if (!pickup || !dropoff || !selectedTier || !ALLOWED_TIERS.includes(selectedTier)) {
            return NextResponse.json(
                { success: false, message: 'Invalid payload: Pickup, dropoff, and valid tier required.' },
                { status: 400 }
            );
        }

        // Enforce Lagos & Abuja operating geofence server-side
        const pickupZone = validateOperatingGeofence(pickup);
        const dropoffZone = validateOperatingGeofence(dropoff);

        if (!pickupZone.allowed || !dropoffZone.allowed || !pickupZone.city) {
            return NextResponse.json(
                {
                    success: false,
                    message: 'Ube currently operates only within Lagos and Abuja FCT.',
                },
                { status: 400 }
            );
        }

        // Compute distance, duration, and fare STRICTLY server-side (never trust client fare)
        const distanceKm = computeRouteDistanceKm(pickup, dropoff);
        const durationMins = Math.max(3, Math.round(distanceKm * 3.2));
        let validatedFare = calculateDynamicFare(selectedTier, distanceKm, durationMins, pickup);
        let commissionPercent = 20;

        const conn = await connectToDatabase();
        if (conn) {
            // Check for an existing active ride for this passenger
            const existingActive = await RideModel.findOne({
                passengerId: session.userId,
                status: { $in: ['SEARCHING', 'ACCEPTED', 'ARRIVED_AT_PICKUP', 'IN_TRIP'] },
            });
            if (existingActive) {
                return NextResponse.json(
                    { success: false, message: 'You already have an active ride in progress.', ride: existingActive },
                    { status: 409 }
                );
            }

            // Use admin-configured PricingRule if present
            const rule = await PricingRuleModel.findOne({
                city: pickupZone.city,
                tier: selectedTier,
            });
            if (rule) {
                const raw =
                    (rule.baseFare + distanceKm * rule.perKmRate + durationMins * rule.perMinRate) *
                    (rule.surgeMultiplier || 1.0);
                validatedFare = Math.round(Math.max(rule.minFare, raw) / 50) * 50;
                commissionPercent = rule.commissionPercent ?? 20;
            }
        }

        const platformFee = Math.round((validatedFare * commissionPercent) / 100);
        const driverPayout = validatedFare - platformFee;
        const rideId = `ride_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const pinCode = crypto.randomInt(1000, 9999).toString();

        const ridePayload = {
            id: rideId,
            passengerId: session.userId,
            city: pickupZone.city,
            pickup,
            dropoff,
            selectedTier: selectedTier as VehicleTier,
            status: 'SEARCHING' as const,
            estimatedFare: validatedFare,
            platformFee,
            driverPayout,
            distanceKm,
            durationMins,
            pinCode,
            pinVerified: false,
            paymentMethod: paymentMethod === 'paystack' ? ('paystack' as const) : ('wallet' as const),
            paymentStatus: 'PENDING' as const,
        };

        if (conn) {
            await RideModel.create(ridePayload);
        }

        // Also broadcast via in-memory SSE gateway for instant local/Render updates
        rideServerManager.createRideRequest({
            passengerId: session.userId,
            pickup,
            dropoff,
            selectedTier,
            estimatedFare: validatedFare,
            distanceKm,
        });

        return NextResponse.json({
            success: true,
            message: 'Ride request created and dispatched to nearby drivers',
            ride: ridePayload,
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to request ride' },
            { status: 500 }
        );
    }
}
