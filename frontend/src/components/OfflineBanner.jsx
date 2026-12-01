import { useEffect, useState } from 'react';
import { WifiOff, X } from 'lucide-react';

export default function OfflineBanner() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const on = () => {
      setOffline(false);
      setDismissed(false);
    };
    const off = () => {
      setOffline(true);
      setDismissed(false);
    };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (!offline || dismissed) return null;

  return (
    <div
      className="offline-banner"
      role="status"
      style={{
        position: 'fixed',
        top: 'max(10px, env(safe-area-inset-top, 10px))',
        left: '50%',
        transform: 'translateX(-50%)',
        maxWidth: 'calc(100% - 24px)',
        zIndex: 99999,
        background: 'rgba(24, 20, 14, 0.92)',
        border: '1px solid rgba(245, 158, 11, 0.5)',
        borderRadius: '999px',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        color: '#fde68a',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        padding: '5px 12px',
        fontSize: '0.74rem',
        fontWeight: 700,
        whiteSpace: 'nowrap',
        boxShadow: '0 6px 20px rgba(0, 0, 0, 0.35)',
        boxSizing: 'border-box',
      }}
    >
      <WifiOff size={13} style={{ flexShrink: 0, color: '#f59e0b' }} />
      <span>Offline · Cached mode</span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss offline notice"
        title="Dismiss"
        style={{
          background: 'rgba(255, 255, 255, 0.12)',
          border: 'none',
          borderRadius: '999px',
          color: '#fde68a',
          cursor: 'pointer',
          width: '20px',
          height: '20px',
          padding: 0,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <X size={12} />
      </button>
    </div>
  );
}

