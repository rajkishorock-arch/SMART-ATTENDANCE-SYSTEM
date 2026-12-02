import {
  Calendar,
  UserCircle,
  Bot,
} from 'lucide-react';
import AppleIconBadge from './common/AppleIconBadge';

/* Modern Apple SF-Symbols-inspired icons */
function AppleHomeIcon({ size = 20, color = 'currentColor', strokeWidth = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.5 10.6 11.1 4.2a1.4 1.4 0 0 1 1.8 0l7.6 6.4c.3.26.5.64.5 1.05V19a2 2 0 0 1-2 2h-3.8a.8.8 0 0 1-.8-.8v-4.4a2.4 2.4 0 0 0-4.8 0v4.4a.8.8 0 0 1-.8.8H5a2 2 0 0 1-2-2v-7.35c0-.41.2-.79.5-1.05Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AppleStudentsIcon({ size = 20, color = 'currentColor', strokeWidth = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9.2" cy="7.5" r="3.2" stroke={color} strokeWidth={strokeWidth} />
      <path d="M3.5 19.2c0-2.9 2.5-5 5.7-5s5.7 2.1 5.7 5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <circle cx="16.5" cy="8.7" r="2.4" stroke={color} strokeWidth={strokeWidth} />
      <path d="M16.2 14.3c2.4.3 4.3 2 4.3 4.5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </svg>
  );
}

function AppleSettingsIcon({ size = 20, color = 'currentColor', strokeWidth = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.1" stroke={color} strokeWidth={strokeWidth} />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c0 .66.39 1.26 1 1.51.16.07.33.1.51.1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.26.39-1.51 1Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AppleControlIcon({ size = 20, color = 'currentColor', strokeWidth = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2.2" stroke={color} strokeWidth={strokeWidth} />
      <rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2.2" stroke={color} strokeWidth={strokeWidth} />
      <rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2.2" stroke={color} strokeWidth={strokeWidth} />
      <rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2.2" stroke={color} strokeWidth={strokeWidth} />
    </svg>
  );
}

function AppleCameraIcon({ size = 24, color = '#ffffff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4.5 7.5h2.2l1.3-2a1.5 1.5 0 0 1 1.25-.67h5.5a1.5 1.5 0 0 1 1.25.67l1.3 2h2.2A2.5 2.5 0 0 1 22 10v8.5A2.5 2.5 0 0 1 19.5 21h-15A2.5 2.5 0 0 1 2 18.5V10a2.5 2.5 0 0 1 2.5-2.5Z"
        stroke={color}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="14" r="3.6" stroke={color} strokeWidth="2.1" />
      <circle cx="17.8" cy="10.4" r="0.9" fill={color} />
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
    const studentTabs = [
      'student-attendance',
      'settings',
      'ai-assistant',
      'student-profile',
    ];
    const activeIndex = studentTabs.indexOf(activeTab);

    const studentItems = [
      { key: 'student-attendance', label: 'Attendance', icon: Calendar, tone: 'blue' },
      { key: 'settings', label: 'Settings', icon: AppleSettingsIcon, tone: 'slate' },
      { key: 'ai-assistant', label: 'Assistant', icon: Bot, tone: 'purple' },
      { key: 'student-profile', label: 'Profile', icon: UserCircle, tone: 'teal' },
    ];

    return (
      <nav className="bottom-nav apple-glass-tabbar" aria-label="Main navigation">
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
          const activeColors = { blue: '#007aff', slate: '#475569', purple: '#9333ea', teal: '#0d9488' };
          const activeColor = activeColors[item.tone] || '#007aff';
          return (
            <button
              key={item.key}
              type="button"
              className={`bottom-nav-item active-haptic ${isActive ? 'active' : ''}`}
              onClick={() => onNavigate(item.key)}
              style={{ position: 'relative', zIndex: 2, color: isActive ? activeColor : undefined }}
            >
              <Icon size={21} strokeWidth={isActive ? 2.4 : 1.9} color={isActive ? activeColor : 'currentColor'} />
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

  const HomeIcon = userRole === 'teacher' ? Calendar : AppleHomeIcon;

  return (
    <nav className="bottom-nav apple-glass-tabbar" aria-label="Main navigation">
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
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px', color: activeTab === 'dashboard' ? '#007aff' : undefined }}
        aria-label={userRole === 'teacher' ? 'Today Classes' : 'Home'}
      >
        <HomeIcon size={21} strokeWidth={activeTab === 'dashboard' ? 2.4 : 1.9} color={activeTab === 'dashboard' ? '#007aff' : 'currentColor'} />
        <span style={activeTab === 'dashboard' ? { color: '#007aff', fontWeight: 800 } : undefined}>{userRole === 'teacher' ? 'Today' : 'Home'}</span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'students' ? 'active' : ''}`}
        onClick={() => onNavigate('students')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px', color: activeTab === 'students' ? '#5856d6' : undefined }}
        aria-label="Students"
      >
        <AppleStudentsIcon size={21} strokeWidth={activeTab === 'students' ? 2.4 : 1.9} color={activeTab === 'students' ? '#5856d6' : 'currentColor'} />
        <span style={activeTab === 'students' ? { color: '#5856d6', fontWeight: 800 } : undefined}>Students</span>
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
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px', color: activeTab === 'settings' ? '#0d9488' : undefined }}
        aria-label="Settings"
      >
        <AppleSettingsIcon size={21} strokeWidth={activeTab === 'settings' ? 2.4 : 1.9} color={activeTab === 'settings' ? '#0d9488' : 'currentColor'} />
        <span style={activeTab === 'settings' ? { color: '#0d9488', fontWeight: 800 } : undefined}>Settings</span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${isControlActive ? 'active' : ''}`}
        onClick={() => onNavigate('control')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px', color: isControlActive ? '#9333ea' : undefined }}
        aria-label="Control Center"
      >
        <AppleControlIcon size={21} strokeWidth={activeTab === 'control' ? 2.4 : 1.9} color={isControlActive ? '#9333ea' : 'currentColor'} />
        <span style={isControlActive ? { color: '#9333ea', fontWeight: 800 } : undefined}>Control</span>
      </button>
    </nav>
  );
}
