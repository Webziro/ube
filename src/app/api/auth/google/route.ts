import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { OAuth2Client } from 'google-auth-library';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { DriverProfileModel } from '@/models/DriverProfile';
import { SessionModel } from '@/models/Session';
import { hashPassword, signToken, setAuthCookie } from '@/lib/auth';
import { checkPersistentRateLimit } from '@/lib/rateLimit';
import { verifyCsrfRequest, generateCsrfToken, setCsrfCookie } from '@/lib/csrf';
import { logSecurityEvent } from '@/lib/securityLogger';
import { sendSecurityEmail } from '@/lib/email';
import { UserProfile } from '@/types/auth';

export async function POST(request: Request) {
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'Unknown Device';

    // 1. CSRF verification
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json(
            { success: false, message: 'Invalid security token. Please refresh and try again.' },
            { status: 403 }
        );
    }

    // 2. Persistent Rate Limiting
    const rate = await checkPersistentRateLimit(`google_auth:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
        return NextResponse.json(
            {
                success: false,
                message: `Too many sign-in attempts. Please retry after ${rate.retryAfterSeconds} seconds.`,
            },
            { status: 429 }
        );
    }

    const googleClientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!googleClientId) {
        return NextResponse.json(
            { success: false, message: 'Google OAuth is not configured on the server.' },
            { status: 503 }
        );
    }

    try {
        const body = await request.json();
        const idToken = String(body.credential || '').trim();
        const requestedRole = body.role === 'driver' ? 'driver' : 'passenger';

        if (!idToken) {
            return NextResponse.json(
                { success: false, message: 'Google credential token is required.' },
                { status: 400 }
            );
        }

        // 3. Cryptographically verify Google ID token signature, expiry, and audience
        const client = new OAuth2Client(googleClientId);
        const ticket = await client.verifyIdToken({
            idToken,
            audience: googleClientId,
        });
        const payload = ticket.getPayload();

        if (!payload || !payload.email || !payload.email_verified) {
            return NextResponse.json(
                { success: false, message: 'Google account email is missing or unverified.' },
                { status: 401 }
            );
        }

        const email = payload.email.toLowerCase().trim();
        const fullName = payload.name || email.split('@')[0];
        const picture =
            payload.picture ||
            'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=250';

        // 4. Connect to MongoDB (fail closed in production)
        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json(
                { success: false, message: 'Authentication database temporarily unavailable.' },
                { status: 503 }
            );
        }

        let userDoc = await UserModel.findOne({ email });

        if (!userDoc) {
            // Create new user with high-entropy random bcrypt passwordHash (never blank)
            const randomSecret = crypto.randomBytes(32).toString('hex');
            const passwordHash = await hashPassword(randomSecret);
            const userId = `usr_${requestedRole}_${Date.now()}`;

            userDoc = await UserModel.create({
                id: userId,
                fullName,
                email,
                phone: `google_${payload.sub}`,
                passwordHash,
                role: requestedRole,
                rating: 5.0,
                ratingCount: 0,
                totalTrips: 0,
                isVerified: true,
                isSuspended: false,
                driverStatus: requestedRole === 'driver' ? 'PENDING' : 'NONE',
                walletBalance: 0,
                avatarUrl: picture,
                earnings: 0,
            });

            if (requestedRole === 'driver') {
                await DriverProfileModel.create({
                    userId,
                    kycStatus: 'PENDING',
                    vehicle: {
                        make: 'Pending',
                        model: 'Pending',
                        color: 'Pending',
                        plate: 'PENDING-KYC',
                        tier: 'Ube Go',
                    },
                    isOnline: false,
                    city: 'Lagos',
                    location: { type: 'Point', coordinates: [3.4219, 6.4281] },
                });
            }
        }

        if (userDoc.isSuspended) {
            return NextResponse.json(
                { success: false, message: 'This account has been suspended. Contact Ube Support.' },
                { status: 403 }
            );
        }

        // 5. Create device session, detect new device, set HttpOnly cookie + rotate CSRF
        const priorKnownDevice = await SessionModel.findOne({
            userId: userDoc.id,
            userAgent,
            ipAddress: ip,
        });
        const isNewDevice = !priorKnownDevice;
        const deviceName = userAgent.split('(')[0]?.trim() || 'Web Browser';

        const sessionId = `sess_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        await SessionModel.create({
            sessionId,
            userId: userDoc.id,
            deviceName,
            ipAddress: ip,
            userAgent,
            isActive: true,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });

        const token = signToken({
            userId: userDoc.id,
            email: userDoc.email,
            role: userDoc.role,
            sessionId,
        });
        await setAuthCookie(token);
        await setCsrfCookie(generateCsrfToken());

        await logSecurityEvent({
            userId: userDoc.id,
            eventType: 'LOGIN_SUCCESS',
            ipAddress: ip,
            userAgent,
            details: `Google OAuth sign-in (${deviceName})`,
        });

        if (isNewDevice) {
            void sendSecurityEmail({
                to: userDoc.email,
                subject: 'New Ube Sign-In via Google',
                html: `<p>Hi ${userDoc.fullName},</p><p>A new sign-in via Google was detected from <strong>${deviceName}</strong> (IP: ${ip}).</p>`,
            });
        }

        const userProfile: UserProfile = {
            id: userDoc.id,
            name: userDoc.fullName,
            email: userDoc.email,
            phone: userDoc.phone,
            role: userDoc.role,
            avatar: userDoc.avatarUrl || picture,
            rating: userDoc.rating,
            totalTrips: userDoc.totalTrips,
            isVerified: userDoc.isVerified,
            driverStatus: userDoc.driverStatus,
            walletBalance: userDoc.walletBalance || 0,
            createdAt: userDoc.createdAt?.toISOString() || new Date().toISOString(),
            vehicle: userDoc.vehicle as UserProfile['vehicle'],
            earnings: userDoc.earnings,
        };

        return NextResponse.json({
            success: true,
            message: 'Signed in with Google successfully',
            loginAlert: isNewDevice
                ? {
                      isNewDevice: true,
                      deviceName,
                      ipAddress: ip,
                      timestamp: new Date().toISOString(),
                      message: `New Google sign-in detected from ${deviceName} (${ip}).`,
                  }
                : undefined,
            session: {
                user: userProfile,
                expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            },
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Google authentication failed' },
            { status: 401 }
        );
    }
}
