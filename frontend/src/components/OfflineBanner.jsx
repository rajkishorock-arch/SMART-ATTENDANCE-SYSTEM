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
        top: 'auto',
        right: 'auto',
        bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'fit-content',
        height: 'auto',
        minHeight: '0',
        maxHeight: '36px',
        maxWidth: 'calc(100% - 24px)',
        zIndex: 99999,
        background: '#1c1917',
        border: '1.5px solid #f59e0b',
        borderRadius: '999px',
        color: '#fef3c7',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 12px',
        fontSize: '0.74rem',
        fontWeight: 700,
        lineHeight: 1.2,
        whiteSpace: 'nowrap',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
        boxSizing: 'border-box',
      }}
    >
      <WifiOff size={13} style={{ flexShrink: 0, color: '#fbbf24' }} />
      <span style={{ color: '#fef3c7' }}>Offline · Cached mode</span>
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

