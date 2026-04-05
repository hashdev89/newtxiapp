'use client';

import { FormEvent, useCallback, useEffect, useState, type MouseEvent } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  GEO_REGION_NAME,
  RIDE_TYPES,
  describePlaceTypes,
  formatFullAddress,
  taxiApi,
  type FareEstimate,
  type GeocodeFeature,
  type Location,
  type RideType,
} from '@taxi/shared';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  Snackbar,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import dayjs, { type Dayjs } from 'dayjs';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import FlagIcon from '@mui/icons-material/Flag';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import OtpPhoneVerify from '../components/OtpPhoneVerify';
import {
  explainGeolocationError,
  getCurrentPositionWithFallback,
} from '../utils/geolocation';

const BookingMap = dynamic(() => import('../components/BookingMap'), {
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

const steps = ['Pickup', 'Dropoff', 'Review & book'];

function defaultScheduleAt(): Dayjs {
  return dayjs().add(45, 'minute').second(0).millisecond(0);
}

export default function BookPage() {
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';
  /** Secret tokens never work in the browser — Mapbox GL requires a default/public (pk.*) token. */
  const mapboxTokenInvalidForWeb =
    Boolean(mapboxToken) &&
    (mapboxToken.startsWith('sk.') || mapboxToken.startsWith('tk.'));
  const showMap = Boolean(mapboxToken) && !mapboxTokenInvalidForWeb;

  const [activeStep, setActiveStep] = useState(0);

  const [pickupQuery, setPickupQuery] = useState('');
  const [dropoffQuery, setDropoffQuery] = useState('');
  const [pickupOptions, setPickupOptions] = useState<GeocodeFeature[]>([]);
  const [dropoffOptions, setDropoffOptions] = useState<GeocodeFeature[]>([]);
  const [pickupLoading, setPickupLoading] = useState(false);
  const [dropoffLoading, setDropoffLoading] = useState(false);

  const [pickup, setPickup] = useState<Location | null>(null);
  const [dropoff, setDropoff] = useState<Location | null>(null);

  const [rideType, setRideType] = useState<RideType>('standard');
  const [fare, setFare] = useState<FareEstimate | null>(null);
  const [fareError, setFareError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinResolving, setPinResolving] = useState(false);
  const [locatingUser, setLocatingUser] = useState(false);
  const [userGps, setUserGps] = useState<{ latitude: number; longitude: number } | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  /** Set when OTP matches the current booking phone (cleared when phone edits). */
  const [bookingPhoneVerified, setBookingPhoneVerified] = useState<string | null>(null);
  const [toast, setToast] = useState<{ open: boolean; message: string; rideId?: string }>({
    open: false,
    message: '',
  });

  const [bookingWhen, setBookingWhen] = useState<'asap' | 'scheduled'>('asap');
  const [scheduleAt, setScheduleAt] = useState<Dayjs>(defaultScheduleAt);

  /**
   * Reverse geocode → pickup or dropoff. Used by map tap and “Use my location” so behavior is identical.
   */
  const fillLocationFromCoordinates = useCallback(
    async (lng: number, lat: number, step: 0 | 1) => {
      setPinResolving(true);
      setError(null);
      try {
        const f = await taxiApi.reverseGeocode(lng, lat);
        const loc: Location = {
          latitude: f.center.lat,
          longitude: f.center.lng,
          placeName: f.placeName,
          address: f.address,
          contextLine: f.contextLine,
        };
        if (step === 0) {
          setPickup(loc);
          setPickupQuery(f.placeName);
          setPickupOptions([]);
        } else {
          setDropoff(loc);
          setDropoffQuery(f.placeName);
          setDropoffOptions([]);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not resolve that spot');
      } finally {
        setPinResolving(false);
      }
    },
    []
  );

  const handleMapPin = useCallback(
    async (lng: number, lat: number) => {
      if (activeStep > 1) return;
      await fillLocationFromCoordinates(lng, lat, activeStep as 0 | 1);
    },
    [activeStep, fillLocationFromCoordinates]
  );

  const handleUseMyLocation = useCallback(() => {
    if (activeStep > 1) return;
    const step = activeStep as 0 | 1;
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser');
      return;
    }
    setError(null);
    setLocatingUser(true);
    void (async () => {
      try {
        const pos = await getCurrentPositionWithFallback();
        const { latitude, longitude } = pos.coords;
        setUserGps({ latitude, longitude });
        await fillLocationFromCoordinates(longitude, latitude, step);
      } catch (geoErr) {
        const msg =
          geoErr && typeof geoErr === 'object' && 'code' in geoErr
            ? explainGeolocationError(
                geoErr as GeolocationPositionError,
                window.isSecureContext
              )
            : geoErr instanceof Error
              ? geoErr.message
              : 'Could not get your location. Allow location access and try again.';
        setError(msg);
      } finally {
        setLocatingUser(false);
      }
    })();
  }, [activeStep, fillLocationFromCoordinates]);

  /** Use inside TextField + Autocomplete so the adornment doesn’t submit the form or lose the click. */
  const handlePickupLocationUiClick = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      handleUseMyLocation();
    },
    [handleUseMyLocation]
  );

  useEffect(() => {
    if (pickupQuery.trim().length < 2) {
      setPickupOptions([]);
      return;
    }
    const t = setTimeout(async () => {
      setPickupLoading(true);
      setError(null);
      try {
        const features = await taxiApi.geocode(pickupQuery);
        setPickupOptions(features);
      } catch (e) {
        setPickupOptions([]);
        setError(e instanceof Error ? e.message : 'Search failed');
      } finally {
        setPickupLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [pickupQuery]);

  useEffect(() => {
    if (dropoffQuery.trim().length < 2) {
      setDropoffOptions([]);
      return;
    }
    const t = setTimeout(async () => {
      setDropoffLoading(true);
      setError(null);
      try {
        const features = await taxiApi.geocode(dropoffQuery);
        setDropoffOptions(features);
      } catch (e) {
        setDropoffOptions([]);
        setError(e instanceof Error ? e.message : 'Search failed');
      } finally {
        setDropoffLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [dropoffQuery]);

  useEffect(() => {
    if (!pickup || !dropoff) {
      setFare(null);
      setFareError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setFareError(null);
      try {
        const est = await taxiApi.getFareEstimate({ pickup, dropoff, rideType });
        if (!cancelled) setFare(est);
      } catch (e) {
        if (!cancelled) {
          setFare(null);
          setFareError(e instanceof Error ? e.message : 'Could not compute route');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pickup, dropoff, rideType]);

  useEffect(() => {
    const t = customerPhone.trim();
    if (!bookingPhoneVerified) return;
    if (t !== bookingPhoneVerified) setBookingPhoneVerified(null);
  }, [customerPhone, bookingPhoneVerified]);

  const routeCoords =
    fare?.geometry?.coordinates && fare.geometry.coordinates.length > 1
      ? fare.geometry.coordinates
      : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pickup || !dropoff) return;
    const phoneDigits = customerPhone.replace(/\D/g, '');
    if (phoneDigits.length < 6) {
      setError('Enter a phone number with at least 6 digits.');
      return;
    }
    if (customerPhone.trim() !== bookingPhoneVerified) {
      setError('Verify your phone with the one-time code before confirming the booking.');
      return;
    }

    let scheduledAt: string | undefined;
    if (bookingWhen === 'scheduled') {
      if (!scheduleAt.isValid()) {
        setError('Choose a valid pickup date and time.');
        return;
      }
      if (!scheduleAt.isAfter(dayjs())) {
        setError('Pickup time must be in the future.');
        return;
      }
      scheduledAt = scheduleAt.toDate().toISOString();
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const ride = await taxiApi.createRide({
        pickup,
        dropoff,
        rideType,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        ...(scheduledAt ? { scheduledAt } : {}),
      });
      const est = ride.estimatedFare?.toFixed(2) ?? '—';
      const whenStr =
        ride.scheduledAt != null ? new Date(ride.scheduledAt).toLocaleString() : '';
      const isScheduledLater = ride.status === 'pending';
      setToast({
        open: true,
        message: isScheduledLater
          ? `Ride scheduled for ${whenStr}. Est. $${est}. Drivers can accept it when your pickup window opens (about 10 minutes before).`
          : scheduledAt
            ? `Booking confirmed for ${whenStr} — est. $${est}. Your ride is in the queue for a driver.`
            : `Booking confirmed — est. $${est}. Your ride is in the queue for a driver.`,
        rideId: ride.id,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const canNextFromPickup = Boolean(pickup);
  const canNextFromDropoff = Boolean(dropoff);

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
    <Box component="form" onSubmit={handleSubmit}>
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
            Book a ride
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: { xs: '0.9rem', sm: '1rem' } }}>
            Search or <strong>tap the map</strong> on Pickup / Dropoff steps to place a pin. Results use
            Mapbox + OpenStreetMap (coverage is best where streets are mapped).
          </Typography>
        </Box>

        {!mapboxToken && (
          <Alert severity="warning">
            Add <code>NEXT_PUBLIC_MAPBOX_TOKEN</code> to <code>packages/web/.env.local</code> for the map.
          </Alert>
        )}
        {mapboxTokenInvalidForWeb && (
          <Alert severity="error">
            <code>NEXT_PUBLIC_MAPBOX_TOKEN</code> must be a <strong>public</strong> token starting with{' '}
            <code>pk.</code>. Secret (<code>sk.</code>) tokens only work on the server — set{' '}
            <code>MAPBOX_ACCESS_TOKEN</code> in the same file (or Vercel env) for search &amp; routing.
          </Alert>
        )}

        {error && <Alert severity="error">{error}</Alert>}

        <Stepper activeStep={activeStep} alternativeLabel sx={{ display: { xs: 'none', sm: 'flex' } }}>
          {steps.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        <Chip
          label={`Step ${activeStep + 1} of ${steps.length}: ${steps[activeStep]}`}
          color="primary"
          variant="outlined"
          sx={{ display: { xs: 'inline-flex', sm: 'none' }, alignSelf: 'flex-start', fontWeight: 600 }}
        />

        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
            width: '100%',
          }}
        >
          {/* Map on top — large area on desktop */}
          <Box sx={{ width: '100%' }}>
            <Box
              sx={{
                position: 'relative',
                height: { xs: 'min(52vh, 360px)', sm: 380, md: 'min(72vh, 720px)' },
                minHeight: { xs: 260, md: 480 },
                borderRadius: 3,
                overflow: 'hidden',
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
              }}
            >
              {/* Pickup uses “my location” in the Pickup card below; keep map shortcut for dropoff only */}
              {showMap && activeStep === 1 ? (
                <Tooltip title={locatingUser ? 'Finding your location…' : 'Use my current location for dropoff'}>
                    <IconButton
                    type="button"
                    onClick={handleUseMyLocation}
                    disabled={pinResolving || locatingUser}
                    sx={{
                      position: 'absolute',
                      top: 10,
                      left: 10,
                      zIndex: 5,
                      bgcolor: 'rgba(20,20,22,0.85)',
                      border: '1px solid',
                      borderColor: 'divider',
                      minWidth: 44,
                      minHeight: 44,
                      '&:hover': { bgcolor: 'rgba(30,30,34,0.95)' },
                    }}
                    aria-label="Use my location for dropoff"
                  >
                    <MyLocationIcon sx={{ color: 'primary.main' }} />
                  </IconButton>
                </Tooltip>
              ) : null}
              {showMap ? (
                <BookingMap
                  mapboxToken={mapboxToken}
                  pickup={pickup}
                  dropoff={dropoff}
                  routeCoordinates={routeCoords}
                  pinMode={activeStep === 0 ? 'pickup' : activeStep === 1 ? 'dropoff' : null}
                  onMapPin={handleMapPin}
                  pinResolving={pinResolving}
                  userGps={userGps}
                />
              ) : (
                <Stack alignItems="center" justifyContent="center" sx={{ height: '100%', p: 3 }}>
                  <Typography color="text.secondary" textAlign="center">
                    Map preview requires a Mapbox public token.
                  </Typography>
                </Stack>
              )}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              Blue dot = your GPS · Green = pickup · Red = dropoff · Pickup: use the card below or tap the map ·
              Dropoff: map button or tap the map
            </Typography>
          </Box>

          {/* Locations (left) + ride options column (right, after pickup is set) */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', md: 'row' },
              gap: 3,
              alignItems: 'stretch',
              width: '100%',
              maxWidth: { md: 1100, lg: 1280 },
              mx: 'auto',
            }}
          >
            <Box sx={{ flex: '1 1 0%', minWidth: 0 }}>
              <Card
                elevation={0}
                sx={{
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 3,
                  width: '100%',
                }}
              >
              <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                <Stack spacing={2.5}>
                  {activeStep === 0 && (
                    <>
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <LocationOnIcon color="success" />
                        <Typography variant="h6" sx={{ fontWeight: 700 }}>
                          Pickup location
                        </Typography>
                      </Stack>
                      <Typography variant="body2" color="text.secondary">
                        Set pickup from <strong>GPS</strong> (button below or icon in the search field), type an
                        address, or tap the map.
                      </Typography>
                      <Button
                        type="button"
                        variant="outlined"
                        color="primary"
                        fullWidth
                        startIcon={
                          locatingUser ? <CircularProgress color="inherit" size={18} /> : <MyLocationIcon />
                        }
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleUseMyLocation();
                        }}
                        disabled={locatingUser || pinResolving}
                      >
                        {locatingUser ? 'Finding your location…' : 'Use my current location'}
                      </Button>
                      <Autocomplete
                        options={pickupOptions}
                        loading={pickupLoading}
                        filterOptions={(x) => x}
                        getOptionLabel={(o) => formatFullAddress(o)}
                        isOptionEqualToValue={(a, b) => a.id === b.id}
                        ListboxProps={{ style: { maxHeight: 320 } }}
                        inputValue={pickupQuery}
                        onInputChange={(_, v) => setPickupQuery(v)}
                        onChange={(_, v) => {
                          if (!v) {
                            setPickup(null);
                            return;
                          }
                          setPickup({
                            latitude: v.center.lat,
                            longitude: v.center.lng,
                            placeName: v.placeName,
                            address: v.address,
                            contextLine: v.contextLine,
                          });
                          setPickupQuery(v.placeName);
                        }}
                        renderOption={(props, option) => (
                          <li {...props} key={option.id}>
                            <Box sx={{ py: 0.75, maxWidth: '100%' }}>
                              <Typography
                                variant="body2"
                                sx={{ fontWeight: 600, whiteSpace: 'normal', wordBreak: 'break-word' }}
                              >
                                {formatFullAddress(option)}
                              </Typography>
                              {option.address && formatFullAddress(option) !== option.address ? (
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                                  {option.address}
                                </Typography>
                              ) : null}
                              {option.featureTypes?.length ? (
                                <Typography variant="caption" color="primary" sx={{ opacity: 0.9, display: 'block', mt: 0.5 }}>
                                  {describePlaceTypes(option.featureTypes)}
                                </Typography>
                              ) : null}
                            </Box>
                          </li>
                        )}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            label={`Pickup in ${GEO_REGION_NAME}`}
                            placeholder="Street, road, building, mall, hospital, landmark…"
                            InputProps={{
                              ...params.InputProps,
                              endAdornment: (
                                <>
                                  <InputAdornment position="end" sx={{ mr: 0 }}>
                                    <Tooltip
                                      title={
                                        locatingUser ? 'Finding your location…' : 'Use my current location'
                                      }
                                    >
                                      <span>
                                        <IconButton
                                          type="button"
                                          edge="end"
                                          size="small"
                                          onMouseDown={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                          }}
                                          onClick={handlePickupLocationUiClick}
                                          disabled={locatingUser || pinResolving}
                                          aria-label="Use my current location for pickup"
                                        >
                                          {locatingUser ? (
                                            <CircularProgress size={18} />
                                          ) : (
                                            <MyLocationIcon fontSize="small" color="primary" />
                                          )}
                                        </IconButton>
                                      </span>
                                    </Tooltip>
                                  </InputAdornment>
                                  {pickupLoading ? <CircularProgress size={20} /> : null}
                                  {params.InputProps.endAdornment}
                                </>
                              ),
                            }}
                          />
                        )}
                      />
                      {pickup && (
                        <Box
                          sx={{
                            p: 1.5,
                            borderRadius: 2,
                            border: '1px solid',
                            borderColor: 'success.main',
                            bgcolor: 'rgba(34,197,94,0.08)',
                            position: 'relative',
                            pr: 5,
                          }}
                        >
                          <Typography variant="caption" color="text.secondary" display="block">
                            Selected pickup
                          </Typography>
                          <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'normal', wordBreak: 'break-word' }}>
                            {formatFullAddress(pickup)}
                          </Typography>
                          <IconButton
                            type="button"
                            size="small"
                            aria-label="Clear pickup"
                            onClick={() => {
                              setPickup(null);
                              setPickupQuery('');
                            }}
                            sx={{ position: 'absolute', top: 4, right: 4 }}
                          >
                            ×
                          </IconButton>
                        </Box>
                      )}
                      <Button
                        type="button"
                        variant="contained"
                        disabled={!canNextFromPickup}
                        onClick={() => setActiveStep(1)}
                        fullWidth
                        size="large"
                      >
                        Continue
                      </Button>
                    </>
                  )}

                  {activeStep === 1 && (
                    <>
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <FlagIcon color="error" />
                        <Typography variant="h6" sx={{ fontWeight: 700 }}>
                          Dropoff location
                        </Typography>
                      </Stack>
                      <Autocomplete
                        options={dropoffOptions}
                        loading={dropoffLoading}
                        filterOptions={(x) => x}
                        getOptionLabel={(o) => formatFullAddress(o)}
                        isOptionEqualToValue={(a, b) => a.id === b.id}
                        ListboxProps={{ style: { maxHeight: 320 } }}
                        inputValue={dropoffQuery}
                        onInputChange={(_, v) => setDropoffQuery(v)}
                        onChange={(_, v) => {
                          if (!v) {
                            setDropoff(null);
                            return;
                          }
                          setDropoff({
                            latitude: v.center.lat,
                            longitude: v.center.lng,
                            placeName: v.placeName,
                            address: v.address,
                            contextLine: v.contextLine,
                          });
                          setDropoffQuery(v.placeName);
                        }}
                        renderOption={(props, option) => (
                          <li {...props} key={option.id}>
                            <Box sx={{ py: 0.75, maxWidth: '100%' }}>
                              <Typography
                                variant="body2"
                                sx={{ fontWeight: 600, whiteSpace: 'normal', wordBreak: 'break-word' }}
                              >
                                {formatFullAddress(option)}
                              </Typography>
                              {option.address && formatFullAddress(option) !== option.address ? (
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                                  {option.address}
                                </Typography>
                              ) : null}
                              {option.featureTypes?.length ? (
                                <Typography variant="caption" color="primary" sx={{ opacity: 0.9, display: 'block', mt: 0.5 }}>
                                  {describePlaceTypes(option.featureTypes)}
                                </Typography>
                              ) : null}
                            </Box>
                          </li>
                        )}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            label={`Dropoff in ${GEO_REGION_NAME}`}
                            placeholder="Street, road, building, mall, hospital, destination…"
                            InputProps={{
                              ...params.InputProps,
                              endAdornment: (
                                <>
                                  {dropoffLoading ? <CircularProgress size={20} /> : null}
                                  {params.InputProps.endAdornment}
                                </>
                              ),
                            }}
                          />
                        )}
                      />
                      {dropoff && (
                        <Box
                          sx={{
                            p: 1.5,
                            borderRadius: 2,
                            border: '1px solid',
                            borderColor: 'error.main',
                            bgcolor: 'rgba(239,68,68,0.08)',
                            position: 'relative',
                            pr: 5,
                          }}
                        >
                          <Typography variant="caption" color="text.secondary" display="block">
                            Selected dropoff
                          </Typography>
                          <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'normal', wordBreak: 'break-word' }}>
                            {formatFullAddress(dropoff)}
                          </Typography>
                          <IconButton
                            type="button"
                            size="small"
                            aria-label="Clear dropoff"
                            onClick={() => {
                              setDropoff(null);
                              setDropoffQuery('');
                            }}
                            sx={{ position: 'absolute', top: 4, right: 4 }}
                          >
                            ×
                          </IconButton>
                        </Box>
                      )}
                      <Stack direction="row" spacing={1}>
                        <Button type="button" variant="outlined" onClick={() => setActiveStep(0)} fullWidth>
                          Back
                        </Button>
                        <Button
                          type="button"
                          variant="contained"
                          disabled={!canNextFromDropoff}
                          onClick={() => setActiveStep(2)}
                          fullWidth
                        >
                          Continue
                        </Button>
                      </Stack>
                    </>
                  )}

                  {activeStep === 2 && (
                    <>
                      <Typography variant="h6" sx={{ fontWeight: 700 }}>
                        Review trip
                      </Typography>
                      <Stack spacing={1.5}>
                        <Box>
                          <Typography variant="body2" color="text.secondary" gutterBottom>
                            Pickup (full address)
                          </Typography>
                          <Typography variant="body1" sx={{ whiteSpace: 'normal', wordBreak: 'break-word', fontWeight: 600 }}>
                            {pickup ? formatFullAddress(pickup) : '—'}
                          </Typography>
                        </Box>
                        <Box>
                          <Typography variant="body2" color="text.secondary" gutterBottom>
                            Dropoff (full address)
                          </Typography>
                          <Typography variant="body1" sx={{ whiteSpace: 'normal', wordBreak: 'break-word', fontWeight: 600 }}>
                            {dropoff ? formatFullAddress(dropoff) : '—'}
                          </Typography>
                        </Box>
                      </Stack>

                      {fareError && <Alert severity="warning">{fareError}</Alert>}

                      {fare && (
                        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                          <Chip
                            label={`~$${fare.minFare.toFixed(2)} – $${fare.maxFare.toFixed(2)}`}
                            color="primary"
                            variant="filled"
                          />
                          <Chip label={`${fare.estimatedDuration} min`} variant="outlined" />
                          {fare.distanceMeters != null && (
                            <Chip
                              label={`${(fare.distanceMeters / 1000).toFixed(1)} km`}
                              variant="outlined"
                            />
                          )}
                        </Stack>
                      )}

                      <Box>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                          When do you need pickup?
                        </Typography>
                        <ToggleButtonGroup
                          exclusive
                          fullWidth
                          value={bookingWhen}
                          onChange={(_, v: 'asap' | 'scheduled' | null) => {
                            if (v) {
                              setBookingWhen(v);
                              if (v === 'scheduled') setScheduleAt(defaultScheduleAt());
                            }
                          }}
                          color="primary"
                          sx={{ mb: bookingWhen === 'scheduled' ? 1.5 : 0 }}
                        >
                          <ToggleButton value="asap">Now (ASAP)</ToggleButton>
                          <ToggleButton value="scheduled">Schedule</ToggleButton>
                        </ToggleButtonGroup>
                        {bookingWhen === 'scheduled' ? (
                          <DateTimePicker
                            label="Pickup date & time"
                            value={scheduleAt}
                            onChange={(v) => {
                              setScheduleAt(
                                v ? v.second(0).millisecond(0) : defaultScheduleAt()
                              );
                            }}
                            minDateTime={dayjs().second(0).millisecond(0)}
                            ampm
                            format="D MMM YYYY h:mm A"
                            views={['year', 'month', 'day', 'hours', 'minutes']}
                            slotProps={{
                              textField: {
                                fullWidth: true,
                                helperText:
                                  'Tap the field to open the calendar. Pickups more than ~10 minutes away stay scheduled until the window opens, then go to the driver queue.',
                              },
                              actionBar: {
                                actions: ['clear', 'today', 'accept'],
                              },
                            }}
                          />
                        ) : null}
                      </Box>

                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                        <TextField
                          label="Your name"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          fullWidth
                          autoComplete="name"
                        />
                        <TextField
                          label="Phone (for driver contact)"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          fullWidth
                          autoComplete="tel"
                          placeholder="+94 …"
                        />
                      </Stack>

                      {customerPhone.replace(/\D/g, '').length >= 6 ? (
                        <Box
                          sx={{
                            p: 2,
                            borderRadius: 2,
                            border: '1px solid',
                            borderColor: 'divider',
                            bgcolor: 'action.hover',
                          }}
                        >
                          {bookingPhoneVerified === customerPhone.trim() ? (
                            <Alert severity="success" sx={{ mb: 0 }}>
                              Phone verified — you can confirm the booking.
                            </Alert>
                          ) : (
                            <OtpPhoneVerify
                              purpose="customer"
                              phone={customerPhone}
                              onPhoneChange={setCustomerPhone}
                              onVerified={(res) => {
                                if ('verifiedPhone' in res) {
                                  setCustomerPhone(res.verifiedPhone);
                                  setBookingPhoneVerified(res.verifiedPhone.trim());
                                }
                              }}
                              description="We’ll send a demo code (check the API terminal). Use the same number you entered above."
                            />
                          )}
                        </Box>
                      ) : (
                        <Alert severity="info">
                          Enter at least <strong>6 digits</strong> for your phone, then verify with the code to
                          confirm booking.
                        </Alert>
                      )}

                      <Stack direction="row" spacing={1}>
                        <Button type="button" variant="outlined" onClick={() => setActiveStep(1)} fullWidth>
                          Back
                        </Button>
                        <Button
                          type="submit"
                          variant="contained"
                          disabled={
                            isSubmitting ||
                            !pickup ||
                            !dropoff ||
                            bookingPhoneVerified !== customerPhone.trim()
                          }
                          fullWidth
                          size="large"
                        >
                          {isSubmitting ? 'Booking…' : 'Confirm booking'}
                        </Button>
                      </Stack>
                    </>
                  )}
                </Stack>
              </CardContent>
            </Card>
            </Box>

            {pickup && (
              <Box
                sx={{
                  width: { xs: '100%', md: 300 },
                  flexShrink: 0,
                }}
              >
                <Card
                  elevation={0}
                  sx={{
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 3,
                    height: '100%',
                    position: { md: 'sticky' },
                    top: { md: 96 },
                    alignSelf: 'flex-start',
                  }}
                >
                  <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, mb: 0.5 }}>
                      Ride options
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      Pick this after your pickup is set. Fare updates when dropoff is set too.
                    </Typography>
                    <ToggleButtonGroup
                      exclusive
                      orientation="vertical"
                      value={rideType}
                      onChange={(_, v: RideType | null) => v && setRideType(v)}
                      color="primary"
                      fullWidth
                      sx={{
                        gap: 1,
                        '& .MuiToggleButtonGroup-grouped': {
                          borderRadius: `${12}px !important`,
                          border: '1px solid !important',
                          '&:not(:first-of-type)': { borderTop: '1px solid !important' },
                        },
                      }}
                    >
                      {Object.values(RIDE_TYPES).map((type) => (
                        <ToggleButton key={type.id} value={type.id} sx={{ py: 1.25, alignItems: 'stretch' }}>
                          <Stack alignItems="flex-start" spacing={0.25} sx={{ width: '100%', textAlign: 'left' }}>
                            <Typography component="span" variant="body2" sx={{ fontWeight: 700 }}>
                              {type.icon} {type.name}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              {type.description} · Up to {type.capacity} passengers
                            </Typography>
                          </Stack>
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </CardContent>
                </Card>
              </Box>
            )}
          </Box>
        </Box>
      </Stack>

      <Snackbar
        open={toast.open}
        autoHideDuration={8000}
        onClose={() => setToast((t) => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setToast((t) => ({ ...t, open: false }))}
          severity="success"
          variant="filled"
          sx={{ width: '100%' }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {toast.message}
          </Typography>
          {toast.rideId ? (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.5, opacity: 0.95 }}>
              Ride ID: <code>{toast.rideId}</code> ·{' '}
              <Link href="/dashboard" style={{ color: 'inherit', fontWeight: 700 }}>
                Company dashboard
              </Link>{' '}
              ·{' '}
              <Link href="/rider" style={{ color: 'inherit', fontWeight: 700 }}>
                Rider app
              </Link>
            </Typography>
          ) : null}
        </Alert>
      </Snackbar>
    </Box>
    </LocalizationProvider>
  );
}
