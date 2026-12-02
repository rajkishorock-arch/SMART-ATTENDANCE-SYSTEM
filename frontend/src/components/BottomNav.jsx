import { useState, useEffect, useRef } from 'react';
import { Calendar, UserCircle, Bot } from 'lucide-react';
import AppleIconBadge from './common/AppleIconBadge';

/* 1. Apple HomeKit Concentric Orange-Yellow House */
function AppleHomeDockIcon({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" rx="15" fill="#ffffff" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="14.5" stroke="#e5e7eb" strokeWidth="1" />
      <path d="M9 28.5 31 10.5a1.6 1.6 0 0 1 2 0l10 8.2V14.5h6.5v9.5l5.5 4.5a1.2 1.2 0 0 1-.8 2.1H52v21.2a2.2 2.2 0 0 1-2.2 2.2H14.2A2.2 2.2 0 0 1 12 51.8V30.6H9.8a1.2 1.2 0 0 1-.8-2.1Z" fill="#f58200" />
      <path d="M15.5 30.2 32 16.8l16.5 13.4v18.4a1.6 1.6 0 0 1-1.6 1.6H17.1a1.6 1.6 0 0 1-1.6-1.6V30.2Z" fill="#faa31b" />
      <path d="M20.5 32.2 32 22.8l11.5 9.4v13.6a1.2 1.2 0 0 1-1.2 1.2H21.7a1.2 1.2 0 0 1-1.2-1.2V32.2Z" fill="#ffc233" />
      <path d="M25.5 34.4 32 29l6.5 5.4v8.8a.9.9 0 0 1-.9.9H26.4a.9.9 0 0 1-.9-.9v-8.8Z" fill="#ffe169" />
    </svg>
  );
}

/* 2. Apple Education / Students Blue Graduation Cap Squircle */
function AppleStudentsDockIcon({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="stuCapBg" x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#52c5ff" />
          <stop offset="100%" stopColor="#286cf5" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#stuCapBg)" />
      <path d="M32 17 11 26.5 32 36l21-9.5L32 17Z" fill="#ffffff" />
      <path d="M20 33.5v8.2c0 3.3 5.4 6.3 12 6.3s12-3 12-6.3v-8.2L32 39l-12-5.5Z" fill="#ffffff" />
      <path d="M32 26.5 21 31.5v10.5" stroke="#2f7cf6" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="26.5" r="2.1" fill="#2f7cf6" />
      <rect x="19.3" y="42.5" width="3.4" height="6.8" rx="1.7" fill="#ffffff" />
    </svg>
  );
}

/* 3. Apple Realistic Optical Camera Lens Squircle */
function AppleCameraDockIcon({ size = 54 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="camBody" x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f5f5f7" />
          <stop offset="100%" stopColor="#d1d1d6" />
        </linearGradient>
        <radialGradient id="camGlass" cx="44%" cy="42%" r="55%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="35%" stopColor="#3b2f8f" />
          <stop offset="72%" stopColor="#171928" />
          <stop offset="100%" stopColor="#090a10" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#camBody)" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="15.5" stroke="#ffffff" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="22.5" fill="#2c2d31" />
      <circle cx="32" cy="32" r="18.5" fill="#17181c" stroke="#45474e" strokeWidth="1.4" />
      <circle cx="32" cy="32" r="13.8" fill="url(#camGlass)" />
      <ellipse cx="27.5" cy="27.5" rx="4.2" ry="3.2" transform="rotate(-25 27.5 27.5)" fill="#e0f2fe" opacity="0.85" />
      <circle cx="36.5" cy="36.5" r="2.2" fill="#818cf8" opacity="0.55" />
    </svg>
  );
}

/* 4. Apple Dark Metallic Settings Gear Squircle */
function AppleSettingsDockIcon({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="setBg" x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3a3a3f" />
          <stop offset="100%" stopColor="#121215" />
        </linearGradient>
        <linearGradient id="setGear" x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="55%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#setBg)" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="14.5" stroke="#52525b" strokeWidth="1" />
      <circle cx="32" cy="32" r="10.2" stroke="#64748b" strokeWidth="2.4" strokeDasharray="2.5 2.2" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M29.7 11.5h4.6l.8 4.2a16.8 16.8 0 0 1 3.9 1.6l3.5-2.4 3.3 3.3-2.4 3.5c.7 1.2 1.2 2.5 1.6 3.9l4.2.8v4.6l-4.2.8a16.8 16.8 0 0 1-1.6 3.9l2.4 3.5-3.3 3.3-3.5-2.4c-1.2.7-2.5 1.2-3.9 1.6l-.8 4.2h-4.6l-.8-4.2a16.8 16.8 0 0 1-3.9-1.6l-3.5 2.4-3.3-3.3 2.4-3.5a16.8 16.8 0 0 1-1.6-3.9l-4.2-.8v-4.6l4.2-.8c.4-1.4.9-2.7 1.6-3.9l-2.4-3.5 3.3-3.3 3.5 2.4c1.2-.7 2.5-1.2 3.9-1.6l.8-4.2ZM32 20.8a11.2 11.2 0 1 0 0 22.4 11.2 11.2 0 0 0 0-22.4Z"
        fill="url(#setGear)"
      />
      <circle cx="32" cy="32" r="3.4" fill="#18181b" stroke="url(#setGear)" strokeWidth="2.4" />
      <path d="M32 20.8v8M32 35l-6.8 4M32 35l6.8 4" stroke="url(#setGear)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/* 5. Apple Control Center Dual Toggles Squircle */
function AppleControlDockIcon({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="ctrlBg" x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e5e7eb" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#ctrlBg)" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="14.5" stroke="#d1d5db" strokeWidth="1" />
      <rect x="12" y="13.5" width="40" height="16" rx="8" fill="#c7c7cc" />
      <circle cx="20" cy="21.5" r="6.2" fill="#ffffff" />
      <rect x="12" y="34.5" width="40" height="16" rx="8" fill="#007aff" />
      <circle cx="44" cy="42.5" r="6.2" fill="#ffffff" />
    </svg>
  );
}

export default function BottomNav({
  userRole,
  activeTab,
  onNavigate,
  onScanPress,
}) {
  const [isScrolling, setIsScrolling] = useState(false);
  const scrollTimerRef = useRef(null);
  const userScrollIntentRef = useRef(0);

  useEffect(() => {
    setIsScrolling(false);
    userScrollIntentRef.current = 0;
  }, [activeTab]);

  useEffect(() => {
    const markUserScrollIntent = () => {
      userScrollIntentRef.current = Date.now();
    };

    const handleAnyScroll = () => {
      // Ignore programmatic scrollTo(0,0) on tab clicks; only hide on real wheel/touch scroll
      if (Date.now() - userScrollIntentRef.current > 450) return;
      setIsScrolling(true);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        setIsScrolling(false);
      }, 240);
    };

    window.addEventListener('wheel', markUserScrollIntent, { passive: true, capture: true });
    window.addEventListener('touchmove', markUserScrollIntent, { passive: true, capture: true });
    window.addEventListener('scroll', handleAnyScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('wheel', markUserScrollIntent, { capture: true });
      window.removeEventListener('touchmove', markUserScrollIntent, { capture: true });
      window.removeEventListener('scroll', handleAnyScroll, { capture: true });
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  if (userRole === 'student') {
    const studentItems = [
      { key: 'student-attendance', label: 'Attendance', icon: Calendar, tone: 'blue' },
      { key: 'settings', label: 'Settings', isCustomSettings: true },
      { key: 'ai-assistant', label: 'Assistant', icon: Bot, tone: 'purple' },
      { key: 'student-profile', label: 'Profile', icon: UserCircle, tone: 'pink' },
    ];

    return (
      <nav className={`bottom-nav apple-glass-tabbar ${isScrolling ? 'is-scrolling-hidden' : ''}`} aria-label="Main navigation">
        {studentItems.map((item) => {
          const isActive = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={`bottom-nav-item active-haptic ${isActive ? 'active' : ''}`}
              onClick={() => onNavigate(item.key)}
              aria-label={item.label}
              title={item.label}
              style={{ position: 'relative', zIndex: 2 }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  transform: isActive ? 'translateY(-4px) scale(1.1)' : 'scale(1)',
                  transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1)',
                  filter: isActive ? 'drop-shadow(0 6px 12px rgba(15,23,42,0.22))' : 'drop-shadow(0 2px 5px rgba(15,23,42,0.12))',
                }}
              >
                {item.isCustomSettings ? (
                  <AppleSettingsDockIcon size={42} />
                ) : (
                  <AppleIconBadge icon={item.icon} tone={item.tone} size={42} iconSize={21} style={{ borderRadius: '13px' }} />
                )}
              </span>
              {isActive && <span className="apple-dock-dot" />}
            </button>
          );
        })}
      </nav>
    );
  }

  const isControlActive = activeTab === 'control' || activeTab === 'all-features' || ['reports', 'session-history', 'teachers'].includes(activeTab);
  const isTeacherHome = userRole === 'teacher';

  const dockIconStyle = (active) => ({
    display: 'inline-flex',
    transform: active ? 'translateY(-4px) scale(1.1)' : 'scale(1)',
    transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.25s ease',
    filter: active ? 'drop-shadow(0 6px 12px rgba(15,23,42,0.24))' : 'drop-shadow(0 2px 5px rgba(15,23,42,0.12))',
  });

  return (
    <nav className={`bottom-nav apple-glass-tabbar ${isScrolling ? 'is-scrolling-hidden' : ''}`} aria-label="Main navigation">
      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'dashboard' ? 'active' : ''}`}
        onClick={() => onNavigate('dashboard')}
        style={{ position: 'relative', zIndex: 2, minHeight: '46px', minWidth: '46px' }}
        aria-label={isTeacherHome ? 'Today Classes' : 'Home'}
        title={isTeacherHome ? 'Today Classes' : 'Home'}
      >
        <span style={dockIconStyle(activeTab === 'dashboard')}>
          <AppleHomeDockIcon size={42} />
        </span>
        {activeTab === 'dashboard' && <span className="apple-dock-dot" />}
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'students' ? 'active' : ''}`}
        onClick={() => onNavigate('students')}
        style={{ position: 'relative', zIndex: 2, minHeight: '46px', minWidth: '46px' }}
        aria-label="Students"
        title="Students"
      >
        <span style={dockIconStyle(activeTab === 'students')}>
          <AppleStudentsDockIcon size={42} />
        </span>
        {activeTab === 'students' && <span className="apple-dock-dot" />}
      </button>

      <button
        type="button"
        className="bottom-nav-scan active-haptic"
        onClick={onScanPress}
        aria-label="Open face scanner"
        title="Face Scanner"
        style={{ zIndex: 2, minHeight: '54px', minWidth: '54px' }}
      >
        <AppleCameraDockIcon size={54} />
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'settings' ? 'active' : ''}`}
        onClick={() => onNavigate('settings')}
        style={{ position: 'relative', zIndex: 2, minHeight: '46px', minWidth: '46px' }}
        aria-label="Settings"
        title="Settings"
      >
        <span style={dockIconStyle(activeTab === 'settings')}>
          <AppleSettingsDockIcon size={42} />
        </span>
        {activeTab === 'settings' && <span className="apple-dock-dot" />}
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${isControlActive ? 'active' : ''}`}
        onClick={() => onNavigate('control')}
        style={{ position: 'relative', zIndex: 2, minHeight: '46px', minWidth: '46px' }}
        aria-label="Control Center"
        title="Control Center"
      >
        <span style={dockIconStyle(isControlActive)}>
          <AppleControlDockIcon size={42} />
        </span>
        {isControlActive && <span className="apple-dock-dot" />}
      </button>
    </nav>
  );
}
