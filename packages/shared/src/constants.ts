/**
 * Shared constants for Taxi web and mobile apps
 */

export const RIDE_TYPES = {
  standard: {
    id: 'standard',
    name: 'Standard',
    description: 'Affordable everyday rides',
    icon: '🚗',
    capacity: 4,
  },
  premium: {
    id: 'premium',
    name: 'Premium',
    description: 'Comfortable luxury vehicles',
    icon: '✨',
    capacity: 4,
  },
  xl: {
    id: 'xl',
    name: 'XL',
    description: 'Extra space for groups',
    icon: '🚐',
    capacity: 6,
  },
  suv: {
    id: 'suv',
    name: 'SUV',
    description: 'Spacious SUVs',
    icon: '🚙',
    capacity: 6,
  },
} as const;

export const API_ENDPOINTS = {
  rides: '/api/rides',
  ridesOpen: '/api/rides/open',
  ridesLookup: '/api/rides/lookup',
  ridesNearby: '/api/rides/nearby',
  riders: '/api/riders',
  ridersRegister: '/api/riders/register',
  ridersRegistrationsPending: '/api/riders/registrations/pending',
  fareEstimate: '/api/fare-estimate',
  geocode: '/api/geocode',
  reverseGeocode: '/api/reverse',
  user: '/api/user',
  drivers: '/api/drivers',
  otpSend: '/api/otp/send',
  otpVerify: '/api/otp/verify',
} as const;

export const DEFAULT_CURRENCY = 'USD';
