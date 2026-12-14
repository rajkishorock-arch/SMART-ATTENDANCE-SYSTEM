import { useEffect, useRef, useState, useCallback } from 'react';
import {
  CreditCard,
  QrCode,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { getInitials } from '../../utils/attendanceDateUtils';
import {
  getCachedStudentQrPass,
  prefetchStudentQrPass,
  promoteQueuedStudentQrPass,
} from '../../utils/qrPassPrefetch';

export default function StudentVirtualIdHub({
  currentUser,
  token,
  API_BASE_URL,
  playCyberSound = () => {},
}) {
  const [pass, setPass] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const cursorRef = useRef(pass?.resultCursor ?? null);
  const passRef = useRef(pass);
  const mountedRef = useRef(true);
  const renewingRef = useRef(false);
  const retryCountRef = useRef(0);

  useEffect(() => {
    passRef.current = pass;
  }, [pass]);

  const applyPass = useCallback((nextPass) => {
    if (!mountedRef.current || !nextPass) return;
    if (cursorRef.current === null) {
      cursorRef.current = nextPass.resultCursor ?? 0;
    }
    retryCountRef.current = 0;
    passRef.current = nextPass;
    setError('');
    setPass(nextPass);
    setNow(Date.now());
  }, []);

  // Fetches a fresh queue from the server without ever stalling UI or cancelling on timer ticks
  const syncFromServer = useCallback(async ({ force = false, silent = false } = {}) => {
    if (!token || !API_BASE_URL || renewingRef.current) return null;
    renewingRef.current = true;
    if (!silent && mountedRef.current) setIsRefreshing(true);
    try {
      const nextPass = await prefetchStudentQrPass(API_BASE_URL, token, { force });
      if (nextPass) applyPass(nextPass);
      return nextPass;
    } catch {
      if (mountedRef.current && (!passRef.current || passRef.current.expiresAt <= Date.now())) {
        if (retryCountRef.current < 3) {
          retryCountRef.current += 1;
        } else {
          setError('Unable to load check-in QR. Tap Refresh Code to retry.');
        }
      }
      return null;
    } finally {
      renewingRef.current = false;
      if (!silent && mountedRef.current) setIsRefreshing(false);
    }
  }, [API_BASE_URL, token, applyPass]);

  // Manual Refresh Code: promotes a fresh single-use QR immediately (0ms) & replenishes queue in background
  const handleManualRefresh = useCallback(async () => {
    if (!token || !API_BASE_URL) return;
    if (playCyberSound) playCyberSound('click');
    retryCountRef.current = 0;
    setError('');

    try {
      const promoted = await promoteQueuedStudentQrPass(token);
      if (promoted?.pass) {
        applyPass(promoted.pass);
        if (promoted.queueRemaining < 5) {
          syncFromServer({ force: true, silent: true });
        }
        return;
      }
    } catch {
      // fall through to network fetch
    }

    await syncFromServer({ force: true, silent: false });
  }, [token, API_BASE_URL, playCyberSound, applyPass, syncFromServer]);

  // Mount lifecycle, 500ms clock tick, and automatic expiry rollover (never cancelled by remaining ticks!)
  useEffect(() => {
    mountedRef.current = true;
    let active = true;

    const initialBootstrap = async () => {
      // On every open of Virtual ID Card, immediately try a fresh queued QR pass
      // so the timer always starts cleanly instead of continuing an old countdown.
      try {
        const promoted = await promoteQueuedStudentQrPass(token);
        if (active && promoted?.pass) {
          applyPass(promoted.pass);
          if (promoted.queueRemaining < 5) {
            syncFromServer({ force: true, silent: true });
          }
          return;
        }
      } catch {
        // fall through to cached / network fetch
      }

      const cached = getCachedStudentQrPass(token);
      if (cached && cached.expiresAt - Date.now() > 15000) {
        applyPass(cached);
        return;
      }

      if (active) {
        await syncFromServer({ force: true, silent: false });
      }
    };

    initialBootstrap();

    const tickInterval = setInterval(async () => {
      if (!active || document.hidden) return;
      const tNow = Date.now();
      setNow(tNow);

      const cur = passRef.current;
      // Rotate seamlessly when <= 2s remain OR if already expired — 0ms swap from queue, or background sync
      if (!cur || cur.expiresAt - tNow <= 2000) {
        try {
          const promoted = await promoteQueuedStudentQrPass(token);
          if (active && promoted?.pass) {
            applyPass(promoted.pass);
            if (promoted.queueRemaining < 4) {
              syncFromServer({ force: true, silent: true });
            }
            return;
          }
        } catch {
          // fallback to network
        }

        if (active && !renewingRef.current && ((cur && cur.expiresAt > tNow) || retryCountRef.current < 3)) {
          syncFromServer({ force: true, silent: Boolean(cur && cur.expiresAt > tNow) });
        }
      }
    }, 500);

    return () => {
      active = false;
      mountedRef.current = false;
      clearInterval(tickInterval);
    };
  }, [token, API_BASE_URL, applyPass, syncFromServer]);

  // Poll for live check-in confirmation
  useEffect(() => {
    if (!token || !API_BASE_URL) return undefined;
    const controller = new AbortController();
    let timer;
    async function poll() {
      try {
        if (cursorRef.current !== null && !document.hidden) {
          const response = await fetch(`${API_BASE_URL}/users/students/me/qr-result`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
            signal: controller.signal,
          });
          if (response.ok) {
            const next = await response.json();
            if (!controller.signal.aborted && next.id > cursorRef.current) {
              cursorRef.current = next.id;
              setResult(next);
              if (playCyberSound) playCyberSound('success');
            }
          }
        }
      } catch {
        // transient network error ignored cleanly
      }
      if (!controller.signal.aborted) {
        timer = setTimeout(poll, 2000);
      }
    }
    poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [API_BASE_URL, token, playCyberSound]);

  const remaining = pass ? Math.max(0, Math.ceil((pass.expiresAt - now) / 1000)) : 0;
  const details = currentUser?.details || {};
  const studentRoll = details.roll || currentUser?.roll || 'N/A';
  const studentDept = details.dep || currentUser?.dep || currentUser?.department || 'General';
  const studentCourse = [details.course, details.semester ? `Semester ${details.semester}` : ''].filter(Boolean).join(' · ');

  return (
    <div className="golden-os-page-bottom-safe" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Responsive Clean ID Card Layout */}
        <div
          style={{
            padding: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '12px',
            alignItems: 'center',
          }}
        >
          {/* Left / Top Panel: Clean Student Identity + Compact Metadata Strip */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 }}>
            <div className="golden-os-form-section" style={{ padding: '12px', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                  <div
                    className="student-virtual-id-avatar"
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '13px',
                      background: 'linear-gradient(145deg, #fbf3df, #ead7aa)',
                      border: '1.5px solid #cbb179',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.05rem',
                      fontWeight: 900,
                      color: '#5c4218',
                      flexShrink: 0,
                      overflow: 'hidden',
                    }}
                  >
                    {currentUser?.photo || currentUser?.profile_pic ? (
                      <img
                        src={currentUser.photo || currentUser.profile_pic}
                        alt={currentUser?.name || 'Student'}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      getInitials(currentUser?.name, 'ST')
                    )}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#785927', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Student Holder
                    </div>
                    <div style={{ fontSize: '1.08rem', fontWeight: 800, color: '#25231f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {currentUser?.name || 'Enrolled Student'}
                    </div>
                  </div>
                </div>

                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '4px 9px',
                  borderRadius: '999px',
                  fontSize: '0.66rem',
                  fontWeight: 800,
                  background: '#ecfdf5',
                  color: '#047857',
                  border: '1px solid #a7f3d0',
                  flexShrink: 0,
                }}>
                  <ShieldCheck size={12} />
                  Verified
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: studentCourse ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)',
                  gap: '6px',
                  padding: '8px 6px',
                  borderRadius: '11px',
                  background: '#fffdf8',
                  border: '1px solid #ebe0c9',
                  textAlign: 'center',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.6rem', color: '#7b6844', fontWeight: 700, textTransform: 'uppercase' }}>Roll</div>
                  <div className="student-virtual-id-roll" style={{ fontSize: '0.84rem', fontWeight: 800, color: '#684c20', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{studentRoll}</div>
                </div>
                <div style={{ minWidth: 0, borderLeft: '1px solid #eadfcb', borderRight: studentCourse ? '1px solid #eadfcb' : 'none', paddingLeft: '4px', paddingRight: '4px' }}>
                  <div style={{ fontSize: '0.6rem', color: '#7b6844', fontWeight: 700, textTransform: 'uppercase' }}>Branch</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#25231f', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{studentDept}</div>
                </div>
                {studentCourse && (
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.6rem', color: '#7b6844', fontWeight: 700, textTransform: 'uppercase' }}>Sem</div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#25231f', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{details.semester || studentCourse}</div>
                  </div>
                )}
              </div>
            </div>

            {result && (
              <div role="status" className="feedback-banner is-success">
                <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                  {result.title} {result.message ? `— ${result.message}` : ''}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Pure High-Contrast Instant QR Scanner Box */}
          <div
            className="golden-os-inset-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              padding: '20px 16px',
              gap: '12px',
            }}
          >
            <div
              style={{
                background: '#ffffff',
                padding: '14px',
                borderRadius: '16px',
                border: '1.5px solid #d9c496',
                boxShadow: '0 6px 20px rgba(89, 64, 25, 0.08)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '220px',
                minHeight: '220px',
              }}
            >
              {pass?.image && remaining > 0 ? (
                <img
                  src={pass.image}
                  alt="Attendance QR Pass"
                  style={{
                    width: 'min(240px, 60vw)',
                    height: 'auto',
                    aspectRatio: '1',
                    display: 'block',
                    imageRendering: 'pixelated',
                  }}
                />
              ) : error ? (
                <div role="alert" style={{ padding: '16px', maxWidth: '210px', fontSize: '0.82rem', color: '#b91c1c', fontWeight: 600 }}>
                  {error}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', color: '#785927' }}>
                  <QrCode size={40} />
                  <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>Generating QR Pass...</span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.84rem', fontWeight: 800, color: remaining > 0 ? '#047857' : '#6b5b3e' }}>
                <Clock size={15} />
                {remaining > 0 ? `Valid for ${remaining}s` : 'Updating code...'}
              </span>

              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={isRefreshing}
                className="golden-os-feedback-filter-btn"
                style={{ padding: '7px 12px', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <RefreshCw size={13} className={isRefreshing ? 'spin-icon' : ''} />
                <span>Refresh Code</span>
              </button>
            </div>
          </div>
        </div>
    </div>
  );
}
