import mongoose, { Schema, Model } from 'mongoose';

export interface IPayout {
    id: string;
    driverId: string;
    amount: number;
    currency: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
    reference: string;
    paystackTransferCode?: string;
    status: 'PENDING' | 'PROCESSING' | 'PAID' | 'REJECTED';
    processedBy?: string;
    notes?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

const PayoutSchema = new Schema<IPayout>(
    {
        id: { type: String, required: true, unique: true },
        driverId: { type: String, required: true, index: true },
        amount: { type: Number, required: true, min: 500 },
        currency: { type: String, default: 'NGN' },
        bankName: { type: String, required: true },
        accountNumber: { type: String, required: true },
        accountName: { type: String, required: true },
        reference: { type: String, required: true, unique: true },
        paystackTransferCode: { type: String },
        status: {
            type: String,
            enum: ['PENDING', 'PROCESSING', 'PAID', 'REJECTED'],
            default: 'PENDING',
            index: true,
        },
        processedBy: { type: String },
        notes: { type: String },
    },
    { timestamps: true }
);

export const PayoutModel: Model<IPayout> =
    (mongoose.models.Payout as Model<IPayout>) ||
    mongoose.model<IPayout>('Payout', PayoutSchema);
