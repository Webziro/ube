import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { PasswordResetModel } from '@/models/PasswordReset';
import { hashPassword } from '@/lib/auth';
import { checkPersistentRateLimit } from '@/lib/rateLimit';
import { verifyCsrfRequest } from '@/lib/csrf';
import { sendSecurityEmail } from '@/lib/email';

const GENERIC_RECOVERY_MESSAGE =
    'If an account exists for that email address, a 6-digit recovery code has been sent. It expires in 15 minutes.';

export async function POST(request: Request) {
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';

    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json(
            { success: false, message: 'Invalid security token. Please refresh and try again.' },
            { status: 403 }
        );
    }

    const rateIp = await checkPersistentRateLimit(`forgot_ip:${ip}`, 5, 15 * 60 * 1000);
    if (!rateIp.allowed) {
        return NextResponse.json(
            {
                success: false,
                message: `Too many recovery requests. Please retry after ${rateIp.retryAfterSeconds} seconds.`,
            },
            { status: 429 }
        );
    }

    try {
        const body = await request.json();
        const email = (body.email || '').trim().toLowerCase();

        if (!email) {
            return NextResponse.json(
                { success: false, message: 'Please enter a valid email address.' },
                { status: 400 }
            );
        }

        const rateEmail = await checkPersistentRateLimit(`forgot_email:${email}`, 3, 15 * 60 * 1000);
        if (!rateEmail.allowed) {
            return NextResponse.json({ success: true, message: GENERIC_RECOVERY_MESSAGE });
        }

        const conn = await connectToDatabase();
        if (conn) {
            const userDoc = await UserModel.findOne({ email });

            if (userDoc) {
                await PasswordResetModel.updateMany(
                    { userId: userDoc.id, used: false },
                    { $set: { used: true } }
                );

                const otp = crypto.randomInt(100000, 999999).toString();
                const otpHash = await hashPassword(otp);

                await PasswordResetModel.create({
                    id: `rst_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
                    userId: userDoc.id,
                    email: userDoc.email,
                    otpHash,
                    attempts: 0,
                    maxAttempts: 5,
                    used: false,
                    expiresAt: new Date(Date.now() + 15 * 60 * 1000),
                });

                await sendSecurityEmail({
                    to: userDoc.email,
                    subject: 'Your Ube Password Recovery Code',
                    html: `<p>Hi ${userDoc.fullName},</p><p>Your 6-digit password recovery code is: <strong style="font-size:20px;letter-spacing:4px;">${otp}</strong></p><p>This code expires in 15 minutes and can only be attempted 5 times.</p>`,
                });

                if (process.env.NODE_ENV !== 'production') {
                    console.info(`[UBE SECURITY DEV] Password reset OTP for ${email}: ${otp}`);
                }
            }
        }

        return NextResponse.json({
            success: true,
            message: GENERIC_RECOVERY_MESSAGE,
        });
    } catch {
        return NextResponse.json({
            success: true,
            message: GENERIC_RECOVERY_MESSAGE,
        });
    }
}
