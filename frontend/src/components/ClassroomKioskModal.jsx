import { useState, useEffect, useRef, useCallback } from 'react';
import './ClassroomKiosk.css';
import { Lock, Camera, CheckCircle2, CreditCard } from 'lucide-react';
import { enterpriseApi } from '../api/enterpriseApi';
import { addToOfflineQueue } from '../utils/offlineQueue';
import { getApiBaseUrl } from '../utils/platform';
import { startLivenessChallenge, reportLivenessStep } from '../utils/livenessClient';
import {
  LEFT_EYE_INDICES,
  RIGHT_EYE_INDICES,
  calculateEAR,
  assessFaceQualityFromLandmarks,
  assessFrameBrightness,
} from '../utils/faceMath';
import CameraAttractHud from './animations/CameraAttractHud';

export default function ClassroomKioskModal({
  isOpen,
  onClose,
  token,
  currentUser,
  selectedSubjectId,
  sessionDate,
  sessionPeriod,
  onStudentCheckedIn,
  playCyberSound = () => {},
  addDiagnosticLog = () => {}
}) {
  const [clock, setClock] = useState('');
  const [kioskConfig, setKioskConfig] = useState(null);
  const [scanStatus, setScanStatus] = useState('Looking for student faces...');
  const [activeStudent, setActiveStudent] = useState(null);
  const [rfidInput, setRfidInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [livenessState, setLivenessState] = useState('pending');
  const [qualityHint, setQualityHint] = useState('');
  const [meshReady, setMeshReady] = useState(() => typeof window !== 'undefined' && typeof window.FaceMesh === 'function');

  // Security Exit PIN Lock
  const [showExitPinModal, setShowExitPinModal] = useState(false);
  const [exitPin, setExitPin] = useState('');
  const [pinError, setPinError] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const animFrameRef = useRef(null);
  const rfidInputRef = useRef(null);
  const lastCaptureTimeRef = useRef(0);
  const isProcessingRef = useRef(false);
  const activeStudentRef = useRef(null);
  activeStudentRef.current = activeStudent;

  // Ensure MediaPipe FaceMesh library is loaded for Kiosk blink liveness
  useEffect(() => {
    if (!isOpen) return;
    if (typeof window.FaceMesh === 'function') {
      setMeshReady(true);
      return;
    }
    const script = document.createElement('script');
    script.src = '/mediapipe/face_mesh.js';
    script.async = true;
    script.onload = () => setMeshReady(typeof window.FaceMesh === 'function');
    script.onerror = () => setMeshReady(false);
    document.head.appendChild(script);
    return () => {
      script.onload = null;
      script.onerror = null;
      script.remove();
    };
  }, [isOpen]);

  // Live Digital Clock
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setClock(now.toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fetch Kiosk Configuration
  useEffect(() => {
    if (isOpen) {
      enterpriseApi.getKioskConfig(token)
        .then(res => setKioskConfig(res))
        .catch(err => console.error('Kiosk config fetch error:', err));
    }
  }, [isOpen, token]);

  // Request Fullscreen on open
  useEffect(() => {
    if (isOpen) {
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch {
        // Ignore fullscreen API denial in restricted webviews
      }
    }
    return () => {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [isOpen]);

  // Start Camera Stream
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    let activeStream = null;

    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 }
          }
        });
        if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
        activeStream = stream;
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        console.error('Kiosk camera init error:', err);
        setScanStatus('Camera access denied. Please allow camera permissions or tap RFID card.');
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (activeStream) {
        activeStream.getTracks().forEach(t => t.stop());
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, [isOpen]);

  // Voice Greeting Synthesizer
  const speakGreeting = useCallback((studentName) => {
    if ('speechSynthesis' in window && studentName) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(`Welcome, ${studentName}`);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      } catch (e) {
        console.error('Speech error:', e);
      }
    }
  }, []);

  // Successful Student Recognition
  const handleStudentVerified = useCallback((studentData) => {
    setActiveStudent(studentData);
    setScanStatus(studentData.newly_marked === false ? 'Already checked in' : 'Attendance recorded');
    playCyberSound('success');
    speakGreeting(studentData.name);
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);

    if (onStudentCheckedIn && studentData.newly_marked !== false) {
      onStudentCheckedIn(studentData);
    }
    addDiagnosticLog?.(`KIOSK VERIFIED: ${studentData.name} (${studentData.roll}) marked Present.`);

    // Show splash for 2.8 seconds, then resume scanning
    setTimeout(() => {
      setActiveStudent(null);
      setLivenessState('pending');
      setQualityHint('');
      setScanStatus('Looking for student faces...');
      if (rfidInputRef.current) rfidInputRef.current.focus();
    }, 2800);
  }, [onStudentCheckedIn, playCyberSound, speakGreeting, addDiagnosticLog]);

  // Secure Blink-Liveness + Frame Recognition Loop (prevents 403 unverified frame loops)
  useEffect(() => {
    if (!isOpen || showExitPinModal || !meshReady || typeof window.FaceMesh !== 'function') return;

    const apiBaseUrl = getApiBaseUrl();
    const faceMesh = new window.FaceMesh({
      locateFile: (file) => `/mediapipe/${file}`,
    });
    faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.65,
      minTrackingConfidence: 0.6,
    });

    let active = true;
    let challenge = null;
    let stepIndex = 0;
    let requestPending = false;
    let openFrames = 0;
    let closedAt = null;
    let closedEar = null;
    let previousFrame = 0;
    let retryAt = 0;
    let lastBrightCheck = 0;

    const resetGesture = () => {
      openFrames = 0;
      closedAt = null;
      closedEar = null;
    };

    const submitRecognizeWithToken = async (livenessToken) => {
      if (!active || isProcessingRef.current || activeStudentRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth <= 0) return;

      isProcessingRef.current = true;
      setIsProcessing(true);
      setLivenessState('matching');
      setScanStatus('Blink verified! Matching face...');

      try {
        const ctx = canvas.getContext('2d');
        const targetW = 640;
        const targetH = Math.round((video.videoHeight / video.videoWidth) * targetW) || 480;
        if (canvas.width !== targetW) canvas.width = targetW;
        if (canvas.height !== targetH) canvas.height = targetH;
        ctx.drawImage(video, 0, 0, targetW, targetH);

        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
        if (!blob || !active) return;

        const formData = new FormData();
        formData.append('file', blob, 'kiosk_frame.jpg');

        const data = await enterpriseApi.recognizeFrame(token, formData, {
          subject_id: selectedSubjectId ? parseInt(selectedSubjectId, 10) : undefined,
          custom_date: sessionDate || undefined,
          custom_time: sessionPeriod || undefined,
          liveness_token: livenessToken,
        });

        if (!active) return;
        if (data && data.results && data.results.length > 0) {
          const match = data.results.find(item => !item.staged_for_review);
          if (!match) {
            setLivenessState('failed');
            setScanStatus('Match needs staff review.');
            retryAt = performance.now() + 2000;
            return;
          }
          setLivenessState('verified');
          handleStudentVerified({
            id: match.user_id || match.student_id,
            name: match.name,
            roll: match.roll,
            department: match.department || match.dep || 'Registered Student',
            time: match.time || new Date().toLocaleTimeString(),
            photo: match.photo || match.profile_pic || null,
            streak_days: match.streak_days || 1,
            newly_marked: match.newly_marked !== false,
          });
        } else {
          setLivenessState('failed');
          setScanStatus('No match found. Blink again to retry.');
          retryAt = performance.now() + 1800;
        }
      } catch (apiErr) {
        if (!active) return;
        setLivenessState('failed');
        setScanStatus(apiErr.message || 'Verification failed. Blink again.');
        retryAt = performance.now() + (apiErr.status === 429 ? 58000 : 2000);
      } finally {
        if (active) {
          isProcessingRef.current = false;
          setIsProcessing(false);
        }
      }
    };

    const advanceLiveness = async (step, measurement) => {
      if (!active || requestPending) return;
      requestPending = true;
      try {
        if (!challenge) {
          const next = await startLivenessChallenge(apiBaseUrl, token);
          if (!active) return;
          challenge = next;
          stepIndex = 0;
          setLivenessState('liveness');
          setScanStatus('Blink once naturally to check in');
        } else {
          const result = await reportLivenessStep(apiBaseUrl, token, challenge.challenge_id, step, measurement);
          if (!active) return;
          if (!result.valid) {
            const gestureErr = new Error('Blink not detected clearly. Hold steady and blink naturally.');
            gestureErr.isGestureError = true;
            throw gestureErr;
          }
          stepIndex++;
          if (result.completed && result.liveness_token) {
            challenge = null;
            await submitRecognizeWithToken(result.liveness_token);
          }
        }
      } catch (err) {
        if (active) {
          challenge = null;
          setLivenessState('failed');
          const isAuthErr = err?.status === 401 || err?.status === 403;
          const isNetErr = !err?.isGestureError && (err?.isServerError || err?.name === 'TypeError');
          if (isAuthErr) {
            setScanStatus('Session expired — please sign in again.');
          } else if (isNetErr) {
            setScanStatus('Server unreachable for blink check. Check internet & retry.');
          } else {
            setScanStatus('Blink not detected clearly. Hold steady and blink naturally.');
          }
          retryAt = performance.now() + (isNetErr ? 3500 : 1600);
        }
      } finally {
        if (active) {
          requestPending = false;
          previousFrame = performance.now();
        }
      }
    };

    faceMesh.onResults((results) => {
      if (!active || activeStudentRef.current || isProcessingRef.current) return;
      const now = performance.now();
      const video = videoRef.current;

      if (now - lastBrightCheck > 900 && video) {
        lastBrightCheck = now;
        const lightHint = assessFrameBrightness(video);
        if (lightHint) setQualityHint(lightHint);
      }

      if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
        const landmarks = results.multiFaceLandmarks[0];
        const frameHint = assessFaceQualityFromLandmarks(landmarks);
        const lightHint = video && now - lastBrightCheck < 950 ? assessFrameBrightness(video) : null;
        setQualityHint(frameHint || lightHint || '');

        if (requestPending || now < retryAt) {
          previousFrame = now;
          return;
        }

        const leftEAR = calculateEAR(landmarks, LEFT_EYE_INDICES);
        const rightEAR = calculateEAR(landmarks, RIGHT_EYE_INDICES);
        if (!Number.isFinite(leftEAR) || !Number.isFinite(rightEAR) || (previousFrame > 0 && now - previousFrame > 900)) {
          resetGesture();
        }
        previousFrame = now;

        if (!challenge) {
          setLivenessState('liveness');
          setScanStatus('Blink once naturally to check in');
          advanceLiveness();
          return;
        }

        const step = challenge?.sequence_labels?.[stepIndex] || 'blink';
        const open = Math.min(leftEAR, rightEAR) >= 0.22;
        const closed = Math.max(leftEAR, rightEAR) <= 0.20;

        if (closedAt !== null && now - closedAt > 900) resetGesture();
        if (open && closedAt !== null) {
          const elapsed = now - closedAt;
          const measurement = closedEar;
          resetGesture();
          if (elapsed > 0 && elapsed <= 900 && step === 'blink') {
            advanceLiveness('blink', measurement);
          }
        } else if (closed && openFrames >= 2) {
          if (closedAt === null) {
            closedAt = now;
            closedEar = Math.min(leftEAR, rightEAR);
          } else {
            closedEar = Math.min(closedEar ?? 1, leftEAR, rightEAR);
          }
        } else if (open) {
          openFrames = Math.min(openFrames + 1, 6);
        }
      } else {
        resetGesture();
        challenge = null;
        setQualityHint('');
        setLivenessState('pending');
        setScanStatus('Looking for student faces...');
      }
    });

    let sending = false;
    const tick = async (timestamp) => {
      if (!active) return;
      if (
        !sending &&
        !activeStudentRef.current &&
        !isProcessingRef.current &&
        videoRef.current &&
        videoRef.current.readyState >= 2 &&
        videoRef.current.videoWidth > 0 &&
        timestamp - lastCaptureTimeRef.current >= 120
      ) {
        lastCaptureTimeRef.current = timestamp;
        sending = true;
        try {
          await faceMesh.send({ image: videoRef.current });
        } catch {
          // ignore transient frame errors
        } finally {
          sending = false;
        }
      }
      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
    return () => {
      active = false;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      try { faceMesh.close?.(); } catch { /* ignore */ }
    };
  }, [isOpen, showExitPinModal, meshReady, selectedSubjectId, sessionDate, sessionPeriod, token, handleStudentVerified]);

  // RFID / Card Tap Handler (Supports Offline Queue)
  const handleRfidSubmit = async (e) => {
    e.preventDefault();
    const clean = rfidInput.trim();
    if (!clean) return;

    try {
      setIsProcessing(true);

      if (!navigator.onLine) {
        addToOfflineQueue({
          roll: clean,
          subject_id: selectedSubjectId ? parseInt(selectedSubjectId) : null,
          method: 'OFFLINE_KIOSK_RFID',
          timestamp: new Date().toISOString()
        });
        setRfidInput('');
        setScanStatus('Card saved on this device. Sync pending.');
        addDiagnosticLog?.(`OFFLINE QUEUE: Roll ${clean} saved to local storage.`);
        return;
      }

      const res = await enterpriseApi.markRfidAttendance(token, {
        card_id: clean,
        roll: clean,
        subject_id: selectedSubjectId ? parseInt(selectedSubjectId) : null,
        custom_date: sessionDate || null,
      });

      setRfidInput('');
      handleStudentVerified({
        name: res.name,
        roll: res.roll,
        department: res.department,
        time: res.time,
        photo: res.photo,
        streak_days: res.streak_days || 0,
        newly_marked: res.newly_marked
      });
    } catch (err) {
      if (!navigator.onLine || err.message?.includes('network') || err.message?.includes('Failed to fetch')) {
        addToOfflineQueue({
          roll: clean,
          subject_id: selectedSubjectId ? parseInt(selectedSubjectId) : null,
          method: 'OFFLINE_KIOSK_RFID',
          timestamp: new Date().toISOString()
        });
        setRfidInput('');
        setScanStatus('Card saved on this device. Sync pending.');
        return;
      }
      playCyberSound('error');
      setScanStatus(err?.message || `Card or Roll '${clean}' not found.`);
      setRfidInput('');
      setTimeout(() => setScanStatus('Looking for student faces...'), 2500);
    } finally {
      setIsProcessing(false);
    }
  };

  // Staff Exit PIN Verification
  const handleVerifyExitPin = (e) => {
    e.preventDefault();
    if (exitPin === '1234' || exitPin.toLowerCase() === 'admin' || exitPin === '9999') {
      setShowExitPinModal(false);
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      onClose();
    } else {
      setPinError('Incorrect Staff Passcode. Default PIN: 1234');
      playCyberSound('error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="class-kiosk" role="dialog" aria-modal="true" aria-label="Classroom Check-In">
      <header className="class-kiosk-header">
        <div className="class-kiosk-brand">
          <div className="class-kiosk-brand-icon">
            <Camera size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2>Classroom Check-In</h2>
            <small>{[kioskConfig?.institution_name || currentUser?.institution_name || 'Smart Campus', sessionPeriod, clock].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
        <button type="button" className="class-kiosk-exit-btn" onClick={() => setShowExitPinModal(true)}>
          <Lock size={15} />
          <span>Exit</span>
        </button>
      </header>

      <div className="class-kiosk-body">
        <div className="class-kiosk-preview">
          <video ref={videoRef} autoPlay playsInline muted />
          <CameraAttractHud
            active={!showExitPinModal}
            mode="kiosk"
            livenessStatus={activeStudent ? 'verified' : livenessState}
            qualityHint={qualityHint}
          />
          <div className="class-kiosk-live-pill">
            <span className="class-kiosk-live-dot" />
            <span>
              {activeStudent
                ? 'Verified'
                : isProcessing || livenessState === 'matching'
                  ? 'Matching'
                  : livenessState === 'liveness'
                    ? 'Blink Check'
                    : 'Live Kiosk'}
            </span>
          </div>
          <canvas hidden ref={canvasRef} />
        </div>

        <div className="class-kiosk-panel">
          <div
            className={`class-kiosk-status ${activeStudent ? 'is-verified' : scanStatus.toLowerCase().includes('not ') || scanStatus.toLowerCase().includes('denied') || scanStatus.toLowerCase().includes('error') ? 'is-alert' : ''}`}
            role="status"
          >
            <span className="class-kiosk-status-icon">
              {activeStudent ? <CheckCircle2 size={20} /> : <Camera size={19} />}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <strong>{activeStudent?.name || scanStatus}</strong>
              {activeStudent && (
                <span>{scanStatus} · Roll {activeStudent.roll}</span>
              )}
            </div>
          </div>

          <form className="class-kiosk-rfid-form" onSubmit={handleRfidSubmit}>
            <div className="class-kiosk-rfid-label">
              <CreditCard size={14} />
              <label htmlFor="kiosk-reader">ID Card / Roll Number</label>
            </div>
            <div className="class-kiosk-rfid-row">
              <input
                id="kiosk-reader"
                ref={rfidInputRef}
                value={rfidInput}
                onChange={e => setRfidInput(e.target.value)}
                placeholder="Enter roll or tap card..."
                autoComplete="off"
              />
              <button type="submit" disabled={!rfidInput.trim() || isProcessing}>
                Check In
              </button>
            </div>
          </form>
        </div>
      </div>
      {showExitPinModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.82)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100000,
          padding: '20px'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '20px',
            maxWidth: '380px',
            width: '100%',
            padding: '24px',
            boxShadow: '0 25px 50px rgba(0, 0, 0, 0.4)',
            border: '1px solid #e4dfd5',
            color: '#25231f'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ padding: '8px', borderRadius: '10px', background: '#fee2e2', color: '#ef4444' }}>
                  <Lock size={20} />
                </div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Exit Kiosk Mode</h3>
              </div>
              <button
                type="button"
                onClick={() => { setShowExitPinModal(false); setPinError(''); setExitPin(''); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#94a3b8' }}
              >
                ✕
              </button>
            </div>

            <p style={{ color: '#696358', fontSize: '0.85rem', margin: '0 0 16px', lineHeight: '1.4' }}>
              Enter staff passcode to exit kiosk mode. (Default PIN: <strong>1234</strong>)
            </p>

            <form onSubmit={handleVerifyExitPin} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <input
                type="password"
                value={exitPin}
                onChange={(e) => { setExitPin(e.target.value); setPinError(''); }}
                placeholder="Enter Staff PIN..."
                autoFocus
                style={{
                  padding: '12px 16px',
                  borderRadius: '10px',
                  border: '2px solid #cfc8ba',
                  fontSize: '1.1rem',
                  outline: 'none',
                  textAlign: 'center',
                  letterSpacing: '0.2em'
                }}
              />

              {pinError && (
                <span style={{ color: '#ef4444', fontSize: '0.8rem', fontWeight: 600, textAlign: 'center' }}>
                  {pinError}
                </span>
              )}

              <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => { setShowExitPinModal(false); setPinError(''); setExitPin(''); }}
                  style={{
                    flex: 1,
                    padding: '12px',
                    borderRadius: '10px',
                    border: '1px solid #cfc8ba',
                    background: '#ffffff',
                    color: '#58534a',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    flex: 1,
                    padding: '12px',
                    borderRadius: '10px',
                    border: 'none',
                    background: '#ef4444',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Verify & Exit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
