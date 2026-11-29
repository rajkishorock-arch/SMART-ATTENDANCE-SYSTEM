from datetime import datetime, timezone, timedelta, date
import time as _time
from typing import Optional
from fastapi import HTTPException
from app import models, security_utils
from app.core import config

IST = timezone(timedelta(hours=5, minutes=30))
_sunday_policy_cache = {}
_SUNDAY_CACHE_TTL_SECONDS = 15.0


def _sunday_cache_key(db, institution_id: Optional[int]):
    try:
        bind_id = id(db.get_bind())
    except Exception:
        bind_id = 0
    return (bind_id, institution_id)


def invalidate_sunday_policy_cache(db, institution_id: Optional[int]) -> None:
    """Clear cached Sunday attendance override state after admin updates campus policy."""
    _sunday_policy_cache.pop(_sunday_cache_key(db, institution_id), None)


def parse_attendance_date(date_str: Optional[str]) -> date:
    """Parse DD/MM/YYYY, YYYY-MM-DD, or DD-MM-YYYY date strings in IST, defaulting to today."""
    if date_str:
        d_clean = str(date_str).strip()
        for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
            try:
                return datetime.strptime(d_clean, fmt).date()
            except ValueError:
                continue
    return datetime.now(IST).date()


def is_sunday_attendance_allowed(db, institution_id: Optional[int]) -> bool:
    """Return True only when an Admin has explicitly enabled Emergency Sunday Attendance."""
    if not db or not institution_id:
        return False
    cache_key = _sunday_cache_key(db, institution_id)
    now = _time.monotonic()
    entry = _sunday_policy_cache.get(cache_key)
    if entry and entry[1] > now:
        return entry[0]
    policy = db.get(models.CampusSecurityPolicy, institution_id)
    allowed = bool(policy and getattr(policy, "allow_sunday_attendance", False))
    _sunday_policy_cache[cache_key] = (allowed, now + _SUNDAY_CACHE_TTL_SECONDS)
    return allowed


def enforce_sunday_attendance_rule(db, institution_id: Optional[int], target_date_str: Optional[str] = None) -> None:
    """Reject attendance recording on Sundays unless Emergency Sunday Mode is enabled."""
    target_date = parse_attendance_date(target_date_str)
    if target_date.weekday() == 6 and not is_sunday_attendance_allowed(db, institution_id):
        raise HTTPException(
            status_code=403,
            detail="Sunday is an official holiday. Enable Emergency Sunday Mode in Campus Security to take attendance on Sundays.",
        )


def enforce_attendance_perimeter(request, settings, latitude, longitude):

    if settings.ip_restriction_enabled:
        client_ip = security_utils.get_client_ip(request, config.TRUST_PROXY_HEADERS)
        if not security_utils.verify_client_ip(
            client_ip,
            settings.allowed_ip_ranges,
            restriction_enabled=True,
        ):
            raise HTTPException(
                status_code=403,
                detail=f"Access denied: IP restriction is active. Your IP ({client_ip}) is not authorized."
            )


    if settings.geofencing_enabled:
        if (not isinstance(latitude, (int, float)) or not isinstance(longitude, (int, float)) or
                not -90 <= latitude <= 90 or not -180 <= longitude <= 180):
            raise HTTPException(
                status_code=403,
                detail="Access denied: Geofencing is active, but your location coordinates were not provided."
            )
        if not security_utils.verify_geofence(latitude, longitude, settings.center_latitude, settings.center_longitude, settings.allowed_radius_meters):
            raise HTTPException(
                status_code=403,
                detail=f"Access denied: You are outside the allowed campus coordinates. Check-ins are restricted to the campus boundaries."
            )
