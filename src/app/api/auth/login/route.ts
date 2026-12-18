import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { SessionModel } from '@/models/Session';
import { verifyPassword, hashPassword, signToken, setAuthCookie } from '@/lib/auth';
import { checkPersistentRateLimit, clearPersistentRateLimit } from '@/lib/rateLimit';
import { logSecurityEvent } from '@/lib/securityLogger';
import { verifyCsrfRequest, generateCsrfToken, setCsrfCookie } from '@/lib/csrf';
import { sendSecurityEmail } from '@/lib/email';
import { UserProfile } from '@/types/auth';

export async function POST(request: Request) {
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'Unknown Device';

    // 1. CSRF Verification
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json(
            { success: false, message: 'Invalid security token. Please refresh and try again.' },
            { status: 403 }
        );
    }

    try {
        const body = await request.json();
        const { phoneOrEmail, pin, password } = body;
        const inputCred = (phoneOrEmail || '').trim().toLowerCase();
        const rawSecret = password || pin || '';

        if (!inputCred || !rawSecret) {
            return NextResponse.json(
                { success: false, message: 'Email/phone and password are required.' },
                { status: 400 }
            );
        }

        // 2. Persistent Rate Limits (per IP and credential)
        const rateCheckIp = await checkPersistentRateLimit(`login_ip:${ip}`, 10, 15 * 60 * 1000);
        const rateCheckCred = await checkPersistentRateLimit(`login_cred:${inputCred}`, 5, 15 * 60 * 1000);

        if (!rateCheckIp.allowed || !rateCheckCred.allowed) {
            const retrySec = Math.max(rateCheckIp.retryAfterSeconds, rateCheckCred.retryAfterSeconds);
            return NextResponse.json(
                {
                    success: false,
                    message: `Too many login attempts. Account temporarily locked for ${Math.ceil(retrySec / 60)} minutes.`,
                },
                { status: 429 }
            );
        }

        const conn = await connectToDatabase();

        if (!conn) {
            // Fail closed in production — never fall back to mock users
            if (process.env.NODE_ENV === 'production') {
                return NextResponse.json(
                    { success: false, message: 'Authentication service temporarily unavailable.' },
                    { status: 503 }
                );
            }

            // Local dev fallback when MONGODB_URI is not configured
            const isDriver = inputCred.includes('driver') || inputCred.includes('809');
            const role = isDriver ? 'driver' : 'passenger';
            const userId = isDriver ? 'usr_drv_002' : 'usr_pass_001';
            const sessionId = `sess_${Date.now()}`;

            const token = signToken({
                userId,
                email: inputCred.includes('@') ? inputCred : `${inputCred}@ube.ng`,
                role,
                sessionId,
            });
            await setAuthCookie(token);
            await setCsrfCookie(generateCsrfToken());

            const mockUser: UserProfile = {
                id: userId,
                name: isDriver ? 'Babatunde Lawal' : 'Alex Morgan',
                email: isDriver ? 'babatunde.lawal@ube.ng' : 'alex.morgan@ube.ng',
                phone: isDriver ? '+234 809 876 5432' : '+234 801 234 5678',
                role,
                avatar: isDriver
                    ? 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=250'
                    : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=250',
                rating: isDriver ? 4.96 : 4.92,
                totalTrips: isDriver ? 384 : 42,
                isVerified: true,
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

            return NextResponse.json({
                success: true,
                message: 'Authentication successful (dev mode)',
                session: {
                    user: mockUser,
                    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
                },
            });
        }

        // Optional server-env admin bootstrap (runs strictly from Render env vars, never hardcoded)
        const bootstrapEmail = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
        const bootstrapPass = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
        if (bootstrapEmail && bootstrapPass && inputCred === bootstrapEmail && rawSecret === bootstrapPass) {
            const existingAdmin = await UserModel.findOne({ email: bootstrapEmail });
            const bootstrapHash = await hashPassword(bootstrapPass);
            if (!existingAdmin) {
                await UserModel.create({
                    id: `usr_admin_${Date.now()}`,
                    fullName: 'Ube Administrator',
                    email: bootstrapEmail,
                    phone: `+234800${Date.now().toString().slice(-7)}`,
                    passwordHash: bootstrapHash,
                    role: 'admin',
                    rating: 5.0,
                    ratingCount: 0,
                    totalTrips: 0,
                    isVerified: true,
                    isSuspended: false,
                    driverStatus: 'NONE',
                    walletBalance: 0,
                    earnings: 0,
                });
            } else {
                await UserModel.updateOne(
                    { _id: existingAdmin._id },
                    {
                        $set: {
                            role: 'admin',
                            passwordHash: bootstrapHash,
                            isSuspended: false,
                            failedLoginAttempts: 0,
                            lockoutUntil: null,
                        },
                    }
                );
            }
        }

        // Find user by email or phone, including hidden passwordHash field
        const userDoc = await UserModel.findOne({
            $or: [{ email: inputCred }, { phone: inputCred }],
        }).select('+passwordHash');

        if (!userDoc) {
            await logSecurityEvent({
                userId: 'anonymous',
                eventType: 'LOGIN_FAILED',
                ipAddress: ip,
                userAgent,
                details: `Failed login attempt for credential: ${inputCred}`,
            });
            return NextResponse.json(
                { success: false, message: 'Invalid email/phone or security passcode' },
                { status: 401 }
            );
        }

        if (userDoc.isSuspended) {
            return NextResponse.json(
                { success: false, message: 'This account has been suspended. Contact Ube Support.' },
                { status: 403 }
            );
        }

        // Check temporary database lockout timer (never permanent lockout)
        if (userDoc.lockoutUntil && userDoc.lockoutUntil > new Date()) {
            const remainingMins = Math.ceil((userDoc.lockoutUntil.getTime() - Date.now()) / 60000);
            return NextResponse.json(
                {
                    success: false,
                    message: `Account is temporarily locked due to failed attempts. Retry in ${remainingMins} minutes.`,
                },
                { status: 429 }
            );
        }

        // Verify password using bcrypt
        const isValid = await verifyPassword(rawSecret, userDoc.passwordHash);

        if (!isValid) {
            const failedCount = (userDoc.failedLoginAttempts || 0) + 1;
            let lockoutUntil: Date | null = null;

            if (failedCount >= 5) {
                lockoutUntil = new Date(Date.now() + 15 * 60 * 1000);
                await logSecurityEvent({
                    userId: userDoc.id,
                    eventType: 'LOCKOUT_TRIGGERED',
                    ipAddress: ip,
                    userAgent,
                    details: `Temporary 15-minute lockout triggered after ${failedCount} failed attempts`,
                });
            }

            await UserModel.updateOne(
                { _id: userDoc._id },
                { $set: { failedLoginAttempts: failedCount, lockoutUntil } }
            );

            await logSecurityEvent({
                userId: userDoc.id,
                eventType: 'LOGIN_FAILED',
                ipAddress: ip,
                userAgent,
                details: `Failed password verification (Attempt ${failedCount})`,
            });

            return NextResponse.json(
                { success: false, message: 'Invalid email/phone or security passcode' },
                { status: 401 }
            );
        }

        // Reset failed login counters on success
        await UserModel.updateOne(
            { _id: userDoc._id },
            { $set: { failedLoginAttempts: 0, lockoutUntil: null } }
        );
        await clearPersistentRateLimit(`login_cred:${inputCred}`);

        // Detect new device/IP for Login Notification
        const priorKnownDevice = await SessionModel.findOne({
            userId: userDoc.id,
            userAgent,
            ipAddress: ip,
        });
        const isNewDevice = !priorKnownDevice;
        const deviceName = userAgent.split('(')[0]?.trim() || 'Web Browser';

        const sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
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
            details: isNewDevice
                ? `New device sign-in detected (${deviceName})`
                : `Recognized device sign-in (${deviceName})`,
        });

        if (isNewDevice) {
            void sendSecurityEmail({
                to: userDoc.email,
                subject: 'New Ube Sign-In Detected',
                html: `<p>Hi ${userDoc.fullName},</p><p>A new sign-in to your Ube account was detected from <strong>${deviceName}</strong> (IP: ${ip}). If this wasn't you, open Security & Active Devices immediately and revoke the session.</p>`,
            });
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

        return NextResponse.json({
            success: true,
            message: 'Authentication successful',
            loginAlert: isNewDevice
                ? {
                      isNewDevice: true,
                      deviceName,
                      ipAddress: ip,
                      timestamp: new Date().toISOString(),
                      message: `New sign-in detected from ${deviceName} (${ip}).`,
                  }
                : undefined,
            session: {
                user: userProfile,
                expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            },
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}
