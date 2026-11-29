"""
Settings Repository: encapsulates database access for SystemSettings with multi-tenant isolation.
"""
import time
from types import SimpleNamespace
from sqlalchemy.orm import Session
from typing import Optional

from app import models, schemas

_settings_cache = {}
_SETTINGS_TTL_SECONDS = 20.0

_SETTINGS_FIELDS = (
    "id",
    "institution_id",
    "geofencing_enabled",
    "center_latitude",
    "center_longitude",
    "allowed_radius_meters",
    "ip_restriction_enabled",
    "allowed_ip_ranges",
    "liveness_strict_mode",
)


def _bind_key(db: Session, institution_id: Optional[int]):
    try:
        bind_id = id(db.get_bind())
    except Exception:
        bind_id = 0
    return (bind_id, institution_id)


def invalidate_settings_cache(db: Session, institution_id: Optional[int] = None) -> None:
    """Clear cached read-only settings snapshot when settings mutate."""
    _settings_cache.pop(_bind_key(db, institution_id), None)


class SettingsRepository:
    """Encapsulates database access for tenant system settings."""

    @staticmethod
    def get_system_settings_readonly(
        db: Session,
        institution_id: Optional[int] = None
    ):
        """Return a 20s-cached read-only snapshot of SystemSettings to skip WAN DB round-trips."""
        key = _bind_key(db, institution_id)
        now = time.monotonic()
        entry = _settings_cache.get(key)
        if entry and entry[1] > now:
            return entry[0]
        settings = SettingsRepository.get_system_settings(db=db, institution_id=institution_id)
        snapshot = SimpleNamespace(**{f: getattr(settings, f, None) for f in _SETTINGS_FIELDS})
        _settings_cache[key] = (snapshot, now + _SETTINGS_TTL_SECONDS)
        return snapshot

    @staticmethod
    def get_system_settings(
        db: Session,
        institution_id: Optional[int] = None
    ) -> Optional[models.SystemSettings]:
        """Retrieves system settings for an institution (or default)."""
        query = db.query(models.SystemSettings)
        if institution_id is not None:
            query = query.filter(models.SystemSettings.institution_id == institution_id)
        settings = query.first()

        if not settings:
            settings = models.SystemSettings(
                geofencing_enabled=False,
                center_latitude=28.6139,
                center_longitude=77.2090,
                allowed_radius_meters=100.0,
                ip_restriction_enabled=False,
                allowed_ip_ranges="127.0.0.1,192.168.1.0/24",
                institution_id=institution_id
            )
            db.add(settings)
            db.commit()
            db.refresh(settings)


        return settings

    @staticmethod
    def update_system_settings(
        db: Session,
        settings_in: schemas.SystemSettingsUpdate,
        institution_id: Optional[int] = None
    ) -> models.SystemSettings:
        """Updates system settings for an institution."""
        settings = SettingsRepository.get_system_settings(db, institution_id=institution_id)
        update_data = settings_in.model_dump(exclude_unset=True) if hasattr(settings_in, "model_dump") else settings_in.dict(exclude_unset=True)
        for field, value in update_data.items():
            setattr(settings, field, value)
        db.add(settings)
        db.commit()
        db.refresh(settings)
        invalidate_settings_cache(db, institution_id)
        return settings
