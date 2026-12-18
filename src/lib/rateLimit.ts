import { connectToDatabase } from '@/lib/mongodb';
import { RateLimitModel } from '@/models/RateLimit';

interface RateLimitRecord {
    count: number;
    resetTime: number;
}

const attemptsMap = new Map<string, RateLimitRecord>();

export interface RateLimitResult {
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
}

/**
 * Synchronous in-memory rate limiter (fallback when DB is not connected)
 */
export function checkRateLimit(
    key: string,
    maxAttempts = 5,
    windowMs = 15 * 60 * 1000
): RateLimitResult {
    const now = Date.now();
    const record = attemptsMap.get(key);

    if (!record || now > record.resetTime) {
        attemptsMap.set(key, { count: 1, resetTime: now + windowMs });
        return { allowed: true, remaining: maxAttempts - 1, retryAfterSeconds: 0 };
    }

    if (record.count >= maxAttempts) {
        const retryAfterSeconds = Math.ceil((record.resetTime - now) / 1000);
        return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    record.count += 1;
    attemptsMap.set(key, record);
    return { allowed: true, remaining: maxAttempts - record.count, retryAfterSeconds: 0 };
}

export function clearRateLimit(key: string): void {
    attemptsMap.delete(key);
}

/**
 * Persistent MongoDB-backed rate limiter (shared across serverless instances & cold starts).
 * Falls back to in-memory limiter if MongoDB is unavailable.
 */
export async function checkPersistentRateLimit(
    key: string,
    maxAttempts = 5,
    windowMs = 15 * 60 * 1000
): Promise<RateLimitResult> {
    try {
        const conn = await connectToDatabase();
        if (!conn) {
            return checkRateLimit(key, maxAttempts, windowMs);
        }

        const now = new Date();
        const existing = await RateLimitModel.findOne({ key });

        if (!existing || existing.expiresAt <= now) {
            const expiresAt = new Date(Date.now() + windowMs);
            await RateLimitModel.findOneAndUpdate(
                { key },
                { $set: { count: 1, expiresAt } },
                { upsert: true, new: true }
            );
            return { allowed: true, remaining: maxAttempts - 1, retryAfterSeconds: 0 };
        }

        if (existing.count >= maxAttempts) {
            const retryAfterSeconds = Math.max(
                1,
                Math.ceil((existing.expiresAt.getTime() - Date.now()) / 1000)
            );
            return { allowed: false, remaining: 0, retryAfterSeconds };
        }

        const updated = await RateLimitModel.findOneAndUpdate(
            { key },
            { $inc: { count: 1 } },
            { new: true }
        );
        const count = updated?.count ?? existing.count + 1;
        return {
            allowed: true,
            remaining: Math.max(0, maxAttempts - count),
            retryAfterSeconds: 0,
        };
    } catch {
        return checkRateLimit(key, maxAttempts, windowMs);
    }
}

export async function clearPersistentRateLimit(key: string): Promise<void> {
    clearRateLimit(key);
    try {
        const conn = await connectToDatabase();
        if (conn) {
            await RateLimitModel.deleteOne({ key });
        }
    } catch {
        // Ignore cleanup errors
    }
}
