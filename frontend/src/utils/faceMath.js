export const LEFT_EYE_INDICES = [362, 385, 387, 263, 373, 380];
export const RIGHT_EYE_INDICES = [33, 160, 158, 133, 153, 144];

export function calculateEAR(landmarks, eyeIndices) {
  try {
    const p1 = landmarks[eyeIndices[0]];
    const p2 = landmarks[eyeIndices[1]];
    const p3 = landmarks[eyeIndices[2]];
    const p4 = landmarks[eyeIndices[3]];
    const p5 = landmarks[eyeIndices[4]];
    const p6 = landmarks[eyeIndices[5]];

    const distHorizontal = Math.hypot(p1.x - p4.x, p1.y - p4.y);
    const distVertical1 = Math.hypot(p2.x - p6.x, p2.y - p6.y);
    const distVertical2 = Math.hypot(p3.x - p5.x, p3.y - p5.y);

    if (distHorizontal === 0) return 0.0;
    return (distVertical1 + distVertical2) / (2.0 * distHorizontal);
  } catch {
    return 0.0;
  }
}

/**
 * Assess face framing (distance & centering) from normalized MediaPipe landmarks.
 * Returns a concise actionable hint string or null when framing is good.
 */
export function assessFaceQualityFromLandmarks(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 200) return null;
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (let i = 0; i < landmarks.length; i++) {
    const pt = landmarks[i];
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  const faceWidth = maxX - minX;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  if (faceWidth > 0 && faceWidth < 0.16) return 'Move closer to the camera';
  if (faceWidth > 0.65) return 'Move back slightly';
  if (centerX < 0.24 || centerX > 0.76 || centerY < 0.2 || centerY > 0.8) {
    return 'Center your face inside the frame';
  }
  return null;
}

let _lumaCanvas = null;
/**
 * Lightweight brightness check on a video element (32x24 sample).
 * Returns 'Low light — face a light source' or null.
 */
export function assessFrameBrightness(videoEl) {
  try {
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) return null;
    if (typeof document === 'undefined') return null;
    if (!_lumaCanvas) {
      _lumaCanvas = document.createElement('canvas');
      _lumaCanvas.width = 32;
      _lumaCanvas.height = 24;
    }
    const ctx = _lumaCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, 32, 24);
    const data = ctx.getImageData(0, 0, 32, 24).data;
    let totalLuma = 0;
    const pixels = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      totalLuma += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const avgLuma = totalLuma / Math.max(1, pixels);
    if (avgLuma < 45) return 'Low light — move to brighter lighting';
    return null;
  } catch {
    return null;
  }
}
