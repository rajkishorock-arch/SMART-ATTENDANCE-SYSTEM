import {
  TrendingUp,
  Users,
  Camera,
  LayoutGrid,
  Calendar,
  UserCircle,
  Bot,
  ShieldCheck,
} from 'lucide-react';
import AppleIconBadge from './common/AppleIconBadge';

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
      { key: 'settings', label: 'Settings', icon: ShieldCheck, tone: 'slate' },
      { key: 'ai-assistant', label: 'Assistant', icon: Bot, tone: 'purple' },
      { key: 'student-profile', label: 'Profile', icon: UserCircle, tone: 'teal' },
    ];

    return (
      <nav className="bottom-nav apple-glass-tabbar" aria-label="Main navigation">
        {activeIndex !== -1 && (
          <div
            className="bottom-nav-pill"
            style={{
              width: 'calc(25% - 12px)',
              left: `calc(${activeIndex * 25}% + 6px)`,
            }}
          />
        )}
        {studentItems.map((item) => {
          const isActive = activeTab === item.key;
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              className={`bottom-nav-item active-haptic ${isActive ? 'active' : ''}`}
              onClick={() => onNavigate(item.key)}
              style={{ position: 'relative', zIndex: 2 }}
            >
              {isActive ? (
                <AppleIconBadge icon={Icon} tone={item.tone} size={26} iconSize={14} className="apple-nav-active-badge" />
              ) : (
                <Icon size={20} strokeWidth={2} />
              )}
              <span>{item.label}</span>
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

  const HomeIcon = userRole === 'teacher' ? Calendar : TrendingUp;

  return (
    <nav className="bottom-nav apple-glass-tabbar" aria-label="Main navigation">
      {activeIndex !== -1 && (
        <div
          className="bottom-nav-pill"
          style={{
            width: 'calc(20% - 10px)',
            left: `calc(${activeIndex * 20}% + 5px)`,
          }}
        />
      )}

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'dashboard' ? 'active' : ''}`}
        onClick={() => onNavigate('dashboard')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px' }}
        aria-label={userRole === 'teacher' ? 'Today Classes' : 'Home'}
      >
        {activeTab === 'dashboard' ? (
          <AppleIconBadge icon={HomeIcon} tone="blue" size={26} iconSize={14} />
        ) : (
          <HomeIcon size={20} strokeWidth={2} />
        )}
        <span>{userRole === 'teacher' ? 'Today' : 'Home'}</span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'students' ? 'active' : ''}`}
        onClick={() => onNavigate('students')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px' }}
        aria-label="Students"
      >
        {activeTab === 'students' ? (
          <AppleIconBadge icon={Users} tone="indigo" size={26} iconSize={14} />
        ) : (
          <Users size={20} strokeWidth={2} />
        )}
        <span>Students</span>
      </button>

      <button
        type="button"
        className="bottom-nav-scan active-haptic"
        onClick={onScanPress}
        aria-label="Open face scanner"
        style={{ zIndex: 2, minHeight: '50px', minWidth: '50px' }}
      >
        <Camera size={24} strokeWidth={2.2} color="#ffffff" />
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${activeTab === 'settings' ? 'active' : ''}`}
        onClick={() => onNavigate('settings')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px' }}
        aria-label="Settings"
      >
        {activeTab === 'settings' ? (
          <AppleIconBadge icon={ShieldCheck} tone="teal" size={26} iconSize={14} />
        ) : (
          <ShieldCheck size={20} strokeWidth={2} />
        )}
        <span>Settings</span>
      </button>

      <button
        type="button"
        className={`bottom-nav-item active-haptic ${isControlActive ? 'active' : ''}`}
        onClick={() => onNavigate('control')}
        style={{ position: 'relative', zIndex: 2, minHeight: '44px', minWidth: '44px' }}
        aria-label="Control Center"
      >
        {isControlActive ? (
          <AppleIconBadge icon={LayoutGrid} tone="purple" size={26} iconSize={14} />
        ) : (
          <LayoutGrid size={20} strokeWidth={2} />
        )}
        <span>Control</span>
      </button>
    </nav>
  );
}
