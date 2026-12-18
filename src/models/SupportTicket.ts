import mongoose, { Schema, Model } from 'mongoose';

export interface ISupportTicket {
    id: string;
    userId: string;
    rideId?: string;
    category: 'SOS' | 'FARE_DISPUTE' | 'LOST_ITEM' | 'DRIVER_CONDUCT' | 'PAYMENT' | 'OTHER';
    priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    subject: string;
    description: string;
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
    assignedAdminId?: string;
    resolutionNotes?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

const SupportTicketSchema = new Schema<ISupportTicket>(
    {
        id: { type: String, required: true, unique: true },
        userId: { type: String, required: true, index: true },
        rideId: { type: String, index: true },
        category: {
            type: String,
            enum: ['SOS', 'FARE_DISPUTE', 'LOST_ITEM', 'DRIVER_CONDUCT', 'PAYMENT', 'OTHER'],
            required: true,
        },
        priority: {
            type: String,
            enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
            default: 'MEDIUM',
        },
        subject: { type: String, required: true },
        description: { type: String, required: true },
        status: {
            type: String,
            enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
            default: 'OPEN',
            index: true,
        },
        assignedAdminId: { type: String },
        resolutionNotes: { type: String },
    },
    { timestamps: true }
);

export const SupportTicketModel: Model<ISupportTicket> =
    (mongoose.models.SupportTicket as Model<ISupportTicket>) ||
    mongoose.model<ISupportTicket>('SupportTicket', SupportTicketSchema);
