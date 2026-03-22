import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import * as ExpoLocation from 'expo-location';
import MapView, {
  Marker,
  Polyline,
  PROVIDER_DEFAULT,
  type MapPressEvent,
} from 'react-native-maps';
import {
  Button,
  Card,
  Chip,
  HelperText,
  List,
  SegmentedButtons,
  Text,
  TextInput,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GEO_REGION_NAME,
  RIDE_TYPES,
  SRI_LANKA_DEFAULT_VIEW,
  brandTokens,
  describePlaceTypes,
  formatFullAddress,
  taxiApi,
  type FareEstimate,
  type GeocodeFeature,
  type Location,
  type RideType,
} from '@taxi/shared';

const DEFAULT_MAP_REGION = {
  latitude: SRI_LANKA_DEFAULT_VIEW.latitude,
  longitude: SRI_LANKA_DEFAULT_VIEW.longitude,
  latitudeDelta: 3.6,
  longitudeDelta: 3.6,
};

export default function BookScreen() {
  const insets = useSafeAreaInsets();
  const topPad = insets.top + 56;
  const mapRef = useRef<MapView>(null);
  const stepRef = useRef(0);

  const [step, setStep] = useState(0);

  const [pickupQ, setPickupQ] = useState('');
  const [dropQ, setDropQ] = useState('');
  const [pickupOpts, setPickupOpts] = useState<GeocodeFeature[]>([]);
  const [dropOpts, setDropOpts] = useState<GeocodeFeature[]>([]);
  const [pickupLoading, setPickupLoading] = useState(false);
  const [dropLoading, setDropLoading] = useState(false);

  const [pickup, setPickup] = useState<Location | null>(null);
  const [dropoff, setDropoff] = useState<Location | null>(null);
  const [rideType, setRideType] = useState<RideType>('standard');

  const [fare, setFare] = useState<FareEstimate | null>(null);
  const [fareErr, setFareErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mapPinBusy, setMapPinBusy] = useState(false);
  const [showUserLocation, setShowUserLocation] = useState(false);

  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  const applyCoords = useCallback(async (longitude: number, latitude: number) => {
    const s = stepRef.current;
    if (s !== 0 && s !== 1) return;
    setMapPinBusy(true);
    setErr(null);
    try {
      const f = await taxiApi.reverseGeocode(longitude, latitude);
      const loc: Location = {
        latitude: f.center.lat,
        longitude: f.center.lng,
        placeName: f.placeName,
        address: f.address,
        contextLine: f.contextLine,
      };
      if (s === 0) {
        setPickup(loc);
        setPickupQ(f.placeName);
        setPickupOpts([]);
      } else {
        setDropoff(loc);
        setDropQ(f.placeName);
        setDropOpts([]);
      }
    } catch (err) {
      setErr(err instanceof Error ? err.message : 'Could not resolve that spot');
    } finally {
      setMapPinBusy(false);
    }
  }, []);

  const onMapPress = useCallback(
    (e: MapPressEvent) => {
      const { latitude, longitude } = e.nativeEvent.coordinate;
      void applyCoords(longitude, latitude);
    },
    [applyCoords]
  );

  const onUseDeviceLocation = useCallback(async () => {
    if (step !== 0 && step !== 1) return;
    setErr(null);
    try {
      const { status } = await ExpoLocation.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErr('Location permission is needed to use GPS.');
        return;
      }
      setShowUserLocation(true);
      const pos = await ExpoLocation.getCurrentPositionAsync({
        accuracy: ExpoLocation.Accuracy.Balanced,
      });
      await applyCoords(pos.coords.longitude, pos.coords.latitude);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not read GPS');
    }
  }, [step, applyCoords]);

  const runGeocode = useCallback(async (q: string, which: 'pickup' | 'drop') => {
    if (q.trim().length < 2) {
      if (which === 'pickup') setPickupOpts([]);
      else setDropOpts([]);
      return;
    }
    if (which === 'pickup') setPickupLoading(true);
    else setDropLoading(true);
    setErr(null);
    try {
      const features = await taxiApi.geocode(q, 10);
      if (which === 'pickup') setPickupOpts(features);
      else setDropOpts(features);
    } catch (e) {
      if (which === 'pickup') setPickupOpts([]);
      else setDropOpts([]);
      setErr(e instanceof Error ? e.message : 'Search failed');
    } finally {
      if (which === 'pickup') setPickupLoading(false);
      else setDropLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => runGeocode(pickupQ, 'pickup'), 450);
    return () => clearTimeout(t);
  }, [pickupQ, runGeocode]);

  useEffect(() => {
    const t = setTimeout(() => runGeocode(dropQ, 'drop'), 450);
    return () => clearTimeout(t);
  }, [dropQ, runGeocode]);

  useEffect(() => {
    if (!pickup || !dropoff) {
      setFare(null);
      setFareErr(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setFareErr(null);
      try {
        const est = await taxiApi.getFareEstimate({ pickup, dropoff, rideType });
        if (!cancelled) setFare(est);
      } catch (e) {
        if (!cancelled) {
          setFare(null);
          setFareErr(e instanceof Error ? e.message : 'Route failed');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pickup, dropoff, rideType]);

  const lineCoords = useMemo(() => {
    const c = fare?.geometry?.coordinates;
    if (!c?.length) return [];
    return c.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
  }, [fare]);

  const region = useMemo(() => {
    if (pickup && dropoff) {
      const minLat = Math.min(pickup.latitude, dropoff.latitude);
      const maxLat = Math.max(pickup.latitude, dropoff.latitude);
      const minLng = Math.min(pickup.longitude, dropoff.longitude);
      const maxLng = Math.max(pickup.longitude, dropoff.longitude);
      const latPad = Math.max((maxLat - minLat) * 0.35, 0.02);
      const lngPad = Math.max((maxLng - minLng) * 0.35, 0.02);
      return {
        latitude: (minLat + maxLat) / 2,
        longitude: (minLng + maxLng) / 2,
        latitudeDelta: maxLat - minLat + latPad * 2 || 0.08,
        longitudeDelta: maxLng - minLng + lngPad * 2 || 0.08,
      };
    }
    if (pickup) {
      return {
        latitude: pickup.latitude,
        longitude: pickup.longitude,
        latitudeDelta: 0.06,
        longitudeDelta: 0.06,
      };
    }
    return {
      latitude: SRI_LANKA_DEFAULT_VIEW.latitude,
      longitude: SRI_LANKA_DEFAULT_VIEW.longitude,
      latitudeDelta: 3.6,
      longitudeDelta: 3.6,
    };
  }, [pickup, dropoff]);

  useEffect(() => {
    const t = setTimeout(() => {
      mapRef.current?.animateToRegion(region, 450);
    }, 80);
    return () => clearTimeout(t);
  }, [region]);

  const confirm = async () => {
    if (!pickup || !dropoff) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const ride = await taxiApi.createRide({ pickup, dropoff, rideType });
      setMsg(`Confirmed! ${ride.id} · ~$${ride.estimatedFare?.toFixed(2)}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Booking failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: brandTokens.colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        nestedScrollEnabled
        contentContainerStyle={{
          paddingTop: topPad,
          paddingHorizontal: 16,
          paddingBottom: 32,
          gap: 12,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="headlineSmall" style={{ fontWeight: '800' }}>
          Book a ride
        </Text>
        <Text variant="bodyMedium" style={{ opacity: 0.75 }}>
          Search or tap the map on Pickup / Dropoff steps to place a pin. {GEO_REGION_NAME} — Mapbox +
          OpenStreetMap.
        </Text>

        <View style={mapStyles.mapWrap} collapsable={false}>
          {(step === 0 || step === 1) && (
            <View style={mapStyles.locBtnWrap} pointerEvents="box-none">
              <Button
                mode="contained-tonal"
                compact
                onPress={onUseDeviceLocation}
                disabled={mapPinBusy}
                style={mapStyles.locBtn}
              >
                My location
              </Button>
            </View>
          )}
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            provider={PROVIDER_DEFAULT}
            initialRegion={DEFAULT_MAP_REGION}
            customMapStyle={darkMapStyle}
            onPress={onMapPress}
            pitchEnabled={false}
            rotateEnabled={false}
            showsUserLocation={showUserLocation}
            showsMyLocationButton={false}
            toolbarEnabled={false}
            moveOnMarkerPress={false}
          >
            {pickup && (
              <Marker
                coordinate={{ latitude: pickup.latitude, longitude: pickup.longitude }}
                pinColor="#22c55e"
              />
            )}
            {dropoff && (
              <Marker
                coordinate={{ latitude: dropoff.latitude, longitude: dropoff.longitude }}
                pinColor="#ef4444"
              />
            )}
            {lineCoords.length > 1 && (
              <Polyline coordinates={lineCoords} strokeColor="#f59e0b" strokeWidth={4} />
            )}
          </MapView>
          {(step === 0 || step === 1) && (
            <View style={mapStyles.mapHint} pointerEvents="none">
              <Text variant="labelMedium" style={mapStyles.mapHintText}>
                {mapPinBusy
                  ? 'Finding address…'
                  : step === 0
                    ? 'Tap map to set pickup'
                    : 'Tap map to set dropoff'}
              </Text>
            </View>
          )}
          {mapPinBusy ? <View style={mapStyles.mapDim} pointerEvents="none" /> : null}
        </View>

        {err ? <HelperText type="error">{err}</HelperText> : null}

        <SegmentedButtons
          value={String(step)}
          onValueChange={(v) => setStep(Number(v))}
          buttons={[
            { value: '0', label: 'Pickup' },
            { value: '1', label: 'Dropoff' },
            { value: '2', label: 'Review' },
          ]}
        />

        {step === 0 && (
          <Card mode="outlined">
            <Card.Content style={{ gap: 8 }}>
              <Text variant="titleMedium">Pickup</Text>
              <TextInput
                mode="outlined"
                label={`Pickup (${GEO_REGION_NAME})`}
                placeholder="Street, road, building, landmark…"
                value={pickupQ}
                onChangeText={setPickupQ}
                right={
                  pickupLoading ? (
                    <View style={{ justifyContent: 'center', paddingRight: 14 }}>
                      <ActivityIndicator />
                    </View>
                  ) : undefined
                }
              />
              {pickupOpts.map((o) => (
                <List.Item
                  key={o.id}
                  title={formatFullAddress(o)}
                  titleNumberOfLines={5}
                  description={
                    o.featureTypes?.length ? describePlaceTypes(o.featureTypes) : o.address ?? undefined
                  }
                  descriptionNumberOfLines={3}
                  onPress={() => {
                    setPickup({
                      latitude: o.center.lat,
                      longitude: o.center.lng,
                      placeName: o.placeName,
                      address: o.address,
                      contextLine: o.contextLine,
                    });
                    setPickupQ(o.placeName);
                    setPickupOpts([]);
                  }}
                />
              ))}
              {pickup ? (
                <Card mode="outlined" style={{ borderColor: '#22c55e' }}>
                  <Card.Content style={{ gap: 6 }}>
                    <Text variant="labelSmall">Selected pickup (full address)</Text>
                    <Text variant="bodyMedium" selectable>
                      {formatFullAddress(pickup)}
                    </Text>
                    <Button mode="text" compact onPress={() => setPickup(null)}>
                      Clear
                    </Button>
                  </Card.Content>
                </Card>
              ) : null}
              <Button mode="contained" disabled={!pickup} onPress={() => setStep(1)}>
                Continue
              </Button>
            </Card.Content>
          </Card>
        )}

        {step === 1 && (
          <Card mode="outlined">
            <Card.Content style={{ gap: 8 }}>
              <Text variant="titleMedium">Dropoff</Text>
              <TextInput
                mode="outlined"
                label={`Dropoff (${GEO_REGION_NAME})`}
                placeholder="Street, road, building, destination…"
                value={dropQ}
                onChangeText={setDropQ}
                right={
                  dropLoading ? (
                    <View style={{ justifyContent: 'center', paddingRight: 14 }}>
                      <ActivityIndicator />
                    </View>
                  ) : undefined
                }
              />
              {dropOpts.map((o) => (
                <List.Item
                  key={o.id}
                  title={formatFullAddress(o)}
                  titleNumberOfLines={5}
                  description={
                    o.featureTypes?.length ? describePlaceTypes(o.featureTypes) : o.address ?? undefined
                  }
                  descriptionNumberOfLines={3}
                  onPress={() => {
                    setDropoff({
                      latitude: o.center.lat,
                      longitude: o.center.lng,
                      placeName: o.placeName,
                      address: o.address,
                      contextLine: o.contextLine,
                    });
                    setDropQ(o.placeName);
                    setDropOpts([]);
                  }}
                />
              ))}
              {dropoff ? (
                <Card mode="outlined" style={{ borderColor: '#c62828' }}>
                  <Card.Content style={{ gap: 6 }}>
                    <Text variant="labelSmall">Selected dropoff (full address)</Text>
                    <Text variant="bodyMedium" selectable>
                      {formatFullAddress(dropoff)}
                    </Text>
                    <Button mode="text" compact onPress={() => setDropoff(null)}>
                      Clear
                    </Button>
                  </Card.Content>
                </Card>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button mode="outlined" style={{ flex: 1 }} onPress={() => setStep(0)}>
                  Back
                </Button>
                <Button mode="contained" style={{ flex: 1 }} disabled={!dropoff} onPress={() => setStep(2)}>
                  Continue
                </Button>
              </View>
            </Card.Content>
          </Card>
        )}

        {step === 2 && (
          <Card mode="outlined">
            <Card.Content style={{ gap: 10 }}>
              <Text variant="titleMedium">Review</Text>
              <Text variant="labelSmall">Pickup (full address)</Text>
              <Text variant="bodyMedium" style={{ opacity: 0.95 }}>
                {pickup ? formatFullAddress(pickup) : '—'}
              </Text>
              <Text variant="labelSmall" style={{ marginTop: 8 }}>
                Dropoff (full address)
              </Text>
              <Text variant="bodyMedium" style={{ opacity: 0.95 }}>
                {dropoff ? formatFullAddress(dropoff) : '—'}
              </Text>

              {fareErr ? <HelperText type="error">{fareErr}</HelperText> : null}

              {fare ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Chip>
                    ${fare.minFare.toFixed(2)} – ${fare.maxFare.toFixed(2)}
                  </Chip>
                  <Chip>{fare.estimatedDuration} min</Chip>
                  {fare.distanceMeters != null ? (
                    <Chip>{(fare.distanceMeters / 1000).toFixed(1)} km</Chip>
                  ) : null}
                </View>
              ) : null}

              <Text variant="labelLarge">Ride type</Text>
              <SegmentedButtons
                value={rideType}
                onValueChange={(v) => setRideType(v as RideType)}
                buttons={Object.values(RIDE_TYPES).map((t) => ({
                  value: t.id,
                  label: `${t.icon} ${t.name}`,
                }))}
              />

              {msg ? <HelperText type="info">{msg}</HelperText> : null}

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button mode="outlined" style={{ flex: 1 }} onPress={() => setStep(1)}>
                  Back
                </Button>
                <Button
                  mode="contained"
                  style={{ flex: 1 }}
                  loading={busy}
                  disabled={!pickup || !dropoff}
                  onPress={confirm}
                >
                  Confirm
                </Button>
              </View>
            </Card.Content>
          </Card>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const mapStyles = StyleSheet.create({
  mapWrap: {
    height: 260,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: brandTokens.colors.border,
    position: 'relative',
  },
  locBtnWrap: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    zIndex: 6,
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  locBtn: {
    elevation: 4,
  },
  mapHint: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    alignItems: 'center',
  },
  mapHintText: {
    backgroundColor: 'rgba(10,10,11,0.88)',
    color: '#fafafa',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    overflow: 'hidden',
    textAlign: 'center',
  },
  mapDim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
});

/** Dark map styling (Apple/Google basemap; route still from Mapbox Directions API) */
const darkMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#242f3e' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#242f3e' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#746855' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#38414e' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#17263c' }] },
];
