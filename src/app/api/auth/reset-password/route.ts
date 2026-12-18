import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { PasswordResetModel } from '@/models/PasswordReset';
import { SessionModel } from '@/models/Session';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rateLimit';
import { verifyCsrfRequest } from '@/lib/csrf';
import { logSecurityEvent } from '@/lib/securityLogger';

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

    const rateIp = checkRateLimit(`reset_ip:${ip}`, 10, 15 * 60 * 1000);
    if (!rateIp.allowed) {
        return NextResponse.json(
            {
                success: false,
                message: `Too many reset attempts. Please retry after ${rateIp.retryAfterSeconds} seconds.`,
            },
            { status: 429 }
        );
    }

    try {
        const body = await request.json();
        const email = (body.email || '').trim().toLowerCase();
        const otp = (body.otp || '').trim();
        const newPassword = body.newPassword || '';

        if (!email || !otp || !newPassword) {
            return NextResponse.json(
                { success: false, message: 'Email, recovery code, and new password are required.' },
                { status: 400 }
            );
        }

        if (
            newPassword.length < 7 ||
            !/[A-Z]/.test(newPassword) ||
            !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(newPassword)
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
            return NextResponse.json(
                { success: false, message: 'Password recovery requires database connectivity.' },
                { status: 503 }
            );
        }

        const resetDoc = await PasswordResetModel.findOne({
            email,
            used: false,
            expiresAt: { $gt: new Date() },
        }).sort({ createdAt: -1 });

        if (!resetDoc) {
            return NextResponse.json(
                { success: false, message: 'Invalid or expired recovery code.' },
                { status: 400 }
            );
        }

        // Enforce strict max OTP attempts
        if (resetDoc.attempts >= resetDoc.maxAttempts) {
            await PasswordResetModel.updateOne({ _id: resetDoc._id }, { $set: { used: true } });
            return NextResponse.json(
                { success: false, message: 'Maximum OTP attempts exceeded. Please request a new code.' },
                { status: 429 }
            );
        }

        const otpMatches = await verifyPassword(otp, resetDoc.otpHash);
        if (!otpMatches) {
            const nextAttempts = resetDoc.attempts + 1;
            const exhausted = nextAttempts >= resetDoc.maxAttempts;
            await PasswordResetModel.updateOne(
                { _id: resetDoc._id },
                { $set: { attempts: nextAttempts, used: exhausted } }
            );
            return NextResponse.json(
                {
                    success: false,
                    message: exhausted
                        ? 'Maximum OTP attempts exceeded. Please request a new code.'
                        : 'Invalid or expired recovery code.',
                },
                { status: 400 }
            );
        }

        // Valid OTP: hash new password with bcrypt, mark token used, revoke all existing sessions
        const newPasswordHash = await hashPassword(newPassword);

        await UserModel.updateOne(
            { id: resetDoc.userId },
            {
                $set: {
                    passwordHash: newPasswordHash,
                    failedLoginAttempts: 0,
                    lockoutUntil: null,
                },
            }
        );

        await PasswordResetModel.updateOne({ _id: resetDoc._id }, { $set: { used: true } });

        // Revoke all active device sessions on password change
        await SessionModel.updateMany({ userId: resetDoc.userId }, { $set: { isActive: false } });

        await logSecurityEvent({
            userId: resetDoc.userId,
            eventType: 'PASSWORD_CHANGED',
            ipAddress: ip,
            userAgent,
            details: 'Password reset via expiring OTP; all prior sessions revoked',
        });

        return NextResponse.json({
            success: true,
            message: 'Password has been reset successfully. Please log in with your new password.',
        });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Unable to reset password.' },
            { status: 500 }
        );
    }
}
