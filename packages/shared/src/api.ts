/**
 * Shared API client for Taxi web and mobile apps
 */

import type {
  BookingRequest,
  Driver,
  FareEstimate,
  GeocodeFeature,
  OtpPurpose,
  OtpSendResponse,
  Ride,
  RiderRegistration,
  RiderRegistrationRequest,
} from './types';
import { API_ENDPOINTS } from './constants';

let apiBaseUrl = '';

/**
 * Call once at app startup.
 * Web: '' uses same-origin `/api` — Next.js Route Handlers (`@taxi/server`).
 * Mobile: e.g. `http://192.168.1.5:4000` (your machine IP).
 */
export function setTaxiApiBaseUrl(url: string) {
  apiBaseUrl = url.replace(/\/$/, '');
}

export function getTaxiApiBaseUrl(): string {
  return apiBaseUrl;
}

async function fetchApi<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${apiBaseUrl}${path}`;
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) detail = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(`API Error: ${response.status} ${detail}`);
  }

  return response.json();
}

export const taxiApi = {
  async geocode(query: string, limit = 10): Promise<GeocodeFeature[]> {
    const q = encodeURIComponent(query.trim());
    const data = await fetchApi<{ features: GeocodeFeature[] }>(
      `${API_ENDPOINTS.geocode}?q=${q}&limit=${limit}`
    );
    return data.features;
  },

  /** Resolve address from coordinates (exact lng/lat kept for the pin). */
  async reverseGeocode(lng: number, lat: number): Promise<GeocodeFeature> {
    const data = await fetchApi<{ feature: GeocodeFeature }>(
      `${API_ENDPOINTS.reverseGeocode}?lng=${encodeURIComponent(String(lng))}&lat=${encodeURIComponent(String(lat))}`
    );
    return data.feature;
  },

  async createRide(booking: BookingRequest): Promise<Ride> {
    return fetchApi<Ride>(API_ENDPOINTS.rides, {
      method: 'POST',
      body: JSON.stringify(booking),
    });
  },

  async getFareEstimate(
    booking: Omit<BookingRequest, 'scheduledAt'>
  ): Promise<FareEstimate> {
    return fetchApi<FareEstimate>(API_ENDPOINTS.fareEstimate, {
      method: 'POST',
      body: JSON.stringify(booking),
    });
  },

  async getRide(rideId: string): Promise<Ride> {
    return fetchApi<Ride>(`${API_ENDPOINTS.rides}/${rideId}`);
  },

  async cancelRide(rideId: string): Promise<Ride> {
    return fetchApi<Ride>(`${API_ENDPOINTS.rides}/${rideId}/cancel`, {
      method: 'POST',
    });
  },

  /** All rides (company dashboard). */
  async listRides(): Promise<Ride[]> {
    return fetchApi<Ride[]>(API_ENDPOINTS.rides);
  },

  /** Rides waiting for a rider (status `confirmed`). */
  async listOpenRides(): Promise<Ride[]> {
    return fetchApi<Ride[]>(API_ENDPOINTS.ridesOpen);
  },

  async listRiders(): Promise<Driver[]> {
    return fetchApi<Driver[]>(API_ENDPOINTS.riders);
  },

  /** Apply to become a driver (pending until approved on the company dashboard). */
  async registerRiderApplication(body: RiderRegistrationRequest): Promise<RiderRegistration> {
    return fetchApi<RiderRegistration>(API_ENDPOINTS.ridersRegister, {
      method: 'POST',
      body: JSON.stringify({
        name: body.name.trim(),
        phone: body.phone.trim(),
        vehicle: body.vehicle.trim(),
        licensePlate: body.licensePlate.trim(),
      }),
    });
  },

  /** Company: applications waiting for approval. */
  async listPendingRiderRegistrations(): Promise<RiderRegistration[]> {
    return fetchApi<RiderRegistration[]>(API_ENDPOINTS.ridersRegistrationsPending);
  },

  /** Company: approve — adds driver to the pool so they can sign in with OTP. */
  async approveRiderRegistration(registrationId: string): Promise<Driver> {
    const data = await fetchApi<{ rider: Driver }>(
      `${API_ENDPOINTS.riders}/registrations/${encodeURIComponent(registrationId)}/approve`,
      { method: 'POST' }
    );
    return data.rider;
  },

  /** Company: reject a pending application. */
  async rejectRiderRegistration(registrationId: string): Promise<void> {
    await fetchApi<{ ok: boolean }>(
      `${API_ENDPOINTS.riders}/registrations/${encodeURIComponent(registrationId)}/reject`,
      { method: 'POST' }
    );
  },

  /** Rider accepts a booking from the queue. */
  async claimRide(rideId: string, riderId: string): Promise<Ride> {
    return fetchApi<Ride>(`${API_ENDPOINTS.rides}/${rideId}/claim`, {
      method: 'POST',
      body: JSON.stringify({ riderId }),
    });
  },

  /** Manager assigns a specific rider (same effect as claim for demo). */
  async assignRide(rideId: string, riderId: string): Promise<Ride> {
    return fetchApi<Ride>(`${API_ENDPOINTS.rides}/${rideId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ riderId }),
    });
  },

  /** Rider starts navigation / pickup (after assigned). */
  async startJourney(rideId: string, riderId: string): Promise<Ride> {
    return fetchApi<Ride>(`${API_ENDPOINTS.rides}/${rideId}/start`, {
      method: 'POST',
      body: JSON.stringify({ riderId }),
    });
  },

  /** Rider completes the trip. */
  async completeRide(rideId: string, riderId: string): Promise<Ride> {
    return fetchApi<Ride>(`${API_ENDPOINTS.rides}/${rideId}/complete`, {
      method: 'POST',
      body: JSON.stringify({ riderId }),
    });
  },

  /** Find rides for a phone number (digits matched; no login). */
  async lookupRidesByPhone(phone: string): Promise<Ride[]> {
    const p = encodeURIComponent(phone.trim());
    return fetchApi<Ride[]>(`${API_ENDPOINTS.ridesLookup}?phone=${p}`);
  },

  /** Open bookings near a point (rider sees jobs close to them). */
  async listNearbyRides(latitude: number, longitude: number, radiusKm = 15): Promise<Ride[]> {
    const lat = encodeURIComponent(String(latitude));
    const lng = encodeURIComponent(String(longitude));
    const r = encodeURIComponent(String(radiusKm));
    return fetchApi<Ride[]>(`${API_ENDPOINTS.ridesNearby}?lat=${lat}&lng=${lng}&radiusKm=${r}`);
  },

  /** Rider GPS ping — updates vehicle position on customer map. */
  async postRiderLocation(
    rideId: string,
    riderId: string,
    latitude: number,
    longitude: number
  ): Promise<Ride> {
    return fetchApi<Ride>(`${API_ENDPOINTS.rides}/${rideId}/rider-location`, {
      method: 'POST',
      body: JSON.stringify({ riderId, latitude, longitude }),
    });
  },

  /** Driver is driving to the pickup location. */
  async markEnRouteToPickup(rideId: string, riderId: string): Promise<Ride> {
    return fetchApi<Ride>(`${API_ENDPOINTS.rides}/${rideId}/en-route`, {
      method: 'POST',
      body: JSON.stringify({ riderId }),
    });
  },

  /** Request SMS OTP (demo: code is logged on API server; optional devOtp in response). */
  async sendOtp(phone: string, purpose: OtpPurpose): Promise<OtpSendResponse> {
    return fetchApi<OtpSendResponse>(API_ENDPOINTS.otpSend, {
      method: 'POST',
      body: JSON.stringify({ phone: phone.trim(), purpose }),
    });
  },

  /** Verify OTP. Rider → returns driver profile; customer → returns verified phone string. */
  async verifyOtp(
    phone: string,
    code: string,
    purpose: OtpPurpose
  ): Promise<{ rider: Driver } | { verifiedPhone: string }> {
    const data = await fetchApi<{
      ok: boolean;
      rider?: Driver;
      verifiedPhone?: string;
    }>(API_ENDPOINTS.otpVerify, {
      method: 'POST',
      body: JSON.stringify({ phone: phone.trim(), code: code.trim(), purpose }),
    });
    if (purpose === 'rider' && data.rider) {
      return { rider: data.rider };
    }
    if (purpose === 'customer' && data.verifiedPhone) {
      return { verifiedPhone: data.verifiedPhone };
    }
    throw new Error('Unexpected OTP response');
  },
};
