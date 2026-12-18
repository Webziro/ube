import mongoose, { Schema, Model } from 'mongoose';

export interface ITransaction {
    id: string;
    userId: string;
    type: 'CREDIT' | 'DEBIT';
    category: 'TOPUP' | 'RIDE_FARE' | 'DRIVER_EARNING' | 'PLATFORM_COMMISSION' | 'PAYOUT' | 'REFUND';
    amount: number;
    currency: string;
    reference: string;
    rideId?: string;
    description: string;
    status: 'SUCCESS' | 'PENDING' | 'FAILED';
    metadata?: Record<string, unknown>;
    createdAt?: Date;
}

const TransactionSchema = new Schema<ITransaction>(
    {
        id: { type: String, required: true, unique: true },
        userId: { type: String, required: true, index: true },
        type: { type: String, enum: ['CREDIT', 'DEBIT'], required: true },
        category: {
            type: String,
            enum: ['TOPUP', 'RIDE_FARE', 'DRIVER_EARNING', 'PLATFORM_COMMISSION', 'PAYOUT', 'REFUND'],
            required: true,
        },
        amount: { type: Number, required: true, min: 0 },
        currency: { type: String, default: 'NGN' },
        reference: { type: String, required: true, unique: true, index: true },
        rideId: { type: String, index: true },
        description: { type: String, required: true },
        status: { type: String, enum: ['SUCCESS', 'PENDING', 'FAILED'], default: 'SUCCESS' },
        metadata: { type: Schema.Types.Mixed },
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
    }
);

export const TransactionModel: Model<ITransaction> =
    (mongoose.models.Transaction as Model<ITransaction>) ||
    mongoose.model<ITransaction>('Transaction', TransactionSchema);
