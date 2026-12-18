import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { SecurityLogModel } from '@/models/SecurityLog';

/**
 * GET /api/auth/security-logs
 * Return the authenticated user's recent security events (login alerts, device revocations, password changes)
 */
export async function GET() {
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: true, logs: [] });
    }

    const logs = await SecurityLogModel.find({ userId: session.userId })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();

    return NextResponse.json({
        success: true,
        logs,
    });
}
