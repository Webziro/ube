import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { DriverProfileModel } from '@/models/DriverProfile';
import { SessionModel } from '@/models/Session';
import { hashPassword, signToken, setAuthCookie } from '@/lib/auth';
import { checkPersistentRateLimit } from '@/lib/rateLimit';
import { logSecurityEvent } from '@/lib/securityLogger';
import { verifyCsrfRequest, generateCsrfToken, setCsrfCookie } from '@/lib/csrf';
import { UserProfile } from '@/types/auth';

export async function POST(request: Request) {
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'Unknown Device';

    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json(
            { success: false, message: 'Invalid security token. Please refresh and try again.' },
            { status: 403 }
        );
    }

    const rateCheck = await checkPersistentRateLimit(`register:${ip}`, 5, 15 * 60 * 1000);
    if (!rateCheck.allowed) {
        return NextResponse.json(
            {
                success: false,
                message: `Too many registration attempts. Please retry after ${rateCheck.retryAfterSeconds} seconds.`,
            },
            { status: 429 }
        );
    }

    try {
        const body = await request.json();
        const { name, email, phone, password, pin, role, vehicle } = body;

        if (!name || !email || !phone || (!password && !pin)) {
            return NextResponse.json(
                { success: false, message: 'Missing required registration fields' },
                { status: 400 }
            );
        }

        // Never allow frontend to assign 'admin' role
        const safeRole: 'passenger' | 'driver' = role === 'driver' ? 'driver' : 'passenger';
        const normalizedEmail = email.toLowerCase().trim();
        const normalizedPhone = phone.trim();
        const rawPassword = password || pin;

        if (
            rawPassword.length < 7 ||
            !/[A-Z]/.test(rawPassword) ||
            !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(rawPassword)
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: 'Password must be at least 7 characters with 1 uppercase letter and 1 special character.',
                },
                { status: 400 }
            );
        }

        const conn = await connectToDatabase();

        if (!conn) {
            if (process.env.NODE_ENV === 'production') {
                return NextResponse.json(
                    { success: false, message: 'Registration service temporarily unavailable.' },
                    { status: 503 }
                );
            }

            await hashPassword(rawPassword);
            const userId = `usr_${safeRole}_${Date.now()}`;
            const sessionId = `sess_${Date.now()}`;
            const token = signToken({ userId, email: normalizedEmail, role: safeRole, sessionId });
            await setAuthCookie(token);
            await setCsrfCookie(generateCsrfToken());

            const newUser: UserProfile = {
                id: userId,
                name,
                email: normalizedEmail,
                phone: normalizedPhone,
                role: safeRole,
                avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=250',
                rating: 5.0,
                totalTrips: 0,
                isVerified: true,
                driverStatus: safeRole === 'driver' ? 'PENDING' : 'NONE',
                walletBalance: 0,
                createdAt: new Date().toISOString(),
                vehicle: safeRole === 'driver' ? vehicle : undefined,
                earnings: safeRole === 'driver' ? 0 : undefined,
            };

            return NextResponse.json({
                success: true,
                message: 'User registered successfully (dev mode)',
                session: {
                    user: newUser,
                    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
                },
            });
        }

        const existingUser = await UserModel.findOne({
            $or: [{ email: normalizedEmail }, { phone: normalizedPhone }],
        });

        if (existingUser) {
            return NextResponse.json(
                { success: false, message: 'An account with this email or phone number already exists.' },
                { status: 409 }
            );
        }

        const passwordHash = await hashPassword(rawPassword);
        const userId = `usr_${safeRole}_${Date.now()}`;

        const driverVehicle =
            safeRole === 'driver'
                ? vehicle || {
                      make: 'Toyota',
                      model: 'Corolla',
                      color: 'Midnight Black',
                      plate: 'LAG-100-AB',
                      tier: 'Ube Go',
                  }
                : undefined;

        const newUserDoc = await UserModel.create({
            id: userId,
            fullName: name,
            email: normalizedEmail,
            phone: normalizedPhone,
            passwordHash,
            role: safeRole,
            rating: 5.0,
            ratingCount: 0,
            totalTrips: 0,
            isVerified: true,
            isSuspended: false,
            driverStatus: safeRole === 'driver' ? 'PENDING' : 'NONE',
            walletBalance: 0,
            avatarUrl:
                'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=250',
            vehicle: driverVehicle,
            earnings: 0,
        });

        // Create pending DriverProfile KYC record for admin approval
        if (safeRole === 'driver' && driverVehicle) {
            await DriverProfileModel.create({
                userId,
                kycStatus: 'PENDING',
                vehicle: driverVehicle,
                isOnline: false,
                city: 'Lagos',
                location: { type: 'Point', coordinates: [3.4219, 6.4281] },
            });
        }

        const sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await SessionModel.create({
            sessionId,
            userId,
            deviceName: userAgent.split('(')[0]?.trim() || 'Web Browser',
            ipAddress: ip,
            userAgent,
            isActive: true,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });

        const token = signToken({ userId, email: normalizedEmail, role: safeRole, sessionId });
        await setAuthCookie(token);
        await setCsrfCookie(generateCsrfToken());

        await logSecurityEvent({
            userId,
            eventType: 'LOGIN_SUCCESS',
            ipAddress: ip,
            userAgent,
            details: `Account registered (${safeRole}) and logged in`,
        });

        const userProfile: UserProfile = {
            id: newUserDoc.id,
            name: newUserDoc.fullName,
            email: newUserDoc.email,
            phone: newUserDoc.phone,
            role: safeRole,
            avatar:
                newUserDoc.avatarUrl ||
                'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=250',
            rating: newUserDoc.rating,
            totalTrips: newUserDoc.totalTrips,
            isVerified: newUserDoc.isVerified,
            driverStatus: newUserDoc.driverStatus,
            walletBalance: newUserDoc.walletBalance,
            createdAt: newUserDoc.createdAt?.toISOString() || new Date().toISOString(),
            vehicle: newUserDoc.vehicle as UserProfile['vehicle'],
            earnings: newUserDoc.earnings,
        };

        return NextResponse.json({
            success: true,
            message:
                safeRole === 'driver'
                    ? 'Driver account created. Complete KYC for admin approval.'
                    : 'Account created successfully',
            session: {
                user: userProfile,
                expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            },
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Server error during registration' },
            { status: 500 }
        );
    }
}
