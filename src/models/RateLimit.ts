import mongoose, { Schema, Model } from 'mongoose';

export interface IRateLimit {
    key: string;
    count: number;
    expiresAt: Date;
}

const RateLimitSchema = new Schema<IRateLimit>({
    key: { type: String, required: true, unique: true, index: true },
    count: { type: Number, required: true, default: 1 },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

export const RateLimitModel: Model<IRateLimit> =
    (mongoose.models.RateLimit as Model<IRateLimit>) ||
    mongoose.model<IRateLimit>('RateLimit', RateLimitSchema);
