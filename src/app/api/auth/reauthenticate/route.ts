import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest, verifyPassword, setReauthCookie } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { verifyCsrfRequest } from '@/lib/csrf';
import { checkRateLimit } from '@/lib/rateLimit';
import { logSecurityEvent } from '@/lib/securityLogger';

/**
 * POST /api/auth/reauthenticate
 * Requires the authenticated user to re-enter their password before performing sensitive actions.
 */
export async function POST(request: Request) {
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'Unknown Device';

    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
    }

    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const rate = checkRateLimit(`reauth:${session.userId}`, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
        return NextResponse.json(
            {
                success: false,
                message: `Too many verification attempts. Retry in ${rate.retryAfterSeconds} seconds.`,
            },
            { status: 429 }
        );
    }

    try {
        const body = await request.json();
        const password = body.password || body.pin || '';

        if (!password) {
            return NextResponse.json(
                { success: false, message: 'Password is required for re-authentication.' },
                { status: 400 }
            );
        }

        const conn = await connectToDatabase();
        if (conn) {
            const userDoc = await UserModel.findOne({ id: session.userId }).select('+passwordHash');
            if (!userDoc) {
                return NextResponse.json({ success: false, message: 'Account not found' }, { status: 404 });
            }

            const valid = await verifyPassword(password, userDoc.passwordHash);
            if (!valid) {
                await logSecurityEvent({
                    userId: session.userId,
                    eventType: 'REAUTHENTICATE_FAILED',
                    ipAddress: ip,
                    userAgent,
                    details: 'Invalid password during re-authentication prompt',
                });
                return NextResponse.json(
                    { success: false, message: 'Incorrect password.' },
                    { status: 401 }
                );
            }
        }

        await setReauthCookie(session.userId, session.sessionId);

        await logSecurityEvent({
            userId: session.userId,
            eventType: 'REAUTHENTICATE_SUCCESS',
            ipAddress: ip,
            userAgent,
            details: 'User re-authenticated for sensitive action (valid 10m)',
        });

        return NextResponse.json({
            success: true,
            message: 'Re-authentication verified.',
            validForSeconds: 600,
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Re-authentication failed' },
            { status: 500 }
        );
    }
}
