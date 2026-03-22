export type LocationBody = {
  latitude: number;
  longitude: number;
  address?: string;
  placeName?: string;
  contextLine?: string;
};

export type RideType = 'standard' | 'premium' | 'xl' | 'suv';

export type RideStatus =
  | 'pending'
  | 'confirmed'
  | 'driver_assigned'
  | 'en_route_pickup'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type RideRecord = {
  id: string;
  pickup: LocationBody;
  dropoff: LocationBody;
  rideType: RideType;
  status: RideStatus;
  estimatedFare?: number;
  estimatedDuration?: number;
  finalFare?: number;
  currency?: string;
  customerName?: string;
  customerPhone?: string;
  driverId?: string;
  driverName?: string;
  vehiclePlate?: string;
  vehicleModel?: string;
  driverPhone?: string;
  driverLatitude?: number;
  driverLongitude?: number;
  scheduledAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type RiderRecord = {
  id: string;
  name: string;
  rating: number;
  vehicle: string;
  licensePlate: string;
  phone?: string;
};

export type RiderRegistrationRecord = {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  licensePlate: string;
  createdAt: string;
};
