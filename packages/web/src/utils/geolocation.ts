/**
 * Browser Geolocation helpers. Code 2 = POSITION_UNAVAILABLE often reads as
 * "Position update is unavailable" — common with weak GPS + high accuracy only,
 * or HTTP (non-HTTPS) on a phone unless using localhost.
 */

export function explainGeolocationError(
  err: GeolocationPositionError,
  isSecureContext: boolean
): string {
  if (!isSecureContext) {
    return (
      'Location needs a secure context: use https:// or open the site at http://localhost (not http://192.168.x.x on a phone). ' +
      'Or use “localhost” tunneling (ngrok, etc.) with HTTPS.'
    );
  }
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return 'Location permission was denied. Allow location for this site in the browser / site settings.';
    case err.POSITION_UNAVAILABLE:
      return (
        'Position unavailable (weak GPS indoors, or device could not get a fix). ' +
        'Try near a window, enable Wi‑Fi, or wait — we retry with network-based location.'
      );
    case err.TIMEOUT:
      return 'Location timed out. Check GPS/Wi‑Fi and try again.';
    default:
      return err.message || 'Could not read location.';
  }
}

/**
 * Try high-accuracy GPS first; on POSITION_UNAVAILABLE or TIMEOUT, retry with
 * network/cell/Wi‑Fi positioning (often works when GPS alone fails).
 */
export function getCurrentPositionWithFallback(): Promise<GeolocationPosition> {
  if (!navigator.geolocation) {
    return Promise.reject(new Error('Geolocation is not supported in this browser.'));
  }

  const attempt = (options: PositionOptions) =>
    new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, options);
    });

  return attempt({
    enableHighAccuracy: true,
    maximumAge: 30000,
    timeout: 25000,
  }).catch((first: GeolocationPositionError) => {
    const retry =
      first.code === first.POSITION_UNAVAILABLE || first.code === first.TIMEOUT;
    if (!retry) {
      return Promise.reject(first);
    }
    return attempt({
      enableHighAccuracy: false,
      maximumAge: 120000,
      timeout: 35000,
    });
  });
}
