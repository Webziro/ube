import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAuthSessionFromRequest } from '@/lib/auth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { SupportTicketModel } from '@/models/SupportTicket';

export async function POST(request: Request) {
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
        const category = ['SOS', 'FARE_DISPUTE', 'LOST_ITEM', 'DRIVER_CONDUCT', 'PAYMENT', 'OTHER'].includes(
            body.category
        )
            ? body.category
            : 'OTHER';
        const subject = String(body.subject || (category === 'SOS' ? 'In-Trip Emergency SOS Alert' : 'Support Request')).trim();
        const description = String(body.description || 'User triggered assistance request').trim();
        const rideId = body.rideId ? String(body.rideId) : undefined;

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
        }

        const ticket = await SupportTicketModel.create({
            id: `tkt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            userId: session.userId,
            rideId,
            category,
            priority: category === 'SOS' ? 'CRITICAL' : 'MEDIUM',
            subject,
            description,
            status: 'OPEN',
        });

        return NextResponse.json({
            success: true,
            message:
                category === 'SOS'
                    ? 'SOS alert logged with Ube Safety Operations. Support has been notified.'
                    : 'Support ticket submitted.',
            ticket,
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to submit support request' },
            { status: 500 }
        );
    }
}
