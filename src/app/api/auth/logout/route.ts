import { NextResponse } from 'next/server';
import { clearAuthCookie, getAuthSessionFromRequest } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { SessionModel } from '@/models/Session';
import { verifyCsrfRequest } from '@/lib/csrf';

export async function POST(request: Request) {
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
    }

    try {
        const sessionPayload = await getAuthSessionFromRequest();

        if (sessionPayload?.sessionId) {
            const conn = await connectToDatabase();
            if (conn) {
                await SessionModel.updateOne(
                    { sessionId: sessionPayload.sessionId, userId: sessionPayload.userId },
                    { $set: { isActive: false } }
                );
            }
        }

        await clearAuthCookie();

        return NextResponse.json({
            success: true,
            message: 'Logged out successfully',
        });
    } catch {
        await clearAuthCookie();
        return NextResponse.json({
            success: true,
            message: 'Logged out',
        });
    }
}
