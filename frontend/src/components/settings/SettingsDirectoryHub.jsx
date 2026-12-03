import {
  ShieldCheck,
  UserCheck,
  UserPlus,
  BookOpen,
  ArrowUpCircle,
  FileCheck2,
  Building2,
  Sliders,
  ChevronRight
} from 'lucide-react';
import { getActiveTenantSlug as getTenantSlugUtil } from '../../utils/tenantConfig';
import { useDesktopSplit } from '../../hooks/useDesktopSplit';

export default function SettingsDirectoryHub({
  setActiveSubSetting,
  openTeachers,
  openMyProfile,
  playCyberSound,
  userRole,
  currentUser,
  getActiveTenantSlug,
  fetchAdminLeaves,
  adminLeaveRequests = []
}) {
  const activeTenantSlug = getActiveTenantSlug ? getActiveTenantSlug() : getTenantSlugUtil();
  const pendingLeavesCount = (adminLeaveRequests || []).filter(r => r?.status === 'Pending').length;
  const isDesktopSplit = useDesktopSplit();

  // Ordered by frequency of operational use: daily approvals/biometrics/security -> academics/staff -> account & system
  const sections = [
    {
      id: 'operations_security',
      title: 'Daily Approvals & Security',
      items: [
        {
          id: 'leave_management',
          label: 'Leave Management',
          icon: FileCheck2,
          iconColor: '#059669',
          iconBg: '#ecfdf5',
          iconBorder: '#a7f3d0',
          badge: pendingLeavesCount > 0 ? `${pendingLeavesCount} Pending` : null,
          badgeBg: '#fef2f2',
          badgeColor: '#dc2626',
          badgeBorder: '#fecaca',
          visible: userRole !== 'student',
          onClick: () => {
            setActiveSubSetting('leave_management');
            if (fetchAdminLeaves) fetchAdminLeaves();
            if (playCyberSound) playCyberSound('click');
          }
        },
        {
          id: 'advanced',
          label: 'Face & Biometrics',
          icon: Sliders,
          iconColor: '#059669',
          iconBg: '#ecfdf5',
          iconBorder: '#a7f3d0',
          visible: userRole !== 'student',
          onClick: () => {
            setActiveSubSetting('advanced');
            if (playCyberSound) playCyberSound('click');
          }
        },
        {
          id: 'geofencing',
          label: 'Campus Security & Geofence',
          icon: ShieldCheck,
          iconColor: '#684c20',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          visible: userRole === 'admin',
          onClick: () => {
            setActiveSubSetting('geofencing');
            if (playCyberSound) playCyberSound('click');
          }
        }
      ]
    },
    {
      id: 'academics_staff',
      title: 'Academics & Administration',
      items: [
        {
          id: 'teachers',
          label: 'Teachers & Subjects',
          icon: BookOpen,
          iconColor: '#684c20',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          visible: userRole === 'admin',
          onClick: openTeachers
        },
        {
          id: 'departments',
          label: 'Departments & Branches',
          icon: BookOpen,
          iconColor: '#d97706',
          iconBg: '#fffbeb',
          iconBorder: '#fde68a',
          visible: userRole === 'admin',
          onClick: () => {
            setActiveSubSetting('departments');
            if (playCyberSound) playCyberSound('click');
          }
        },
        {
          id: 'admins',
          label: 'Staff & Administrator Accounts',
          icon: UserPlus,
          iconColor: '#785927',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          visible: userRole === 'admin',
          onClick: () => {
            setActiveSubSetting('admins');
            if (playCyberSound) playCyberSound('click');
          }
        }
      ]
    },
    {
      id: 'account_system',
      title: 'Account & System',
      items: [
        {
          id: 'profile',
          label: 'My Profile & Account',
          icon: UserCheck,
          iconColor: '#7c3aed',
          iconBg: '#f5f3ff',
          iconBorder: '#ddd6fe',
          visible: true,
          onClick: () => {
            if (openMyProfile) openMyProfile();
            else setActiveSubSetting('profile');
            if (playCyberSound) playCyberSound('click');
          }
        },
        {
          id: 'multitenant',
          label: 'Campus & Institution Registry',
          icon: Building2,
          iconColor: '#7c3aed',
          iconBg: '#f5f3ff',
          iconBorder: '#ddd6fe',
          visible: userRole === 'admin' && activeTenantSlug === 'default' && Number(currentUser?.institution_id) === 1,
          onClick: () => {
            setActiveSubSetting('multitenant');
            if (playCyberSound) playCyberSound('click');
          }
        },
        {
          id: 'app_version',
          label: 'App Version',
          icon: ArrowUpCircle,
          iconColor: '#684c20',
          iconBg: '#faf5ea',
          iconBorder: '#dfcfaf',
          visible: true,
          onClick: () => {
            setActiveSubSetting('app_version');
            if (playCyberSound) playCyberSound('click');
          }
        }
      ]
    }
  ]
    .map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => item.visible)
    }))
    .filter((sec) => sec.items.length > 0);

  return (
    <div
      className="settings-directory-dedicated-view golden-os-page-bottom-safe"
      style={
        isDesktopSplit
          ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '16px', alignItems: 'start' }
          : { display: 'flex', flexDirection: 'column', gap: '14px' }
      }
    >
      {sections.map((section) => (
        <div
          key={section.id}
          className="golden-os-list-shell"
          style={{
            borderRadius: '18px',
            boxShadow: '0 4px 14px rgba(89, 64, 25, 0.05)'
          }}
        >
          <div
            style={{
              padding: '14px 16px 10px',
              fontSize: '0.98rem',
              fontWeight: 800,
              color: '#25231f',
              borderBottom: '1px solid #f2ead9',
              background: '#fffdf9'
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
                onClick={item.onClick}
                style={{
                  borderBottom: idx < section.items.length - 1 ? '1px solid #f2ead9' : 'none'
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
                    lineHeight: 1.3
                  }}
                >
                  {item.label}
                </span>
                {item.badge && (
                  <span
                    style={{
                      background: item.badgeBg,
                      border: `1px solid ${item.badgeBorder}`,
                      color: item.badgeColor,
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      padding: '3px 9px',
                      borderRadius: '999px',
                      flexShrink: 0
                    }}
                  >
                    {item.badge}
                  </span>
                )}
                <ChevronRight size={16} color="#9e9689" style={{ flexShrink: 0 }} />
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
