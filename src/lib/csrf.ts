import crypto from 'crypto';
import { cookies } from 'next/headers';

export const CSRF_COOKIE_NAME = 'ube_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

/**
 * Generate a cryptographically secure random CSRF token
 */
export function generateCsrfToken(): string {
    return crypto.randomBytes(32).toString('hex');
}

/**
 * Set the double-submit CSRF cookie (readable by JS so frontend can echo it in X-CSRF-Token header)
 */
export async function setCsrfCookie(token: string) {
    const cookieStore = await cookies();
    cookieStore.set(CSRF_COOKIE_NAME, token, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 24 * 60 * 60, // 24 hours
    });
}

/**
 * Verify CSRF token using Origin/Host check (proxy-aware for Vercel -> Render)
 * + timing-safe double-submit cookie comparison.
 */
export async function verifyCsrfRequest(request: Request): Promise<boolean> {
    const origin = request.headers.get('origin');
    const host = request.headers.get('host');
    const forwardedHost = request.headers.get('x-forwarded-host');

    const allowedHosts = new Set<string>();
    if (host) allowedHosts.add(host.toLowerCase());
    if (forwardedHost) {
        forwardedHost
            .split(',')
            .map((h) => h.trim().toLowerCase())
            .filter(Boolean)
            .forEach((h) => allowedHosts.add(h));
    }

    const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

    for (const allowed of configuredOrigins) {
        try {
            allowedHosts.add(new URL(allowed).host.toLowerCase());
        } catch {
            allowedHosts.add(allowed.toLowerCase());
        }
    }

    // 1. Verify Origin header matches an allowed host if present
    if (origin) {
        try {
            const originHost = new URL(origin).host.toLowerCase();
            const isAllowedHost =
                allowedHosts.has(originHost) ||
                originHost.endsWith('.vercel.app') ||
                originHost.startsWith('localhost:') ||
                originHost.endsWith('.localhost:3000');
            if (!isAllowedHost) {
                return false;
            }
        } catch {
            return false;
        }
    }

    // 2. Compare X-CSRF-Token header against ube_csrf cookie
    const headerToken = request.headers.get(CSRF_HEADER_NAME);
    const cookieStore = await cookies();
    const cookieToken = cookieStore.get(CSRF_COOKIE_NAME)?.value;

    if (!headerToken || !cookieToken) {
        return false;
    }

    const headerBuf = Buffer.from(headerToken, 'utf8');
    const cookieBuf = Buffer.from(cookieToken, 'utf8');

    if (headerBuf.length !== cookieBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(headerBuf, cookieBuf);
}
