import { useState } from 'react';
import { Camera, FileSpreadsheet, Bell, Plus, Zap, X } from 'lucide-react';
import AppleIconBadge from './common/AppleIconBadge';

export default function QuickActionsDock({ onScan, onManual, onReport, onNotify }) {
  const [open, setOpen] = useState(false);

  const actions = [
    { id: 'scan', label: 'Face Scanner', icon: Camera, tone: 'blue', onClick: onScan },
    { id: 'manual', label: 'Manual Check-in', icon: Plus, tone: 'green', onClick: onManual },
    { id: 'report', label: 'Export Analytics', icon: FileSpreadsheet, tone: 'purple', onClick: onReport },
    { id: 'notify', label: 'Broadcast Alert', icon: Bell, tone: 'orange', onClick: onNotify },
  ];

  return (
    <div className="quick-actions-dock" style={{ position: 'fixed', bottom: '88px', right: '18px', zIndex: 910 }}>
      {open && (
        <div
          className="quick-actions-menu"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            marginBottom: '12px',
            alignItems: 'flex-end',
          }}
        >
          {actions.map((a, idx) => (
            <button
              key={a.id}
              type="button"
              className="quick-action-item apple-spring-pop"
              onClick={() => { a.onClick?.(); setOpen(false); }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                padding: '7px 14px 7px 8px',
                background: 'rgba(255, 255, 255, 0.88)',
                backdropFilter: 'blur(18px) saturate(180%)',
                WebkitBackdropFilter: 'blur(18px) saturate(180%)',
                border: '1px solid rgba(255, 255, 255, 0.75)',
                borderRadius: '16px',
                color: '#1e293b',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 10px 26px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255,255,255,0.8)',
                animationDelay: `${idx * 40}ms`,
              }}
            >
              <AppleIconBadge icon={a.icon} tone={a.tone} size={30} iconSize={15} />
              <span style={{ whiteSpace: 'nowrap' }}>{a.label}</span>
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        className="quick-action-fab main active-haptic"
        onClick={() => setOpen((v) => !v)}
        aria-label="Quick actions dock"
        style={{
          width: '52px',
          height: '52px',
          borderRadius: '18px',
          background: open
            ? 'linear-gradient(145deg, #334155 0%, #0f172a 100%)'
            : 'linear-gradient(145deg, #9a712b 0%, #6b4c1b 100%)',
          border: '1.5px solid rgba(255, 255, 255, 0.75)',
          color: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          boxShadow: open
            ? '0 10px 24px rgba(15, 23, 42, 0.34), inset 0 1px 0 rgba(255,255,255,0.28)'
            : '0 10px 24px rgba(107, 76, 27, 0.38), inset 0 1px 0 rgba(255,255,255,0.35)',
          transition: 'transform 0.36s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.25s ease, box-shadow 0.25s ease',
          transform: open ? 'rotate(90deg) scale(1.04)' : 'rotate(0deg) scale(1)',
        }}
      >
        {open ? <X size={22} strokeWidth={2.5} /> : <Zap size={22} strokeWidth={2.4} />}
      </button>
    </div>
  );
}

