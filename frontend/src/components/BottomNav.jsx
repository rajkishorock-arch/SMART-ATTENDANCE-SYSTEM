import { useState } from 'react';
import { Calendar, Settings, Sparkles, User } from 'lucide-react';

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

/* 4. macOS System Settings Metallic Silver & Dark Recessed Gear Squircle (3rd photo style) */
function AppleSettingsDockIcon({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="macSetOuter" x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#d4d4d8" />
          <stop offset="50%" stopColor="#8e9099" />
          <stop offset="100%" stopColor="#52525b" />
        </linearGradient>
        <radialGradient id="macSetWell" cx="50%" cy="45%" r="52%">
          <stop offset="0%" stopColor="#3f3f46" />
          <stop offset="100%" stopColor="#18181b" />
        </radialGradient>
        <linearGradient id="macSetGear" x1="16" y1="14" x2="48" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#d4d4d8" />
          <stop offset="100%" stopColor="#9ca3af" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#macSetOuter)" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="14.5" stroke="#f4f4f5" strokeOpacity="0.65" strokeWidth="1" />
      <circle cx="32" cy="32" r="22.5" fill="url(#macSetWell)" stroke="#3f3f46" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="10.2" stroke="#71717a" strokeWidth="2.4" strokeDasharray="2.4 2.1" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M30 13h4l.7 3.7a15.2 15.2 0 0 1 3.5 1.4l3.1-2.1 2.8 2.8-2.1 3.1c.6 1.1 1.1 2.3 1.4 3.5l3.7.7v4l-3.7.7a15.2 15.2 0 0 1-1.4 3.5l2.1 3.1-2.8 2.8-3.1-2.1c-1.1.6-2.3 1.1-3.5 1.4l-.7 3.7h-4l-.7-3.7a15.2 15.2 0 0 1-3.5-1.4l-3.1 2.1-2.8-2.8 2.1-3.1a15.2 15.2 0 0 1-1.4-3.5l-3.7-.7v-4l3.7-.7c.3-1.2.8-2.4 1.4-3.5l-2.1-3.1 2.8-2.8 3.1 2.1c1.1-.6 2.3-1.1 3.5-1.4l.7-3.7ZM32 21.8a10.2 10.2 0 1 0 0 20.4 10.2 10.2 0 0 0 0-20.4Z"
        fill="url(#macSetGear)"
      />
      <circle cx="32" cy="32" r="3.2" fill="#27272a" stroke="url(#macSetGear)" strokeWidth="2.2" />
      <path d="M32 21.8v7.2M32 34.8l-6.2 3.6M32 34.8l6.2 3.6" stroke="url(#macSetGear)" strokeWidth="2.6" strokeLinecap="round" />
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
  if (userRole === 'student') {
    const studentItems = [
      {
        key: 'student-attendance',
        label: 'Attendance',
        icon: Calendar,
        activeBg: '#e8effc',
        activeColor: '#3b6fd8',
        idleColor: '#57534e',
      },
      {
        key: 'settings',
        label: 'Settings',
        icon: Settings,
        activeBg: '#f0ebe1',
        activeColor: '#241f16',
        idleColor: '#57534e',
      },
      {
        key: 'ai-assistant',
        label: 'Assistant',
        icon: Sparkles,
        activeBg: '#f3e8ff',
        activeColor: '#9333ea',
        idleColor: '#9333ea',
        isSparkle: true,
      },
      {
        key: 'student-profile',
        label: 'Profile',
        icon: User,
        activeBg: '#f0ebe1',
        activeColor: '#241f16',
        idleColor: '#57534e',
      },
    ];

    return (
      <nav className="bottom-nav student-minimal-dock" aria-label="Main navigation">
        {studentItems.map((item) => {
          const isActive = activeTab === item.key;
          const Icon = item.icon;
          const iconColor = isActive ? item.activeColor : item.idleColor;
          return (
            <button
              key={item.key}
              type="button"
              className={`bottom-nav-item student-minimal-dock-item active-haptic ${isActive ? 'active' : ''}`}
              onClick={() => onNavigate(item.key)}
              aria-label={item.label}
              title={item.label}
              style={{
                position: 'relative',
                zIndex: 2,
                background: 'transparent',
                border: 'none',
                boxShadow: 'none',
                padding: 0,
              }}
            >
              <span
                className="student-minimal-dock-pill"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '56px',
                  height: '42px',
                  borderRadius: '999px',
                  background: isActive ? item.activeBg : 'transparent',
                  color: iconColor,
                  transition: 'all 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <Icon
                  size={22}
                  strokeWidth={isActive ? 2.15 : 1.85}
                  style={{
                    color: iconColor,
                    stroke: iconColor,
                    fill: item.isSparkle ? (isActive ? 'rgba(147, 51, 234, 0.28)' : 'rgba(147, 51, 234, 0.16)') : 'none',
                    transform: 'none',
                  }}
                />
              </span>
            </button>
          );
        })}
      </nav>
    );
  }

  const isControlActive = activeTab === 'control' || activeTab === 'all-features' || ['reports', 'session-history', 'teachers'].includes(activeTab);
  const isTeacherHome = userRole === 'teacher';

  const [hoveredIdx, setHoveredIdx] = useState(null);

  let activeIdx = -1;
  if (activeTab === 'dashboard') activeIdx = 0;
  else if (activeTab === 'students') activeIdx = 1;
  else if (activeTab === 'attendance') activeIdx = 2;
  else if (activeTab === 'settings') activeIdx = 3;
  else if (isControlActive) activeIdx = 4;

  const focusIdx = hoveredIdx !== null ? hoveredIdx : activeIdx;

  // macOS Dock Magnification curve: active/clicked lifts & expands, adjacent neighbors expand smoothly too
  const dockMagnifyStyle = (idx) => {
    const dist = focusIdx === -1 ? 99 : Math.abs(idx - focusIdx);
    let transform = 'translateY(0) scale(0.94)';
    let filter = 'drop-shadow(0 3px 6px rgba(15,23,42,0.18))';
    if (dist === 0) {
      transform = 'translateY(-7px) scale(1.32)';
      filter = 'drop-shadow(0 12px 18px rgba(15,23,42,0.32))';
    } else if (dist === 1) {
      transform = 'translateY(-4px) scale(1.16)';
      filter = 'drop-shadow(0 8px 14px rgba(15,23,42,0.24))';
    } else if (dist === 2) {
      transform = 'translateY(-1px) scale(1.03)';
      filter = 'drop-shadow(0 5px 10px rgba(15,23,42,0.20))';
    }
    return {
      display: 'inline-flex',
      transform,
      filter,
      transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.25s ease',
    };
  };

  return (
    <nav
      className="bottom-nav apple-glass-tabbar"
      aria-label="Main navigation"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'dashboard' ? 'active' : ''}`}
        onClick={() => onNavigate('dashboard')}
        onMouseEnter={() => setHoveredIdx(0)}
        style={{ position: 'relative', zIndex: focusIdx === 0 ? 4 : 2, minHeight: '44px', minWidth: '44px', background: 'transparent', boxShadow: 'none' }}
        aria-label={isTeacherHome ? 'Today Classes' : 'Home'}
        title={isTeacherHome ? 'Today Classes' : 'Home'}
      >
        <span style={dockMagnifyStyle(0)}>
          <AppleHomeDockIcon size={38} />
        </span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'students' ? 'active' : ''}`}
        onClick={() => onNavigate('students')}
        onMouseEnter={() => setHoveredIdx(1)}
        style={{ position: 'relative', zIndex: focusIdx === 1 ? 4 : 2, minHeight: '44px', minWidth: '44px', background: 'transparent', boxShadow: 'none' }}
        aria-label="Students"
        title="Students"
      >
        <span style={dockMagnifyStyle(1)}>
          <AppleStudentsDockIcon size={38} />
        </span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item bottom-nav-scan active-haptic ${activeTab === 'attendance' ? 'active' : ''}`}
        onClick={onScanPress}
        onMouseEnter={() => setHoveredIdx(2)}
        aria-label="Open face scanner"
        title="Face Scanner"
        style={{ position: 'relative', zIndex: focusIdx === 2 ? 4 : 2, minHeight: '44px', minWidth: '44px', background: 'transparent', boxShadow: 'none' }}
      >
        <span style={dockMagnifyStyle(2)} className="apple-camera-live-wrap">
          <AppleCameraDockIcon size={38} />
        </span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'settings' ? 'active' : ''}`}
        onClick={() => onNavigate('settings')}
        onMouseEnter={() => setHoveredIdx(3)}
        style={{ position: 'relative', zIndex: focusIdx === 3 ? 4 : 2, minHeight: '44px', minWidth: '44px', background: 'transparent', boxShadow: 'none' }}
        aria-label="Settings"
        title="Settings"
      >
        <span style={dockMagnifyStyle(3)}>
          <AppleSettingsDockIcon size={38} />
        </span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${isControlActive ? 'active' : ''}`}
        onClick={() => onNavigate('control')}
        onMouseEnter={() => setHoveredIdx(4)}
        style={{ position: 'relative', zIndex: focusIdx === 4 ? 4 : 2, minHeight: '44px', minWidth: '44px', background: 'transparent', boxShadow: 'none' }}
        aria-label="Control Center"
        title="Control Center"
      >
        <span style={dockMagnifyStyle(4)}>
          <AppleControlDockIcon size={38} />
        </span>
      </button>
    </nav>
  );
}
