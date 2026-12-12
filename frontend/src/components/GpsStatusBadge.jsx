import React from 'react';
import { Navigation, AlertTriangle } from 'lucide-react';
import { formatGpsCoordinates } from '../utils/gps';

export default function GpsStatusBadge({
  gpsVerified,
  lat,
  lng,
  labelPrefix = ''
}) {
  const coordsText = formatGpsCoordinates(lat, lng);
  const isVerified = Boolean(gpsVerified && coordsText);

  if (isVerified) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
        title={`GPS Verified coordinates: ${coordsText}`}
      >
        <Navigation className="w-3 h-3 text-emerald-600 shrink-0" />
        <span>
          {labelPrefix ? `${labelPrefix} ` : ''}GPS Verified ({coordsText})
        </span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200"
      title="Recorded without GPS verification"
    >
      <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
      <span>
        {labelPrefix ? `${labelPrefix} ` : ''}No GPS Verification
      </span>
    </span>
  );
}
