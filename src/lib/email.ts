/**
 * Transactional email service for security OTPs and login alerts.
 * Uses Resend HTTP API when RESEND_API_KEY is configured; logs cleanly in dev.
 */
export async function sendSecurityEmail(params: {
    to: string;
    subject: string;
    html: string;
}): Promise<boolean> {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM || 'Ube Security <security@ube.ng>';

    if (!apiKey) {
        if (process.env.NODE_ENV !== 'production') {
            console.info(`[UBE EMAIL DEV] To: ${params.to} | Subject: ${params.subject}`);
        } else {
            console.warn('[UBE EMAIL] RESEND_API_KEY is not configured; email not dispatched.');
        }
        return false;
    }

    try {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                from,
                to: [params.to],
                subject: params.subject,
                html: params.html,
            }),
        });
        return res.ok;
    } catch (err) {
        console.error('[UBE EMAIL] Dispatch error:', err);
        return false;
    }
}
