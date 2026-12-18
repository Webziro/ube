import mongoose, { Schema, Model } from 'mongoose';

export interface IDriverProfile {
    userId: string;
    kycStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
    licenseNumber?: string;
    ninNumber?: string;
    phoneNumber?: string;
    passportPhotoUrl?: string;
    vehicle: {
        make: string;
        model: string;
        color: string;
        plate: string;
        tier: 'Ube Go' | 'Ube Comfort' | 'Ube Exec' | 'Ube XL';
        year?: number;
    };
    bankAccount?: {
        bankName: string;
        bankCode: string;
        accountNumber: string;
        accountName: string;
        recipientCode?: string;
    };
    isOnline: boolean;
    city: 'Lagos' | 'Abuja';
    location: {
        type: 'Point';
        coordinates: [number, number]; // [lng, lat]
    };
    lastLocationAt?: Date;
    reviewedBy?: string;
    reviewNotes?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

const DriverProfileSchema = new Schema<IDriverProfile>(
    {
        userId: { type: String, required: true, unique: true, index: true },
        kycStatus: {
            type: String,
            enum: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'],
            default: 'PENDING',
            index: true,
        },
        licenseNumber: { type: String, trim: true },
        ninNumber: { type: String, trim: true },
        phoneNumber: { type: String, trim: true },
        passportPhotoUrl: { type: String },
        vehicle: {
            make: { type: String, required: true },
            model: { type: String, required: true },
            color: { type: String, required: true },
            plate: { type: String, required: true },
            tier: {
                type: String,
                enum: ['Ube Go', 'Ube Comfort', 'Ube Exec', 'Ube XL'],
                default: 'Ube Go',
            },
            year: { type: Number },
        },
        bankAccount: {
            bankName: { type: String },
            bankCode: { type: String },
            accountNumber: { type: String },
            accountName: { type: String },
            recipientCode: { type: String },
        },
        isOnline: { type: Boolean, default: false, index: true },
        city: { type: String, enum: ['Lagos', 'Abuja'], default: 'Lagos' },
        location: {
            type: { type: String, enum: ['Point'], default: 'Point' },
            coordinates: { type: [Number], default: [3.4219, 6.4281] }, // [lng, lat]
        },
        lastLocationAt: { type: Date },
        reviewedBy: { type: String },
        reviewNotes: { type: String },
    },
    { timestamps: true }
);

DriverProfileSchema.index({ location: '2dsphere' });

export const DriverProfileModel: Model<IDriverProfile> =
    (mongoose.models.DriverProfile as Model<IDriverProfile>) ||
    mongoose.model<IDriverProfile>('DriverProfile', DriverProfileSchema);
