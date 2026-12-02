import { useState, useEffect, useRef } from 'react';
import {
  Calendar,
  UserCircle,
  Bot,
} from 'lucide-react';

/* Modern Apple SF-Symbols Filled / Duotone icons */
function AppleHomeIcon({ size = 21, color = 'currentColor', filled = false }) {
  return filled ? (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.2 10.4 11.1 3.9a1.4 1.4 0 0 1 1.8 0l7.9 6.5c.45.37.7.92.7 1.5V19a2.2 2.2 0 0 1-2.2 2.2h-4.1a1 1 0 0 1-1-1v-4.2a2.2 2.2 0 0 0-4.4 0v4.2a1 1 0 0 1-1 1H5.2A2.2 2.2 0 0 1 3 19v-7.1c0-.58.25-1.13.7-1.5Z"
        fill={color}
      />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.5 10.6 11.1 4.2a1.4 1.4 0 0 1 1.8 0l7.6 6.4c.3.26.5.64.5 1.05V19a2 2 0 0 1-2 2h-3.8a.8.8 0 0 1-.8-.8v-4.4a2.4 2.4 0 0 0-4.8 0v4.4a.8.8 0 0 1-.8.8H5a2 2 0 0 1-2-2v-7.35c0-.41.2-.79.5-1.05Z"
        fill={color}
        fillOpacity="0.16"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AppleStudentsIcon({ size = 21, color = 'currentColor', filled = false }) {
  return filled ? (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="7.5" r="3.6" fill={color} />
      <path d="M2.6 19.5c0-3.2 2.8-5.4 6.4-5.4s6.4 2.2 6.4 5.4a1 1 0 0 1-1 1H3.6a1 1 0 0 1-1-1Z" fill={color} />
      <circle cx="16.8" cy="8.8" r="2.7" fill={color} fillOpacity="0.82" />
      <path d="M16.5 14.3c2.8.35 4.9 2.2 4.9 5a1 1 0 0 1-1 1h-3.3c.2-.55.3-1.15.3-1.8 0-1.6-.45-3.05-1.2-4.2h.3Z" fill={color} fillOpacity="0.82" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9.2" cy="7.5" r="3.2" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2" />
      <path d="M3.5 19.2c0-2.9 2.5-5 5.7-5s5.7 2.1 5.7 5" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <circle cx="16.5" cy="8.7" r="2.4" stroke={color} strokeWidth="1.9" />
      <path d="M16.2 14.3c2.4.3 4.3 2 4.3 4.5" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function AppleSettingsIcon({ size = 21, color = 'currentColor', filled = false }) {
  return filled ? (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.3 2.6a1.8 1.8 0 0 1 3.4 0l.25.95a1.5 1.5 0 0 0 2.08.96l.87-.44a1.8 1.8 0 0 1 2.4 2.4l-.44.87a1.5 1.5 0 0 0 .96 2.08l.95.25a1.8 1.8 0 0 1 0 3.4l-.95.25a1.5 1.5 0 0 0-.96 2.08l.44.87a1.8 1.8 0 0 1-2.4 2.4l-.87-.44a1.5 1.5 0 0 0-2.08.96l-.25.95a1.8 1.8 0 0 1-3.4 0l-.25-.95a1.5 1.5 0 0 0-2.08-.96l-.87.44a1.8 1.8 0 0 1-2.4-2.4l.44-.87a1.5 1.5 0 0 0-.96-2.08l-.95-.25a1.8 1.8 0 0 1 0-3.4l.95-.25a1.5 1.5 0 0 0 .96-2.08l-.44-.87a1.8 1.8 0 0 1 2.4-2.4l.87.44a1.5 1.5 0 0 0 2.08-.96l.25-.95ZM12 8.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6Z"
        fill={color}
      />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.1" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="2" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c0 .66.39 1.26 1 1.51.16.07.33.1.51.1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.26.39-1.51 1Z"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AppleControlIcon({ size = 21, color = 'currentColor', filled = false }) {
  return filled ? (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="8" height="8" rx="2.6" fill={color} />
      <rect x="13" y="3" width="8" height="8" rx="2.6" fill={color} />
      <rect x="3" y="13" width="8" height="8" rx="2.6" fill={color} />
      <rect x="13" y="13" width="8" height="8" rx="2.6" fill={color} fillOpacity="0.72" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2.2" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2" />
      <rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2.2" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2" />
      <rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2.2" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2" />
      <rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2.2" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2" />
    </svg>
  );
}

function AppleCameraIcon({ size = 24, color = '#ffffff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8.7 4.5a1.8 1.8 0 0 0-1.5.8L6 7H4.2A2.7 2.7 0 0 0 1.5 9.7v8.6A2.7 2.7 0 0 0 4.2 21h15.6a2.7 2.7 0 0 0 2.7-2.7V9.7A2.7 2.7 0 0 0 19.8 7H18l-1.2-1.7a1.8 1.8 0 0 0-1.5-.8H8.7ZM12 10.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Zm0 1.7a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2Z"
        fill={color}
      />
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

  useEffect(() => {
    const handleAnyScroll = () => {
      setIsScrolling(true);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        setIsScrolling(false);
      }, 240);
    };

    window.addEventListener('scroll', handleAnyScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('scroll', handleAnyScroll, { capture: true });
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  if (userRole === 'student') {
    const studentTabs = [
      'student-attendance',
      'settings',
      'ai-assistant',
      'student-profile',
    ];
    const activeIndex = studentTabs.indexOf(activeTab);

    const studentItems = [
      { key: 'student-attendance', label: 'Attendance', icon: Calendar, isCustom: false },
      { key: 'settings', label: 'Settings', icon: AppleSettingsIcon, isCustom: true },
      { key: 'ai-assistant', label: 'Assistant', icon: Bot, isCustom: false },
      { key: 'student-profile', label: 'Profile', icon: UserCircle, isCustom: false },
    ];

    return (
      <nav className={`bottom-nav apple-glass-tabbar ${isScrolling ? 'is-scrolling-hidden' : ''}`} aria-label="Main navigation">
        {activeIndex !== -1 && (
          <div
            className="bottom-nav-pill"
            style={{
              width: 'calc(25% - 10px)',
              left: `calc(${activeIndex * 25}% + 5px)`,
            }}
          />
        )}
        {studentItems.map((item) => {
          const isActive = activeTab === item.key;
          const Icon = item.icon;
          const activeColor = '#634819';
          return (
            <button
              key={item.key}
              type="button"
              className={`bottom-nav-item active-haptic ${isActive ? 'active' : ''}`}
              onClick={() => onNavigate(item.key)}
              style={{ position: 'relative', zIndex: 2, color: isActive ? activeColor : undefined }}
            >
              {item.isCustom ? (
                <Icon size={21} filled={isActive} color={isActive ? activeColor : 'currentColor'} />
              ) : (
                <Icon size={21} strokeWidth={isActive ? 2.4 : 1.9} color={isActive ? activeColor : 'currentColor'} />
              )}
              <span style={isActive ? { color: activeColor, fontWeight: 800 } : undefined}>{item.label}</span>
            </button>
          );
        })}
      </nav>
    );
  }

  const isControlActive = activeTab === 'control' || activeTab === 'all-features' || ['reports', 'session-history', 'teachers'].includes(activeTab);

  let activeIndex = -1;
  if (activeTab === 'dashboard') activeIndex = 0;
  else if (activeTab === 'students') activeIndex = 1;
  else if (activeTab === 'settings') activeIndex = 3;
  else if (isControlActive) activeIndex = 4;

  const isTeacherHome = userRole === 'teacher';
  const activeGold = '#634819';

  return (
    <nav className={`bottom-nav apple-glass-tabbar ${isScrolling ? 'is-scrolling-hidden' : ''}`} aria-label="Main navigation">
      {activeIndex !== -1 && (
        <div
          className="bottom-nav-pill"
          style={{
            width: 'calc(20% - 8px)',
            left: `calc(${activeIndex * 20}% + 4px)`,
          }}
        />
      )}

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'dashboard' ? 'active' : ''}`}
        onClick={() => onNavigate('dashboard')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px', color: activeTab === 'dashboard' ? activeGold : undefined }}
        aria-label={isTeacherHome ? 'Today Classes' : 'Home'}
      >
        {isTeacherHome ? (
          <Calendar size={21} strokeWidth={activeTab === 'dashboard' ? 2.4 : 1.9} color={activeTab === 'dashboard' ? activeGold : 'currentColor'} />
        ) : (
          <AppleHomeIcon size={21} filled={activeTab === 'dashboard'} color={activeTab === 'dashboard' ? activeGold : 'currentColor'} />
        )}
        <span style={activeTab === 'dashboard' ? { color: activeGold, fontWeight: 800 } : undefined}>{isTeacherHome ? 'Today' : 'Home'}</span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'students' ? 'active' : ''}`}
        onClick={() => onNavigate('students')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px', color: activeTab === 'students' ? activeGold : undefined }}
        aria-label="Students"
      >
        <AppleStudentsIcon size={21} filled={activeTab === 'students'} color={activeTab === 'students' ? activeGold : 'currentColor'} />
        <span style={activeTab === 'students' ? { color: activeGold, fontWeight: 800 } : undefined}>Students</span>
      </button>

      <button
        type="button"
        className="bottom-nav-scan active-haptic"
        onClick={onScanPress}
        aria-label="Open face scanner"
        style={{ zIndex: 2, minHeight: '50px', minWidth: '50px' }}
      >
        <AppleCameraIcon size={24} color="#ffffff" />
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'settings' ? 'active' : ''}`}
        onClick={() => onNavigate('settings')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px', color: activeTab === 'settings' ? activeGold : undefined }}
        aria-label="Settings"
      >
        <AppleSettingsIcon size={21} filled={activeTab === 'settings'} color={activeTab === 'settings' ? activeGold : 'currentColor'} />
        <span style={activeTab === 'settings' ? { color: activeGold, fontWeight: 800 } : undefined}>Settings</span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${isControlActive ? 'active' : ''}`}
        onClick={() => onNavigate('control')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px', color: isControlActive ? activeGold : undefined }}
        aria-label="Control Center"
      >
        <AppleControlIcon size={21} filled={isControlActive} color={isControlActive ? activeGold : 'currentColor'} />
        <span style={isControlActive ? { color: activeGold, fontWeight: 800 } : undefined}>Control</span>
      </button>
    </nav>
  );
}
