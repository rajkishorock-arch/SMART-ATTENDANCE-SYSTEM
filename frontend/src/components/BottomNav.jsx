import { useState, useEffect, useRef } from 'react';
import {
  Calendar,
  UserCircle,
  Bot,
} from 'lucide-react';
import AppleIconBadge from './common/AppleIconBadge';

/* Modern Apple SF-Symbols Filled icons */
function AppleHomeIcon({ size = 15, color = '#ffffff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.2 10.4 11.1 3.9a1.4 1.4 0 0 1 1.8 0l7.9 6.5c.45.37.7.92.7 1.5V19a2.2 2.2 0 0 1-2.2 2.2h-4.1a1 1 0 0 1-1-1v-4.2a2.2 2.2 0 0 0-4.4 0v4.2a1 1 0 0 1-1 1H5.2A2.2 2.2 0 0 1 3 19v-7.1c0-.58.25-1.13.7-1.5Z"
        fill={color}
      />
    </svg>
  );
}

function AppleStudentsIcon({ size = 15, color = '#ffffff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="7.5" r="3.6" fill={color} />
      <path d="M2.6 19.5c0-3.2 2.8-5.4 6.4-5.4s6.4 2.2 6.4 5.4a1 1 0 0 1-1 1H3.6a1 1 0 0 1-1-1Z" fill={color} />
      <circle cx="16.8" cy="8.8" r="2.7" fill={color} fillOpacity="0.82" />
      <path d="M16.5 14.3c2.8.35 4.9 2.2 4.9 5a1 1 0 0 1-1 1h-3.3c.2-.55.3-1.15.3-1.8 0-1.6-.45-3.05-1.2-4.2h.3Z" fill={color} fillOpacity="0.82" />
    </svg>
  );
}

function AppleSettingsIcon({ size = 15, color = '#ffffff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.3 2.6a1.8 1.8 0 0 1 3.4 0l.25.95a1.5 1.5 0 0 0 2.08.96l.87-.44a1.8 1.8 0 0 1 2.4 2.4l-.44.87a1.5 1.5 0 0 0 .96 2.08l.95.25a1.8 1.8 0 0 1 0 3.4l-.95.25a1.5 1.5 0 0 0-.96 2.08l.44.87a1.8 1.8 0 0 1-2.4 2.4l-.87-.44a1.5 1.5 0 0 0-2.08.96l-.25.95a1.8 1.8 0 0 1-3.4 0l-.25-.95a1.5 1.5 0 0 0-2.08-.96l-.87.44a1.8 1.8 0 0 1-2.4-2.4l.44-.87a1.5 1.5 0 0 0-.96-2.08l-.95-.25a1.8 1.8 0 0 1 0-3.4l.95-.25a1.5 1.5 0 0 0 .96-2.08l-.44-.87a1.8 1.8 0 0 1 2.4-2.4l.87.44a1.5 1.5 0 0 0 2.08-.96l.25-.95ZM12 8.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6Z"
        fill={color}
      />
    </svg>
  );
}

function AppleControlIcon({ size = 15, color = '#ffffff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="8" height="8" rx="2.6" fill={color} />
      <rect x="13" y="3" width="8" height="8" rx="2.6" fill={color} />
      <rect x="3" y="13" width="8" height="8" rx="2.6" fill={color} />
      <rect x="13" y="13" width="8" height="8" rx="2.6" fill={color} fillOpacity="0.72" />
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
    const studentItems = [
      { key: 'student-attendance', label: 'Attendance', icon: Calendar, tone: 'blue' },
      { key: 'settings', label: 'Settings', icon: AppleSettingsIcon, tone: 'slate' },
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
              <AppleIconBadge
                icon={item.icon}
                tone={item.tone}
                size={40}
                iconSize={21}
                style={{
                  borderRadius: '13px',
                  opacity: isActive ? 1 : 0.86,
                  transform: isActive ? 'translateY(-4px) scale(1.12)' : 'scale(1)',
                  transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease',
                }}
              />
              {isActive && <span className="apple-dock-dot" />}
            </button>
          );
        })}
      </nav>
    );
  }

  const isControlActive = activeTab === 'control' || activeTab === 'all-features' || ['reports', 'session-history', 'teachers'].includes(activeTab);
  const isTeacherHome = userRole === 'teacher';
  const HomeIcon = isTeacherHome ? Calendar : AppleHomeIcon;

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
        <AppleIconBadge
          icon={HomeIcon}
          tone="blue"
          size={40}
          iconSize={21}
          style={{
            borderRadius: '13px',
            opacity: activeTab === 'dashboard' ? 1 : 0.86,
            transform: activeTab === 'dashboard' ? 'translateY(-4px) scale(1.12)' : 'scale(1)',
            transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease',
          }}
        />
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
        <AppleIconBadge
          icon={AppleStudentsIcon}
          tone="indigo"
          size={40}
          iconSize={21}
          style={{
            borderRadius: '13px',
            opacity: activeTab === 'students' ? 1 : 0.86,
            transform: activeTab === 'students' ? 'translateY(-4px) scale(1.12)' : 'scale(1)',
            transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease',
          }}
        />
        {activeTab === 'students' && <span className="apple-dock-dot" />}
      </button>

      <button
        type="button"
        className="bottom-nav-scan active-haptic"
        onClick={onScanPress}
        aria-label="Open face scanner"
        title="Face Scanner"
        style={{ zIndex: 2, minHeight: '52px', minWidth: '52px' }}
      >
        <AppleCameraIcon size={26} color="#ffffff" />
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'settings' ? 'active' : ''}`}
        onClick={() => onNavigate('settings')}
        style={{ position: 'relative', zIndex: 2, minHeight: '46px', minWidth: '46px' }}
        aria-label="Settings"
        title="Settings"
      >
        <AppleIconBadge
          icon={AppleSettingsIcon}
          tone="slate"
          size={40}
          iconSize={21}
          style={{
            borderRadius: '13px',
            opacity: activeTab === 'settings' ? 1 : 0.86,
            transform: activeTab === 'settings' ? 'translateY(-4px) scale(1.12)' : 'scale(1)',
            transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease',
          }}
        />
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
        <AppleIconBadge
          icon={AppleControlIcon}
          tone="purple"
          size={40}
          iconSize={21}
          style={{
            borderRadius: '13px',
            opacity: isControlActive ? 1 : 0.86,
            transform: isControlActive ? 'translateY(-4px) scale(1.12)' : 'scale(1)',
            transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease',
          }}
        />
        {isControlActive && <span className="apple-dock-dot" />}
      </button>
    </nav>
  );
}
