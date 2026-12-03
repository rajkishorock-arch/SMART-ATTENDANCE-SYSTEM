import { useMemo } from 'react';
import {
  ShieldAlert,
  ScanFace,
  Calendar,
  Monitor,
  AlertOctagon,
  Globe,
  DollarSign,
  BarChart3,
  History,
  FileSpreadsheet,
  Users,
  Camera,
  ShieldCheck,
  UserCircle,
  Bot,
  ChevronRight,
  LogOut,
  TrendingUp,
  Megaphone,
} from 'lucide-react';
import { useDesktopSplit } from '../hooks/useDesktopSplit';

export default function ControlCenterView({
  userRole,
  onNavigate,
  onLogout,
  playCyberSound = () => {},
  triggerHaptic = () => {},
}) {
  // Ordered strictly from highest-frequency daily workflows at top to occasional hardware/system config at bottom
  const rawSections = useMemo(() => [
    {
      id: 'daily_core',
      title: 'Daily Attendance & Core',
      items: [
        {
          id: 'attendance',
          label: 'Face Attendance Scanner',
          icon: Camera,
          iconColor: '#785927',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'student-attendance',
          label: 'My Attendance & Logs',
          icon: TrendingUp,
          iconColor: '#785927',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          roles: ['student'],
        },
        {
          id: 'dashboard',
          label: 'Home Dashboard',
          icon: TrendingUp,
          iconColor: '#785927',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'logs',
          label: 'Attendance Logs & Registers',
          icon: FileSpreadsheet,
          iconColor: '#16a34a',
          iconBg: '#f0fdf4',
          iconBorder: '#bbf7d0',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'session-history',
          label: 'Class Session History',
          icon: History,
          iconColor: '#059669',
          iconBg: '#ecfdf5',
          iconBorder: '#a7f3d0',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'calendar',
          label: 'Academic Calendar & Schedules',
          icon: Calendar,
          iconColor: '#785927',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          roles: ['admin', 'teacher', 'student'],
        },
      ],
    },
    {
      id: 'reviews_alerts',
      title: 'Reviews, Reports & Notices',
      items: [
        {
          id: 'face-review',
          label: 'Face Match Verification Queue',
          icon: ScanFace,
          iconColor: '#7c3aed',
          iconBg: '#f5f3ff',
          iconBorder: '#ddd6fe',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'disputes',
          label: 'Disputes & Corrections',
          icon: ShieldAlert,
          iconColor: '#dc2626',
          iconBg: '#fef2f2',
          iconBorder: '#fecaca',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'reports',
          label: 'Reports & Shortage Analytics',
          icon: BarChart3,
          iconColor: '#80602c',
          iconBg: '#f0f9ff',
          iconBorder: '#bae6fd',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'broadcast',
          label: 'Campus Broadcast & Notices',
          icon: Megaphone,
          iconColor: '#785927',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          roles: ['admin', 'teacher', 'student', 'parent'],
        },
        {
          id: 'interventions',
          label: 'Attendance Interventions',
          icon: AlertOctagon,
          iconColor: '#d97706',
          iconBg: '#fffbeb',
          iconBorder: '#fde68a',
          roles: ['admin', 'teacher'],
        },
      ],
    },
    {
      id: 'directories',
      title: 'Directories & People',
      items: [
        {
          id: 'students',
          label: 'Students Directory',
          icon: Users,
          iconColor: '#785927',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'teachers',
          label: 'Teachers & Faculty Directory',
          icon: Users,
          iconColor: '#db2777',
          iconBg: '#fdf2f8',
          iconBorder: '#fbcfe8',
          roles: ['admin'],
        },
        {
          id: 'student-profile',
          label: 'My Profile & Account',
          icon: UserCircle,
          iconColor: '#7c3aed',
          iconBg: '#f5f3ff',
          iconBorder: '#ddd6fe',
          roles: ['admin', 'teacher', 'student'],
        },
        {
          id: 'ai-assistant',
          label: 'Campus Help Assistant',
          icon: Bot,
          iconColor: '#785927',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          roles: ['admin', 'teacher', 'student'],
        },
      ],
    },
    {
      id: 'system_fleet',
      title: 'Hardware, Integrations & Settings',
      items: [
        {
          id: 'devices',
          label: 'Kiosk & Sensor Fleet',
          icon: Monitor,
          iconColor: '#80602c',
          iconBg: '#f0f9ff',
          iconBorder: '#bae6fd',
          roles: ['admin'],
        },
        {
          id: 'payroll',
          label: 'Staff Attendance & Payroll',
          icon: DollarSign,
          iconColor: '#059669',
          iconBg: '#ecfdf5',
          iconBorder: '#a7f3d0',
          roles: ['admin', 'teacher'],
        },
        {
          id: 'lms',
          label: 'SIS & Enterprise LMS Sync',
          icon: Globe,
          iconColor: '#8b5cf6',
          iconBg: '#f5f3ff',
          iconBorder: '#ddd6fe',
          roles: ['admin'],
        },
        {
          id: 'settings',
          label: 'Security & System Settings Hub',
          icon: ShieldCheck,
          iconColor: '#684c20',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          roles: ['admin', 'teacher', 'student'],
        },
      ],
    },
  ], []);

  const visibleSections = useMemo(
    () =>
      rawSections
        .map((sec) => ({
          ...sec,
          items: sec.items.filter((item) => item.roles.includes(userRole)),
        }))
        .filter((sec) => sec.items.length > 0),
    [rawSections, userRole]
  );

  const handleItemClick = (id) => {
    playCyberSound('click');
    triggerHaptic();
    onNavigate(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isDesktopSplit = useDesktopSplit();

  return (
    <div
      className="control-center-dedicated-view golden-os-page-bottom-safe"
      style={
        isDesktopSplit
          ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '16px', alignItems: 'start' }
          : { display: 'flex', flexDirection: 'column', gap: '14px' }
      }
    >
      {visibleSections.map((section) => (
        <div
          key={section.id}
          className="golden-os-list-shell"
          style={{
            borderRadius: '18px',
            boxShadow: '0 4px 14px rgba(89, 64, 25, 0.05)',
          }}
        >
          <div
            style={{
              padding: '14px 16px 10px',
              fontSize: '0.98rem',
              fontWeight: 800,
              color: '#25231f',
              borderBottom: '1px solid #f2ead9',
              background: '#fffdf9',
            }}
          >
            {section.title}
          </div>

          {section.items.map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="golden-os-list-row"
                onClick={() => handleItemClick(item.id)}
                style={{
                  borderBottom: idx < section.items.length - 1 ? '1px solid #f2ead9' : 'none',
                }}
              >
                <span
                  className="golden-os-avatar"
                  style={{
                    background: item.iconColor || '#007aff',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#ffffff',
                    boxShadow: '0 3px 8px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.32)',
                  }}
                >
                  <Icon size={17} strokeWidth={2.2} color="#ffffff" />
                </span>
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    textAlign: 'left',
                    fontSize: '0.9rem',
                    fontWeight: 700,
                    color: '#25231f',
                    lineHeight: 1.3,
                  }}
                >
                  {item.label}
                </span>
                <ChevronRight size={16} color="#9e9689" style={{ flexShrink: 0 }} />
              </button>
            );
          })}
        </div>
      ))}

      {/* Footer Sign Out Action */}
      <div style={{ marginTop: '2px', width: '100%' }}>
        <button
          type="button"
          onClick={() => {
            playCyberSound('click');
            triggerHaptic();
            onLogout();
          }}
          className="golden-os-signout-btn active-haptic"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
            <span className="golden-os-signout-icon">
              <LogOut size={16} />
            </span>
            <span>Sign Out</span>
          </span>
          <span className="golden-os-signout-pill">End Session</span>
        </button>
      </div>
    </div>
  );
}
