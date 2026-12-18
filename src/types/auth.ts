export type UserRoleType = 'passenger' | 'driver';
export type AccountRole = 'passenger' | 'driver' | 'admin';

export interface VehicleInfo {
    make: string;
    model: string;
    color: string;
    plate: string;
    tier: 'Ube Go' | 'Ube Comfort' | 'Ube Exec' | 'Ube XL';
}

export interface UserProfile {
    id: string;
    name: string;
    email: string;
    phone: string;
    role: AccountRole;
    avatar: string;
    rating: number;
    totalTrips: number;
    isVerified: boolean;
    driverStatus?: 'NONE' | 'PENDING' | 'APPROVED' | 'SUSPENDED';
    walletBalance?: number;
    createdAt: string;
    vehicle?: VehicleInfo;
    earnings?: number;
}

export interface AuthSession {
    user: UserProfile;
    expiresAt: string;
}

export interface LoginAlert {
    isNewDevice: boolean;
    deviceName: string;
    ipAddress: string;
    timestamp: string;
    message: string;
}

export interface LoginPayload {
    phoneOrEmail: string;
    pin: string;
}

export interface RegisterPayload {
    name: string;
    email: string;
    phone?: string;
    password?: string;
    pin?: string;
    role: UserRoleType;
    vehicle?: VehicleInfo;
}
