export const GPS_DENIED_WARNING =
  'Location permission denied — visit recorded without GPS verification';

/**
 * Requests current GPS coordinates via browser Geolocation API.
 * Always resolves cleanly:
 * - On permission grant: { lat, lng, latitude, longitude, gps_verified: true, status_text: 'GPS Verified', warning: null }
 * - On denial/unavailable: { lat: null, lng: null, latitude: null, longitude: null, gps_verified: false, status_text: 'GPS Unavailable', warning: GPS_DENIED_WARNING }
 */
export const captureGpsPosition = () => {
  return new Promise((resolve) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dateStr = new Date().toISOString().split('T')[0];

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        lat: null,
        lng: null,
        latitude: null,
        longitude: null,
        gps_verified: false,
        time: timeStr,
        date: dateStr,
        status_text: 'GPS Unavailable',
        warning: GPS_DENIED_WARNING
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        resolve({
          lat,
          lng,
          latitude: lat,
          longitude: lng,
          gps_verified: true,
          time: timeStr,
          date: dateStr,
          status_text: 'GPS Verified',
          warning: null
        });
      },
      () => {
        resolve({
          lat: null,
          lng: null,
          latitude: null,
          longitude: null,
          gps_verified: false,
          time: timeStr,
          date: dateStr,
          status_text: 'GPS Unavailable',
          warning: GPS_DENIED_WARNING
        });
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
    );
  });
};

/**
 * Formats latitude and longitude pair to 5 decimal places.
 */
export const formatGpsCoordinates = (lat, lng) => {
  if (lat == null || lng == null) return null;
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return null;
  return `${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`;
};

/**
 * Extracts normalized GPS event details from either nested check_in/check_out
 * objects or flat check_in_lat/check_out_lat columns.
 */
export const extractGpsInfo = (record, type = 'check_in') => {
  if (!record) return null;
  const nested =
    type === 'check_in'
      ? record.check_in || record.checkIn
      : record.check_out || record.checkOut;

  const lat =
    nested?.latitude ??
    nested?.lat ??
    (type === 'check_in' ? record.check_in_lat : record.check_out_lat) ??
    null;
  const lng =
    nested?.longitude ??
    nested?.lng ??
    (type === 'check_in' ? record.check_in_lng : record.check_out_lng) ??
    null;
  const time =
    nested?.time ??
    (type === 'check_in' ? record.check_in_time : record.check_out_time) ??
    null;

  if (!time && lat == null && lng == null) return null;

  const rawVerified =
    nested?.gps_verified ??
    (type === 'check_in' ? record.check_in_gps_verified : record.check_out_gps_verified);
  const hasCoords = lat != null && lng != null;
  const gpsVerified = Boolean(rawVerified && hasCoords);

  return {
    time,
    lat,
    lng,
    gpsVerified,
    coordsText: formatGpsCoordinates(lat, lng)
  };
};
