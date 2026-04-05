'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  RIDE_TYPES,
  taxiApi,
  type Ride,
  type RideStatus,
} from '@taxi/shared';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import InvoiceDialog from '../components/InvoiceDialog';
import OtpPhoneVerify from '../components/OtpPhoneVerify';

const TrackingMap = dynamic(() => import('../components/TrackingMap'), {
  ssr: false,
  loading: () => (
    <Box
      sx={{
        height: '100%',
        minHeight: 260,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'action.hover',
      }}
    >
      <CircularProgress />
    </Box>
  ),
});

const PHONE_STORAGE_KEY = 'taxi-track-phone';
const CUSTOMER_OTP_SESSION_KEY = 'taxi-customer-otp-session';

function loadCustomerOtpSession(): string | null {
  try {
    const raw = sessionStorage.getItem(CUSTOMER_OTP_SESSION_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as { verifiedPhone?: string };
    return typeof j?.verifiedPhone === 'string' ? j.verifiedPhone : null;
  } catch {
    return null;
  }
}

function statusLabel(status: RideStatus): string {
  switch (status) {
    case 'pending':
      return 'Scheduled (not in driver queue yet)';
    case 'confirmed':
      return 'Looking for a driver';
    case 'driver_assigned':
      return 'Driver assigned';
    case 'en_route_pickup':
      return 'Driver on the way to pickup';
    case 'in_progress':
      return 'Ride in progress';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}

function statusChipColor(
  status: RideStatus
): 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info' {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'confirmed':
      return 'info';
    case 'driver_assigned':
    case 'en_route_pickup':
      return 'warning';
    case 'in_progress':
      return 'primary';
    case 'completed':
      return 'success';
    case 'cancelled':
      return 'default';
    default:
      return 'secondary';
  }
}

export default function TrackRidePage() {
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';
  const mapboxTokenInvalidForWeb =
    Boolean(mapboxToken) && (mapboxToken.startsWith('sk.') || mapboxToken.startsWith('tk.'));
  const showMap = Boolean(mapboxToken) && !mapboxTokenInvalidForWeb;

  const [phone, setPhone] = useState(() => {
    const otp = loadCustomerOtpSession();
    if (otp) return otp;
    try {
      return localStorage.getItem(PHONE_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [trackOtpOk, setTrackOtpOk] = useState(() => loadCustomerOtpSession() != null);
  const [rides, setRides] = useState<Ride[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [liveRide, setLiveRide] = useState<Ride | null>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);

  const selectedRide = useMemo(
    () => liveRide ?? rides.find((r) => r.id === selectedId) ?? null,
    [liveRide, rides, selectedId]
  );

  const clearTrackOtp = () => {
    sessionStorage.removeItem(CUSTOMER_OTP_SESSION_KEY);
    setTrackOtpOk(false);
    setRides([]);
    setSelectedId(null);
    setLiveRide(null);
    setHasSearched(false);
  };

  const lookup = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!trackOtpOk) {
      setError('Verify your phone with the code first.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      setHasSearched(true);
      try {
        localStorage.setItem(PHONE_STORAGE_KEY, phone.trim());
      } catch {
        /* ignore */
      }
      const list = await taxiApi.lookupRidesByPhone(phone);
      setRides(list);
      if (list.length === 0) {
        setSelectedId(null);
        setLiveRide(null);
      } else {
        const first = list[0]!;
        setSelectedId(first.id);
        setLiveRide(first);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const r = await taxiApi.getRide(selectedId);
        if (!cancelled) setLiveRide(r);
      } catch {
        /* keep last */
      }
    };
    void tick();
    const id = window.setInterval(tick, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [selectedId]);

  useEffect(() => {
    const ride = selectedRide;
    if (!ride) {
      setRouteCoords(null);
      return;
    }
    let cancelled = false;
    taxiApi
      .getFareEstimate({
        pickup: ride.pickup,
        dropoff: ride.dropoff,
        rideType: ride.rideType,
      })
      .then((f) => {
        const c = f.geometry?.coordinates;
        if (!cancelled && c?.length) setRouteCoords(c);
        else if (!cancelled) setRouteCoords(null);
      })
      .catch(() => {
        if (!cancelled) setRouteCoords(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRide?.id]);

  useEffect(() => {
    setInvoiceOpen(false);
  }, [selectedId]);

  const driverPos = useMemo(() => {
    const r = selectedRide;
    if (!r) return null;
    if (
      r.driverLatitude != null &&
      r.driverLongitude != null &&
      Number.isFinite(r.driverLatitude) &&
      Number.isFinite(r.driverLongitude)
    ) {
      return { latitude: r.driverLatitude, longitude: r.driverLongitude };
    }
    return null;
  }, [selectedRide]);

  const rideIcon = selectedRide ? RIDE_TYPES[selectedRide.rideType]?.icon ?? '🚗' : '🚗';

  const onSelectRide = useCallback((id: string) => {
    setSelectedId(id);
    const fromList = rides.find((x) => x.id === id);
    if (fromList) setLiveRide(fromList);
  }, [rides]);

  if (!trackOtpOk) {
    return (
      <Stack spacing={{ xs: 2, sm: 3 }}>
        <Box>
          <Typography
            variant="h4"
            component="h1"
            sx={{
              fontWeight: 800,
              letterSpacing: -0.5,
              fontSize: { xs: '1.5rem', sm: '2rem' },
            }}
          >
            Track your ride
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: { xs: '0.9rem', sm: '1rem' } }}>
            Enter the <strong>same phone number</strong> you used when booking. We’ll send a one-time code (demo: check
            the API server log). Then you can look up your trips.
          </Typography>
        </Box>
        <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
          <CardContent>
            <OtpPhoneVerify
              purpose="customer"
              phone={phone}
              onPhoneChange={setPhone}
              onVerified={(res) => {
                if ('verifiedPhone' in res) {
                  sessionStorage.setItem(
                    CUSTOMER_OTP_SESSION_KEY,
                    JSON.stringify({ verifiedPhone: res.verifiedPhone })
                  );
                  setPhone(res.verifiedPhone);
                  setTrackOtpOk(true);
                }
              }}
            />
          </CardContent>
        </Card>
      </Stack>
    );
  }

  return (
    <Stack spacing={{ xs: 2, sm: 3 }}>
      <Box>
        <Typography
          variant="h4"
          component="h1"
          sx={{
            fontWeight: 800,
            letterSpacing: -0.5,
            fontSize: { xs: '1.5rem', sm: '2rem' },
          }}
        >
          Track your ride
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: { xs: '0.9rem', sm: '1rem' } }}>
          Enter the <strong>same phone number</strong> you used when booking — no account needed.
          You’ll see live status, driver and vehicle details, and the car on the map when the driver
          shares location.
        </Typography>
      </Box>

      <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
        <CardContent>
          <Stack spacing={2}>
            <Stack component="form" onSubmit={lookup} direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'flex-start' }}>
              <TextField
                label="Phone number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 0771234567"
                fullWidth
                sx={{ maxWidth: { xs: '100%', sm: 420 } }}
                autoComplete="tel"
              />
              <Button
                type="submit"
                variant="contained"
                disabled={loading}
                fullWidth
                sx={{ mt: { xs: 0, sm: 0.5 }, maxWidth: { sm: 220 }, minHeight: 48 }}
              >
                {loading ? 'Searching…' : 'Find my rides'}
              </Button>
            </Stack>
            <Button type="button" variant="text" color="secondary" size="small" onClick={clearTrackOtp}>
              Use a different number (sign out OTP)
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {error && <Alert severity="error">{error}</Alert>}

      {rides.length > 0 && (
        <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
          <CardContent>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
              Your bookings ({rides.length})
            </Typography>
            <List dense disablePadding>
              {rides.map((r) => (
                <ListItemButton
                  key={r.id}
                  selected={r.id === selectedId}
                  onClick={() => onSelectRide(r.id)}
                  sx={{ alignItems: 'flex-start', py: 1.5, gap: 1 }}
                >
                  <ListItemText
                    primary={r.pickup.placeName ?? 'Pickup'}
                    secondary={[
                      statusLabel(r.status),
                      r.scheduledAt ? `Pickup ${new Date(r.scheduledAt).toLocaleString()}` : null,
                      `Booked ${new Date(r.createdAt).toLocaleString()}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                  <Chip size="small" label={statusLabel(r.status)} color={statusChipColor(r.status)} />
                </ListItemButton>
              ))}
            </List>
          </CardContent>
        </Card>
      )}

      {hasSearched && rides.length === 0 && !loading && !error && (
        <Typography color="text.secondary">
          No rides found for that number. Use the exact phone you entered at booking (spaces and dashes are OK).
        </Typography>
      )}

      {selectedRide && (
        <Stack spacing={2}>
          <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
            <CardContent>
              <Stack spacing={1.5}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    Trip status
                  </Typography>
                  <Chip label={statusLabel(selectedRide.status)} color={statusChipColor(selectedRide.status)} />
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {selectedRide.pickup.placeName ?? 'Pickup'} → {selectedRide.dropoff.placeName ?? 'Dropoff'}
                </Typography>
                {selectedRide.scheduledAt ? (
                  <Typography variant="body2" color="text.secondary">
                    Pickup scheduled:{' '}
                    <strong>{new Date(selectedRide.scheduledAt).toLocaleString()}</strong>
                  </Typography>
                ) : null}
                {selectedRide.status === 'pending' ? (
                  <Alert severity="info" sx={{ py: 0.5 }}>
                    Drivers can accept this ride when your pickup window opens (about 10 minutes before the time
                    above).
                  </Alert>
                ) : null}
                <Divider />
                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                  <Typography variant="subtitle2" color="text.secondary">
                    Price &amp; billing
                  </Typography>
                  <Button type="button" size="small" variant="outlined" onClick={() => setInvoiceOpen(true)}>
                    View invoice
                  </Button>
                </Stack>
                {selectedRide.status === 'completed' && selectedRide.finalFare != null ? (
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {selectedRide.currency ?? 'USD'} {selectedRide.finalFare.toFixed(2)}{' '}
                    <Typography component="span" variant="body2" color="text.secondary">
                      (final)
                    </Typography>
                  </Typography>
                ) : (
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {selectedRide.currency ?? 'USD'} {selectedRide.estimatedFare?.toFixed(2) ?? '—'}{' '}
                    <Typography component="span" variant="body2" color="text.secondary">
                      (estimate)
                    </Typography>
                  </Typography>
                )}
                {(selectedRide.driverName || selectedRide.vehiclePlate) && (
                  <>
                    <Divider />
                    <Typography variant="subtitle2" color="text.secondary">
                      Your driver
                    </Typography>
                    <Typography variant="body1" sx={{ fontWeight: 600 }}>
                      {selectedRide.driverName ?? '—'}
                    </Typography>
                    {selectedRide.vehiclePlate && (
                      <Typography variant="body2">
                        Plate: <strong>{selectedRide.vehiclePlate}</strong>
                        {selectedRide.vehicleModel ? ` · ${selectedRide.vehicleModel}` : ''}
                      </Typography>
                    )}
                    {selectedRide.driverPhone && (
                      <Typography variant="body2" color="text.secondary">
                        {selectedRide.driverPhone}
                      </Typography>
                    )}
                  </>
                )}
              </Stack>
            </CardContent>
          </Card>

          {showMap && selectedRide.pickup && selectedRide.dropoff ? (
            <Box sx={{ height: { xs: 'min(48vh, 340px)', sm: 420 }, width: '100%', minHeight: 260 }}>
              <TrackingMap
                mapboxToken={mapboxToken}
                pickup={selectedRide.pickup}
                dropoff={selectedRide.dropoff}
                driverPosition={driverPos}
                routeCoordinates={routeCoords}
                rideIcon={rideIcon}
              />
            </Box>
          ) : (
            <Alert severity="info">
              Add <code>NEXT_PUBLIC_MAPBOX_TOKEN</code> in <code>packages/web/.env.local</code> to see the live
              map. Status and driver details above still update every few seconds.
            </Alert>
          )}

          {!driverPos &&
            ['driver_assigned', 'en_route_pickup', 'in_progress'].includes(selectedRide.status) && (
              <Typography variant="caption" color="text.secondary">
                Vehicle position appears when your driver shares GPS from the Rider app.
              </Typography>
            )}

          <Button component={Link} href="/book" variant="outlined" fullWidth sx={{ maxWidth: { sm: 360 }, minHeight: 48 }}>
            Book another ride
          </Button>

          <InvoiceDialog
            ride={selectedRide}
            open={invoiceOpen}
            onClose={() => setInvoiceOpen(false)}
            audience="customer"
          />
        </Stack>
      )}
    </Stack>
  );
}
