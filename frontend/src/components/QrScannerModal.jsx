import { attendanceCoordinates } from '../utils/attendanceCoordinates';
import React from 'react';
import { SwitchCamera, X, ScanLine } from 'lucide-react';
import './QrScanner.css';

export default function QrScannerModal({ geofenceEnabled, period, token, API_BASE_URL, selectedSubjectId, onClose, onStudentCheckedIn, playCyberSound, addDiagnosticLog }) {
  const [errorMsg, setErrorMsg] = React.useState('');
  const [successStudent, setSuccessStudent] = React.useState(null);
  const [errorDetails, setErrorDetails] = React.useState('');
  const [devices, setDevices] = React.useState([]);
  const [activeDeviceId, setActiveDeviceId] = React.useState('');
  const [camera, setCamera] = React.useState('');
  const [isFrontCamera, setIsFrontCamera] = React.useState(false);
  const [opening, setOpening] = React.useState(true);
  const decoder = React.useRef(null);

  const [statusText, setStatusText] = React.useState('Scanning...');
  
  const videoRef = React.useRef(null);
  const canvasRef = React.useRef(null);
  const streamRef = React.useRef(null);
  const isProcessingRef = React.useRef(false);
  const lastScanTimeRef = React.useRef(0);
  const requestRef = React.useRef(null);
  const cooldownTimerRef = React.useRef(null);
  const barcodeDetectorRef = React.useRef(null);

  React.useEffect(() => {
    let active = true;
    if (typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function') {
      try {
        barcodeDetectorRef.current = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        barcodeDetectorRef.current = null;
      }
    }
    import('jsqr').then(module => { if (active) decoder.current = module.default; })
      .catch(() => { if (active && !barcodeDetectorRef.current) setErrorMsg('Scanner could not load. Close and reopen it.'); });
    return () => { active = false; };
  }, []);

  React.useEffect(() => {
    let active = true;
    let stream;
    async function open() {
      setOpening(true);
      setErrorMsg('');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
          ...(activeDeviceId ? { deviceId: { exact: activeDeviceId } } : { facingMode: { ideal: 'environment' } }),
          width: { ideal: 1920 }, height: { ideal: 1080 }
        } });
        if (!active) { stream.getTracks().forEach(track => track.stop()); return; }
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        const track = stream.getVideoTracks()[0];
        const trackSettings = track?.getSettings?.() || {};
        const trackFacing = String(trackSettings.facingMode || '').toLowerCase();
        const trackLabel = String(track?.label || '').toLowerCase();
        const isRear = trackFacing === 'environment' || /\b(back|rear|environment|world)\b/.test(trackLabel);
        const isFront = trackFacing === 'user' || /\b(front|user|facetime|integrated|hd webcam)\b/.test(trackLabel) || (!trackFacing && !isRear);
        setIsFrontCamera(Boolean(isFront && !isRear));
        setCamera(trackSettings.deviceId || activeDeviceId);
        setOpening(false);
        const inputs = await navigator.mediaDevices.enumerateDevices();
        if (active) setDevices(inputs.filter(device => device.kind === 'videoinput'));
      } catch {
        if (active) { setOpening(false); setErrorMsg('Camera unavailable. Check camera access or select another camera.'); }
      }
    }
    open();
    return () => { active = false; stream?.getTracks().forEach(track => track.stop()); };
  }, [activeDeviceId]);

  const [isProcessing, setIsProcessing] = React.useState(false);

  const startCooldown = React.useCallback((durationMs) => {
    clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = setTimeout(() => {
      setSuccessStudent(null);
      setErrorDetails('');
      setStatusText('Ready to scan');
      isProcessingRef.current = false;
      setIsProcessing(false);
    }, durationMs);
  }, []);

  const handleQrScanned = React.useCallback(async (qrData) => {
    setStatusText('Verifying token...');
    if (playCyberSound) playCyberSound('click');

    try {
      const res = await fetch(`${API_BASE_URL}/attendance/scan-qr`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...await attendanceCoordinates(geofenceEnabled),
          period,
          token: qrData,
          subject_id: selectedSubjectId ? parseInt(selectedSubjectId) : null
        })
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        if (playCyberSound) playCyberSound('success');
        setSuccessStudent(data.student);
        setStatusText('Check-in Successful!');
        if (onStudentCheckedIn) {
          onStudentCheckedIn(data.student);
        }
        if (addDiagnosticLog) {
          addDiagnosticLog(`QR CHECK-IN: ${data.student.name} marked Present.`);
        }
        startCooldown(2500);
      } else {
        throw new Error(data.detail || data.message || 'Verification failed');
      }
    } catch (err) {
      if (playCyberSound) playCyberSound('error');
      setErrorDetails(err.message || 'Invalid or expired check-in QR Code.');
      setStatusText('Scan Failed');
      startCooldown(3000);
    }
  }, [period, geofenceEnabled, token, API_BASE_URL, selectedSubjectId, playCyberSound, onStudentCheckedIn, addDiagnosticLog, startCooldown]);

  // Frame decoding loop: Native BarcodeDetector first, then high-res Center ROI + Full-Frame jsQR
  React.useEffect(() => {
    let active = true;
    let detecting = false;

    const tick = async (time) => {
      if (!active) return;
      if (
        !isProcessingRef.current &&
        !detecting &&
        (barcodeDetectorRef.current || decoder.current) &&
        videoRef.current?.videoWidth &&
        videoRef.current.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      ) {
        if (time - lastScanTimeRef.current >= 90) {
          lastScanTimeRef.current = time;
          detecting = true;
          try {
            const video = videoRef.current;
            let detectedValue = null;

            // 1. Hardware-accelerated native BarcodeDetector (best for dense/screen-moiré QR codes)
            if (barcodeDetectorRef.current) {
              try {
                const barcodes = await barcodeDetectorRef.current.detect(video);
                if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                  detectedValue = barcodes[0].rawValue;
                }
              } catch {
                // fallback to jsQR below
              }
            }

            // 2. High-res Center-Crop ROI + Full-Frame jsQR fallback
            if (!detectedValue && decoder.current && canvasRef.current) {
              const canvas = canvasRef.current;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              const vw = video.videoWidth;
              const vh = video.videoHeight;

              // Center 68% square ROI matching the golden guide frame
              const cropSize = Math.round(Math.min(vw, vh) * 0.68);
              const sx = Math.round((vw - cropSize) / 2);
              const sy = Math.round((vh - cropSize) / 2);
              const roiTarget = Math.min(720, cropSize);

              if (canvas.width !== roiTarget) canvas.width = roiTarget;
              if (canvas.height !== roiTarget) canvas.height = roiTarget;
              ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, roiTarget, roiTarget);
              const roiData = ctx.getImageData(0, 0, roiTarget, roiTarget);
              const roiCode = decoder.current(roiData.data, roiData.width, roiData.height, {
                inversionAttempts: 'attemptBoth',
              });
              if (roiCode?.data) {
                detectedValue = roiCode.data;
              } else {
                const targetWidth = Math.min(1080, vw);
                const targetHeight = Math.round(vh * (targetWidth / vw));
                if (canvas.width !== targetWidth) canvas.width = targetWidth;
                if (canvas.height !== targetHeight) canvas.height = targetHeight;
                ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
                const fullData = ctx.getImageData(0, 0, targetWidth, targetHeight);
                const fullCode = decoder.current(fullData.data, fullData.width, fullData.height, {
                  inversionAttempts: 'attemptBoth',
                });
                if (fullCode?.data) detectedValue = fullCode.data;
              }
            }

            if (detectedValue && active && !isProcessingRef.current) {
              isProcessingRef.current = true;
              setIsProcessing(true);
              handleQrScanned(detectedValue);
            }
          } finally {
            detecting = false;
          }
        }
      }
      if (active) requestRef.current = requestAnimationFrame(tick);
    };

    requestRef.current = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(requestRef.current);
    };
  }, [handleQrScanned]);

  React.useEffect(() => {
    return () => {
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
    };
  }, []);

  const flip = () => {
    const index = devices.findIndex(device => device.deviceId === camera);
    setActiveDeviceId(devices[(index + 1) % devices.length].deviceId);
  };

  return (
    <div className="qr-camera-overlay">
      <section className="qr-camera" role="dialog" aria-modal="true" aria-labelledby="qr-camera-title">
        <header className="qr-camera-header">
          <div className="qr-camera-title-wrap">
            <span className="qr-camera-badge-icon" aria-hidden="true">
              <ScanLine size={18} />
            </span>
            <h2 id="qr-camera-title">Scan Student ID</h2>
          </div>
          <div className="qr-camera-actions">
            {devices.length > 1 && (
              <button
                type="button"
                disabled={opening}
                onClick={flip}
                aria-label="Flip camera"
                title="Flip camera"
              >
                <SwitchCamera size={18} aria-hidden="true" />
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Close scanner">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className={`qr-camera-preview ${successStudent ? 'is-qr-verified' : (errorMsg || errorDetails) ? 'is-qr-alert' : ''}`}>
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            style={{ transform: isFrontCamera ? 'scaleX(-1)' : 'none' }}
          />
          <div className="qr-camera-guide" aria-hidden="true">
            <span className="pro-hud-corner pro-hud-tl" />
            <span className="pro-hud-corner pro-hud-tr" />
            <span className="pro-hud-corner pro-hud-bl" />
            <span className="pro-hud-corner pro-hud-br" />
            {!successStudent && !errorMsg && <span className="qr-scan-beam" />}
          </div>
          <canvas ref={canvasRef} hidden />
        </div>

        <div className="qr-camera-controls">
          <div
            className={`qr-camera-status-card ${successStudent ? 'is-verified' : (errorMsg || errorDetails) ? 'is-alert' : ''}`}
            role="status"
          >
            <strong>
              {errorMsg ? 'Camera Unavailable' : opening ? 'Opening Camera…' : statusText}
            </strong>
            <p>
              {errorMsg || errorDetails || (successStudent
                ? `${successStudent.name} · Roll ${successStudent.roll}`
                : isProcessing
                  ? 'Verifying check-in token…'
                  : 'Align the student’s QR code inside the golden frame')}
            </p>
          </div>

          {devices.length > 2 && (
            <label className="qr-camera-picker">
              <span>Camera</span>
              <select value={camera} onChange={e => setActiveDeviceId(e.target.value)}>
                {devices.map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || 'Camera ' + (index + 1)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </section>
    </div>
  );
}
