import mongoose, { Schema, Model } from 'mongoose';
import { VehicleTier } from '@/types/ride';

export interface IPricingRule {
    city: 'Lagos' | 'Abuja';
    tier: VehicleTier;
    baseFare: number;
    perKmRate: number;
    perMinRate: number;
    minFare: number;
    surgeMultiplier: number;
    commissionPercent: number;
    updatedBy?: string;
    updatedAt?: Date;
}

const PricingRuleSchema = new Schema<IPricingRule>(
    {
        city: { type: String, enum: ['Lagos', 'Abuja'], required: true },
        tier: {
            type: String,
            enum: ['Ube Go', 'Ube Comfort', 'Ube Exec', 'Ube XL'],
            required: true,
        },
        baseFare: { type: Number, required: true, min: 0 },
        perKmRate: { type: Number, required: true, min: 0 },
        perMinRate: { type: Number, required: true, min: 0 },
        minFare: { type: Number, required: true, min: 0 },
        surgeMultiplier: { type: Number, default: 1.0, min: 1.0, max: 5.0 },
        commissionPercent: { type: Number, default: 20, min: 0, max: 50 },
        updatedBy: { type: String },
    },
    { timestamps: true }
);

PricingRuleSchema.index({ city: 1, tier: 1 }, { unique: true });

export const PricingRuleModel: Model<IPricingRule> =
    (mongoose.models.PricingRule as Model<IPricingRule>) ||
    mongoose.model<IPricingRule>('PricingRule', PricingRuleSchema);
