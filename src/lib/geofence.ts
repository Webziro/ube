import { LocationPoint } from '@/types/ride';

export interface GeofenceResult {
    allowed: boolean;
    city: 'Lagos' | 'Abuja' | null;
}

/**
 * Validate that coordinates fall within Ube's active operating zones (Lagos or Abuja FCT)
 */
export function validateOperatingGeofence(point: { lat: number; lng: number }): GeofenceResult {
    if (
        typeof point?.lat !== 'number' ||
        typeof point?.lng !== 'number' ||
        Number.isNaN(point.lat) ||
        Number.isNaN(point.lng)
    ) {
        return { allowed: false, city: null };
    }

    // Lagos Metropolitan Bounding Box
    if (point.lat >= 6.25 && point.lat <= 6.8 && point.lng >= 2.95 && point.lng <= 3.9) {
        return { allowed: true, city: 'Lagos' };
    }

    // Abuja FCT Bounding Box
    if (point.lat >= 8.7 && point.lat <= 9.35 && point.lng >= 7.0 && point.lng <= 7.7) {
        return { allowed: true, city: 'Abuja' };
    }

    return { allowed: false, city: null };
}

/**
 * Haversine distance in kilometers between two coordinates (with 1.25x road-curvature factor)
 */
export function computeRouteDistanceKm(
    a: Pick<LocationPoint, 'lat' | 'lng'>,
    b: Pick<LocationPoint, 'lat' | 'lng'>
): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371; // Earth radius km
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h =
        sinLat * sinLat +
        Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
    const straightKm = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    const roadKm = Math.max(0.5, straightKm * 1.25);
    return Math.round(roadKm * 10) / 10;
}
