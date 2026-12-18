import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

function applySecurityHeaders(response: NextResponse): NextResponse {
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    response.headers.set('X-XSS-Protection', '1; mode=block');
    return response;
}

export function middleware(request: NextRequest) {
    const url = request.nextUrl;
    const host = request.headers.get('host') || '';

    // Detect driver host (supports both custom subdomains like driver.ube.ng and Vercel domains like driver-ube-eta.vercel.app)
    const isDriverSubdomain = host.startsWith('driver.') || host.startsWith('driver-');

    // If accessing root '/' on driver subdomain, rewrite internally to /driver page
    if (isDriverSubdomain && url.pathname === '/') {
        url.pathname = '/driver';
        return applySecurityHeaders(NextResponse.rewrite(url));
    }

    const response = NextResponse.next();
    if (isDriverSubdomain) {
        response.headers.set('x-driver-subdomain', 'true');
    }
    return applySecurityHeaders(response);
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
