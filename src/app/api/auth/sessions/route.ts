import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest, hasRecentReauth } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { SessionModel } from '@/models/Session';
import { verifyCsrfRequest } from '@/lib/csrf';
import { logSecurityEvent } from '@/lib/securityLogger';

/**
 * GET /api/auth/sessions
 * List active devices/sessions for the authenticated user (never trusts userId from frontend)
 */
export async function GET() {
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({
            success: true,
            sessions: [
                {
                    sessionId: session.sessionId,
                    deviceName: 'Current Browser Session',
                    ipAddress: '127.0.0.1',
                    isCurrent: true,
                    createdAt: new Date().toISOString(),
                },
            ],
        });
    }

    const activeSessions = await SessionModel.find({
        userId: session.userId,
        isActive: true,
        expiresAt: { $gt: new Date() },
    })
        .sort({ createdAt: -1 })
        .lean();

    return NextResponse.json({
        success: true,
        sessions: activeSessions.map((s) => ({
            sessionId: s.sessionId,
            deviceName: s.deviceName,
            ipAddress: s.ipAddress,
            userAgent: s.userAgent,
            isCurrent: s.sessionId === session.sessionId,
            createdAt: s.createdAt,
            expiresAt: s.expiresAt,
        })),
    });
}

/**
 * DELETE /api/auth/sessions
 * Revoke a specific device session or all other devices (requires CSRF; revoking all requires recent re-auth)
 */
export async function DELETE(request: Request) {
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

    try {
        const body = await request.json();
        const { sessionId, revokeOthers } = body;

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: true, message: 'Session revoked' });
        }

        if (revokeOthers) {
            // Sensitive action: require recent re-authentication
            const reauthed = await hasRecentReauth(session.userId);
            if (!reauthed) {
                return NextResponse.json(
                    {
                        success: false,
                        requireReauth: true,
                        message: 'Please re-enter your password to sign out all other devices.',
                    },
                    { status: 403 }
                );
            }

            await SessionModel.updateMany(
                { userId: session.userId, sessionId: { $ne: session.sessionId } },
                { $set: { isActive: false } }
            );

            await logSecurityEvent({
                userId: session.userId,
                eventType: 'DEVICE_REVOKED',
                ipAddress: ip,
                userAgent,
                details: 'Revoked all other active device sessions',
            });

            return NextResponse.json({
                success: true,
                message: 'All other devices have been signed out.',
            });
        }

        if (!sessionId) {
            return NextResponse.json(
                { success: false, message: 'sessionId or revokeOthers is required' },
                { status: 400 }
            );
        }

        // Only allow revoking sessions belonging to the authenticated user
        await SessionModel.updateOne(
            { sessionId, userId: session.userId },
            { $set: { isActive: false } }
        );

        await logSecurityEvent({
            userId: session.userId,
            eventType: 'DEVICE_REVOKED',
            ipAddress: ip,
            userAgent,
            details: `Revoked session ${sessionId}`,
        });

        return NextResponse.json({
            success: true,
            message: 'Device session revoked.',
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to revoke session' },
            { status: 500 }
        );
    }
}
