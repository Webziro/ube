import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest, TokenPayload } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { SessionModel } from '@/models/Session';
import { UserModel } from '@/models/User';

/**
 * Server-side RBAC guard for /api/admin/* routes.
 * Never trusts frontend claims — strictly verifies HTTP-only JWT cookie + active DB session + DB role === 'admin'.
 */
export async function requireAdmin(): Promise<
    { ok: true; session: TokenPayload } | { ok: false; response: NextResponse }
> {
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return {
            ok: false,
            response: NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 }),
        };
    }

    if (session.role !== 'admin') {
        return {
            ok: false,
            response: NextResponse.json(
                { success: false, message: 'Forbidden: Administrator privileges required.' },
                { status: 403 }
            ),
        };
    }

    const conn = await connectToDatabase();
    if (conn) {
        const [activeSession, adminUser] = await Promise.all([
            SessionModel.findOne({
                sessionId: session.sessionId,
                userId: session.userId,
                isActive: true,
                expiresAt: { $gt: new Date() },
            }),
            UserModel.findOne({ id: session.userId, role: 'admin', isSuspended: { $ne: true } }),
        ]);

        if (!activeSession || !adminUser) {
            return {
                ok: false,
                response: NextResponse.json(
                    { success: false, message: 'Admin session invalid or revoked.' },
                    { status: 403 }
                ),
            };
        }
    }

    return { ok: true, session };
}
