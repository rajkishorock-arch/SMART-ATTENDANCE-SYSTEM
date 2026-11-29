let _lastCoords = null;
let _lastCoordsAt = 0;
const COORDS_CACHE_MS = 120000;

function readPosition(options) {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, options)
  );
}

export async function attendanceCoordinates(required) {
  if (!required) return {};
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Campus location is required to mark attendance.');
  }
  const now = Date.now();
  if (_lastCoords && (now - _lastCoordsAt) < COORDS_CACHE_MS) {
    return _lastCoords;
  }
  try {
    const position = await readPosition({
      maximumAge: COORDS_CACHE_MS,
      timeout: 3000,
      enableHighAccuracy: false,
    });
    _lastCoords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    _lastCoordsAt = Date.now();
    return _lastCoords;
  } catch {
    const position = await readPosition({
      maximumAge: COORDS_CACHE_MS,
      timeout: 4500,
      enableHighAccuracy: true,
    });
    _lastCoords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    _lastCoordsAt = Date.now();
    return _lastCoords;
  }
}
