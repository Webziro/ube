import mongoose, { Schema, Model } from 'mongoose';
import { LocationPoint, RideStatus, VehicleTier } from '@/types/ride';

export interface IRide {
    id: string;
    passengerId: string;
    driverId?: string;
    city: 'Lagos' | 'Abuja';
    pickup: LocationPoint;
    dropoff: LocationPoint;
    selectedTier: VehicleTier;
    status: RideStatus;
    estimatedFare: number;
    platformFee?: number;
    driverPayout?: number;
    distanceKm: number;
    durationMins: number;
    pinCode: string;
    pinVerified?: boolean;
    paymentMethod?: 'wallet' | 'paystack';
    paymentStatus?: 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED';
    cancelledBy?: string;
    ratedByPassenger?: boolean;
    ratedByDriver?: boolean;
    driverLocation?: {
        lat: number;
        lng: number;
    };
    receipt?: {
        baseFare: number;
        distanceCharge: number;
        totalFare: number;
        distanceKm: number;
        durationMins: number;
        timestamp: string;
    };
    createdAt?: Date;
    updatedAt?: Date;
}

const LocationSchema = new Schema<LocationPoint>(
    {
        name: { type: String, required: true },
        address: { type: String, required: true },
        lat: { type: Number, required: true },
        lng: { type: Number, required: true },
    },
    { _id: false }
);

const RideSchema = new Schema<IRide>(
    {
        id: { type: String, required: true, unique: true, index: true },
        passengerId: { type: String, required: true, index: true },
        driverId: { type: String, index: true },
        city: { type: String, enum: ['Lagos', 'Abuja'], default: 'Lagos' },
        pickup: { type: LocationSchema, required: true },
        dropoff: { type: LocationSchema, required: true },
        selectedTier: {
            type: String,
            enum: ['Ube Go', 'Ube Comfort', 'Ube Exec', 'Ube XL'],
            required: true,
        },
        status: {
            type: String,
            enum: ['IDLE', 'SEARCHING', 'ACCEPTED', 'ARRIVED_AT_PICKUP', 'IN_TRIP', 'COMPLETED', 'CANCELLED'],
            default: 'SEARCHING',
            index: true,
        },
        estimatedFare: { type: Number, required: true },
        platformFee: { type: Number, default: 0 },
        driverPayout: { type: Number, default: 0 },
        distanceKm: { type: Number, required: true },
        durationMins: { type: Number, required: true },
        pinCode: { type: String, required: true },
        pinVerified: { type: Boolean, default: false },
        paymentMethod: { type: String, enum: ['wallet', 'paystack'], default: 'wallet' },
        paymentStatus: {
            type: String,
            enum: ['PENDING', 'PAID', 'REFUNDED', 'FAILED'],
            default: 'PENDING',
        },
        cancelledBy: { type: String },
        ratedByPassenger: { type: Boolean, default: false },
        ratedByDriver: { type: Boolean, default: false },
        driverLocation: {
            lat: { type: Number },
            lng: { type: Number },
        },
        receipt: {
            baseFare: { type: Number },
            distanceCharge: { type: Number },
            totalFare: { type: Number },
            distanceKm: { type: Number },
            durationMins: { type: Number },
            timestamp: { type: String },
        },
    },
    {
        timestamps: true,
    }
);

export const RideModel: Model<IRide> =
    (mongoose.models.Ride as Model<IRide>) || mongoose.model<IRide>('Ride', RideSchema);
