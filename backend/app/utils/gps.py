from typing import Any, Dict, Optional, Tuple


def resolve_gps_coordinates(
    lat: Optional[float] = None,
    lng: Optional[float] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    gps_verified: Optional[bool] = None,
) -> Tuple[Optional[float], Optional[float], bool]:
    """
    Normalizes GPS inputs across lat/lng and latitude/longitude aliases.
    Never marks gps_verified as True when either coordinate is missing/null.
    """
    resolved_lat = latitude if latitude is not None else lat
    resolved_lng = longitude if longitude is not None else lng
    has_coords = resolved_lat is not None and resolved_lng is not None
    is_gps_verified = bool(has_coords and gps_verified is not False)
    if not has_coords:
        return None, None, False
    return float(resolved_lat), float(resolved_lng), is_gps_verified


def build_gps_event_payload(
    time_val: Any,
    lat_val: Optional[float],
    lng_val: Optional[float],
    gps_verified_val: Any,
) -> Dict[str, Any]:
    """Builds a consistent check-in / check-out GPS payload for API responses."""
    has_coords = lat_val is not None and lng_val is not None
    is_verified = bool(gps_verified_val and has_coords)
    return {
        "time": str(time_val or ""),
        "lat": lat_val,
        "lng": lng_val,
        "latitude": lat_val,
        "longitude": lng_val,
        "gps_verified": is_verified,
        "status_text": "GPS Verified" if is_verified else "GPS Unavailable",
    }
