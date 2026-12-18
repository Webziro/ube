import mongoose, { Schema, Model } from 'mongoose';

export interface IRating {
    id: string;
    rideId: string;
    fromUserId: string;
    toUserId: string;
    roleOfTarget: 'passenger' | 'driver';
    stars: number;
    comment?: string;
    createdAt?: Date;
}

const RatingSchema = new Schema<IRating>(
    {
        id: { type: String, required: true, unique: true },
        rideId: { type: String, required: true, index: true },
        fromUserId: { type: String, required: true },
        toUserId: { type: String, required: true, index: true },
        roleOfTarget: { type: String, enum: ['passenger', 'driver'], required: true },
        stars: { type: Number, required: true, min: 1, max: 5 },
        comment: { type: String, maxlength: 500 },
    },
    { timestamps: { createdAt: true, updatedAt: false } }
);

RatingSchema.index({ rideId: 1, fromUserId: 1 }, { unique: true });

export const RatingModel: Model<IRating> =
    (mongoose.models.Rating as Model<IRating>) ||
    mongoose.model<IRating>('Rating', RatingSchema);
