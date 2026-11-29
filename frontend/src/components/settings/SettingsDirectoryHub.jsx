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

export default function SettingsDirectoryHub({
  setActiveSubSetting,
  openTeachers,
  playCyberSound,
  userRole,
  currentUser,
  getActiveTenantSlug,
  fetchAdminLeaves,
  adminLeaveRequests = [],
  appVersion = '1.0.18'
}) {
  const activeTenantSlug = getActiveTenantSlug ? getActiveTenantSlug() : getTenantSlugUtil();
  const pendingLeavesCount = (adminLeaveRequests || []).filter(r => r?.status === 'Pending').length;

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
          label: 'My Profile & Credentials',
          icon: UserCheck,
          iconColor: '#7c3aed',
          iconBg: '#f5f3ff',
          iconBorder: '#ddd6fe',
          visible: userRole !== 'student',
          onClick: () => {
            setActiveSubSetting('profile');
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
          badge: `v${appVersion}`,
          badgeBg: '#faf5ea',
          badgeColor: '#684c20',
          badgeBorder: '#dfcfaf',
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
    <div className="settings-directory-dedicated-view golden-os-page-bottom-safe">
      <div className="golden-os-window">
        <div className="golden-os-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {sections.map((section) => (
            <div
              key={section.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                width: '100%',
                minWidth: 0
              }}
            >
              <div
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#785927',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  paddingLeft: '4px'
                }}
              >
                {section.title}
              </div>

              <div className="golden-os-list-shell">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="golden-os-list-row"
                      onClick={item.onClick}
                    >
                      <span
                        className="golden-os-avatar"
                        style={{
                          background: item.iconBg,
                          border: `1px solid ${item.iconBorder}`,
                          color: item.iconColor
                        }}
                      >
                        <Icon size={17} />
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
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
