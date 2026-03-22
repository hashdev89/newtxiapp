/**
 * Shared types for Taxi web and mobile apps
 */

export interface Location {
  latitude: number;
  longitude: number;
  /** Primary label from Mapbox `text` (street line, POI name, etc.) */
  address?: string;
  /** Full formatted address from Mapbox `place_name` */
  placeName?: string;
  /** Administrative context when helpful (from Mapbox `context`) */
  contextLine?: string;
}

export type RideStatus =
  | 'pending'
  | 'confirmed'
  | 'driver_assigned'
  /** Driver is heading to the pickup point (vehicle position updates on map). */
  | 'en_route_pickup'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type RideType = 'standard' | 'premium' | 'xl' | 'suv';

export interface Ride {
  id: string;
  pickup: Location;
  dropoff: Location;
  status: RideStatus;
  rideType: RideType;
  estimatedFare?: number;
  estimatedDuration?: number; // minutes
  /** Final price after trip ends (demo: usually matches estimate). */
  finalFare?: number;
  currency?: string;
  /** Assigned driver / rider */
  driverId?: string;
  driverName?: string;
  /** Copied from rider at assign/claim */
  vehiclePlate?: string;
  vehicleModel?: string;
  driverPhone?: string;
  /** Last known position of the vehicle (updated by rider app). */
  driverLatitude?: number;
  driverLongitude?: number;
  /** Passenger contact (from booking) — used for phone lookup without login */
  customerName?: string;
  customerPhone?: string;
  /** When set, pickup is intended at this time (ISO). May still be `pending` until close to pickup. */
  scheduledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
}

export interface Driver {
  id: string;
  name: string;
  rating: number;
  vehicle: string;
  licensePlate: string;
  phone?: string;
}

/** Pending rider/driver application (awaiting company approval). */
export interface RiderRegistration {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  licensePlate: string;
  createdAt: string;
}

export type RiderRegistrationRequest = {
  name: string;
  phone: string;
  vehicle: string;
  licensePlate: string;
};

/** SMS replacement in demo — request + verify codes. */
export type OtpPurpose = 'rider' | 'customer';

export type OtpSendResponse = {
  ok: boolean;
  expiresInSeconds: number;
  /** Only when API has SHOW_OTP_IN_RESPONSE=1 */
  devOtp?: string;
  demoHint?: string;
};

export interface BookingRequest {
  pickup: Location;
  dropoff: Location;
  rideType: RideType;
  scheduledAt?: string; // ISO date for future bookings
  customerName?: string;
  customerPhone?: string;
}

export interface FareEstimate {
  minFare: number;
  maxFare: number;
  currency: string;
  estimatedDuration: number;
  /** Present when estimate comes from Mapbox Directions */
  distanceMeters?: number;
  durationSeconds?: number;
  geometry?: {
    coordinates: [number, number][];
  };
}

export interface GeocodeFeature {
  id: string;
  /**
   * Full formatted line from Mapbox (`place_name`): road + number, building/POI name,
   * area, city, district, postcode — use {@link formatFullAddress} in UI for display.
   */
  placeName: string;
  /** Primary feature name (`text`): e.g. street line, POI title, road name */
  address?: string;
  center: { lng: number; lat: number };
  /** Administrative / hierarchy context from Mapbox `context` (when useful beside placeName) */
  contextLine?: string;
  /** Mapbox feature types, e.g. address, poi, locality, place */
  featureTypes?: string[];
}
