import { useState, useEffect } from 'react';

const photoByKey = new Map();

export function isValidPhotoUrl(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'no' || trimmed === 'yes' || trimmed === 'none' || trimmed === 'null' || trimmed === 'undefined') {
    return false;
  }
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/')
  );
}

export function extractPhotoFromRecord(record) {
  if (!record || typeof record !== 'object') return null;
  const candidates = [
    record.profile_pic,
    record.photo_url,
    record.avatar_url,
    record.avatar,
    record.photo,
    record.pic,
  ];
  for (const c of candidates) {
    if (isValidPhotoUrl(c)) return c.trim();
  }
  return null;
}

export function registerUserPhotos(records) {
  if (!Array.isArray(records)) return;
  for (const rec of records) {
    if (!rec || typeof rec !== 'object') continue;
    const photo = extractPhotoFromRecord(rec);
    if (!photo) continue;
    if (rec.id != null) photoByKey.set(`id:${rec.id}`, photo);
    if (rec.student_id != null) photoByKey.set(`id:${rec.student_id}`, photo);
    if (rec.user_id != null) photoByKey.set(`id:${rec.user_id}`, photo);
    if (rec.roll) photoByKey.set(`roll:${String(rec.roll).trim().toLowerCase()}`, photo);
    if (rec.email) photoByKey.set(`email:${String(rec.email).trim().toLowerCase()}`, photo);
    if (rec.name) photoByKey.set(`name:${String(rec.name).trim().toLowerCase()}`, photo);
  }
}

export function resolveUserPhoto(record, explicitSrc) {
  if (isValidPhotoUrl(explicitSrc)) return explicitSrc.trim();
  const direct = extractPhotoFromRecord(record);
  if (direct) return direct;
  if (record && typeof record === 'object') {
    if (record.id != null && photoByKey.has(`id:${record.id}`)) return photoByKey.get(`id:${record.id}`);
    if (record.student_id != null && photoByKey.has(`id:${record.student_id}`)) return photoByKey.get(`id:${record.student_id}`);
    if (record.user_id != null && photoByKey.has(`id:${record.user_id}`)) return photoByKey.get(`id:${record.user_id}`);
    if (record.roll) {
      const k = `roll:${String(record.roll).trim().toLowerCase()}`;
      if (photoByKey.has(k)) return photoByKey.get(k);
    }
    if (record.email) {
      const k = `email:${String(record.email).trim().toLowerCase()}`;
      if (photoByKey.has(k)) return photoByKey.get(k);
    }
    if (record.name) {
      const k = `name:${String(record.name).trim().toLowerCase()}`;
      if (photoByKey.has(k)) return photoByKey.get(k);
    }
  }
  return null;
}

export function getInitials(name, fallback = 'ST') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function UserAvatar({
  user = null,
  src = null,
  name = '',
  fallback = 'ST',
  size = null,
  className = 'golden-os-avatar',
  style = {},
}) {
  const [imgError, setImgError] = useState(false);
  const displayName = name || user?.name || user?.student_name || user?.teacher_name || '';
  const resolvedSrc = resolveUserPhoto(user || (displayName ? { name: displayName } : null), src);

  useEffect(() => {
    setImgError(false);
  }, [resolvedSrc]);

  const sizeStyle = size ? { width: `${size}px`, height: `${size}px`, minWidth: `${size}px` } : {};

  return (
    <div
      className={className}
      style={{
        overflow: 'hidden',
        padding: 0,
        ...sizeStyle,
        ...style,
      }}
    >
      {resolvedSrc && !imgError ? (
        <img
          src={resolvedSrc}
          alt={displayName || 'User'}
          onError={() => setImgError(true)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            borderRadius: 'inherit',
          }}
        />
      ) : (
        getInitials(displayName, fallback)
      )}
    </div>
  );
}
