import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';

const JWT_SECRET = process.env.JWT_SECRET || 'ube_ultra_secure_jwt_secret_key_2026';
const REAUTH_SECRET = process.env.REAUTH_SECRET || `${JWT_SECRET}_reauth`;
const COOKIE_NAME = 'ube_session';
const REAUTH_COOKIE_NAME = 'ube_reauth';

export interface TokenPayload {
    userId: string;
    email: string;
    role: 'passenger' | 'driver' | 'admin';
    sessionId: string;
}

/**
 * Hash plaintext password using bcrypt with 12 salt rounds
 */
export async function hashPassword(password: string): Promise<string> {
    return await bcrypt.hash(password, 12);
}

/**
 * Compare plaintext password against hashed password
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
    return await bcrypt.compare(password, hash);
}

/**
 * Sign JWT token
 */
export function signToken(payload: TokenPayload): string {
    return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

/**
 * Verify JWT token
 */
export function verifyJwtToken(token: string): TokenPayload | null {
    try {
        return jwt.verify(token, JWT_SECRET) as TokenPayload;
    } catch {
        return null;
    }
}

/**
 * Set HTTP-Only, Secure, SameSite=Lax cookie in response headers
 */
export async function setAuthCookie(token: string) {
    const cookieStore = await cookies();
    cookieStore.set(COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60, // 7 days
    });
}

/**
 * Clear authentication cookie and re-authentication cookie
 */
export async function clearAuthCookie() {
    const cookieStore = await cookies();
    cookieStore.delete(COOKIE_NAME);
    cookieStore.delete(REAUTH_COOKIE_NAME);
}

/**
 * Issue a short-lived HTTP-Only re-authentication cookie (10 minutes) for sensitive actions
 */
export async function setReauthCookie(userId: string, sessionId: string) {
    const reauthToken = jwt.sign({ userId, sessionId, reauth: true }, REAUTH_SECRET, {
        expiresIn: '10m',
    });
    const cookieStore = await cookies();
    cookieStore.set(REAUTH_COOKIE_NAME, reauthToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 10 * 60, // 10 minutes
    });
}

/**
 * Verify whether the user has recently re-authenticated within the last 10 minutes
 */
export async function hasRecentReauth(expectedUserId: string): Promise<boolean> {
    const cookieStore = await cookies();
    const token = cookieStore.get(REAUTH_COOKIE_NAME)?.value;
    if (!token) return false;
    try {
        const decoded = jwt.verify(token, REAUTH_SECRET) as {
            userId: string;
            sessionId: string;
            reauth: boolean;
        };
        return decoded.reauth === true && decoded.userId === expectedUserId;
    } catch {
        return false;
    }
}

/**
 * Extract & verify user session strictly from HTTP-Only cookie on server side
 */
export async function getAuthSessionFromRequest(req?: NextRequest): Promise<TokenPayload | null> {
    let token: string | undefined;

    if (req) {
        token = req.cookies.get(COOKIE_NAME)?.value;
    } else {
        const cookieStore = await cookies();
        token = cookieStore.get(COOKIE_NAME)?.value;
    }

    if (!token) return null;
    return verifyJwtToken(token);
}
