'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { taxiApi, type Driver, type Ride, type RideStatus } from '@taxi/shared';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import RefreshIcon from '@mui/icons-material/Refresh';
import InvoiceDialog from '../components/InvoiceDialog';
import MobileTableContainer from '../components/MobileTableContainer';
import OtpPhoneVerify from '../components/OtpPhoneVerify';
import {
  explainGeolocationError,
  getCurrentPositionWithFallback,
} from '../utils/geolocation';

const RIDER_STORAGE_KEY = 'taxi-demo-rider-id';
const RIDER_OTP_SESSION_KEY = 'taxi-rider-otp-session';

function loadRiderOtpSession(): { riderId: string } | null {
  try {
    const raw = sessionStorage.getItem(RIDER_OTP_SESSION_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as { riderId?: string };
    return j?.riderId ? { riderId: j.riderId } : null;
  } catch {
    return null;
  }
}

function statusColor(
  status: RideStatus
): 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info' {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'confirmed':
      return 'info';
    case 'driver_assigned':
      return 'warning';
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

export default function RiderPage() {
  const [riderOtpOk, setRiderOtpOk] = useState(() => loadRiderOtpSession() != null);
  const [authTab, setAuthTab] = useState<'signin' | 'register'>('signin');
  const [otpPhone, setOtpPhone] = useState('');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regVehicle, setRegVehicle] = useState('');
  const [regPlate, setRegPlate] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState(false);
  const [riders, setRiders] = useState<Driver[]>([]);
  const [riderId, setRiderId] = useState(() => {
    const s = loadRiderOtpSession();
    if (s?.riderId) return s.riderId;
    return localStorage.getItem(RIDER_STORAGE_KEY) ?? '';
  });
  const [openRides, setOpenRides] = useState<Ride[]>([]);
  const [nearbyRides, setNearbyRides] = useState<Ride[]>([]);
  const [allRides, setAllRides] = useState<Ride[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [riderPos, setRiderPos] = useState<{ lat: number; lng: number } | null>(null);
  const posRef = useRef<{ lat: number; lng: number } | null>(null);
  const [invoiceRide, setInvoiceRide] = useState<Ride | null>(null);

  const loadNearby = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoError('Location is not available in this browser.');
      return;
    }
    setGeoError(null);
    setNearbyLoading(true);
    void (async () => {
      try {
        const pos = await getCurrentPositionWithFallback();
        const { latitude, longitude } = pos.coords;
        posRef.current = { lat: latitude, lng: longitude };
        setRiderPos({ lat: latitude, lng: longitude });
        const near = await taxiApi.listNearbyRides(latitude, longitude, 15);
        setNearbyRides(near);
      } catch (e) {
        const msg =
          e && typeof e === 'object' && 'code' in e
            ? explainGeolocationError(e as GeolocationPositionError, window.isSecureContext)
            : e instanceof Error
              ? e.message
              : 'Could not read your location';
        setGeoError(msg);
      } finally {
        setNearbyLoading(false);
      }
    })();
  }, []);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const [pool, open, all] = await Promise.all([
        taxiApi.listRiders(),
        taxiApi.listOpenRides(),
        taxiApi.listRides(),
      ]);
      setRiders(pool);
      setOpenRides(open);
      setAllRides(all);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (riderOtpOk) void load();
  }, [load, riderOtpOk]);

  useEffect(() => {
    if (riderOtpOk) loadNearby();
  }, [loadNearby, riderOtpOk]);

  useEffect(() => {
    if (riderId) localStorage.setItem(RIDER_STORAGE_KEY, riderId);
  }, [riderId]);

  const myRides = useMemo(
    () =>
      allRides.filter(
        (r) => r.driverId === riderId && r.status !== 'completed' && r.status !== 'cancelled'
      ),
    [allRides, riderId]
  );

  const myCompletedRides = useMemo(
    () =>
      allRides
        .filter((r) => r.driverId === riderId && r.status === 'completed')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [allRides, riderId]
  );

  const act = async (fn: () => Promise<Ride>, label: string) => {
    setError(null);
    try {
      await fn();
      await load();
      loadNearby();
    } catch (e) {
      setError(e instanceof Error ? e.message : label);
    }
  };

  const activeRideIdsKey = useMemo(() => {
    return myRides
      .filter((r) =>
        ['driver_assigned', 'en_route_pickup', 'in_progress'].includes(r.status)
      )
      .map((r) => r.id)
      .sort()
      .join(',');
  }, [myRides]);

  /** Share GPS with the API so customers see the vehicle on the map. */
  useEffect(() => {
    if (!riderOtpOk || !riderId || !activeRideIdsKey) return;
    const ids = activeRideIdsKey.split(',').filter(Boolean);
    const tick = () => {
      const send = (lat: number, lng: number) => {
        posRef.current = { lat, lng };
        for (const id of ids) {
          void taxiApi.postRiderLocation(id, riderId, lat, lng).catch(() => {});
        }
      };
      void (async () => {
        try {
          const pos = await getCurrentPositionWithFallback();
          send(pos.coords.latitude, pos.coords.longitude);
        } catch {
          if (posRef.current) send(posRef.current.lat, posRef.current.lng);
        }
      })();
    };
    tick();
    const interval = window.setInterval(tick, 8000);
    return () => window.clearInterval(interval);
  }, [riderOtpOk, riderId, activeRideIdsKey]);

  const signOutRider = () => {
    sessionStorage.removeItem(RIDER_OTP_SESSION_KEY);
    setRiderOtpOk(false);
    setOtpPhone('');
    setRiderId('');
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(false);
    setRegSubmitting(true);
    try {
      await taxiApi.registerRiderApplication({
        name: regName,
        phone: regPhone,
        vehicle: regVehicle,
        licensePlate: regPlate,
      });
      setRegSuccess(true);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setRegSubmitting(false);
    }
  };

  if (!riderOtpOk) {
    return (
      <Stack spacing={3}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, letterSpacing: -0.5 }}>
            Rider / driver
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            <strong>New?</strong> Register with your details — the company will confirm you on the dashboard.{' '}
            <strong>Already approved?</strong> Sign in with your phone and one-time code (demo: check the API terminal).
          </Typography>
        </Box>
        <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
          <Tabs
            value={authTab}
            onChange={(_, v) => {
              setAuthTab(v);
              setRegError(null);
            }}
            sx={{ px: 2, borderBottom: 1, borderColor: 'divider' }}
          >
            <Tab value="signin" label="Sign in" />
            <Tab value="register" label="Register as driver" />
          </Tabs>
          <CardContent>
            {authTab === 'signin' && (
              <OtpPhoneVerify
                purpose="rider"
                phone={otpPhone}
                onPhoneChange={setOtpPhone}
                onVerified={(res) => {
                  if ('rider' in res) {
                    sessionStorage.setItem(
                      RIDER_OTP_SESSION_KEY,
                      JSON.stringify({ riderId: res.rider.id, phone: res.rider.phone })
                    );
                    localStorage.setItem(RIDER_STORAGE_KEY, res.rider.id);
                    setRiderId(res.rider.id);
                    setRiderOtpOk(true);
                  }
                }}
                description={
                  <>
                    Use the phone number on your <strong>approved</strong> driver profile (including demo drivers:{' '}
                    <strong>+94 77 111 2222</strong>, etc.). If you just registered, wait for company approval on the
                    dashboard first.
                  </>
                }
              />
            )}
            {authTab === 'register' && (
              <Stack component="form" onSubmit={handleRegisterSubmit} spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  Submit your details. Someone at the company will <strong>approve</strong> you on the dashboard; then
                  you can sign in here with OTP using the same phone number.
                </Typography>
                <TextField
                  label="Full name"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  required
                  fullWidth
                  autoComplete="name"
                />
                <TextField
                  label="Mobile phone"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  required
                  fullWidth
                  autoComplete="tel"
                  placeholder="+94 …"
                />
                <TextField
                  label="Vehicle model"
                  value={regVehicle}
                  onChange={(e) => setRegVehicle(e.target.value)}
                  required
                  fullWidth
                  placeholder="e.g. Toyota Prius"
                />
                <TextField
                  label="License plate"
                  value={regPlate}
                  onChange={(e) => setRegPlate(e.target.value)}
                  required
                  fullWidth
                  placeholder="e.g. CAB-1234"
                />
                {regError && <Alert severity="error">{regError}</Alert>}
                {regSuccess && (
                  <Alert severity="success">
                    Application received. When the company approves you on the <strong>dashboard</strong>, come back
                    to <strong>Sign in</strong> with this phone number and the verification code.
                  </Alert>
                )}
                <Button type="submit" variant="contained" disabled={regSubmitting} size="large">
                  {regSubmitting ? 'Submitting…' : 'Submit application'}
                </Button>
              </Stack>
            )}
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
          Rider / driver
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: { xs: '0.9rem', sm: '1rem' } }}>
          Pick who you are, claim jobs from the queue or <strong>near you</strong>, tap <strong>En route</strong> when
          heading to pickup, <strong>Start pickup</strong> when the passenger is in the car, then{' '}
          <strong>Complete</strong> at dropoff. After completion, open <strong>invoices &amp; billing</strong> below
          for a driver copy. Your location is shared so passengers can see the car on the map.
        </Typography>
      </Box>

      <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} flexWrap="wrap" useFlexGap>
            <FormControl sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 280 } }}>
              <InputLabel id="rider-select">You are</InputLabel>
              <Select
                labelId="rider-select"
                label="You are"
                value={riderId}
                onChange={(e) => setRiderId(String(e.target.value))}
              >
                {riders.map((r) => (
                  <MenuItem key={r.id} value={r.id}>
                    {r.name} · {r.licensePlate}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Button
              startIcon={<RefreshIcon />}
              variant="outlined"
              onClick={() => {
                void load();
                loadNearby();
              }}
              disabled={loading}
            >
              Refresh
            </Button>
            <Button variant="text" color="secondary" onClick={signOutRider}>
              Sign out (phone OTP)
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {error && <Alert severity="error">{error}</Alert>}

      {!window.isSecureContext && (
        <Alert severity="info">
          <strong>Location tip:</strong> GPS works reliably on <strong>https://</strong> or{' '}
          <strong>http://localhost</strong>. If you opened this page via an IP address (e.g.{' '}
          <code>http://192.168…</code>), the browser may block or fail location — use HTTPS or a localhost tunnel.
        </Alert>
      )}

      <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              Near you (pickup within ~15 km)
            </Typography>
            <Button size="small" variant="outlined" onClick={() => loadNearby()} disabled={nearbyLoading}>
              {nearbyLoading ? 'Locating…' : 'Update location'}
            </Button>
          </Stack>
          {geoError && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {geoError}
            </Alert>
          )}
          {riderPos && (
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
              GPS ok — open bookings are sorted by distance to you.
            </Typography>
          )}
          {nearbyRides.length === 0 && !nearbyLoading && !geoError ? (
            <Typography color="text.secondary">No unclaimed pickups near you right now.</Typography>
          ) : nearbyRides.length > 0 ? (
            <MobileTableContainer>
            <Table size="small" sx={{ minWidth: 560 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Pickup → Dropoff</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Fare</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {nearbyRides.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Typography variant="body2">{r.pickup.placeName ?? '—'}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        → {r.dropoff.placeName ?? '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {r.customerName ?? '—'}
                      {r.customerPhone ? (
                        <Typography variant="caption" display="block" color="text.secondary">
                          {r.customerPhone}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell>${r.estimatedFare?.toFixed(2) ?? '—'}</TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant="contained"
                        disabled={!riderId}
                        onClick={() => act(() => taxiApi.claimRide(r.id, riderId), 'Claim failed')}
                      >
                        Claim
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </MobileTableContainer>
          ) : null}
        </CardContent>
      </Card>

      <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
            Open jobs (no driver yet)
          </Typography>
          {openRides.length === 0 ? (
            <Typography color="text.secondary">No open bookings right now.</Typography>
          ) : (
            <MobileTableContainer>
            <Table size="small" sx={{ minWidth: 560 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Pickup → Dropoff</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Fare</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {openRides.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Typography variant="body2">{r.pickup.placeName ?? '—'}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        → {r.dropoff.placeName ?? '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {r.customerName ?? '—'}
                      {r.customerPhone ? (
                        <Typography variant="caption" display="block" color="text.secondary">
                          {r.customerPhone}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell>${r.estimatedFare?.toFixed(2) ?? '—'}</TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant="contained"
                        disabled={!riderId}
                        onClick={() => act(() => taxiApi.claimRide(r.id, riderId), 'Claim failed')}
                      >
                        Claim
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </MobileTableContainer>
          )}
        </CardContent>
      </Card>

      <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
            My active rides
          </Typography>
          {myRides.length === 0 ? (
            <Typography color="text.secondary">Claim a job above to see it here.</Typography>
          ) : (
            <MobileTableContainer>
            <Table size="small" sx={{ minWidth: 520 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Route</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Est. fare</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {myRides.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Typography variant="body2">{r.pickup.placeName ?? '—'}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        → {r.dropoff.placeName ?? '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={r.status.replace(/_/g, ' ')}
                        color={statusColor(r.status)}
                      />
                    </TableCell>
                    <TableCell align="right">
                      {r.estimatedFare != null ? `$${r.estimatedFare.toFixed(2)}` : '—'}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                        {r.status === 'driver_assigned' && (
                          <>
                            <Button
                              size="small"
                              variant="outlined"
                              color="warning"
                              onClick={() =>
                                act(() => taxiApi.markEnRouteToPickup(r.id, riderId), 'En route failed')
                              }
                            >
                              En route
                            </Button>
                            <Button
                              size="small"
                              variant="contained"
                              color="success"
                              onClick={() =>
                                act(() => taxiApi.startJourney(r.id, riderId), 'Start failed')
                              }
                            >
                              Start pickup
                            </Button>
                          </>
                        )}
                        {r.status === 'en_route_pickup' && (
                          <Button
                            size="small"
                            variant="contained"
                            color="success"
                            onClick={() =>
                              act(() => taxiApi.startJourney(r.id, riderId), 'Start failed')
                            }
                          >
                            Start pickup
                          </Button>
                        )}
                        {r.status === 'in_progress' && (
                          <Button
                            size="small"
                            variant="contained"
                            color="primary"
                            onClick={() =>
                              act(() => taxiApi.completeRide(r.id, riderId), 'Complete failed')
                            }
                          >
                            Complete ride
                          </Button>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </MobileTableContainer>
          )}
        </CardContent>
      </Card>

      <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
        <CardContent>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
            <ReceiptLongIcon color="primary" />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              Completed trips &amp; invoices
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Driver copy of the trip receipt — final fare after you tap <strong>Complete ride</strong>.
          </Typography>
          {myCompletedRides.length === 0 ? (
            <Typography color="text.secondary">No completed trips yet.</Typography>
          ) : (
            <MobileTableContainer>
            <Table size="small" sx={{ minWidth: 420 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Route</TableCell>
                  <TableCell align="right">Final fare</TableCell>
                  <TableCell align="right">Invoice</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {myCompletedRides.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Typography variant="body2">{r.pickup.placeName ?? '—'}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        → {r.dropoff.placeName ?? '—'}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      {r.finalFare != null
                        ? `${r.currency ?? 'USD'} ${r.finalFare.toFixed(2)}`
                        : '—'}
                    </TableCell>
                    <TableCell align="right">
                      <Button size="small" variant="outlined" onClick={() => setInvoiceRide(r)}>
                        View invoice
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </MobileTableContainer>
          )}
        </CardContent>
      </Card>

      <InvoiceDialog
        ride={invoiceRide}
        open={invoiceRide != null}
        onClose={() => setInvoiceRide(null)}
        audience="rider"
      />
    </Stack>
  );
}
