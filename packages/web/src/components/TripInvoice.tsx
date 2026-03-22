import { Box, Button, Divider, Stack, Typography } from '@mui/material';
import { RIDE_TYPES, formatFullAddress, type Ride } from '@taxi/shared';
import type { RefObject } from 'react';

export type TripInvoiceAudience = 'customer' | 'company' | 'rider';

export type TripInvoiceProps = {
  ride: Ride;
  /** Who is viewing — tweaks labels slightly */
  audience?: TripInvoiceAudience;
  /** Optional ref on the printable box */
  printRef?: RefObject<HTMLDivElement | null>;
  /** Show a Print button (uses window.print) */
  showPrintButton?: boolean;
};

function money(currency: string, n: number | undefined) {
  if (n == null || Number.isNaN(n)) return '—';
  return `${currency} ${n.toFixed(2)}`;
}

function invoiceNo(rideId: string) {
  return `INV-${rideId.slice(0, 8).toUpperCase()}`;
}

/**
 * Printable trip receipt / invoice for customers, riders, or company dashboard.
 */
export default function TripInvoice({
  ride,
  audience = 'customer',
  printRef,
  showPrintButton = true,
}: TripInvoiceProps) {
  const cur = ride.currency ?? 'USD';
  const rideLabel = RIDE_TYPES[ride.rideType]?.name ?? ride.rideType;
  const isFinal = ride.status === 'completed' && ride.finalFare != null;
  const title =
    audience === 'company'
      ? 'Trip invoice (company copy)'
      : audience === 'rider'
        ? 'Trip invoice (driver copy)'
        : 'Trip invoice';

  const handlePrint = () => {
    window.print();
  };

  return (
    <Stack spacing={2}>
      {showPrintButton && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', '@media print': { display: 'none' } }}>
          <Button type="button" variant="outlined" size="small" onClick={handlePrint}>
            Print / Save PDF
          </Button>
        </Box>
      )}
      <Box
        ref={printRef}
        className="taxi-trip-invoice"
        sx={{
          p: 2.5,
          borderRadius: 2,
          border: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          '@media print': {
            border: 'none',
            p: 2,
            boxShadow: 'none',
          },
        }}
      >
        <Stack spacing={1.5}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" flexWrap="wrap" gap={1}>
            <Box>
              <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1 }}>
                TaxiGo
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                {title}
              </Typography>
            </Box>
            <Box sx={{ textAlign: 'right' }}>
              <Typography variant="caption" color="text.secondary" display="block">
                Invoice no.
              </Typography>
              <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                {invoiceNo(ride.id)}
              </Typography>
            </Box>
          </Stack>

          <Divider />

          <Stack spacing={0.5}>
            <Typography variant="caption" color="text.secondary">
              Trip ID
            </Typography>
            <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 12 }}>
              {ride.id}
            </Typography>
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Box flex={1}>
              <Typography variant="caption" color="text.secondary">
                Passenger
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {ride.customerName ?? '—'}
              </Typography>
              {ride.customerPhone ? (
                <Typography variant="body2" color="text.secondary">
                  {ride.customerPhone}
                </Typography>
              ) : null}
            </Box>
            {(ride.driverName || ride.vehiclePlate) && (
              <Box flex={1}>
                <Typography variant="caption" color="text.secondary">
                  {audience === 'rider' ? 'Vehicle & you' : 'Driver & vehicle'}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {ride.driverName ?? '—'}
                </Typography>
                {ride.vehiclePlate ? (
                  <Typography variant="body2">
                    {ride.vehiclePlate}
                    {ride.vehicleModel ? ` · ${ride.vehicleModel}` : ''}
                  </Typography>
                ) : null}
                {ride.driverPhone ? (
                  <Typography variant="body2" color="text.secondary">
                    {ride.driverPhone}
                  </Typography>
                ) : null}
              </Box>
            )}
          </Stack>

          <Divider />

          <Typography variant="caption" color="text.secondary">
            Route
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'normal', wordBreak: 'break-word' }}>
            From: {formatFullAddress(ride.pickup)}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'normal', wordBreak: 'break-word' }}>
            To: {formatFullAddress(ride.dropoff)}
          </Typography>

          {ride.scheduledAt ? (
            <Stack spacing={0.25}>
              <Typography variant="caption" color="text.secondary">
                Scheduled pickup
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {new Date(ride.scheduledAt).toLocaleString()}
              </Typography>
            </Stack>
          ) : null}

          <Stack direction="row" spacing={3} flexWrap="wrap">
            <Box>
              <Typography variant="caption" color="text.secondary">
                Service
              </Typography>
              <Typography variant="body2">{rideLabel}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Status
              </Typography>
              <Typography variant="body2">{ride.status.replace(/_/g, ' ')}</Typography>
            </Box>
            {ride.estimatedDuration != null && (
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Est. duration
                </Typography>
                <Typography variant="body2">{ride.estimatedDuration} min</Typography>
              </Box>
            )}
          </Stack>

          <Divider />

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="body2" color="text.secondary">
              Estimated fare
            </Typography>
            <Typography variant="body2">{money(cur, ride.estimatedFare)}</Typography>
          </Stack>

          {isFinal && (
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                Total charged (final)
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                {money(cur, ride.finalFare)}
              </Typography>
            </Stack>
          )}

          {!isFinal && (
            <Typography variant="caption" color="warning.main">
              Final amount appears when the trip is completed.
            </Typography>
          )}

          <Divider />

          <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Booked
              </Typography>
              <Typography variant="body2">{new Date(ride.createdAt).toLocaleString()}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Last updated
              </Typography>
              <Typography variant="body2">{new Date(ride.updatedAt).toLocaleString()}</Typography>
            </Box>
          </Stack>

          <Typography variant="caption" color="text.secondary" sx={{ pt: 1 }}>
            Thank you for riding with TaxiGo. This document is generated from your trip record. For billing
            questions, contact support with your invoice number.
          </Typography>
        </Stack>
      </Box>
    </Stack>
  );
}

export { invoiceNo, money as formatInvoiceMoney };
