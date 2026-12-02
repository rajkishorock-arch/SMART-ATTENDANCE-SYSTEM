/** High-performance camera helpers for smooth millisecond-level face scanning */

export const CAMERA_PRESETS = {
  turbo: {
    label: 'Turbo FaceLock (Millisecond Speed)',
    video: {
      width: { ideal: 640, max: 1280 },
      height: { ideal: 480, max: 720 },
      frameRate: { ideal: 30, max: 60 },
      facingMode: 'user',
    },
    captureWidth: 640,
    captureHeight: 480,
    jpegQuality: 0.86,
    meshSkipFrames: 0,
    minDetectionConfidence: 0.38,
    faceDetectionConfidence: 0.40,
    refineLandmarks: false,
  },
  balanced: {
    label: 'Balanced',
    video: {
      width: { ideal: 960, max: 1280 },
      height: { ideal: 540, max: 720 },
      frameRate: { ideal: 30, max: 30 },
      facingMode: 'user',
    },
    captureWidth: 720,
    captureHeight: 540,
    jpegQuality: 0.88,
    meshSkipFrames: 0,
    minDetectionConfidence: 0.55,
    faceDetectionConfidence: 0.5,
    refineLandmarks: true,
  },
  quality: {
    label: 'HD Quality',
    video: {
      width: { ideal: 1280, max: 1920 },
      height: { ideal: 720, max: 1080 },
      frameRate: { ideal: 24, max: 30 },
      facingMode: 'user',
    },
    captureWidth: 960,
    captureHeight: 720,
    jpegQuality: 0.9,
    meshSkipFrames: 0,
    minDetectionConfidence: 0.65,
    faceDetectionConfidence: 0.55,
    refineLandmarks: true,
  },
};

export function getCameraPreset(mode = 'turbo') {
  return CAMERA_PRESETS[mode] || CAMERA_PRESETS.turbo;
}

export function loadCameraSettings() {
  try {
    const raw = localStorage.getItem('camera_scan_settings');
    if (raw) return { ...CAMERA_PRESETS.balanced, ...JSON.parse(raw), preset: JSON.parse(raw).preset || 'turbo' };
  } catch { /* ignore */ }
  return { preset: 'turbo', ...getCameraPreset('turbo'), autoFocusBox: true, mirrorPreview: true, hapticFeedback: true, classroomMultiScan: true };
}

export function saveCameraSettings(settings) {
  localStorage.setItem('camera_scan_settings', JSON.stringify(settings));
}

export async function openCameraStream(presetKey = 'turbo', facingMode = 'user') {
  const preset = getCameraPreset(presetKey);
  const videoConstraints = {
    ...preset.video,
    facingMode: facingMode
  };
  const attempts = [
    videoConstraints,
    { width: 640, height: 480, facingMode: facingMode, frameRate: { ideal: 30 } },
    { video: { facingMode: facingMode } },
    { video: true },
  ];
  let lastErr;
  for (const constraints of attempts) {
    try {
      const video = constraints.video !== undefined ? constraints : { video: constraints };
      return await navigator.mediaDevices.getUserMedia(video);
    } catch (e) {
      lastErr = e;
      const errName = e?.name || '';
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'NotFoundError' ||
        errName === 'SecurityError'
      ) {
        throw e;
      }
    }
  }
  throw lastErr || new Error('Camera unavailable');
}

let _sharedCanvas = null;

export function getCaptureDimensions(video, maxWidth = 640, maxHeight = 480) {
  const isVideo = typeof HTMLVideoElement !== 'undefined' && video instanceof HTMLVideoElement;
  const srcW = isVideo ? (video?.videoWidth || maxWidth) : (video?.naturalWidth || maxWidth);
  const srcH = isVideo ? (video?.videoHeight || maxHeight) : (video?.naturalHeight || maxHeight);
  const maxTarget = Math.max(maxWidth || 640, maxHeight || 480);
  const scale = Math.min(1, maxTarget / Math.max(srcW, srcH));
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}

export function captureFrameBlob(video, width = 640, height = 480, quality = 0.8) {
  return new Promise((resolve) => {
    if (!_sharedCanvas) {
      _sharedCanvas = document.createElement('canvas');
    }
    const { width: dstW, height: dstH } = getCaptureDimensions(video, width, height);
    _sharedCanvas.width = dstW;
    _sharedCanvas.height = dstH;
    const ctx = _sharedCanvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) {
      resolve(null);
      return;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(video, 0, 0, dstW, dstH);
    _sharedCanvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

export function hasFaceInFrame(landmarks) {
  return landmarks && landmarks.length > 0;
}

export function estimateFaceBox(landmarks, canvasW, canvasH) {
  if (!landmarks?.length) return null;
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const pt of landmarks) {
    minX = Math.min(minX, pt.x);
    minY = Math.min(minY, pt.y);
    maxX = Math.max(maxX, pt.x);
    maxY = Math.max(maxY, pt.y);
  }
  return {
    x: minX * canvasW,
    y: minY * canvasH,
    w: (maxX - minX) * canvasW,
    h: (maxY - minY) * canvasH,
  };
}

let _inFlightWakePromise = null;
let _inFlightWakeDeadline = 0;

export async function wakeBackend(apiBaseUrl, timeoutMs = 45000) {
  if (!apiBaseUrl) return false;
  const requestedDeadline = Date.now() + Math.max(timeoutMs, 2500);
  if (_inFlightWakePromise && _inFlightWakeDeadline >= requestedDeadline - 2000) {
    return _inFlightWakePromise;
  }
  _inFlightWakeDeadline = Math.max(_inFlightWakeDeadline, requestedDeadline);

  const runWake = async () => {
    while (Date.now() < _inFlightWakeDeadline) {
      const remaining = _inFlightWakeDeadline - Date.now();
      const attemptTimeout = Math.min(remaining, 22000);
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), attemptTimeout);
      try {
        const res = await fetch(`${apiBaseUrl}/health/ping`, {
          signal: controller.signal,
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        clearTimeout(t);
        if (res.ok) return true;
      } catch {
        clearTimeout(t);
      }
      if (Date.now() + 1200 >= _inFlightWakeDeadline) break;
      await new Promise((r) => setTimeout(r, 1200));
    }
    return false;
  };

  if (_inFlightWakePromise) {
    // Previous shorter wake is still running; await it first, then continue to our extended deadline if needed
    const prevOk = await _inFlightWakePromise.catch(() => false);
    if (prevOk) return true;
  }

  _inFlightWakePromise = runWake();
  try {
    return await _inFlightWakePromise;
  } finally {
    _inFlightWakePromise = null;
    _inFlightWakeDeadline = 0;
  }
}
