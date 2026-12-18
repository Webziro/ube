'use client';

/**
 * Client-side helper to retrieve the CSRF token from cookie or bootstrap it from /api/auth/csrf
 */
export async function getClientCsrfToken(): Promise<string> {
    if (typeof document !== 'undefined') {
        const match = document.cookie
            .split('; ')
            .find((row) => row.startsWith('ube_csrf='));
        if (match) {
            const val = decodeURIComponent(match.split('=')[1] || '');
            if (val) return val;
        }
    }

    try {
        const res = await fetch('/api/auth/csrf', {
            method: 'GET',
            credentials: 'include',
        });
        if (res.ok) {
            const data = await res.json();
            return data.csrfToken || '';
        }
    } catch {
        // Ignore network errors
    }
    return '';
}

/**
 * Helper to build headers for mutating API requests with CSRF protection
 */
export async function buildSecureHeaders(): Promise<Record<string, string>> {
    const csrfToken = await getClientCsrfToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
    };
    if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
    }
    return headers;
}
