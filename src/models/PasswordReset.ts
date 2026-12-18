import mongoose, { Schema, Model } from 'mongoose';

export interface IPasswordReset {
    id: string;
    userId: string;
    email: string;
    otpHash: string;
    attempts: number;
    maxAttempts: number;
    used: boolean;
    expiresAt: Date;
    createdAt?: Date;
}

const PasswordResetSchema = new Schema<IPasswordReset>(
    {
        id: { type: String, required: true, unique: true },
        userId: { type: String, required: true, index: true },
        email: { type: String, required: true, lowercase: true, trim: true, index: true },
        otpHash: { type: String, required: true },
        attempts: { type: Number, default: 0 },
        maxAttempts: { type: Number, default: 5 },
        used: { type: Boolean, default: false },
        expiresAt: { type: Date, required: true, index: { expires: 0 } },
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
    }
);

export const PasswordResetModel: Model<IPasswordReset> =
    (mongoose.models.PasswordReset as Model<IPasswordReset>) ||
    mongoose.model<IPasswordReset>('PasswordReset', PasswordResetSchema);
