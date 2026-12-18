import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { RideModel } from '@/models/Ride';
import { DriverProfileModel } from '@/models/DriverProfile';
import { PayoutModel } from '@/models/Payout';
import { SecurityLogModel } from '@/models/SecurityLog';

export async function GET() {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
    }

    const [
        totalUsers,
        totalDrivers,
        pendingKycCount,
        onlineDrivers,
        activeRides,
        completedRides,
        pendingPayouts,
        revenueAgg,
        recentSecurityLogs,
    ] = await Promise.all([
        UserModel.countDocuments({ role: 'passenger' }),
        UserModel.countDocuments({ role: 'driver' }),
        DriverProfileModel.countDocuments({ kycStatus: 'PENDING' }),
        DriverProfileModel.countDocuments({ isOnline: true, kycStatus: 'APPROVED' }),
        RideModel.countDocuments({ status: { $in: ['SEARCHING', 'ACCEPTED', 'ARRIVED_AT_PICKUP', 'IN_TRIP'] } }),
        RideModel.countDocuments({ status: 'COMPLETED' }),
        PayoutModel.countDocuments({ status: 'PENDING' }),
        RideModel.aggregate([
            { $match: { status: 'COMPLETED' } },
            {
                $group: {
                    _id: null,
                    totalGmv: { $sum: '$estimatedFare' },
                    totalPlatformRevenue: { $sum: { $ifNull: ['$platformFee', 0] } },
                },
            },
        ]),
        SecurityLogModel.find().sort({ createdAt: -1 }).limit(15).lean(),
    ]);

    const financials = revenueAgg[0] || { totalGmv: 0, totalPlatformRevenue: 0 };

    return NextResponse.json({
        success: true,
        metrics: {
            totalPassengers: totalUsers,
            totalDrivers,
            pendingKycCount,
            onlineDrivers,
            activeRides,
            completedRides,
            pendingPayouts,
            totalGmv: financials.totalGmv,
            totalPlatformRevenue: financials.totalPlatformRevenue,
        },
        recentSecurityLogs,
    });
}
