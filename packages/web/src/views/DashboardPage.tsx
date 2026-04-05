'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { taxiApi, type Driver, type Ride, type RideStatus, type RiderRegistration } from '@taxi/shared';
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
  Typography,
} from '@mui/material';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import RefreshIcon from '@mui/icons-material/Refresh';
import PersonAddAlt1Icon from '@mui/icons-material/PersonAddAlt1';
import InvoiceDialog from '../components/InvoiceDialog';
import MobileTableContainer from '../components/MobileTableContainer';

function statusColor(status: RideStatus): 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info' {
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

type TabKey = 'rides' | 'customers' | 'billing' | 'rider_apps';

export default function DashboardPage() {
  const [tab, setTab] = useState<TabKey>('rides');
  const [rides, setRides] = useState<Ride[]>([]);
  const [riders, setRiders] = useState<Driver[]>([]);
  const [pendingRegistrations, setPendingRegistrations] = useState<RiderRegistration[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [regActionId, setRegActionId] = useState<string | null>(null);
  /** rideId -> selected rider for assign dropdown */
  const [assignPick, setAssignPick] = useState<Record<string, string>>({});
  const [invoiceRide, setInvoiceRide] = useState<Ride | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const [r, pool, pending] = await Promise.all([
        taxiApi.listRides(),
        taxiApi.listRiders(),
        taxiApi.listPendingRiderRegistrations(),
      ]);
      setRides(r);
      setRiders(pool);
      setPendingRegistrations(pending);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const approveRegistration = async (id: string) => {
    setError(null);
    setRegActionId(id);
    try {
      await taxiApi.approveRiderRegistration(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Approve failed');
    } finally {
      setRegActionId(null);
    }
  };

  const rejectRegistration = async (id: string) => {
    setError(null);
    setRegActionId(id);
    try {
      await taxiApi.rejectRiderRegistration(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Reject failed');
    } finally {
      setRegActionId(null);
    }
  };

  const customers = useMemo(() => {
    const map = new Map<
      string,
      { name?: string; phone?: string; rides: number; lastRideId: string; lastAt: string }
    >();
    for (const ride of rides) {
      const key = ride.customerPhone ?? ride.customerName ?? `anon-${ride.id}`;
      const prev = map.get(key);
      const lastAt = ride.createdAt;
      if (!prev) {
        map.set(key, {
          name: ride.customerName,
          phone: ride.customerPhone,
          rides: 1,
          lastRideId: ride.id,
          lastAt,
        });
      } else {
        prev.rides += 1;
        if (lastAt > prev.lastAt) {
          prev.lastRideId = ride.id;
          prev.lastAt = lastAt;
        }
        if (ride.customerName) prev.name = ride.customerName;
        if (ride.customerPhone) prev.phone = ride.customerPhone;
      }
    }
    return [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }, [rides]);

  const assign = async (rideId: string) => {
    const riderId = assignPick[rideId];
    if (!riderId) return;
    setError(null);
    try {
      await taxiApi.assignRide(rideId, riderId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Assign failed');
    }
  };

  return (
    <Stack spacing={{ xs: 2, sm: 3 }}>
      <Box>
        <Typography
          variant="h4"
          component="h1"
          sx={{ fontWeight: 800, letterSpacing: -0.5, fontSize: { xs: '1.5rem', sm: '2rem' } }}
        >
          Company dashboard
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: { xs: '0.9rem', sm: '1rem' } }}>
          Monitor all bookings, riders, customers, <strong>new driver applications</strong>, and{' '}
          <strong>invoices / billing</strong>. Assign a rider to a waiting trip or let riders claim from the Rider page.
        </Typography>
      </Box>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ xs: 'stretch', sm: 'center' }}>
        <Button
          startIcon={<RefreshIcon />}
          variant="outlined"
          onClick={() => load()}
          disabled={loading}
          fullWidth
          sx={{ maxWidth: { sm: 200 } }}
        >
          Refresh
        </Button>
        <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>
          Demo data is in-memory (resets when API restarts).
        </Typography>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        sx={{
          borderBottom: 1,
          borderColor: 'divider',
          '& .MuiTab-root': { minWidth: { xs: 'auto', sm: 120 } },
        }}
      >
        <Tab value="rides" label="All rides" />
        <Tab value="customers" label="Customers" />
        <Tab value="rider_apps" label="Driver apps" icon={<PersonAddAlt1Icon />} iconPosition="start" />
        <Tab value="billing" label="Invoices" icon={<ReceiptLongIcon />} iconPosition="start" />
      </Tabs>

      {tab === 'rides' && (
        <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
          <CardContent sx={{ px: { xs: 1, sm: 2 } }}>
            <MobileTableContainer>
            <Table size="small" sx={{ minWidth: 1040 }}>
              <TableHead>
                <TableRow>
                  <TableCell>ID</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Pickup time</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Pickup</TableCell>
                  <TableCell>Dropoff</TableCell>
                  <TableCell align="right">Fare</TableCell>
                  <TableCell>Rider</TableCell>
                  <TableCell align="right">Assign</TableCell>
                  <TableCell align="right">Invoice</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rides.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: 12 }}>{r.id.slice(0, 10)}…</TableCell>
                    <TableCell>
                      <Chip size="small" label={r.status.replace(/_/g, ' ')} color={statusColor(r.status)} />
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                      {r.scheduledAt
                        ? new Date(r.scheduledAt).toLocaleString(undefined, {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '—'}
                    </TableCell>
                    <TableCell>
                      {r.customerName ?? '—'}
                      {r.customerPhone ? (
                        <Typography variant="caption" display="block" color="text.secondary">
                          {r.customerPhone}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 180 }}>{r.pickup.placeName ?? '—'}</TableCell>
                    <TableCell sx={{ maxWidth: 180 }}>{r.dropoff.placeName ?? '—'}</TableCell>
                    <TableCell align="right">
                      {r.status === 'completed' && r.finalFare != null
                        ? `${r.currency ?? 'USD'} ${r.finalFare.toFixed(2)}`
                        : r.estimatedFare != null
                          ? `~${r.currency ?? 'USD'} ${r.estimatedFare.toFixed(2)}`
                          : '—'}
                    </TableCell>
                    <TableCell>{r.driverName ?? '—'}</TableCell>
                    <TableCell align="right">
                      {r.status === 'confirmed' ? (
                        <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center">
                          <FormControl size="small" sx={{ minWidth: 140 }}>
                            <InputLabel id={`as-${r.id}`}>Rider</InputLabel>
                            <Select
                              labelId={`as-${r.id}`}
                              label="Rider"
                              value={assignPick[r.id] ?? ''}
                              onChange={(e) =>
                                setAssignPick((m) => ({ ...m, [r.id]: String(e.target.value) }))
                              }
                            >
                              {riders.map((d) => (
                                <MenuItem key={d.id} value={d.id}>
                                  {d.name}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                          <Button
                            size="small"
                            variant="contained"
                            disabled={!assignPick[r.id]}
                            onClick={() => assign(r.id)}
                          >
                            Assign
                          </Button>
                        </Stack>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell align="right">
                      <Button size="small" variant="outlined" onClick={() => setInvoiceRide(r)}>
                        View
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </MobileTableContainer>
            {rides.length === 0 && (
              <Typography color="text.secondary" sx={{ py: 2 }}>
                No rides yet — book from the Book page.
              </Typography>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'customers' && (
        <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
          <CardContent sx={{ px: { xs: 1, sm: 2 } }}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Derived from ride bookings (name / phone when provided).
            </Typography>
            <MobileTableContainer>
            <Table size="small" sx={{ minWidth: 640 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Phone</TableCell>
                  <TableCell>Bookings</TableCell>
                  <TableCell>Latest ride</TableCell>
                  <TableCell align="right">Invoice</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {customers.map((c, i) => {
                  const latest = rides.find((x) => x.id === c.lastRideId);
                  return (
                    <TableRow key={`${c.phone ?? c.name ?? i}`}>
                      <TableCell>{c.name ?? '—'}</TableCell>
                      <TableCell>{c.phone ?? '—'}</TableCell>
                      <TableCell>{c.rides}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: 12 }}>{c.lastRideId}</TableCell>
                      <TableCell align="right">
                        {latest ? (
                          <Button size="small" variant="outlined" onClick={() => setInvoiceRide(latest)}>
                            View
                          </Button>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </MobileTableContainer>
            {customers.length === 0 && (
              <Typography color="text.secondary" sx={{ py: 2 }}>
                No customer data yet.
              </Typography>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'rider_apps' && (
        <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
          <CardContent sx={{ px: { xs: 1, sm: 2 } }}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Approve new drivers from the Rider page. They can sign in with phone OTP only after you confirm.
            </Typography>
            <MobileTableContainer>
            <Table size="small" sx={{ minWidth: 720 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Phone</TableCell>
                  <TableCell>Vehicle</TableCell>
                  <TableCell>Plate</TableCell>
                  <TableCell>Submitted</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pendingRegistrations.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{p.name}</TableCell>
                    <TableCell>{p.phone}</TableCell>
                    <TableCell>{p.vehicle}</TableCell>
                    <TableCell>{p.licensePlate}</TableCell>
                    <TableCell sx={{ maxWidth: 200 }}
                      title={p.createdAt}>
                      {new Date(p.createdAt).toLocaleString()}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                        <Button
                          size="small"
                          variant="contained"
                          color="success"
                          disabled={regActionId === p.id}
                          onClick={() => void approveRegistration(p.id)}
                        >
                          {regActionId === p.id ? '…' : 'Approve'}
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          disabled={regActionId === p.id}
                          onClick={() => void rejectRegistration(p.id)}
                        >
                          Reject
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </MobileTableContainer>
            {pendingRegistrations.length === 0 && (
              <Typography color="text.secondary" sx={{ py: 2 }}>
                No pending driver applications.
              </Typography>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'billing' && (
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Trip receipts for accounting — same data as on Track ride (customer) and Rider (driver). Final fare
            appears after the trip is completed.
          </Typography>
          <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
            <CardContent sx={{ px: { xs: 1, sm: 2 } }}>
              <MobileTableContainer>
              <Table size="small" sx={{ minWidth: 760 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Invoice</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Pickup time</TableCell>
                    <TableCell>Customer</TableCell>
                    <TableCell align="right">Amount</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rides.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: 12 }}>
                        INV-{r.id.slice(0, 8).toUpperCase()}…
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={r.status.replace(/_/g, ' ')} color={statusColor(r.status)} />
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                        {r.scheduledAt
                          ? new Date(r.scheduledAt).toLocaleString(undefined, {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })
                          : '—'}
                      </TableCell>
                      <TableCell>
                        {r.customerName ?? '—'}
                        {r.customerPhone ? (
                          <Typography variant="caption" display="block" color="text.secondary">
                            {r.customerPhone}
                          </Typography>
                        ) : null}
                      </TableCell>
                      <TableCell align="right">
                        {r.status === 'completed' && r.finalFare != null
                          ? `${r.currency ?? 'USD'} ${r.finalFare.toFixed(2)}`
                          : r.estimatedFare != null
                            ? `~${r.currency ?? 'USD'} ${r.estimatedFare.toFixed(2)}`
                            : '—'}
                      </TableCell>
                      <TableCell align="right">
                        <Button size="small" variant="contained" onClick={() => setInvoiceRide(r)}>
                          Open invoice
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </MobileTableContainer>
              {rides.length === 0 && (
                <Typography color="text.secondary" sx={{ py: 2 }}>
                  No rides yet.
                </Typography>
              )}
            </CardContent>
          </Card>
        </Stack>
      )}

      <InvoiceDialog
        ride={invoiceRide}
        open={invoiceRide != null}
        onClose={() => setInvoiceRide(null)}
        audience="company"
      />
    </Stack>
  );
}
