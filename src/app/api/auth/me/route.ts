import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest, clearAuthCookie } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { SessionModel } from '@/models/Session';
import { UserProfile } from '@/types/auth';

export async function GET() {
    try {
        const sessionPayload = await getAuthSessionFromRequest();

        if (!sessionPayload) {
            return NextResponse.json(
                { success: false, message: 'Unauthenticated or session expired' },
                { status: 401 }
            );
        }

        const conn = await connectToDatabase();

        if (!conn) {
            if (process.env.NODE_ENV === 'production') {
                return NextResponse.json(
                    { success: false, message: 'Session verification service unavailable' },
                    { status: 503 }
                );
            }

            const isDriver = sessionPayload.role === 'driver';
            const mockUser: UserProfile = {
                id: sessionPayload.userId,
                name: isDriver ? 'Babatunde Lawal' : 'Alex Morgan',
                email: sessionPayload.email,
                phone: isDriver ? '+234 809 876 5432' : '+234 801 234 5678',
                role: sessionPayload.role,
                avatar: isDriver
                    ? 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=250'
                    : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=250',
                rating: isDriver ? 4.96 : 4.92,
                totalTrips: isDriver ? 384 : 42,
                isVerified: true,
                driverStatus: isDriver ? 'APPROVED' : 'NONE',
                walletBalance: 0,
                createdAt: '2025-08-15T09:30:00Z',
                earnings: isDriver ? 245000 : undefined,
                vehicle: isDriver
                    ? {
                          make: 'Toyota',
                          model: 'Camry Hybrid',
                          color: 'Onyx Black',
                          plate: 'LAG-849-XY',
                          tier: 'Ube Comfort',
                      }
                    : undefined,
            };

            return NextResponse.json({ success: true, user: mockUser });
        }

        const activeSession = await SessionModel.findOne({
            sessionId: sessionPayload.sessionId,
            userId: sessionPayload.userId,
            isActive: true,
            expiresAt: { $gt: new Date() },
        });

        if (!activeSession) {
            await clearAuthCookie();
            return NextResponse.json(
                { success: false, message: 'Session has been revoked or expired' },
                { status: 401 }
            );
        }

        const userDoc = await UserModel.findOne({ id: sessionPayload.userId });

        if (!userDoc || userDoc.isSuspended) {
            await clearAuthCookie();
            return NextResponse.json(
                { success: false, message: 'Account unavailable or suspended' },
                { status: 403 }
            );
        }

        const userProfile: UserProfile = {
            id: userDoc.id,
            name: userDoc.fullName,
            email: userDoc.email,
            phone: userDoc.phone,
            role: userDoc.role,
            avatar:
                userDoc.avatarUrl ||
                'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=250',
            rating: userDoc.rating,
            totalTrips: userDoc.totalTrips,
            isVerified: userDoc.isVerified,
            driverStatus: userDoc.driverStatus,
            walletBalance: userDoc.walletBalance || 0,
            createdAt: userDoc.createdAt?.toISOString() || new Date().toISOString(),
            vehicle: userDoc.vehicle as UserProfile['vehicle'],
            earnings: userDoc.earnings,
        };

        return NextResponse.json({ success: true, user: userProfile });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Server error' },
            { status: 500 }
        );
    }
}
