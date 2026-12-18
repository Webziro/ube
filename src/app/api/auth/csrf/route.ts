import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { CSRF_COOKIE_NAME, generateCsrfToken, setCsrfCookie } from '@/lib/csrf';

export async function GET() {
    const cookieStore = await cookies();
    let token = cookieStore.get(CSRF_COOKIE_NAME)?.value;

    if (!token) {
        token = generateCsrfToken();
        await setCsrfCookie(token);
    }

    return NextResponse.json({
        success: true,
        csrfToken: token,
    });
}
