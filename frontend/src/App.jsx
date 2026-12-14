import {
  LEFT_EYE_INDICES as FACE_MATH_LEFT_EYE,
  RIGHT_EYE_INDICES as FACE_MATH_RIGHT_EYE,
  assessFaceQualityFromLandmarks,
  assessFrameBrightness,
} from './utils/faceMath';
import { startLivenessChallenge, reportLivenessStep } from './utils/livenessClient';
import { attendanceCoordinates } from './utils/attendanceCoordinates';
import {
  normalizeToIsoDate,
  compareAttendanceLogsNewestFirst,
  compareSessionsNewestFirst,
  getLogRouteId,
  findLogByRouteId,
  filterActiveStudentLogs,
  applyOptimisticSessionToggle,
} from './utils/attendanceDateUtils';
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';
import { isNative, getApiBaseUrl, requestNativePermissions, saveAndShareFile } from './utils/platform';
import { triggerNativeHaptic } from './utils/nativeMobile';
import { initKeepAliveEngine } from './utils/keepAlive';
import { fetchWithDedupe, clearApiClientCache } from './utils/apiClient';
import { studentApi, teacherApi, attendanceApi, systemApi, disputeApi, notificationApi, calendarApi, apiGet } from './api/index.js';
import ScannerBootOverlay from './ScannerBootOverlay';
import BottomNav from './components/BottomNav';
import LoginPortal from './components/LoginPortal';
import { getActiveTenantSlug } from './utils/tenantConfig';
import useAuth from './hooks/useAuth';
import useTenant from './hooks/useTenant';
import useUI from './hooks/useUI';
import MobileControlPanel from './components/MobileControlPanel';
import ConsentModal from './components/ConsentModal';
import CyberBotWidget from './components/CyberBotWidget';
import FeedbackModal from './components/FeedbackModal';
import UpdateNotification from './components/UpdateNotification';
import NotificationBell from './components/NotificationBell';
import { registerUserPhotos } from './components/common/UserAvatar';
import AppleIconBadge from './components/common/AppleIconBadge';
import { useFeedback, useUpdateChecker, useOnboarding, useOfflineSync, useNotifications } from './hooks/index.js';
import PrivacyPolicy from './components/PrivacyPolicy';
import VirtualIdCardModal from './components/VirtualIdCardModal';
import QrScannerModal from './components/QrScannerModal';
import ClassroomKioskModal from './components/ClassroomKioskModal';
import SmartCardNfcModal from './components/SmartCardNfcModal';
import { addToOfflineQueue, getOfflineQueue } from './utils/offlineQueue';
import CameraAttractHud from './components/animations/CameraAttractHud';
import { 
  Users, 
  CheckCircle2, 
  AlertCircle, 
  TrendingUp, 
  LogOut, 
  FileSpreadsheet, 
  BookOpen, 
  Info,
  ShieldCheck,
  ShieldAlert,
  AlertOctagon,
  ScanFace,
  Monitor,
  Calendar,
  Globe,
  DollarSign,
  Lock,
  Camera,
  Video,
  RefreshCw,
  SwitchCamera,
  Eye,
  EyeOff,
  Clock,
  History,
  ArrowLeft,
  Bot,
  Megaphone,
  LayoutGrid,
  ChevronRight,
  X,
  Search,
  Moon,
  Sun,
  Smartphone,
  Download,
  Upload,
} from 'lucide-react';
import { openCameraStream, captureFrameBlob, getCaptureDimensions, loadCameraSettings, getCameraPreset, wakeBackend } from './utils/cameraScanner';
import { createFaceDetector, extractFaceBox, drawFaceBox } from './utils/faceDetectionEngine';
import { APP_VERSION } from './utils/versionManager';
import { loadExplorationSettings, triggerConfettiBurst } from './utils/explorationSettings';
import { prefetchStudentQrPass } from './utils/qrPassPrefetch';

const parseStudentHashParts = (parts) => {
  if (!Array.isArray(parts) || parts[0] !== 'student-attendance' || !parts[1]) return null;
  const section = decodeURIComponent(parts[1]);
  const sub2 = parts[2] ? decodeURIComponent(parts[2]) : null;
  const sub3 = parts[3] ? decodeURIComponent(parts[3]) : null;
  if (section === 'subjects') {
    if (sub2 === 'detail' && sub3) return { section: 'subjects', mode: 'detail', id: sub3 };
    return { section: 'subjects' };
  }
  if (section === 'blueprint') {
    if (sub2 === 'date' && sub3) return { section: 'blueprint', mode: 'date', date: sub3 };
    return { section: 'blueprint' };
  }
  if (section === 'calendar') {
    if (sub2 === 'detail' && sub3) return { section: 'calendar', mode: 'detail', id: sub3 };
    return { section: 'calendar' };
  }
  if (section === 'compliance') {
    if (sub2 === 'standing' || sub2 === 'mentor' || sub2 === 'file') return { section: 'compliance', mode: sub2 };
    if (sub2 === 'detail' && sub3) return { section: 'compliance', mode: 'detail', id: sub3 };
    return { section: 'compliance' };
  }
  if (section === 'disputes') {
    if (sub2 === 'apply-leave') return { section: 'disputes', mode: 'apply-leave' };
    if (sub2 === 'apply-dispute') return { section: 'disputes', mode: 'apply-dispute', prefill: null };
    if (sub2 === 'leave' && sub3) return { section: 'disputes', mode: 'leave-detail', id: sub3 };
    if (sub2 === 'dispute' && sub3) return { section: 'disputes', mode: 'dispute-detail', id: sub3 };
    return { section: 'disputes' };
  }
  if (section === 'wallet') {
    if (sub2 === 'credential' || sub2 === 'streaks') return { section: 'wallet', mode: sub2 };
    if (sub2 === 'subject' && sub3) return { section: 'wallet', mode: 'subject', id: sub3 };
    return { section: 'wallet' };
  }
  if (section === 'planner') {
    if (sub2 === 'overall') return { section: 'planner', mode: 'overall' };
    if (sub2 === 'simulator') return { section: 'planner', mode: 'simulator', subjectId: sub3 || null };
    if (sub2 === 'subject' && sub3) return { section: 'planner', mode: 'subject', id: sub3 };
    return { section: 'planner' };
  }
  if (section === 'feedback') {
    if (sub2 === 'detail' && sub3) return { section: 'feedback', mode: 'detail', id: sub3 };
    return { section: 'feedback' };
  }
  if (section === 'geofence') {
    if (sub2 === 'perimeter' || sub2 === 'history' || sub2 === 'guide') {
      return { section: 'geofence', mode: sub2 };
    }
    return { section: 'geofence' };
  }
  return { section };
};

const STUDENT_SECTION_TITLES = {
  subjects: 'Subject-wise Attendance',
  blueprint: 'Attendance Calendar',
  calendar: 'Academic Calendar & Notices',
  compliance: 'Compliance & Grievance Desk',
  planner: 'Attendance Planner',
  wallet: 'Attendance Wallet',
  'virtual-id': 'Virtual ID Card',
  timetable: 'Class Timetable',
  geofence: 'Campus Geofence Location',
  disputes: 'Leave & Disputes',
  feedback: 'Feedback & Reviews',
};

const getStudentRouteTitle = (route) => {
  if (!route) return 'My Attendance';
  if (route.section === 'subjects' && route.mode === 'detail') return 'Course Attendance';
  if (route.section === 'blueprint' && route.mode === 'date') return 'Date Breakdown';
  if (route.section === 'calendar' && route.mode === 'detail') return 'Schedule Details';
  if (route.section === 'compliance') {
    if (route.mode === 'standing') return 'Compliance Standing';
    if (route.mode === 'mentor') return 'Mentor Guidance Desk';
    if (route.mode === 'file') return 'Lodge Grievance';
    if (route.mode === 'detail') return 'Grievance Record';
  }
  if (route.section === 'wallet') {
    if (route.mode === 'credential') return 'Credential Pass';
    if (route.mode === 'streaks') return 'Clearance & Streaks';
    if (route.mode === 'subject') return 'Course Pass';
  }
  if (route.section === 'planner') {
    if (route.mode === 'overall') return 'Overall Plan';
    if (route.mode === 'simulator') return 'What-If Simulator';
    if (route.mode === 'subject') return 'Subject Plan';
  }
  if (route.section === 'feedback' && route.mode === 'detail') return 'Feedback Details';
  if (route.section === 'geofence') {
    if (route.mode === 'perimeter') return 'Perimeter & Rules';
    if (route.mode === 'history') return 'Location History';
    if (route.mode === 'guide') return 'Location Guide';
  }
  if (route.mode === 'apply-leave') return 'Apply for Leave';
  if (route.mode === 'leave-detail') return 'Leave Application';
  if (route.mode === 'apply-dispute') return 'Request Correction';
  if (route.mode === 'dispute-detail') return 'Attendance Dispute';
  return STUDENT_SECTION_TITLES[route.section] || 'My Attendance';
};

const buildStudentRouteHash = (route) => {
  if (!route?.section) return '#/student-attendance';
  const sec = encodeURIComponent(route.section);
  if (route.section === 'subjects' && route.mode === 'detail' && route.id != null) {
    return `#/student-attendance/subjects/detail/${encodeURIComponent(route.id)}`;
  }
  if (route.section === 'blueprint' && route.mode === 'date' && route.date) {
    return `#/student-attendance/blueprint/date/${encodeURIComponent(route.date)}`;
  }
  if (route.section === 'calendar' && route.mode === 'detail' && route.id != null) {
    return `#/student-attendance/calendar/detail/${encodeURIComponent(route.id)}`;
  }
  if (route.section === 'compliance') {
    if (route.mode === 'standing' || route.mode === 'mentor' || route.mode === 'file') {
      return `#/student-attendance/compliance/${route.mode}`;
    }
    if (route.mode === 'detail' && route.id != null) {
      return `#/student-attendance/compliance/detail/${encodeURIComponent(route.id)}`;
    }
  }
  if (route.section === 'disputes') {
    if (route.mode === 'apply-leave') return '#/student-attendance/disputes/apply-leave';
    if (route.mode === 'apply-dispute') return '#/student-attendance/disputes/apply-dispute';
    if (route.mode === 'leave-detail' && route.id != null) return `#/student-attendance/disputes/leave/${encodeURIComponent(route.id)}`;
    if (route.mode === 'dispute-detail' && route.id != null) return `#/student-attendance/disputes/dispute/${encodeURIComponent(route.id)}`;
  }
  if (route.section === 'wallet') {
    if (route.mode === 'credential' || route.mode === 'streaks') return `#/student-attendance/wallet/${route.mode}`;
    if (route.mode === 'subject' && route.id != null) return `#/student-attendance/wallet/subject/${encodeURIComponent(route.id)}`;
  }
  if (route.section === 'planner') {
    if (route.mode === 'overall') return '#/student-attendance/planner/overall';
    if (route.mode === 'simulator') {
      return route.subjectId ? `#/student-attendance/planner/simulator/${encodeURIComponent(route.subjectId)}` : '#/student-attendance/planner/simulator';
    }
    if (route.mode === 'subject' && route.id != null) return `#/student-attendance/planner/subject/${encodeURIComponent(route.id)}`;
  }
  if (route.section === 'feedback' && route.mode === 'detail' && route.id != null) {
    return `#/student-attendance/feedback/detail/${encodeURIComponent(route.id)}`;
  }
  if (route.section === 'geofence' && route.mode) {
    return `#/student-attendance/geofence/${encodeURIComponent(route.mode)}`;
  }
  return `#/student-attendance/${sec}`;
};

const safeLazy = (importFn) => lazy(async () => {
  try {
    return await importFn();
  } catch (error) {
    console.warn("Chunk loading error detected (new deployment). Reloading page...", error);
    const reloadKey = 'chunk_reload_attempts';
    const attempts = parseInt(sessionStorage.getItem(reloadKey) || '0', 10);
    if (attempts < 2) {
      sessionStorage.setItem(reloadKey, (attempts + 1).toString());
      window.location.reload();
      return new Promise(() => {});
    }
    throw error;
  }
});

const AdvancedFeaturesHub = safeLazy(() => import('./components/AdvancedFeaturesHub'));
const PremiumUpgradeHub = safeLazy(() => import('./components/PremiumUpgradeHub'));
const ExplorationLab = safeLazy(() => import('./components/ExplorationLab'));
import CameraSettingsPanel from './components/CameraSettingsPanel';
const FuturisticFeaturesHub = safeLazy(() => import('./components/FuturisticFeaturesHub'));
const IndustryEnterpriseHub = safeLazy(() => import('./components/IndustryEnterpriseHub'));
const ExtremeLevelHub = safeLazy(() => import('./components/ExtremeLevelHub'));
const Ideas150Hub = safeLazy(() => import('./components/Ideas150Hub'));
const Enterprise7FeaturesHub = safeLazy(() => import('./components/Enterprise7FeaturesHub'));
import UniversalSearch from './components/UniversalSearch';
import AttendanceDisputeModal from './components/AttendanceDisputeModal';
import AttendanceDisputesQueue from './components/AttendanceDisputesQueue';
import AcademicCalendarView from './components/AcademicCalendarView';
import LowConfidenceReviewQueue from './components/LowConfidenceReviewQueue';
import DeviceHealthDashboard from './components/DeviceHealthDashboard';
import FaceEnrollmentModal from './components/FaceEnrollmentModal';
import InterventionsManagementView from './components/InterventionsManagementView';
import BiometricFallbackModal from './components/BiometricFallbackModal';
import LmsSyncIntegrationView from './components/LmsSyncIntegrationView';
import StaffPayrollView from './components/StaffPayrollView';
import InstitutionBroadcastModal from './components/InstitutionBroadcastModal';
import CampusBroadcastCenterView from './components/CampusBroadcastCenterView';
import ControlCenterView from './components/ControlCenterView';
import QuickActionsDock from './components/QuickActionsDock';
import OfflineBanner from './components/OfflineBanner';
import { recordScan, speakScanner, triggerHaptic, checkKonamiCode, applyTheme, loadFuturisticSettings } from './utils/futuristicFeatures';
const NewFeaturesHub = safeLazy(() => import('./components/NewFeaturesHub'));
import { fastFaceEngine } from './services/fastFaceEngine';
import { offlineAttendanceQueue } from './services/offlineAttendanceQueue';
const WellnessCounselorPanel = safeLazy(() => import('./components/WellnessCounselorPanel'));
const ARGamificationPortal = safeLazy(() => import('./components/ARGamificationPortal'));
import { getStoredLanguage } from './utils/i18n';
import { ScannerSuccessReceipt, ScannerFallbackOptions } from './components/ScannerSuccessReceipt';
import AccessibilitySettingsModal from './components/AccessibilitySettingsModal';
import PrivacyTrustCenter from './components/PrivacyTrustCenter';
import NotificationDrawerModal from './components/NotificationDrawerModal';
import AboutSystemPage from './components/AboutSystemPage';
import GeofenceSettings from './components/settings/GeofenceSettings';
import ReleaseSettings from './components/settings/ReleaseSettings';
import InstitutionManagement from './components/settings/InstitutionManagement';
import AdminProfileSettings from './components/settings/AdminProfileSettings';
import LeaveManagementSettings from './components/settings/LeaveManagementSettings';
import AppVersionSettings from './components/settings/AppVersionSettings';
import DepartmentSettings from './components/settings/DepartmentSettings';
import AdminUserManagement from './components/settings/AdminUserManagement';
import ThemeEqualizerSettings from './components/settings/ThemeEqualizerSettings';
import SettingsDirectoryHub from './components/settings/SettingsDirectoryHub';
import FeaturesDirectoryHub from './components/settings/FeaturesDirectoryHub';
import AdvancedBiometricSettings from './components/settings/AdvancedBiometricSettings';
import AdminTeacherDashboardView from './components/dashboard/AdminTeacherDashboardView';
import StudentsDirectoryView from './components/dashboard/StudentsDirectoryView';
import TeachersDirectoryView from './components/dashboard/TeachersDirectoryView';
import AttendanceRegistersView, { AttendanceRegistersHeaderAction } from './components/dashboard/AttendanceRegistersView';
import AttendanceReportsView, { AttendanceReportsHeaderAction } from './components/dashboard/AttendanceReportsView';
import LiveScannerSessionHubView from './components/dashboard/LiveScannerSessionHubView';
import ManualAttendanceRegisterView from './components/dashboard/ManualAttendanceRegisterView';
import SessionHistoryView from './components/dashboard/SessionHistoryView';
import StudentAttendanceDashboardView from './components/dashboard/StudentAttendanceDashboardView';
import StudentProfileView from './components/dashboard/StudentProfileView';
import HodDashboardView from './components/HodDashboardView';
import ParentDashboardView from './components/ParentDashboardView';

const getLocalDateString = (d = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const shiftDate = (currentDateStr, days, setter, maxDateStr = null) => {
  if (!currentDateStr) return;
  const parts = currentDateStr.split('-');
  if (parts.length !== 3) return;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (isNaN(d.getTime())) return;
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const nextStr = `${yyyy}-${mm}-${dd}`;
  if (maxDateStr && days > 0 && nextStr > maxDateStr) {
    return;
  }
  setter(nextStr);
};

const isTodayDate = (dateStr) => {
  if (!dateStr) return true;
  const clean = String(dateStr).trim();
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');

  const isoToday = `${yyyy}-${mm}-${dd}`;
  const dmyDashToday = `${dd}-${mm}-${yyyy}`;
  const dmySlashToday = `${dd}/${mm}/${yyyy}`;
  const ymdSlashToday = `${yyyy}/${mm}/${dd}`;

  if (clean === isoToday || clean === dmyDashToday || clean === dmySlashToday || clean === ymdSlashToday) {
    return true;
  }

  const parts = clean.split(/[-/]/);
  if (parts.length === 3) {
    let d, m, y;
    if (parts[0].length === 4) {
      y = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      d = parseInt(parts[2], 10);
    } else {
      d = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      y = parseInt(parts[2], 10);
    }
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return y === now.getFullYear() && (m - 1) === now.getMonth() && d === now.getDate();
    }
  }
  return false;
};

const resolvePeriodName = (timeStr) => {
  if (!timeStr) {
    const h = new Date().getHours();
    if (h < 10) return 'Period 1';
    if (h <= 16) return `Period ${h - 8}`;
    return 'Period 8';
  }
  const clean = String(timeStr).trim();
  const m = clean.match(/Period\s*(\d+)/i);
  if (m) return `Period ${m[1]}`;
  const parts = clean.split(':');
  if (parts.length >= 2) {
    let h = parseInt(parts[0], 10);
    if (/pm/i.test(clean) && h < 12) h += 12;
    if (/am/i.test(clean) && h === 12) h = 0;
    if (!isNaN(h)) {
      if (h < 10) return 'Period 1';
      if (h <= 16) return `Period ${h - 8}`;
      return 'Period 8';
    }
  }
  return clean;
};

const getPeriodSlotLabel = (periodOrTime) => {
  const p = resolvePeriodName(periodOrTime);
  const labels = {
    'Period 1': 'Period 1 (09:00 - 10:00 AM)',
    'Period 2': 'Period 2 (10:00 - 11:00 AM)',
    'Period 3': 'Period 3 (11:00 - 12:00 PM)',
    'Period 4': 'Period 4 (12:00 - 01:00 PM)',
    'Period 5': 'Period 5 (01:00 - 02:00 PM)',
    'Period 6': 'Period 6 (02:00 - 03:00 PM)',
    'Period 7': 'Period 7 (03:00 - 04:00 PM)',
    'Period 8': 'Period 8 (04:00 - 05:00 PM)',
  };
  return labels[p] || p;
};

const LEFT_EYE_INDICES = [362, 385, 387, 263, 373, 380];
const RIGHT_EYE_INDICES = [33, 160, 158, 133, 153, 144];

function calculateEAR(landmarks, eyeIndices, width, height) {
  const [outer, upper1, upper2, inner, lower2, lower1] = eyeIndices.map(i => landmarks[i]);
  if (![outer, upper1, upper2, inner, lower2, lower1].every(Boolean)) return NaN;
  const distance = (a, b) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  const span = distance(outer, inner);
  return span > 0 ? (distance(upper1, lower1) + distance(upper2, lower2)) / (2 * span) : NaN;
}

// =====================================================================
// BLUEPRINT DAY BREAKDOWN MODAL - Inspects all real DB logs for a specific date
// =====================================================================
// =====================================================================
// STUDENT STATS ROW WITH INTERACTIVE MODALS - Real DB Data Sync & Click Details
// =====================================================================
// =====================================================================


// =====================================================================
// AI ATTENDANCE FORECASTER & BUNK SIMULATOR CARD
// =====================================================================
function subjectCacheKey(token) {
  try {
    const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!claims.sub || !claims.role || claims.institution_id == null) return null;
    return 'subjects:v1:' + JSON.stringify([getApiBaseUrl(), claims.institution_id, claims.role, claims.sub]);
  } catch {
    return null;
  }
}

function readSubjectCache(key) {
  try {
    const rows = key && JSON.parse(localStorage.getItem(key));
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

export default function App() {
  const API_BASE_URL = getApiBaseUrl();
  const checkIsInstalledApp = () => {
    if (isNative) return true;
    if (typeof window === 'undefined') return false;
    if (window.navigator?.standalone === true) return true;
    if (window.matchMedia?.('(display-mode: standalone)')?.matches) return true;
    if (window.matchMedia?.('(display-mode: fullscreen)')?.matches) return true;
    if (window.matchMedia?.('(display-mode: minimal-ui)')?.matches) return true;
    if (document.referrer?.startsWith('android-app://')) return true;
    return false;
  };
  const [isAppInstalled, setIsAppInstalled] = useState(checkIsInstalledApp);
  const deferredInstallPromptRef = useRef(null);

  useEffect(() => {
    if (isNative) {
      setIsAppInstalled(true);
      return undefined;
    }
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      deferredInstallPromptRef.current = e;
    };
    const handleAppInstalled = () => {
      deferredInstallPromptRef.current = null;
      setIsAppInstalled(true);
    };
    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = (e) => {
      if (e.matches) setIsAppInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery?.addEventListener?.('change', handleDisplayModeChange);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery?.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const [desktopInstallHint, setDesktopInstallHint] = useState('');
  const desktopHintTimerRef = useRef(null);

  const showInstallHint = (msg) => {
    setDesktopInstallHint(msg);
    if (desktopHintTimerRef.current) clearTimeout(desktopHintTimerRef.current);
    desktopHintTimerRef.current = setTimeout(() => setDesktopInstallHint(''), 6500);
  };

  const triggerApkDownload = () => {
    const link = document.createElement('a');
    link.href = '/SmartAttendance.apk';
    link.download = 'SmartAttendance.apk';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleAppDownloadClick = async () => {
    playCyberSound('click');
    triggerHaptic();
    const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
    const isIOSDevice = /iPhone|iPad|iPod/i.test(ua);
    const isAndroidDevice = /Android/i.test(ua);

    if (isAndroidDevice) {
      triggerApkDownload();
      return;
    }

    if (deferredInstallPromptRef.current) {
      try {
        await deferredInstallPromptRef.current.prompt();
        const choice = await deferredInstallPromptRef.current.userChoice;
        if (choice?.outcome === 'accepted') setIsAppInstalled(true);
        deferredInstallPromptRef.current = null;
        return;
      } catch {
        // Fall through to hint
      }
    }

    if (isIOSDevice) {
      showInstallHint('iPhone/iPad par App install karne ke liye Share (↑) → "Add to Home Screen" chunein.');
      return;
    }

    showInstallHint('Desktop App ke liye browser address bar me "Install / Open in app" icon par click karein.');
  };
  const [masterKeyPrompt, setMasterKeyPrompt] = useState({
    isOpen: false,
    title: '',
    message: '',
    value: '',
    onConfirm: null,
    onCancel: null
  });

  const requestMasterPassword = (title, message) => {
    return new Promise((resolve) => {
      setMasterKeyPrompt({
        isOpen: true,
        title: title || '🔐 Master Key Verification Required',
        message: message || 'Please enter the Developer Master Password to proceed:',
        value: '',
        onConfirm: (val) => resolve(val),
        onCancel: () => resolve(null)
      });
    });
  };

  const [botWakeWordEnabled, setBotWakeWordEnabled] = useState(false);
  const [isListeningSpeech, setIsListeningSpeech] = useState(false);
  const [isVoiceAssistantMode, setIsVoiceAssistantMode] = useState(false);
  const [botVoiceSelected, setBotVoiceSelected] = useState('');
  const [availableVoices, setAvailableVoices] = useState([]);
  const [showVoicePulseFlash, setShowVoicePulseFlash] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [botSuggestionCategory, setBotSuggestionCategory] = useState('all');
  const [botAttachedImage, setBotAttachedImage] = useState(null);
  const [botAttachedImageMime, setBotAttachedImageMime] = useState('');
  const [botAttachedImageName, setBotAttachedImageName] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [studentError, setStudentError] = useState('');

  const recognitionRef = useRef(null);
  const wakeWordRecRef = useRef(null);
  const voiceAssistantActiveRef = useRef(false);
  const voiceAssistantErrorCountRef = useRef(0);
  const wakeWordErrorCountRef = useRef(0);
  const chatBottomRef = useRef(null);


  const [neuralMeshCanvas, setNeuralMeshCanvas] = useState(null);
  const neuralMeshCanvasRef = useCallback((node) => {
    if (node !== null) {
      setNeuralMeshCanvas(node);
    }
  }, []);

  // Biometric / Sound / Theme States
  const [hudMetrics, setHudMetrics] = useState({ fps: '30.0', lighting: '92%', quality: 'EXCELLENT' });

  const [diagnosticLogs, setDiagnosticLogs] = useState([
    '[SYS] Bios boot sequence completed.',
    '[SYS] Quantum mesh engine idle.'
  ]);
  const [lockdownActive, setLockdownActive] = useState(false);
  const [lockdownFleetSummary, setLockdownFleetSummary] = useState({ loading: false, total: 0, online: 0, offline: 0, pending: 0, error: '' });
  const [allowSundayAttendance, setAllowSundayAttendance] = useState(false);
  const [scannedStudent, setScannedStudent] = useState(null);
  const [showConsentModal, setShowConsentModal] = useState(
    () => localStorage.getItem('biometric_consent') !== 'true'
  );
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
  const livenessTokenRef = useRef(null);
  const [autoSessionInfo, setAutoSessionInfo] = useState(null);
  const cardDismissTimerRef = useRef(null);

  const showScannedStudentWithTimeout = useCallback((studentData, durationMs = 4000) => {
    if (cardDismissTimerRef.current) {
      clearTimeout(cardDismissTimerRef.current);
      cardDismissTimerRef.current = null;
    }
    setScannedStudent(studentData);
    if (studentData) {
      cardDismissTimerRef.current = setTimeout(() => {
        setScannedStudent(null);
        cardDismissTimerRef.current = null;
      }, durationMs);
    }
  }, []);

  const dismissScannedStudent = useCallback(() => {
    if (cardDismissTimerRef.current) {
      clearTimeout(cardDismissTimerRef.current);
      cardDismissTimerRef.current = null;
    }
    setScannedStudent(null);
  }, []);

  const addDiagnosticLog = (msg) => {
    const time = new Date().toLocaleTimeString();
    setDiagnosticLogs((prev) => {
      const updated = [...prev, `[${time}] ${msg}`];
      if (updated.length > 7) {
        return updated.slice(updated.length - 7);
      }
      return updated;
    });
  };



  useEffect(() => {
    if (isNative) {
      document.documentElement.classList.add('native-app');
    }
    const styleStatusBar = async () => {
      try {
        const { StatusBar, Style } = await import('@capacitor/status-bar');
        await StatusBar.setStyle({ style: Style.Dark });
        await StatusBar.setBackgroundColor({ color: '#080c14' });
        await StatusBar.setOverlaysWebView({ overlay: false });
      } catch (err) {
        console.warn('Native status bar styling not active:', err);
      }
    };
    styleStatusBar();
  }, []);



  // Authentication Context
  const {
    token,
    setToken,
    userRole,
    setUserRole,
    currentUser,
    setCurrentUser,
    sessionFetchError,
    setSessionFetchError,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    loginRole,
    setLoginRole,
    loginWorkspaceSlug,
    setLoginWorkspaceSlug,
    authError,
    setAuthError,
    isLoading,
    setIsLoading,
    serverWarmingUp,
    setServerWarmingUp,
    isWakingOnSubmit,
    activeTelemetry,
    setActiveTelemetry,
    handleLogin: authHandleLogin,
    handleSsoLogin: authHandleSsoLogin,
    handleLogout: authHandleLogout,
    fetchSessionInfo: authFetchSessionInfo,
    sendHeartbeat: authSendHeartbeat,
    fetchActiveUsers: authFetchActiveUsers,
  } = useAuth();

  // Re-fetch logs and stats whenever offline queue reconciles records with backend
  useEffect(() => {
    const onQueueSynced = () => {
      if (token && userRole !== 'student') {
        fetchStats(token);
        fetchLogs(token);
      }
    };
    window.addEventListener('smart-attendance:queue-synced', onQueueSynced);
    return () => window.removeEventListener('smart-attendance:queue-synced', onQueueSynced);
  }, [token, userRole]);

  // Fetch per-scanner lockdown confirmation telemetry when Campus Lockdown is active
  useEffect(() => {
    if (!lockdownActive || !token || (userRole !== 'admin' && userRole !== 'teacher')) return undefined;
    let active = true;
    const loadFleet = async () => {
      try {
        if (active) setLockdownFleetSummary(prev => ({ ...prev, loading: true, error: '' }));
        const res = await fetch(`${API_BASE_URL}/devices/summary`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error('Unable to read scanner fleet status');
        const data = await res.json();
        if (!active) return;
        const total = Number(data.total_devices || 0);
        const online = Number(data.online_devices || 0);
        const offline = Number(data.offline_devices || 0);
        const pending = Math.max(0, total - online - offline);
        setLockdownFleetSummary({ loading: false, total, online, offline, pending, error: '' });
      } catch {
        if (active) setLockdownFleetSummary(prev => ({ ...prev, loading: false, error: 'Fleet telemetry unavailable' }));
      }
    };
    loadFleet();
    const timer = setInterval(loadFleet, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [lockdownActive, token, userRole, API_BASE_URL]);

  // Tenant Context
  const {
    tenantSlug,
    tenantBranding,
    loadTenantBranding,
    switchTenant,
    resetTenant,
  } = useTenant();

  // UI Context
  const {
    activeTheme,
    setActiveTheme,
    audioVolume,
    setAudioVolume,
    soundEnabled,
    setSoundEnabled,
    setSynthModulator,
    setSynthPitchScale,
    playCyberSound,
  } = useUI();

  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('smart_attendance_dark_mode') === '1';
    } catch {
      return false;
    }
  });

  useLayoutEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark-mode', darkMode);
    }
    try {
      localStorage.setItem('smart_attendance_dark_mode', darkMode ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }, [darkMode]);

  useOfflineSync(token, API_BASE_URL);

  // Sync tenant context with logged-in user's institution automatically
  useEffect(() => {
    if (currentUser?.institution_slug && currentUser.institution_slug !== tenantSlug) {
      switchTenant(currentUser.institution_slug);
    }
  }, [currentUser?.institution_slug, tenantSlug, switchTenant]);

  const handleConsentAccept = async () => {
    localStorage.setItem('biometric_consent', 'true');
    setShowConsentModal(false);
    if (token && userRole === 'student') {
      try {
        await studentApi.submitConsent(token);
      } catch { /* optional */ }
    }
  };

  // Multi-select States
  const [selectedStudentIds, setSelectedStudentIds] = useState(new Set());
  const [selectedTeacherIds, setSelectedTeacherIds] = useState(new Set());
  const [selectedLogIds, setSelectedLogIds] = useState(new Set());

  // Student Portal States
  const [studentLogs, setStudentLogs] = useState(() => {
    try {
      const cached = localStorage.getItem('cached_student_logs');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [isLoadingStudentLogs, setIsLoadingStudentLogs] = useState(false);
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [showVirtualId, setShowVirtualId] = useState(false);
  const {
    showOnboardingGuide,
    setShowOnboardingGuide,
    showOnboardingTour,
    setShowOnboardingTour,
  } = useOnboarding(token);
  const [liveFaceGrid, setLiveFaceGrid] = useState([]);
  const konamiRef = useRef([]);
  const [showQrScannerModal, setShowQrScannerModal] = useState(false);
  const [showKioskModal, setShowKioskModal] = useState(false);
  const [showSmartCardModal, setShowSmartCardModal] = useState(false);
  
  useEffect(() => {
    initKeepAliveEngine();
    const fx = loadFuturisticSettings();
    applyTheme(fx.themeId || 'default', fx.customPrimary);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (!e || typeof e.key !== 'string') return;
      konamiRef.current = [...konamiRef.current, e.key].slice(-12);
      if (checkKonamiCode(konamiRef.current)) {
        playCyberSound('success');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [geofenceStatus, setGeofenceStatus] = useState({ checked: false, inside: false, distance: null });
  // Subject-wise Blueprint Calendar States
  const [blueprintData, setBlueprintData] = useState([]); // [{subject_id, subject_name, subject_code, calendar: {date->status}}]
  const [blueprintLoading, setBlueprintLoading] = useState(false);
  const [selectedBlueprintSubject, setSelectedBlueprintSubject] = useState(null); // subject_id
  const [blueprintCalendarDate, setBlueprintCalendarDate] = useState(new Date());
  const [showBlueprintDayModal, setShowBlueprintDayModal] = useState(false);
  const [blueprintDayModalDate, setBlueprintDayModalDate] = useState(null);
  
  // Student Portal Change Password states
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState('');
  const [passwordChangeError, setPasswordChangeError] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // App Navigation & Modal State
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const hash = window.location.hash.replace(/^#\/?/, '').trim();
      const baseHash = hash.split('/')[0].split('?')[0];
      if (baseHash && !['login', 'signup', ''].includes(baseHash)) {
        return baseHash;
      }
      const savedTab = localStorage.getItem('last_active_tab');
      if (savedTab && !['login', 'signup'].includes(savedTab)) {
        return savedTab;
      }
      const savedRole = localStorage.getItem('userRole');
      if (savedRole === 'student') return 'student-attendance';
    } catch { /* ignore fallback error */ }
    return 'dashboard';
  });

  const [activeSubSetting, setActiveSubSetting] = useState(() => {
    try {
      const hash = window.location.hash.replace(/^#\/?/, '').trim();
      if (hash.startsWith('settings/')) {
        const sub = hash.replace('settings/', '').split('?')[0].trim();
        if (sub) return sub;
      }
      const savedSub = localStorage.getItem('last_active_sub_setting');
      if (savedSub) return savedSub;
    } catch { /* ignore */ }
    return null;
  });

  const [activeDashboardSubTab, setActiveDashboardSubTab] = useState(() => {
    try {
      const hash = window.location.hash.replace(/^#\/?/, '').trim();
      if (hash.startsWith('dashboard/')) {
        const sub = hash.replace('dashboard/', '').split('/')[0].split('?')[0].trim();
        if (['metrics', 'telemetry', 'trends', 'radar', 'diagnostics', 'feedback', 'share-feedback'].includes(sub)) {
          return sub;
        }
      }
    } catch { /* ignore */ }
    return null;
  });

  const [dashboardFeedbackDetail, setDashboardFeedbackDetail] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'dashboard' && ['feedback', 'share-feedback'].includes(parts[1]) && parts[2] === 'detail' && parts[3]) {
        return { id: decodeURIComponent(parts[3]), item: null };
      }
    } catch { /* ignore */ }
    return null;
  });

  // Lifted Teacher, Subject & Timetable sub-route state (synced with header back, hardware back & URL hash)
  const [teachersSubTab, setTeachersSubTab] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'teachers') {
        if (parts[1] === 'subjects') return 'subjects';
        if (parts[1] === 'timetable') return 'planner';
      }
    } catch { /* ignore */ }
    return 'directory';
  });
  const [teacherFormView, setTeacherFormView] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'teachers' && parts[1] === 'register') return 'register';
    } catch { /* ignore */ }
    return 'list';
  });
  const [subjectFormView, setSubjectFormView] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'teachers' && parts[1] === 'subjects' && parts[2] === 'register') return 'register';
    } catch { /* ignore */ }
    return 'list';
  });
  const [selectedSubjectDetail, setSelectedSubjectDetail] = useState(null);
  const [showScheduleForm, setShowScheduleForm] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'teachers' && parts[1] === 'timetable' && parts[2] === 'new') return true;
    } catch { /* ignore */ }
    return false;
  });
  const [profileSection, setProfileSection] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'student-profile' && ['details', 'edit', 'security', 'biometrics', 'preferences'].includes(parts[1])) {
        return parts[1];
      }
    } catch { /* ignore */ }
    return null;
  });
  const profileSectionRef = useRef(profileSection);
  useEffect(() => { profileSectionRef.current = profileSection; }, [profileSection]);
  const [settingsDetailRoute, setSettingsDetailRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'settings' && ['departments', 'leave_management', 'multitenant', 'admins', 'app_version', 'release_updates', 'geofencing', 'advanced'].includes(parts[1]) && parts[2]) {
        if (parts[2] === 'register' && !['leave_management', 'app_version', 'release_updates', 'geofencing', 'advanced'].includes(parts[1])) {
          return { sub: parts[1], mode: 'register' };
        }
        return { sub: parts[1], mode: 'detail', id: parts[2] };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [disputeRoute, setDisputeRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'disputes' && parts[1]) {
        return { mode: 'detail', id: parts[1] };
      }
    } catch { /* ignore */ }
    return null;
  });
  const [disputeSearchOpen, setDisputeSearchOpen] = useState(false);
  const [disputeSearchQuery, setDisputeSearchQuery] = useState('');
  const [broadcastSearchOpen, setBroadcastSearchOpen] = useState(false);
  const [broadcastSearchQuery, setBroadcastSearchQuery] = useState('');

  const [faceReviewRoute, setFaceReviewRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'face-review' && parts[1]) {
        return { mode: 'detail', id: decodeURIComponent(parts[1]) };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [notificationRoute, setNotificationRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'notifications' && parts[1] === 'preferences') {
        return 'preferences';
      }
    } catch { /* ignore */ }
    return null;
  });

  const [deviceRoute, setDeviceRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'devices' && parts[1]) {
        if (parts[1] === 'register') return { mode: 'register' };
        return { mode: 'detail', id: decodeURIComponent(parts[1]) };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [interventionRoute, setInterventionRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'interventions' && parts[1]) {
        return { mode: 'detail', id: decodeURIComponent(parts[1]) };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [lmsRoute, setLmsRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'lms' && parts[1] && ['config', 'sync', 'history'].includes(parts[1])) {
        return parts[1];
      }
    } catch { /* ignore */ }
    return null;
  });

  const [payrollRoute, setPayrollRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'payroll' && parts[1]) {
        if (parts[1] === 'generate') return { mode: 'generate' };
        if (parts[1] === 'record' && parts[2]) return { mode: 'record', id: decodeURIComponent(parts[2]) };
        if (parts[1] === 'punch' && parts[2]) return { mode: 'punch', id: decodeURIComponent(parts[2]) };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [broadcastRoute, setBroadcastRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'broadcast' && parts[1]) {
        if (parts[1] === 'create') return { mode: 'create' };
        if (parts[2] === 'edit') return { mode: 'edit', id: parts[1] };
        return { mode: 'detail', id: parts[1] };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [sessionHistoryRoute, setSessionHistoryRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'session-history' && parts[1]) {
        return decodeURIComponent(parts[1]);
      }
    } catch { /* ignore */ }
    return null;
  });

  const [routeLogId, setRouteLogId] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'logs' && parts[1]) {
        return decodeURIComponent(parts[1]);
      }
    } catch { /* ignore */ }
    return null;
  });

  const [calendarRoute, setCalendarRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'calendar' && parts[1]) {
        if (parts[1] === 'event' && parts[2]) return { mode: 'detail', id: decodeURIComponent(parts[2]) };
        if (['schedule', 'analytics', 'cancel', 'substitute', 'new'].includes(parts[1])) {
          return { mode: parts[1] };
        }
      }
    } catch { /* ignore */ }
    return null;
  });

  const [reportRoute, setReportRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (parts[0] === 'reports' && parts[1]) {
        if (parts[1] === 'controls') return { mode: 'controls' };
        return { mode: 'detail', id: decodeURIComponent(parts[1]) };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [studentRoute, setStudentRoute] = useState(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      return parseStudentHashParts(parts);
    } catch { /* ignore */ }
    return null;
  });

  const getScopedListKey = useCallback((domain, authToken) => {
    try {
      const t = authToken || localStorage.getItem('token') || sessionStorage.getItem('token') || '';
      if (!t) return null;
      const slug = getActiveTenantSlug() || 'default';
      return `sg_${domain}_v1_${slug}_${String(t).slice(-16)}`;
    } catch {
      return null;
    }
  }, []);

  const readScopedList = useCallback((domain, authToken) => {
    try {
      const key = getScopedListKey(domain, authToken);
      if (!key) return null;
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }, [getScopedListKey]);

  const writeScopedList = useCallback((domain, list, authToken) => {
    try {
      const key = getScopedListKey(domain, authToken);
      if (!key || !Array.isArray(list)) return;
      localStorage.setItem(key, JSON.stringify(list.slice(0, 150)));
    } catch { /* ignore quota error */ }
  }, [getScopedListKey]);

  const [disputesQueue, setDisputesQueue] = useState(() => readScopedList('disputes') || []);
  const [disputesLoaded, setDisputesLoaded] = useState(() => readScopedList('disputes') !== null);
  const [faceReviewQueue, setFaceReviewQueue] = useState(() => readScopedList('face_review') || []);
  const [faceReviewLoaded, setFaceReviewLoaded] = useState(() => readScopedList('face_review') !== null);
  const [broadcastsList, setBroadcastsList] = useState(() => readScopedList('broadcasts') || []);
  const [broadcastsLoaded, setBroadcastsLoaded] = useState(() => readScopedList('broadcasts') !== null);
  const [calendarEvents, setCalendarEvents] = useState(() => readScopedList('cal_events') || []);
  const [calendarEventsLoaded, setCalendarEventsLoaded] = useState(() => readScopedList('cal_events') !== null);
  const [calendarMetrics, setCalendarMetrics] = useState(() => {
    try {
      const key = getScopedListKey('cal_metrics');
      if (!key) return null;
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const fetchDisputesPrefetch = useCallback(async (authToken, roleVal) => {
    const t = authToken;
    const r = String(roleVal || '').toLowerCase();
    if (!t || t === 'guest-demo-token' || !['admin', 'teacher', 'hod'].includes(r)) return;
    const cached = readScopedList('disputes', t);
    if (cached) {
      setDisputesQueue(prev => (prev.length > 0 ? prev : cached));
      setDisputesLoaded(true);
    }
    try {
      const res = await disputeApi.fetchDisputeQueue(t, 'ALL');
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : [];
        setDisputesQueue(list);
        setDisputesLoaded(true);
        writeScopedList('disputes', list, t);
      }
    } catch { /* silent background prefetch */ }
  }, [readScopedList, writeScopedList]);

  const fetchFaceReviewPrefetch = useCallback(async (authToken, roleVal) => {
    const t = authToken;
    const r = String(roleVal || '').toLowerCase();
    if (!t || t === 'guest-demo-token' || !['admin', 'teacher', 'hod'].includes(r)) return;
    const cached = readScopedList('face_review', t);
    if (cached) {
      setFaceReviewQueue(prev => (prev.length > 0 ? prev : cached));
      setFaceReviewLoaded(true);
    }
    try {
      const res = await fetch(`${API_BASE_URL}/review-queue?status=ALL`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : [];
        setFaceReviewQueue(list);
        setFaceReviewLoaded(true);
        writeScopedList('face_review', list, t);
      }
    } catch { /* silent background prefetch */ }
  }, [readScopedList, writeScopedList, API_BASE_URL]);

  const fetchBroadcastsPrefetch = useCallback(async (authToken) => {
    if (!authToken || authToken === 'guest-demo-token') return;
    const cached = readScopedList('broadcasts', authToken);
    if (cached) {
      setBroadcastsList(prev => (prev.length > 0 ? prev : cached));
      setBroadcastsLoaded(true);
    }
    try {
      const res = await notificationApi.fetchBroadcastHistory(authToken, 50);
      const list = Array.isArray(res) ? res : [];
      setBroadcastsList(list);
      setBroadcastsLoaded(true);
      writeScopedList('broadcasts', list, authToken);
    } catch { /* silent background prefetch */ }
  }, [readScopedList, writeScopedList]);

  const fetchCalendarPrefetch = useCallback(async (authToken) => {
    if (!authToken || authToken === 'guest-demo-token') return;
    const cached = readScopedList('cal_events', authToken);
    if (cached) {
      setCalendarEvents(prev => (prev.length > 0 ? prev : cached));
      setCalendarEventsLoaded(true);
    }
    try {
      const [evRes, metRes] = await Promise.allSettled([
        calendarApi.fetchEvents(authToken),
        calendarApi.fetchAttendanceMetrics(authToken),
      ]);
      if (evRes.status === 'fulfilled' && Array.isArray(evRes.value)) {
        setCalendarEvents(evRes.value);
        setCalendarEventsLoaded(true);
        writeScopedList('cal_events', evRes.value, authToken);
      }
      if (metRes.status === 'fulfilled' && metRes.value) {
        setCalendarMetrics(metRes.value);
        try {
          const mKey = getScopedListKey('cal_metrics', authToken);
          if (mKey) localStorage.setItem(mKey, JSON.stringify(metRes.value));
        } catch { /* ignore */ }
      }
    } catch { /* silent background prefetch */ }
  }, [getScopedListKey, readScopedList, writeScopedList]);

  // Route Scroll Position Preservation (restores exact scroll position on Back navigation)
  const getRouteScrollKey = (tab, subTab, subSet, subDetail = '') => `${tab || ''}|${subTab || ''}|${subSet || ''}|${subDetail || ''}`;
  const getScrollTop = () => {
    try {
      const mainEl = document.querySelector('.main-content');
      const winTop = Math.max(window.scrollY || 0, document.documentElement?.scrollTop || 0, document.body?.scrollTop || 0);
      const mainTop = mainEl ? mainEl.scrollTop || 0 : 0;
      return Math.max(winTop, mainTop);
    } catch {
      return 0;
    }
  };
  const setScrollTop = (y) => {
    const target = Math.max(0, Number(y) || 0);
    try {
      window.scrollTo({ top: target, left: 0, behavior: 'auto' });
      if (document.documentElement) document.documentElement.scrollTop = target;
      if (document.body) document.body.scrollTop = target;
      const mainEl = document.querySelector('.main-content');
      if (mainEl && mainEl.scrollHeight > mainEl.clientHeight) {
        mainEl.scrollTop = target;
      }
    } catch { /* ignore */ }
  };

  const scrollPositionsRef = useRef({});
  const currentRouteKeyRef = useRef('');
  const pendingBackActionRef = useRef(false);
  const scrollLockUntilRef = useRef(0);
  const routeNavStackRef = useRef([]);

  const teachersSubTabRef = useRef(teachersSubTab);
  const teacherFormViewRef = useRef(teacherFormView);
  const subjectFormViewRef = useRef(subjectFormView);
  const selectedSubjectDetailRef = useRef(selectedSubjectDetail);
  const showScheduleFormRef = useRef(showScheduleForm);
  const settingsDetailRouteRef = useRef(settingsDetailRoute);
  const disputeRouteRef = useRef(disputeRoute);
  const faceReviewRouteRef = useRef(faceReviewRoute);
  const notificationRouteRef = useRef(notificationRoute);
  const deviceRouteRef = useRef(deviceRoute);
  const interventionRouteRef = useRef(interventionRoute);
  const lmsRouteRef = useRef(lmsRoute);
  const payrollRouteRef = useRef(payrollRoute);
  const broadcastRouteRef = useRef(broadcastRoute);
  const sessionHistoryRouteRef = useRef(sessionHistoryRoute);
  const routeLogIdRef = useRef(routeLogId);
  const calendarRouteRef = useRef(calendarRoute);
  const reportRouteRef = useRef(reportRoute);
  const studentRouteRef = useRef(studentRoute);
  const selectedAuditLogRef = useRef(null);
  const scheduleReturnTargetRef = useRef(null);
  const showWebcamModalRef = useRef(false);
  const enrollWebcamBackRef = useRef(null);
  const studentsRef = useRef([]);
  const teachersRef = useRef([]);
  const subjectsRef = useRef([]);
  const pushedHashStackRef = useRef([]);
  const expectedHashRef = useRef('');
  const uiBackPendingRef = useRef(false);
  const pendingUiHistoryBackRef = useRef(0);
  const suppressTabHistoryPushRef = useRef(false);

  useEffect(() => { teachersSubTabRef.current = teachersSubTab; }, [teachersSubTab]);
  useEffect(() => { teacherFormViewRef.current = teacherFormView; }, [teacherFormView]);
  useEffect(() => { subjectFormViewRef.current = subjectFormView; }, [subjectFormView]);
  useEffect(() => { selectedSubjectDetailRef.current = selectedSubjectDetail; }, [selectedSubjectDetail]);
  useEffect(() => { showScheduleFormRef.current = showScheduleForm; }, [showScheduleForm]);
  useEffect(() => { settingsDetailRouteRef.current = settingsDetailRoute; }, [settingsDetailRoute]);
  useEffect(() => { disputeRouteRef.current = disputeRoute; }, [disputeRoute]);
  useEffect(() => { faceReviewRouteRef.current = faceReviewRoute; }, [faceReviewRoute]);
  useEffect(() => { notificationRouteRef.current = notificationRoute; }, [notificationRoute]);
  useEffect(() => { deviceRouteRef.current = deviceRoute; }, [deviceRoute]);
  useEffect(() => { interventionRouteRef.current = interventionRoute; }, [interventionRoute]);
  useEffect(() => { lmsRouteRef.current = lmsRoute; }, [lmsRoute]);
  useEffect(() => { payrollRouteRef.current = payrollRoute; }, [payrollRoute]);
  useEffect(() => { broadcastRouteRef.current = broadcastRoute; }, [broadcastRoute]);
  useEffect(() => { sessionHistoryRouteRef.current = sessionHistoryRoute; }, [sessionHistoryRoute]);
  useEffect(() => { routeLogIdRef.current = routeLogId; }, [routeLogId]);
  useEffect(() => { calendarRouteRef.current = calendarRoute; }, [calendarRoute]);
  useEffect(() => { reportRouteRef.current = reportRoute; }, [reportRoute]);
  useEffect(() => { studentRouteRef.current = studentRoute; }, [studentRoute]);

  // Disable browser automatic scroll restoration so manual exact scroll restore wins consistently
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual';
      }
    } catch { /* ignore */ }
  }, []);

  // Record user scroll position continuously while settled on the current view
  useEffect(() => {
    const handleScrollCapture = () => {
      if (Date.now() < scrollLockUntilRef.current) return;
      const key = currentRouteKeyRef.current;
      if (!key) return;
      scrollPositionsRef.current[key] = getScrollTop();
    };
    window.addEventListener('scroll', handleScrollCapture, { passive: true, capture: true });
    return () => window.removeEventListener('scroll', handleScrollCapture, { capture: true });
  }, []);

  // Synchronize sub-settings to localStorage and clear mismatched settings detail route
  useEffect(() => {
    try {
      if (activeTab === 'settings') {
        setSettingsDetailRoute(prev => (prev && prev.sub !== activeSubSetting ? null : prev));
        if (activeSubSetting) {
          localStorage.setItem('last_active_sub_setting', activeSubSetting);
        }
      } else {
        localStorage.removeItem('last_active_sub_setting');
        setSettingsDetailRoute(prev => (prev ? null : prev));
      }
    } catch { /* ignore */ }
  }, [activeTab, activeSubSetting]);

  const tabHistoryRef = useRef([]);
  const dockSwipeRef = useRef(null);
  const swipeOnlyNavRef = useRef(false);
  const prevActiveTabRef = useRef(activeTab);
  useEffect(() => {
    if (activeTab && !['login', 'signup'].includes(activeTab)) {
      try {
        localStorage.setItem('last_active_tab', activeTab);
      } catch { /* ignore */ }
    }
    if (prevActiveTabRef.current !== activeTab) {
      if (suppressTabHistoryPushRef.current) {
        suppressTabHistoryPushRef.current = false;
      } else if (prevActiveTabRef.current && !['login', 'signup'].includes(prevActiveTabRef.current)) {
        const historyArr = tabHistoryRef.current;
        if (historyArr[historyArr.length - 1] !== prevActiveTabRef.current) {
          historyArr.push(prevActiveTabRef.current);
          if (historyArr.length > 25) {
            historyArr.shift();
          }
        }
      }
      if (activeTab !== 'settings') {
        setActiveSubSetting(null);
        setSettingsDetailRoute(null);
      }
      if (activeTab !== 'dashboard') {
        setActiveDashboardSubTab(null);
      }
      if (activeTab !== 'students') {
        setShowAddModal(false);
        setShowEditStudentModal(false);
        setEditingStudent(null);
      }
      if (activeTab !== 'teachers') {
        setTeacherFormView('list');
        setSubjectFormView('list');
        setSelectedSubjectDetail(null);
        setShowScheduleForm(false);
        setEditingTeacher(null);
        scheduleReturnTargetRef.current = null;
      }
      if (activeTab !== 'disputes') {
        setDisputeRoute(null);
      }
      if (activeTab !== 'broadcast') {
        setBroadcastRoute(null);
      }
      if (activeTab !== 'session-history') {
        setSessionHistoryRoute(null);
      }
      if (activeTab !== 'logs') {
        setSelectedAuditLog(null);
        setRouteLogId(null);
      }
      if (activeTab !== 'calendar') {
        setCalendarRoute(null);
      }
      if (activeTab !== 'reports') {
        setReportRoute(null);
      }
      if (activeTab !== 'student-attendance' && !(activeTab === 'dashboard' && userRoleRef.current === 'student')) {
        setStudentRoute(null);
      }
      prevActiveTabRef.current = activeTab;
    }
  }, [activeTab]);

  const handleNavigateBack = useCallback(() => {
    if (playCyberSound) playCyberSound('click');
    scrollPositionsRef.current[currentRouteKeyRef.current] = getScrollTop();
    pendingBackActionRef.current = true;
    uiBackPendingRef.current = true;

    if (scannerBackRef.current) {
      scannerBackRef.current(false);
      return;
    }
    if (enrollWebcamBackRef.current) {
      enrollWebcamBackRef.current(false);
      return;
    }
    if (activeTabRef.current === 'students' && (showAddModalRef.current || showEditStudentModalRef.current)) {
      setShowAddModal(false);
      setShowEditStudentModal(false);
      setEditingStudent(null);
      setFormError('');
      setStudentError('');
      setEditStudentError('');
      setEditStudentSuccess('');
      return;
    }
    if (activeTabRef.current === 'teachers') {
      const subTab = teachersSubTabRef.current;
      if (subTab === 'directory' && teacherFormViewRef.current !== 'list') {
        setTeacherFormView('list');
        setEditingTeacher(null);
        setTeacherError('');
        return;
      }
      if (subTab === 'subjects' && subjectFormViewRef.current !== 'list') {
        setSubjectFormView('list');
        setSelectedSubjectDetail(null);
        return;
      }
      if (subTab === 'planner' && showScheduleFormRef.current) {
        setShowScheduleForm(false);
        if (scheduleReturnTargetRef.current === 'subject-detail' && selectedSubjectDetailRef.current) {
          scheduleReturnTargetRef.current = null;
          setTeachersSubTab('subjects');
          setSubjectFormView('detail');
        }
        return;
      }
    }
    if (activeTabRef.current === 'logs' && (selectedAuditLogRef.current !== null || routeLogIdRef.current !== null)) {
      setSelectedAuditLog(null);
      setRouteLogId(null);
      return;
    }
    if (activeTabRef.current === 'session-history' && sessionHistoryRouteRef.current !== null) {
      setSessionHistoryRoute(null);
      return;
    }
    if (activeTabRef.current === 'disputes' && disputeRouteRef.current !== null) {
      setDisputeRoute(null);
      return;
    }
    if (activeTabRef.current === 'face-review' && faceReviewRouteRef.current !== null) {
      setFaceReviewRoute(null);
      return;
    }
    if (activeTabRef.current === 'notifications' && notificationRouteRef.current !== null) {
      setNotificationRoute(null);
      return;
    }
    if (activeTabRef.current === 'devices' && deviceRouteRef.current !== null) {
      setDeviceRoute(null);
      return;
    }
    if (activeTabRef.current === 'interventions' && interventionRouteRef.current !== null) {
      setInterventionRoute(null);
      return;
    }
    if (activeTabRef.current === 'lms' && lmsRouteRef.current !== null) {
      setLmsRoute(null);
      return;
    }
    if (activeTabRef.current === 'payroll' && payrollRouteRef.current !== null) {
      setPayrollRoute(null);
      return;
    }
    if (activeTabRef.current === 'manual-register') {
      setActiveTab(manualReturnTab.current || 'attendance');
      return;
    }
    if (activeTabRef.current === 'broadcast' && broadcastRouteRef.current !== null) {
      if (broadcastRouteRef.current.mode === 'edit' && broadcastRouteRef.current.id != null) {
        setBroadcastRoute({ mode: 'detail', id: broadcastRouteRef.current.id, item: broadcastRouteRef.current.item });
      } else {
        setBroadcastRoute(null);
      }
      return;
    }
    if (activeTabRef.current === 'calendar' && calendarRouteRef.current !== null) {
      if (calendarRouteRef.current.mode === 'detail') {
        setCalendarRoute({ mode: 'schedule' });
      } else {
        setCalendarRoute(null);
      }
      return;
    }
    if (activeTabRef.current === 'student-profile' && profileSectionRef.current !== null) {
      setProfileSection(null);
      return;
    }
    if (activeTabRef.current === 'reports' && reportRouteRef.current !== null) {
      setReportRoute(null);
      return;
    }
    if ((activeTabRef.current === 'student-attendance' || (activeTabRef.current === 'dashboard' && userRoleRef.current === 'student')) && studentRouteRef.current !== null) {
      const curSt = studentRouteRef.current;
      if (curSt.mode === 'apply-dispute' && curSt.fromRoot) {
        setStudentRoute(null);
      } else if (curSt.mode) {
        setStudentRoute({ section: curSt.section || 'disputes' });
      } else {
        setStudentRoute(null);
      }
      return;
    }
    if (activeTabRef.current === 'settings' && settingsDetailRouteRef.current !== null) {
      setSettingsDetailRoute(null);
      return;
    }
    if (activeSubSettingRef.current !== null) {
      const folderItems = ['enterprise', 'extreme', 'ideas150', 'features7', 'new_features', 'wellness', 'ar_gamification'];
      if (folderItems.includes(activeSubSettingRef.current)) {
        setActiveSubSetting('features_folder');
      } else {
        setActiveSubSetting(null);
      }
      return;
    }
    if (activeDashboardSubTabRef.current !== null) {
      if (dashboardFeedbackDetailRef.current !== null) {
        setDashboardFeedbackDetail(null);
        return;
      }
      setActiveDashboardSubTab(null);
      return;
    }
    if (swipeOnlyNavRef.current) {
      swipeOnlyNavRef.current = false;
      tabHistoryRef.current = [];
      suppressTabHistoryPushRef.current = true;
      setActiveTab(userRoleRef.current === 'student' ? 'student-attendance' : 'dashboard');
      return;
    }
    if (tabHistoryRef.current.length > 0) {
      suppressTabHistoryPushRef.current = true;
      const prev = tabHistoryRef.current.pop();
      setActiveTab(prev);
    } else {
      suppressTabHistoryPushRef.current = true;
      const curTab = activeTabRef.current;
      if (['face-review', 'disputes', 'devices', 'calendar', 'interventions', 'lms', 'payroll', 'session-history'].includes(curTab)) {
        setActiveTab('control');
      } else if (curTab === 'broadcast') {
        setActiveTab(userRoleRef.current === 'student' ? 'student-attendance' : 'control');
      } else {
        setActiveTab(userRoleRef.current === 'student' ? 'student-attendance' : 'dashboard');
      }
    }
  }, [playCyberSound]);


  // Real-Time Role Notification System
  const handleNotificationNavigate = useCallback(({ targetTab, targetSubSetting, openScanner, studentSubRoute }) => {
    setDisputeRoute(null);
    setFaceReviewRoute(null);
    setNotificationRoute(null);
    setDeviceRoute(null);
    setInterventionRoute(null);
    setLmsRoute(null);
    setPayrollRoute(null);
    setBroadcastRoute(null);
    setCalendarRoute(null);
    setReportRoute(null);
    setProfileSection(null);
    setSettingsDetailRoute(null);
    setSelectedAuditLog(null);
    setRouteLogId(null);
    if (targetTab) {
      setActiveTab(targetTab);
    }
    setActiveSubSetting(targetSubSetting !== undefined && targetSubSetting !== null ? targetSubSetting : null);
    setStudentRoute(studentSubRoute || null);
    if (openScanner) setShowScannerModal(true);
  }, []);

  const {
    unreadCount: realtimeUnreadCount,
    notifications: cachedNotifications,
    isLoading: notificationsLoading,
    loadError: notificationsError,
    refreshNotifications,
    markAllRead: markAllNotificationsRead,
    deleteNotification: deleteNotificationItem,
    handleNotificationClick,
  } = useNotifications(token, currentUser, userRole, handleNotificationNavigate);


  // Attendance Dispute & Correction Modal States (Phase 2)
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputePrefillSession, setDisputePrefillSession] = useState(null);

  // Multi-Sample Face Enrollment Modal States (Phase 7)
  const [showFaceEnrollModal, setShowFaceEnrollModal] = useState(false);
  const [faceEnrollStudent, setFaceEnrollStudent] = useState(null);

  // Biometric Fallback System Modal States (Phase 9)
  const [showFallbackModal, setShowFallbackModal] = useState(false);

  // Institution Broadcast Announcement Modal State (Part 3)
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);

  // Feedback Form System
  const feedbackState = useFeedback();
  const {
    showFeedbackModal,
    setShowFeedbackModal,
    feedbacks,
    setFeedbacks,
    isLoadingFeedbacks,
    fetchFeedbacks,
    reviewFeedback,
  } = feedbackState;



  // New Voice State Machine & Resiliency Refs
  const voiceSystemStateRef = useRef('off'); // 'off', 'wake_word', 'active_assistant', 'chatbot_mic'
  const isWakeWordRunningRef = useRef(false);
  const isActiveAssistantRunningRef = useRef(false);
  const isChatbotMicRunningRef = useRef(false);
  const isSpeakingRef = useRef(false);

  // In-App Update Checker
  const {
    updateAvailable,
    setUpdateAvailable,
    updateDismissed,
    setUpdateDismissed,
    updateDownloadedToast,
    setUpdateDownloadedToast,
    serverLatestVersion,
    updateActiveFlag,
    handleManualCheck,
  } = useUpdateChecker(currentUser);
  const [explorationSettings, setExplorationSettings] = useState(() => loadExplorationSettings());
  const [subscriptionPlan, setSubscriptionPlan] = useState('free');
  const [hasPremiumAccess, setHasPremiumAccess] = useState(false);


  // Initialize Spring Physics settings on launch
  useEffect(() => {
    try {
      const settings = loadFuturisticSettings();
      if (settings.customSpringEnabled) {
        document.body.classList.add('spring-physics');
      }
    } catch { /* ignore fallback error */ }
  }, []);

  // Navigation State Refs for event handlers without stale closures
  const activeTabRef = useRef(activeTab);
  const activeSubSettingRef = useRef(activeSubSetting);
  const activeDashboardSubTabRef = useRef(activeDashboardSubTab);
  const dashboardFeedbackDetailRef = useRef(dashboardFeedbackDetail);
  const showAddModalRef = useRef(false);
  const showEditStudentModalRef = useRef(false);
  const showFeedbackModalRef = useRef(showFeedbackModal);
  const showPrivacyPolicyRef = useRef(showPrivacyPolicy);
  const showDisputeModalRef = useRef(showDisputeModal);
  const showFaceEnrollModalRef = useRef(showFaceEnrollModal);
  const showFallbackModalRef = useRef(showFallbackModal);
  const showQrScannerModalRef = useRef(showQrScannerModal);
  const userRoleRef = useRef(userRole);
  const scannerBackRef = useRef(null);
  const isPopStateNavRef = useRef(false);

  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => { activeSubSettingRef.current = activeSubSetting; }, [activeSubSetting]);
  useEffect(() => { activeDashboardSubTabRef.current = activeDashboardSubTab; }, [activeDashboardSubTab]);
  useEffect(() => { dashboardFeedbackDetailRef.current = dashboardFeedbackDetail; }, [dashboardFeedbackDetail]);
  useEffect(() => { showFeedbackModalRef.current = showFeedbackModal; }, [showFeedbackModal]);
  useEffect(() => { showPrivacyPolicyRef.current = showPrivacyPolicy; }, [showPrivacyPolicy]);
  useEffect(() => { showDisputeModalRef.current = showDisputeModal; }, [showDisputeModal]);
  useEffect(() => { showFaceEnrollModalRef.current = showFaceEnrollModal; }, [showFaceEnrollModal]);
  useEffect(() => { showFallbackModalRef.current = showFallbackModal; }, [showFallbackModal]);
  useEffect(() => { showQrScannerModalRef.current = showQrScannerModal; }, [showQrScannerModal]);
  useEffect(() => { userRoleRef.current = userRole; }, [userRole]);

  // Handle Mobile Browser Back Button (popstate) & Android Native Hardware Back Button
  useEffect(() => {
    // 1. Mobile Web Browser Back Button / Gesture (popstate) for overlays & modals
    const handlePopState = () => {
      if (scannerBackRef.current) { scannerBackRef.current(true); return; }
      if (enrollWebcamBackRef.current) { enrollWebcamBackRef.current(true); return; }
      if (showQrScannerModalRef.current) { setShowQrScannerModal(false); return; }
      if (showDisputeModalRef.current) { setShowDisputeModal(false); return; }
      if (showFaceEnrollModalRef.current) { setShowFaceEnrollModal(false); return; }
      if (showFallbackModalRef.current) { setShowFallbackModal(false); return; }
      if (showFeedbackModalRef.current) { setShowFeedbackModal(false); return; }
      if (showPrivacyPolicyRef.current) { setShowPrivacyPolicy(false); return; }
      // Route & sub-page transitions (students, teachers, dashboard, settings) are synced by handleHashChange
    };

    window.addEventListener('popstate', handlePopState);

    // 2. Android Native Hardware Back Button (Capacitor App)
    let active = true;
    let handle = null;

    const initBackButton = async () => {
      try {
        const { App: CapApp } = await import('@capacitor/app');
        if (!active) return;
        handle = await CapApp.addListener('backButton', () => {
          if (scannerBackRef.current) { scannerBackRef.current(false); return; }
          if (enrollWebcamBackRef.current) { enrollWebcamBackRef.current(false); return; }
          if (showQrScannerModalRef.current) { setShowQrScannerModal(false); return; }
          if (showDisputeModalRef.current) { setShowDisputeModal(false); return; }
          if (showFaceEnrollModalRef.current) { setShowFaceEnrollModal(false); return; }
          if (showFallbackModalRef.current) { setShowFallbackModal(false); return; }
          if (showFeedbackModalRef.current) { setShowFeedbackModal(false); return; }
          if (showPrivacyPolicyRef.current) { setShowPrivacyPolicy(false); return; }

          const curTab = activeTabRef.current;
          const hasSubPageOpen =
            (curTab === 'students' && (showAddModalRef.current || showEditStudentModalRef.current)) ||
            (curTab === 'teachers' && (teacherFormViewRef.current !== 'list' || subjectFormViewRef.current !== 'list' || showScheduleFormRef.current)) ||
            ((curTab === 'student-attendance' || (curTab === 'dashboard' && userRoleRef.current === 'student')) && studentRouteRef.current !== null) ||
            activeSubSettingRef.current !== null ||
            activeDashboardSubTabRef.current !== null ||
            tabHistoryRef.current.length > 0 ||
            (curTab !== 'dashboard' && curTab !== 'student-attendance');

          if (hasSubPageOpen) {
            handleNavigateBack();
          } else {
            CapApp.exitApp();
          }
        });
      } catch {
        // Not running in Capacitor or native plugin unavailable
      }
    };

    initBackButton();

    return () => {
      window.removeEventListener('popstate', handlePopState);
      active = false;
      if (handle) {
        if (typeof handle.then === 'function') {
          handle.then(h => h.remove()).catch(() => {});
        } else if (typeof handle.remove === 'function') {
          handle.remove();
        }
      }
    };
  }, []);



  // Fetch premium + subscription status
  useEffect(() => {
    if (!token || userRole === 'student') return;
    systemApi.fetchPremiumStatus(token)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.premium) setHasPremiumAccess(true);
        if (data?.subscription_plan) setSubscriptionPlan(data.subscription_plan);
      })
      .catch(() => {});
  }, [token, userRole]);

  // Unified Speech Recognition State Machine Coordinator
  const syncVoiceListeners = useCallback(() => {
    if (!token) {
      voiceSystemStateRef.current = 'off';
    }

    let state = voiceSystemStateRef.current;
    
    // If wake word is requested but not enabled, fall back to off
    if (state === 'wake_word' && !botWakeWordEnabled) {
      voiceSystemStateRef.current = 'off';
      state = 'off';
    }

    const isSpeaking = isSpeakingRef.current;

    console.log(`[VoiceSync] State: ${state}, isSpeaking: ${isSpeaking}, running: wake=${isWakeWordRunningRef.current}, active=${isActiveAssistantRunningRef.current}, chatMic=${isChatbotMicRunningRef.current}`);

    // If speaking, we must temporarily abort all recognition instances to prevent feedback loop
    if (isSpeaking || state === 'off') {
      if (wakeWordRecRef.current && isWakeWordRunningRef.current) {
        try { wakeWordRecRef.current.abort(); } catch (err) { /* ignore fallback error */ }
        isWakeWordRunningRef.current = false;
      }
      if (recognitionRef.current && (isActiveAssistantRunningRef.current || isChatbotMicRunningRef.current)) {
        try { recognitionRef.current.abort(); } catch (err) { /* ignore fallback error */ }
        isActiveAssistantRunningRef.current = false;
        isChatbotMicRunningRef.current = false;
      }
      return;
    }

    // 1. WAKE WORD STATE
    if (state === 'wake_word') {
      // Ensure active assistant or chatbot mic are stopped
      if (recognitionRef.current && (isActiveAssistantRunningRef.current || isChatbotMicRunningRef.current)) {
        try { recognitionRef.current.abort(); } catch (err) { /* ignore fallback error */ }
        isActiveAssistantRunningRef.current = false;
        isChatbotMicRunningRef.current = false;
      }

      if (!isWakeWordRunningRef.current) {
        startWakeWordListenerInternal();
      }
    }

    // 2. ACTIVE ASSISTANT STATE
    if (state === 'active_assistant') {
      // Ensure wake word is stopped
      if (wakeWordRecRef.current && isWakeWordRunningRef.current) {
        try { wakeWordRecRef.current.abort(); } catch (err) { /* ignore fallback error */ }
        isWakeWordRunningRef.current = false;
      }

      if (!isActiveAssistantRunningRef.current) {
        startActiveAssistantListenerInternal();
      }
    }

    // 3. CHATBOT MIC STATE
    if (state === 'chatbot_mic') {
      // Ensure wake word is stopped
      if (wakeWordRecRef.current && isWakeWordRunningRef.current) {
        try { wakeWordRecRef.current.abort(); } catch (err) { /* ignore fallback error */ }
        isWakeWordRunningRef.current = false;
      }

      if (!isChatbotMicRunningRef.current) {
        startChatbotMicListenerInternal();
      }
    }
  }, [token]);

  function startWakeWordListenerInternal() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition || !token) return;

    console.log("[Voice] Starting wake word listener...");
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-IN';

    recognition.onstart = () => {
      isWakeWordRunningRef.current = true;
      wakeWordErrorCountRef.current = 0; // Reset error count on successful start
    };

    recognition.onresult = (event) => {
      if (!event || !event.results || event.results.length === 0) return;
      const lastResultIndex = event.resultIndex;
      if (!event.results[lastResultIndex] || !event.results[lastResultIndex][0]) return;
      const speechText = event.results[lastResultIndex][0].transcript.toLowerCase().trim();
      console.log("[Voice] Wake word listener heard:", speechText);

      const wakeWords = ["hey raj", "he raj", "hai raj", "hi raj", "hello raj", "ok raj", "hey raaz", "he raaz", "hai raaz", "ay raj", "a raj"];
      let matchedWake = false;
      let commandPart = "";

      for (const wake of wakeWords) {
        if (speechText.startsWith(wake) || speechText.includes(" " + wake)) {
          matchedWake = true;
          const idx = speechText.indexOf(wake);
          commandPart = speechText.substring(idx + wake.length).trim();
          break;
        }
      }

      if (!matchedWake && (speechText.startsWith("raj ") || speechText.includes(" raj ") || speechText.endsWith(" raj"))) {
        matchedWake = true;
        const idx = speechText.indexOf("raj");
        commandPart = speechText.substring(idx + 3).trim();
      }

      if (matchedWake) {
        playCyberSound('success');
        
        // Show visual edge pulse
        setShowVoicePulseFlash(true);
        setTimeout(() => {
          setShowVoicePulseFlash(false);
        }, 1000);

        // Transition to active assistant
        voiceSystemStateRef.current = 'active_assistant';
        setIsVoiceAssistantMode(true);
        voiceAssistantActiveRef.current = true;
        
        // One-breath command execution
        if (commandPart) {
          console.log("[Voice] Executed one-breath command:", commandPart);
          setTimeout(() => {
            handleVoiceCommand(commandPart);
          }, 400);
        } else {
          syncVoiceListeners();
        }
      }
    };

    recognition.onerror = (e) => {
      console.warn("[Voice] Wake word listener error:", e.error);
      wakeWordErrorCountRef.current += 1;
      if (e.error === 'not-allowed' || wakeWordErrorCountRef.current > 5) {
        console.warn("[Voice] Disabling wake word listener due to repeated errors.");
        voiceSystemStateRef.current = 'off';
      }
    };

    recognition.onend = () => {
      isWakeWordRunningRef.current = false;
      setTimeout(() => {
        if (voiceSystemStateRef.current === 'wake_word' && !isSpeakingRef.current && token) {
          syncVoiceListeners();
        }
      }, 200);
    };

    wakeWordRecRef.current = recognition;
    try {
      recognition.start();
    } catch (err) {
      console.warn("[Voice] Failed to start wake word recognition:", err);
      isWakeWordRunningRef.current = false;
    }
  }

  function startActiveAssistantListenerInternal() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition || !token) return;

    console.log("[Voice] Starting active assistant listener...");
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-IN';

    recognition.onstart = () => {
      isActiveAssistantRunningRef.current = true;
      setIsListeningSpeech(true);
      voiceAssistantErrorCountRef.current = 0;
    };

    recognition.onresult = (event) => {
      if (!event || !event.results || event.results.length === 0) return;
      const speechText = event.results[0][0].transcript;
      if (!speechText || !speechText.trim()) return;

      console.log("[Voice] Active assistant heard:", speechText);

      // Check if it's a valid navigation/control command
      if (handleVoiceCommand(speechText)) {
        return;
      }

      // If it is NOT a command, ignore silently and keep listening (recycle listener)
      console.log("[Voice] Non-command ignored in voice mode:", speechText);
      setTimeout(() => {
        if (voiceSystemStateRef.current === 'active_assistant' && !isSpeakingRef.current) {
          syncVoiceListeners();
        }
      }, 300);
    };

    recognition.onerror = (e) => {
      console.error("[Voice] Active assistant listener error:", e.error);
      setIsListeningSpeech(false);
      
      voiceAssistantErrorCountRef.current += 1;
      if (voiceAssistantErrorCountRef.current > 5) {
        console.warn("[Voice] Too many errors. Falling back to wake word mode.");
        voiceSystemStateRef.current = botWakeWordEnabled ? 'wake_word' : 'off';
        setIsVoiceAssistantMode(false);
        voiceAssistantActiveRef.current = false;
        voiceAssistantErrorCountRef.current = 0;
        syncVoiceListeners();
        return;
      }
    };

    recognition.onend = () => {
      isActiveAssistantRunningRef.current = false;
      setIsListeningSpeech(false);
      
      setTimeout(() => {
        if (voiceSystemStateRef.current === 'active_assistant' && !isSpeakingRef.current && token) {
          syncVoiceListeners();
        }
      }, 200);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (err) {
      console.warn("[Voice] Failed to start active assistant recognition:", err);
      isActiveAssistantRunningRef.current = false;
    }
  }

  function startChatbotMicListenerInternal() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition || !token) return;

    console.log("[Voice] Starting chatbot mic listener...");
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isChatbotMicRunningRef.current = true;
      setIsListeningSpeech(true);
    };

    recognition.onresult = (event) => {
      if (!event || !event.results || event.results.length === 0) return;
      const speechToText = event.results[0][0].transcript;
      if (!speechToText || !speechToText.trim()) return;

      // Try parsing as a global voice command first
      if (handleVoiceCommand(speechToText)) {
        return;
      }

      setChatInput((prev) => prev ? prev + ' ' + speechToText : speechToText);
      playCyberSound('success');
    };

    recognition.onerror = (event) => {
      console.error("[Voice] Chatbot mic recognition error:", event.error);
      setIsListeningSpeech(false);
      playCyberSound('error');
    };

    recognition.onend = () => {
      isChatbotMicRunningRef.current = false;
      setIsListeningSpeech(false);
      
      setTimeout(() => {
        if (voiceSystemStateRef.current === 'chatbot_mic') {
          voiceSystemStateRef.current = isVoiceAssistantMode ? 'active_assistant' : (botWakeWordEnabled ? 'wake_word' : 'off');
          syncVoiceListeners();
        }
      }, 200);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (err) {
      console.warn("[Voice] Failed to start chatbot mic recognition:", err);
      isChatbotMicRunningRef.current = false;
    }
  }

  // Token synchronization effect
  useEffect(() => {
    if (token && botWakeWordEnabled) {
      voiceSystemStateRef.current = 'wake_word';
      syncVoiceListeners();
    } else {
      voiceSystemStateRef.current = 'off';
      syncVoiceListeners();
    }
    return () => {
      voiceSystemStateRef.current = 'off';
      syncVoiceListeners();
    };
  }, [token, botWakeWordEnabled, syncVoiceListeners]);

  // Watchdog timer to automatically heal dead voice listeners
  useEffect(() => {
    if (!token) return;

    const interval = setInterval(() => {
      const state = voiceSystemStateRef.current;
      const isSpeaking = isSpeakingRef.current;

      if (state === 'off' || isSpeaking) return;

      if (state === 'wake_word' && !isWakeWordRunningRef.current) {
        console.log("[Voice Watchdog] Wake-word listener is dead. Restarting...");
        syncVoiceListeners();
      } else if (state === 'active_assistant' && !isActiveAssistantRunningRef.current) {
        console.log("[Voice Watchdog] Active assistant listener is dead. Restarting...");
        syncVoiceListeners();
      } else if (state === 'chatbot_mic' && !isChatbotMicRunningRef.current) {
        console.log("[Voice Watchdog] Chatbot mic listener is dead. Restarting...");
        syncVoiceListeners();
      }
    }, 4000);

    return () => clearInterval(interval);
  }, [token, syncVoiceListeners]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      const loadVoices = () => {
        const voices = window.speechSynthesis.getVoices();
        setAvailableVoices(voices);
        if (voices.length > 0 && !botVoiceSelected) {
          const defaultVoice = voices.find(v => v.lang.startsWith('en')) || voices[0];
          setBotVoiceSelected(defaultVoice.name);
        }
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);





  const handleVoiceCommand = (text) => {
    const lowerSpeech = text.toLowerCase().trim();
    console.log("Voice Command Parser processing:", lowerSpeech);

    if (lowerSpeech === 'over' || lowerSpeech === 'over over' || lowerSpeech === 'stop' || lowerSpeech === 'terminate' || lowerSpeech === 'exit') {
      stopVoiceAssistantMode();
      playCyberSound('success');
      return true;
    }

    // Helper function to change tabs and close active modals/menus
    const changeTab = (tabId) => {
      setActiveTab(tabId);
      try {
        setMobileSidebarOpen(false);
      } catch { /* ignore fallback error */ }
      try {
        setMobileControlOpen(false);
      } catch { /* ignore fallback error */ }
      try {
        setShowScannerModal(false);
      } catch { /* ignore fallback error */ }
      try {
        setShowFeedbackModal(false);
      } catch { /* ignore fallback error */ }
    };

    // 1. Scanner specific helpers
    const triggerStartScanner = () => {
      changeTab('attendance');
      setTimeout(() => {
        try {
          setShowScannerModal(true);
          startAttendanceCam();
        } catch (err) {
          console.error("Failed to start scanner via voice:", err);
        }
      }, 300);
    };

    const triggerStopScanner = () => {
      try {
        stopAttendanceCam();
        setShowScannerModal(false);
      } catch (err) {
        console.error("Failed to stop scanner via voice:", err);
      }
    };

    // 2. DOM Clicker Helper — Smart, tab-aware, nav-deprioritized
    const flashElement = (el) => {
      const orig = { transition: el.style.transition, outline: el.style.outline, boxShadow: el.style.boxShadow };
      el.style.transition = 'all 0.15s ease-in-out';
      el.style.outline = '3px solid #00f0ff';
      el.style.boxShadow = '0 0 20px #00f0ff, inset 0 0 8px rgba(0,242,254,0.2)';
      setTimeout(() => {
        el.style.transition = orig.transition;
        el.style.outline = orig.outline;
        el.style.boxShadow = orig.boxShadow;
      }, 900);
    };

    const isElementVisible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      // Must have real dimensions and be in viewport (or near it)
      return rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight + 200 && rect.bottom > -200;
    };

    const isNavElement = (el) => {
      return (
        el.classList.contains('nav-item') ||
        el.closest('.bottom-nav') !== null ||
        el.closest('.sidebar-nav') !== null ||
        el.closest('.nav-bar') !== null ||
        el.closest('[class*="nav-item"]') !== null
      );
    };

    const clickElementByText = (targetText, delay = 0) => {
      const doClick = () => {
        const query = targetText.toLowerCase().trim();
        if (!query || query.length < 2) return false;

        // Select all interactive elements
        const elements = Array.from(document.querySelectorAll(
          'button, a[href], input[type="button"], input[type="submit"], [role="button"], [class*="btn"], [class*="button"]'
        ));

        let bestMatch = null;
        let highestScore = 0;

        for (const el of elements) {
          if (!isElementVisible(el)) continue;

          // Get all text content/attributes
          const rawText = (el.innerText || el.textContent || '').toLowerCase().trim();
          // Strip icons/symbols — keep only alphabetic text
          const elText = rawText.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
          const elTitle = (el.getAttribute('title') || '').toLowerCase().trim();
          const elLabel = (el.getAttribute('aria-label') || '').toLowerCase().trim();
          const elId = (el.id || '').toLowerCase().replace(/-/g, ' ').replace(/_/g, ' ');

          const matchSources = [elText, elTitle, elLabel, elId];

          // Nav elements get a heavy penalty — content buttons should win
          const navPenalty = isNavElement(el) ? 0.25 : 1.0;

          for (const src of matchSources) {
            if (!src) continue;

            // Exact match is highest priority
            if (src === query) {
              const score = 1000 * navPenalty;
              if (score > highestScore) {
                highestScore = score;
                bestMatch = el;
              }
              break;
            }

            // Full phrase contained in element text
            if (src.includes(query)) {
              // Score: how much of el's text the query covers × nav penalty
              const score = (query.length / src.length) * 100 * navPenalty;
              if (score > highestScore) {
                highestScore = score;
                bestMatch = el;
              }
            }
          }

          if (highestScore >= 1000) break; // perfect non-nav match found
        }

        if (bestMatch) {
          console.log("[Voice Clicker] Clicking:", bestMatch.innerText?.trim(), bestMatch);
          flashElement(bestMatch);
          bestMatch.click();
          // Also try dispatching MouseEvent for elements that need it
          bestMatch.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          return true;
        }
        return false;
      };

      if (delay > 0) {
        setTimeout(doClick, delay);
        return true; // Optimistically return true for delayed clicks
      }
      return doClick();
    };

    // Tab-aware click: switch to tab first, then click after render
    const tabAwareClick = (tabId, buttonText) => {
      changeTab(tabId); // Use changeTab so menus close and state syncs
      setTimeout(() => {
        // Try exact text match first, then partial word matches
        if (!clickElementByText(buttonText, 0)) {
          const words = buttonText.split(' ');
          for (const word of words) {
            if (word.length > 3 && clickElementByText(word, 0)) break;
          }
        }
      }, 600); // 600ms for React to fully re-render the new tab
    };

    // 3. Scroll Helper
    const performScroll = (direction) => {
      const scrollAmt = 500;
      const scrollAllContainers = (top) => {
        document.querySelectorAll('div, section, main, tbody, ul, ol').forEach(el => {
          try {
            const style = window.getComputedStyle(el);
            if (el.scrollHeight > el.clientHeight && (style.overflowY === 'auto' || style.overflowY === 'scroll')) {
              if (top === 'top') el.scrollTo({ top: 0, behavior: 'smooth' });
              else if (top === 'bottom') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
              else el.scrollBy({ top: top, behavior: 'smooth' });
            }
          } catch { /* ignore fallback error */ }
        });
      };

      if (direction === 'down') {
        window.scrollBy({ top: scrollAmt, behavior: 'smooth' });
        scrollAllContainers(scrollAmt);
      } else if (direction === 'up') {
        window.scrollBy({ top: -scrollAmt, behavior: 'smooth' });
        scrollAllContainers(-scrollAmt);
      } else if (direction === 'top') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        scrollAllContainers('top');
      } else if (direction === 'bottom') {
        window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
        scrollAllContainers('bottom');
      }
    };

    // 4. Voice Commands Processing

    // A. Navigation Commands (Fuzzy Match & Multi-lingual)
    if (lowerSpeech.includes('dashboard') || lowerSpeech.includes('home') || lowerSpeech.includes('main page') || lowerSpeech.includes('telemetry')) {
      const dest = userRole === 'student' ? 'student-attendance' : 'dashboard';
      changeTab(dest);
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('my profile') || lowerSpeech.includes('my account') || lowerSpeech === 'profile') {
      changeTab('student-profile');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('attendance logs') || lowerSpeech.includes('attendance register') || lowerSpeech.includes('attendance sheet') || lowerSpeech === 'logs') {
      changeTab('logs');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech === 'session history' || lowerSpeech === 'history' || lowerSpeech.includes('session-history') || lowerSpeech.includes('sessions')) {
      changeTab('session-history');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech === 'reports' || lowerSpeech.includes('attendance reports') || lowerSpeech.includes('absentee alerts')) {
      changeTab('reports');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('security settings') || lowerSpeech === 'settings' || lowerSpeech.includes('geofence') || lowerSpeech.includes('ip settings')) {
      if (userRole === 'admin') {
        changeTab('settings');
        playCyberSound('success');
      } else {
        playCyberSound('error');
      }
      return true;
    }
    if (lowerSpeech === 'student directory' || lowerSpeech === 'students' || lowerSpeech === 'student list') {
      changeTab('students');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech === 'teacher directory' || lowerSpeech === 'teachers' || lowerSpeech === 'timetable') {
      changeTab('teachers');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech === 'ai assistant' || lowerSpeech === 'chatbot' || lowerSpeech === 'open chat') {
      changeTab('ai-assistant');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('attendance scanner') || lowerSpeech.includes('face scanner') || lowerSpeech === 'attendance') {
      changeTab('attendance');
      playCyberSound('success');
      return true;
    }

    // B. Direct Action Shortcuts (Tab-aware — switch + click after render)
    if (lowerSpeech.includes('add student') || lowerSpeech.includes('register student') || lowerSpeech.includes('new student')) {
      tabAwareClick('students', 'Register Student');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('add teacher') || lowerSpeech.includes('register teacher') || lowerSpeech.includes('new teacher')) {
      tabAwareClick('teachers', 'Register Teacher');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('start scanner') || lowerSpeech.includes('open scanner') || lowerSpeech.includes('camera on') || lowerSpeech.includes('start camera') || lowerSpeech.includes('scanner chalu') || lowerSpeech.includes('attendance lagao') || lowerSpeech.includes('scan karo')) {
      triggerStartScanner(); // Uses the pre-defined helper that properly starts cam
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('stop scanner') || lowerSpeech.includes('close scanner') || lowerSpeech.includes('camera off') || lowerSpeech.includes('stop camera') || lowerSpeech.includes('scanner band') || lowerSpeech.includes('camera band karo')) {
      triggerStopScanner(); // Uses the pre-defined helper that properly stops cam
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('download report') || lowerSpeech.includes('download pdf') || lowerSpeech.includes('export report')) {
      tabAwareClick('reports', 'Download PDF');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('send alerts') || lowerSpeech.includes('send absentee') || lowerSpeech.includes('alert bhejo')) {
      tabAwareClick('reports', 'Send Absentee Alerts');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('generate report') || lowerSpeech.includes('fetch report') || lowerSpeech.includes('report generate')) {
      tabAwareClick('reports', 'Generate Report');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('download logs') || lowerSpeech.includes('export logs') || lowerSpeech.includes('download attendance')) {
      tabAwareClick('logs', 'Download CSV');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('start session') || lowerSpeech.includes('session chalu') || lowerSpeech.includes('custom session')) {
      tabAwareClick('attendance', 'Start Custom Session');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('stop session') || lowerSpeech.includes('session band') || lowerSpeech.includes('end session')) {
      tabAwareClick('attendance', 'Stop Session');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('train model') || lowerSpeech.includes('train faces') || lowerSpeech.includes('retrain')) {
      tabAwareClick('students', 'Train Recognition');
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('capture face') || lowerSpeech.includes('webcam chalu') || lowerSpeech.includes('open webcam')) {
      setShowWebcamModal(true);
      playCyberSound('success');
      return true;
    }
    if (lowerSpeech.includes('close form') || lowerSpeech.includes('close modal') || lowerSpeech.includes('close popup') || lowerSpeech.includes('close window') || lowerSpeech === 'cancel' || lowerSpeech.includes('band karo modal') || lowerSpeech === 'go back' || lowerSpeech === 'wapas jao') {
      setShowAddModal(false);
      setShowWebcamModal(false);
      setShowEditStudentModal(false);
      setShowEditStudentSelfModal(false);
      setShowScannerModal(false);
      setShowFeedbackModal(false);
      try { stopWebcam(); } catch { /* ignore fallback error */ }
      try { stopAttendanceCam(); } catch { /* ignore fallback error */ }
      playCyberSound('click');
      return true;
    }

    // C. Smart Scroll Controls
    if (lowerSpeech.includes('scroll down') || lowerSpeech.includes('neeche') || lowerSpeech === 'go down' || lowerSpeech === 'page down') {
      performScroll('down'); playCyberSound('success'); return true;
    }
    if (lowerSpeech.includes('scroll up') || lowerSpeech.includes('upar') || lowerSpeech === 'go up' || lowerSpeech === 'page up') {
      performScroll('up'); playCyberSound('success'); return true;
    }
    if (lowerSpeech.includes('scroll to top') || lowerSpeech.includes('sabse upar') || lowerSpeech === 'top') {
      performScroll('top'); playCyberSound('success'); return true;
    }
    if (lowerSpeech.includes('scroll to bottom') || lowerSpeech.includes('sabse neeche') || lowerSpeech === 'bottom') {
      performScroll('bottom'); playCyberSound('success'); return true;
    }

    // D. Smart Search Input Typing
    if (lowerSpeech.startsWith('search ') || lowerSpeech.startsWith('find ') || lowerSpeech.startsWith('filter ') || lowerSpeech.includes(' khojo')) {
      let query = '';
      if (lowerSpeech.startsWith('search ')) query = text.substring(7).trim();
      else if (lowerSpeech.startsWith('find ')) query = text.substring(5).trim();
      else if (lowerSpeech.startsWith('filter ')) query = text.substring(7).trim();
      else if (lowerSpeech.includes(' khojo')) query = text.substring(0, lowerSpeech.lastIndexOf(' khojo')).trim();

      if (query) {
        const inputs = Array.from(document.querySelectorAll('input[type="text"], input[type="search"], input[placeholder*="Search" i], input[placeholder*="search" i], input[placeholder*="Filter" i]'));
        const visible = inputs.filter(inp => isElementVisible(inp));
        if (visible.length > 0) {
          const inp = visible[0];
          inp.focus();
          // React-compatible value setting
          const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeInputValueSetter.call(inp, query);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          playCyberSound('success');
          return true;
        }
      }
    }

    // E. General Commands
    if (lowerSpeech === 'refresh' || lowerSpeech === 'reload' || lowerSpeech === 'refresh page') {
      playCyberSound('success');
      setTimeout(() => window.location.reload(), 500);
      return true;
    }
    if (lowerSpeech === 'logout' || lowerSpeech === 'log out' || lowerSpeech === 'sign out') {
      playCyberSound('success');
      setTimeout(() => handleLogout(), 500);
      return true;
    }
    if (lowerSpeech === 'stop' || lowerSpeech === 'sleep' || lowerSpeech === 'stop listening' || lowerSpeech === 'close assistant' || lowerSpeech === 'band ho jao') {
      playCyberSound('click');
      stopVoiceAssistantMode();
      return true;
    }

    // F. Explicit click/press/tap/open commands — use smart clicker
    let clickTarget = "";
    if (lowerSpeech.startsWith('click on ')) clickTarget = text.substring(9).trim();
    else if (lowerSpeech.startsWith('click ')) clickTarget = text.substring(6).trim();
    else if (lowerSpeech.startsWith('press ')) clickTarget = text.substring(6).trim();
    else if (lowerSpeech.startsWith('tap on ')) clickTarget = text.substring(7).trim();
    else if (lowerSpeech.startsWith('tap ')) clickTarget = text.substring(4).trim();
    else if (lowerSpeech.startsWith('select ')) clickTarget = text.substring(7).trim();
    else if (lowerSpeech.startsWith('open ')) clickTarget = text.substring(5).trim();

    if (clickTarget) {
      if (clickElementByText(clickTarget)) { playCyberSound('success'); return true; }
      // Word-by-word fallback
      for (const word of clickTarget.split(' ')) {
        if (word.length > 3 && clickElementByText(word)) { playCyberSound('success'); return true; }
      }
    }

    // G. Last resort — try clicking any visible element matching the full spoken phrase
    if (lowerSpeech.length > 3 && clickElementByText(lowerSpeech)) {
      playCyberSound('success');
      return true;
    }

    return false;
  };

  const handleToggleSpeechRecognition = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition is not supported in this browser. Please try Google Chrome or MS Edge.");
      return;
    }

    if (voiceSystemStateRef.current === 'chatbot_mic') {
      voiceSystemStateRef.current = isVoiceAssistantMode ? 'active_assistant' : (botWakeWordEnabled ? 'wake_word' : 'off');
      syncVoiceListeners();
    } else {
      voiceSystemStateRef.current = 'chatbot_mic';
      syncVoiceListeners();
    }
  };

  const handleSpeakText = (text, onEndCallback = null) => {
    if (!text) return;
    
    // Play success chime first
    playCyberSound('success');
    
    if (soundEnabled && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      
      const cleanText = text.replace(/[*#_`~]/g, ''); // strip markdown formatting for cleaner speech
      const utterance = new SpeechSynthesisUtterance(cleanText);
      
      // Load custom voice config
      if (botVoiceSelected) {
        const voices = window.speechSynthesis.getVoices();
        const selected = voices.find(v => v.name === botVoiceSelected);
        if (selected) utterance.voice = selected;
      }
      
      utterance.rate = voiceSpeed; // rate of speech
      utterance.pitch = voicePitch; // pitch scaling
      utterance.volume = audioVolume; // volume setting
      
      utterance.onstart = () => {
        isSpeakingRef.current = true;
      };
      
      utterance.onend = () => {
        isSpeakingRef.current = false;
        if (onEndCallback) onEndCallback();
      };
      
      utterance.onerror = () => {
        isSpeakingRef.current = false;
        if (onEndCallback) onEndCallback();
      };
      
      window.speechSynthesis.speak(utterance);
    } else {
      if (onEndCallback) {
        setTimeout(onEndCallback, 400);
      }
    }
  };

  const startVoiceAssistantMode = () => {
    playCyberSound('success');
    setIsVoiceAssistantMode(true);
    voiceAssistantActiveRef.current = true;
    voiceSystemStateRef.current = 'active_assistant';
    syncVoiceListeners();
  };

  const stopVoiceAssistantMode = () => {
    playCyberSound('click');
    setIsVoiceAssistantMode(false);
    voiceAssistantActiveRef.current = false;
    voiceSystemStateRef.current = botWakeWordEnabled ? 'wake_word' : 'off';
    window.speechSynthesis.cancel();
    syncVoiceListeners();
  };

  // Auto scroll chat to bottom when messages update
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, isChatLoading]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileControlOpen, setMobileControlOpen] = useState(false);
  const [isMobileView, setIsMobileView] = useState(false);
  const [universalSearchOpen, setUniversalSearchOpen] = useState(false);
  const [pendingPasswordResetToken, setPendingPasswordResetToken] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search || '');
      const hq = (window.location.hash || '').split('?')[1] || '';
      const hp = new URLSearchParams(hq);
      return (hp.get('reset_token') || sp.get('reset_token') || '').trim();
    } catch {
      return '';
    }
  });
  useEffect(() => {
    const syncResetToken = () => {
      try {
        const sp = new URLSearchParams(window.location.search || '');
        const hq = (window.location.hash || '').split('?')[1] || '';
        const hp = new URLSearchParams(hq);
        const tok = (hp.get('reset_token') || sp.get('reset_token') || '').trim();
        if (tok) setPendingPasswordResetToken(tok);
      } catch { /* ignore */ }
    };
    window.addEventListener('hashchange', syncResetToken);
    return () => window.removeEventListener('hashchange', syncResetToken);
  }, []);
  const sessionInitializedRef = useRef(false);
  const loginJustCompletedRef = useRef(false);
  const loginBootstrapDoneRef = useRef(false);
  const lastDashboardSyncRef = useRef(0);

  // Phase 5 States
  const [diagnosticWarnings, setDiagnosticWarnings] = useState({ lighting: '', distance: '' });





  // Manual Attendance States
  const manualReturnTab = useRef('attendance');
  const isManualAttendanceOpen = activeTab === 'manual-register' && ['admin', 'teacher'].includes(userRole);
  const [manualFeedback, setManualFeedback] = useState('');
  const setIsManualAttendanceOpen = (open) => {
    if (open) {
      manualReturnTab.current = activeTab;
      setManualFeedback('');
    }
    setActiveTab(open ? 'manual-register' : manualReturnTab.current);
  };
  const [manualSubjectId, setManualSubjectId] = useState('');
  const [manualDate, setManualDate] = useState(getLocalDateString());
  const [manualPeriod, setManualPeriod] = useState('Period 1');
  const [manualAttendanceData, setManualAttendanceData] = useState({}); // student_id -> { status: 'Present', remarks: '' }
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);
  const [manualSearchQuery, setManualSearchQuery] = useState('');


  // Student Portal Selfie face upload states
  const [studentWebcamActive, setStudentWebcamActive] = useState(false);
  const [selfieError, setSelfieError] = useState('');
  const [selfieSuccess, setSelfieSuccess] = useState('');
  const [isUploadingSelfie, setIsUploadingSelfie] = useState(false);
  const studentVideoRef = React.useRef(null);
  const studentCanvasRef = React.useRef(null);
  const studentStreamRef = React.useRef(null);

  // Webcam Face Capture & Training States
  const [showWebcamModal, setShowWebcamModal] = useState(false);
  const [captureStudent, setCaptureStudent] = useState(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturedCount, setCapturedCount] = useState(0);
  const [webcamActive, setWebcamActive] = useState(false);
  const [webcamError, setWebcamError] = useState('');
  const [isTraining, setIsTraining] = useState(false);
  const [trainMessage, setTrainMessage] = useState('');

  // Face Attendance Scanner States & Refs
  const [attendanceActive, setAttendanceActive] = useState(false);
  const [recognizedStudents, setRecognizedStudents] = useState([]);
  const [serverRecognizedFaces, setServerRecognizedFaces] = useState(null);
  const serverRecognizedFacesRef = useRef(null);
  const updateServerRecognizedFaces = (val) => {
    setServerRecognizedFaces(val);
    serverRecognizedFacesRef.current = val;
  };
  const [attendanceError, setAttendanceError] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('Camera Offline');
  const [wsConnected, setWsConnected] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [scannerBootActive, setScannerBootActive] = useState(false);
  const [webcamBootActive, setWebcamBootActive] = useState(false);
  const [studentWebcamBootActive, setStudentWebcamBootActive] = useState(false);

  // Mobile-First Daily Driver UX States
  const [appLang, setAppLang] = useState(getStoredLanguage);
  const [showAccessibilityModal, setShowAccessibilityModal] = useState(false);
  const [showPrivacyCenterModal, setShowPrivacyCenterModal] = useState(false);

  // Voice Assistant States
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceSpeed, setVoiceSpeed] = useState(1.0); // speech rate
  const [voiceAnnounceLiveness, setVoiceAnnounceLiveness] = useState(false);

  // Phase 3 Cyber-Aesthetic States
  const [voicePitch, setVoicePitch] = useState(parseFloat(localStorage.getItem('voicePitch') || '1.0'));
  const [voiceRobotEffect, setVoiceRobotEffect] = useState(localStorage.getItem('voiceRobotEffect') === 'true');

  // Phase 4 Ultra Sci-Fi States
  const [ambientHumActive, setAmbientHumActive] = useState(localStorage.getItem('ambientHumActive') === 'true');
  const [ambientHumVolume, setAmbientHumVolume] = useState(parseFloat(localStorage.getItem('ambientHumVolume') || '0.1'));
  const [thermalHudEnabled, setThermalHudEnabled] = useState(localStorage.getItem('thermalHudEnabled') === 'true');
  const [crtOverlayEnabled, setCrtOverlayEnabled] = useState(localStorage.getItem('crtOverlayEnabled') === 'true');

  // Extreme Control & Security States
  const [biometricMatchThreshold, setBiometricMatchThreshold] = useState(parseFloat(localStorage.getItem('biometricMatchThreshold') || '0.92'));
  const [biometricConfidenceFilterEnabled, setBiometricConfidenceFilterEnabled] = useState(localStorage.getItem('biometricConfidenceFilterEnabled') === 'true');
  const [antiSpoofingThreshold, setAntiSpoofingThreshold] = useState(parseFloat(localStorage.getItem('antiSpoofingThreshold') || '0.20'));
  const antiSpoofingThresholdRef = React.useRef(antiSpoofingThreshold);
  const lastBiometricPolicyRef = React.useRef('');
  const [livenessBypass, setLivenessBypass] = useState(true);
  const livenessBypassRef = React.useRef(livenessBypass);
  const [aiCognitiveLevel, setAiCognitiveLevel] = useState(localStorage.getItem('aiCognitiveLevel') || 'standard');
  const [diagnosticLevel, setDiagnosticLevel] = useState(localStorage.getItem('diagnosticLevel') || 'DEBUG');

  // System Health States
  const [systemHealth, setSystemHealth] = useState(null);
  const [apiLatency, setApiLatency] = useState(0);
  const [serverLatencyMs, setServerLatencyMs] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);

  // Logs UI Upgrade States
  const [logsViewMode, setLogsViewMode] = useState('grid'); // 'grid' | 'chrono'
  const [selectedAuditLog, setSelectedAuditLog] = useState(null);
  const [quickFilterStatus, setQuickFilterStatus] = useState('all'); // 'all' | 'present' | 'absent'

  useEffect(() => {
    selectedAuditLogRef.current = selectedAuditLog;
  }, [selectedAuditLog]);


  useEffect(() => {
    localStorage.setItem('voicePitch', voicePitch);
  }, [voicePitch]);
  useEffect(() => {
    localStorage.setItem('voiceRobotEffect', voiceRobotEffect);
  }, [voiceRobotEffect]);
  useEffect(() => {
    localStorage.setItem('ambientHumActive', ambientHumActive);
  }, [ambientHumActive]);
  useEffect(() => {
    localStorage.setItem('ambientHumVolume', ambientHumVolume);
  }, [ambientHumVolume]);
  useEffect(() => {
    localStorage.setItem('thermalHudEnabled', thermalHudEnabled);
  }, [thermalHudEnabled]);
  useEffect(() => {
    localStorage.setItem('crtOverlayEnabled', crtOverlayEnabled);
  }, [crtOverlayEnabled]);
  useEffect(() => {
    localStorage.setItem('biometricMatchThreshold', biometricMatchThreshold);
  }, [biometricMatchThreshold]);
  useEffect(() => {
    localStorage.setItem('biometricConfidenceFilterEnabled', biometricConfidenceFilterEnabled);
  }, [biometricConfidenceFilterEnabled]);
  useEffect(() => {
    localStorage.setItem('antiSpoofingThreshold', antiSpoofingThreshold);
    antiSpoofingThresholdRef.current = antiSpoofingThreshold;
  }, [antiSpoofingThreshold]);
  useEffect(() => {
    localStorage.setItem('livenessBypass', livenessBypass);
    livenessBypassRef.current = livenessBypass;
  }, [livenessBypass]);
  useEffect(() => {
    localStorage.setItem('aiCognitiveLevel', aiCognitiveLevel);
  }, [aiCognitiveLevel]);
  useEffect(() => {
    localStorage.setItem('diagnosticLevel', diagnosticLevel);
  }, [diagnosticLevel]);
  
  // Liveness check states & refs
  const [livenessStatus, setLivenessStatus] = useState('pending');
  const [scannerQualityHint, setScannerQualityHint] = useState(''); // 'pending', 'verifying', 'verified'
  const [livenessMessage, setLivenessMessage] = useState('Camera Offline');
  const eyeStateRef = React.useRef('open');
  const [eyeState, setEyeState] = useState('open');
  const livenessStatusRef = React.useRef('pending');
  const faceLockStartRef = React.useRef(null);
  const faceMeshRef = React.useRef(null);
  const [attendanceFacingMode, setAttendanceFacingMode] = useState('user');
  const attendanceFacingModeRef = React.useRef('user');
  useEffect(() => {
    attendanceFacingModeRef.current = attendanceFacingMode;
  }, [attendanceFacingMode]);
  
  const attendanceVideoRef = React.useRef(null);
  const attendanceImageRef = React.useRef(null);
  const attendanceCanvasRef = React.useRef(null);
  const attendanceStreamRef = React.useRef(null);

  // Attendance Reports States
  const [reportStartDate, setReportStartDate] = useState(
    getLocalDateString(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))
  );
  const [reportEndDate, setReportEndDate] = useState(
    getLocalDateString()
  );
  const [reportDeptFilter, setReportDeptFilter] = useState('');
  const [reportData, setReportData] = useState(() => {
    try {
      const slug = getActiveTenantSlug() || 'default';
      const tok = localStorage.getItem('token') || sessionStorage.getItem('token') || '';
      if (!tok) return { total_working_days: 0, students: [] };
      const raw = localStorage.getItem(`sg_reports_v1_${slug}_${String(tok).slice(-16)}`);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && Array.isArray(parsed.students)) return parsed;
    } catch { /* ignore */ }
    return { total_working_days: 0, students: [] };
  });
  const [isLoadingReport, setIsLoadingReport] = useState(false);
  const [isSendingAlerts, setIsSendingAlerts] = useState(false);
  const [reportAlertMsg, setReportAlertMsg] = useState(null);
  const [cameraScanSettings, setCameraScanSettings] = useState(() => loadCameraSettings());
  const meshFrameSkipRef = useRef(0);
  const lastLandmarksRef = useRef(null);
  const lastFaceBoxRef = useRef(null);
  const lastFaceBoxesRef = useRef([]); // To support multiple face boxes
  const lastFaceDetectedRef = useRef(false);
  const faceDetectorRef = useRef(null);
  const recognitionBusyRef = useRef(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [isDemoMode, setIsDemoMode] = React.useState(localStorage.getItem('isDemoMode') === 'true');

  const scannerStateInfo = useMemo(() => {
    if (!attendanceActive && !scannerBootActive) {
      return { type: 'offline', text: 'Camera Offline', icon: <Camera size={14} /> };
    }
    if (scannerBootActive) {
      return { type: 'booting', text: 'Starting camera...', icon: <RefreshCw size={14} className="spin-fast" /> };
    }
    if (attendanceError) {
      return { type: 'failed', text: 'Camera Error', icon: <AlertCircle size={14} /> };
    }
    if (scannedStudent) {
      if (scannedStudent.status === 'Already Marked' || scannedStudent.already_marked || String(scannedStudent.status).toLowerCase().includes('already')) {
        return { type: 'already_marked', text: 'Already Marked Today', icon: <AlertCircle size={14} /> };
      }
      return { type: 'verified', text: 'Attendance Recorded', icon: <CheckCircle2 size={14} /> };
    }
    if (isScanning) {
      return { type: 'recognizing', text: 'Verifying face...', icon: <RefreshCw size={14} className="spin-fast" /> };
    }
    if (['No confirmed match', 'Verification unavailable', 'No enrolled faces', 'No clear face detected'].includes(scanStatus)) return { type: 'failed', text: scanStatus, icon: <AlertCircle size={14} /> };
    if (scanStatus && (scanStatus.toLowerCase().includes('failed') || scanStatus.toLowerCase().includes('low confidence') || scanStatus.toLowerCase().includes('unrecognized'))) {
      return { type: 'failed', text: 'Face Not Recognized', icon: <AlertCircle size={14} /> };
    }
    if (scanStatus && scanStatus.toLowerCase().includes('offline')) {
      return { type: 'offline_queued', text: 'Offline Mode • Queued', icon: <Clock size={14} /> };
    }
    if (livenessStatus === 'verifying' && !livenessBypass) {
      if (eyeState === 'closed') {
        return { type: 'liveness', text: 'Blink detected • Open eyes', icon: <Eye size={14} /> };
      }
      return { type: 'liveness', text: 'Blink check active', icon: <Eye size={14} /> };
    }
    if (faceDetected) {
      return { type: 'detected', text: 'Face detected • Hold steady', icon: <ScanFace size={14} /> };
    }
    return { type: 'searching', text: 'Position face in frame', icon: <ScanFace size={14} /> };
  }, [attendanceActive, scannerBootActive, attendanceError, scannedStudent, isScanning, scanStatus, livenessStatus, livenessBypass, eyeState, faceDetected]);

  // Refs for video, canvas & stream
  const videoRef = React.useRef(null);
  const canvasRef = React.useRef(null);
  const streamRef = React.useRef(null);

  // Data States
  const [stats, setStats] = React.useState(() => {
    try {
      const cached = localStorage.getItem('cached_stats');
      const cachedInst = localStorage.getItem('cached_stats_inst_id');
      const cachedDate = localStorage.getItem('cached_stats_date');
      const savedUser = localStorage.getItem('cached_user') || localStorage.getItem('currentUser');
      const userObj = savedUser ? JSON.parse(savedUser) : null;
      const expectedInst = userObj?.institution_id;
      const todayStr = getLocalDateString();
      if (cached && (!expectedInst || !cachedInst || String(cachedInst) === String(expectedInst))) {
        const parsed = JSON.parse(cached);
        // If date has rolled over, preserve total_students, departments & weekly trends so screen never flashes 0
        if (cachedDate !== todayStr) {
          return {
            ...parsed,
            total_present_today: 0,
            total_absent_today: parsed.total_students || 0,
            average_attendance_rate: 0
          };
        }
        return parsed;
      }
      return {
        total_students: 0,
        total_present_today: 0,
        total_absent_today: 0,
        average_attendance_rate: 0,
        department_stats: {},
        weekly_trends: []
      };
    } catch {
      return {
        total_students: 0,
        total_present_today: 0,
        total_absent_today: 0,
        average_attendance_rate: 0,
        department_stats: {},
        weekly_trends: []
      };
    }
  });

  const chartRef1 = React.useRef(null);
  const chartRef2 = React.useRef(null);
  const [chartWidth1, setChartWidth1] = React.useState(350);
  const [chartWidth2, setChartWidth2] = React.useState(350);

  React.useEffect(() => {
    const observers = [];

    const handleObserve = (ref, setWidth) => {
      if (!ref.current) return;
      const observer = new ResizeObserver((entries) => {
        if (!entries || entries.length === 0) return;
        const width = entries[0].contentRect.width;
        if (width > 0) {
          setWidth(width);
        }
      });
      observer.observe(ref.current);
      observers.push(observer);
    };

    // Delay checking slightly to allow transitions to complete, but let ResizeObserver handle updates
    const timer = setTimeout(() => {
      handleObserve(chartRef1, setChartWidth1);
      handleObserve(chartRef2, setChartWidth2);
    }, 100);

    return () => {
      clearTimeout(timer);
      observers.forEach(obs => obs.disconnect());
    };
  }, [activeTab, stats]);
  const [students, setStudents] = useState(() => {
    try {
      const cached = localStorage.getItem('cached_students');
      const cachedInst = localStorage.getItem('cached_students_inst_id');
      const savedUser = localStorage.getItem('cached_user') || localStorage.getItem('currentUser');
      const userObj = savedUser ? JSON.parse(savedUser) : null;
      const expectedInst = userObj?.institution_id;
      if (expectedInst && cachedInst && String(cachedInst) !== String(expectedInst)) {
        return [];
      }
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [logs, setLogs] = useState(() => {
    try {
      const scoped = readScopedList('logs');
      if (scoped) return scoped;
      const cached = localStorage.getItem('cached_logs');
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [departments, setDepartments] = useState([]);
  const [departmentsList, setDepartmentsList] = useState([]);

  const departmentsMatch = useCallback((deptA, deptB) => {
    const a = (deptA || '').trim();
    const b = (deptB || '').trim();
    if (!a || !b) return false;
    const norm = (val) => val.toLowerCase().replace(/[\s()_-]/g, '');
    if (a.toLowerCase() === b.toLowerCase() || norm(a) === norm(b)) return true;
    const collectAliases = (val) => {
      const lower = val.toLowerCase();
      const normalized = norm(val);
      const aliases = new Set([lower, normalized]);
      (departmentsList || []).forEach((d) => {
        const name = (d?.name || '').trim();
        const code = (d?.code || '').trim();
        const variants = [name.toLowerCase(), code.toLowerCase(), norm(name), norm(code)].filter(Boolean);
        if (variants.includes(lower) || variants.includes(normalized)) {
          variants.forEach((v) => aliases.add(v));
        }
      });
      return aliases;
    };
    const aliasesA = collectAliases(a);
    const aliasesB = collectAliases(b);
    for (const item of aliasesA) {
      if (aliasesB.has(item)) return true;
    }
    return false;
  }, [departmentsList]);

  // Search & Filter States
  const [studentSearch, setStudentSearch] = useState('');
  const [studentDeptFilter, setStudentDeptFilter] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logDeptFilter, setLogDeptFilter] = useState('');
  const [logDateFilter, setLogDateFilter] = useState('');

  // Form State for Adding Student
  const [newStudent, setNewStudent] = useState({
    id: '',
    name: '',
    roll: '',
    dep: '',
    course: 'B.Tech',
    year: '2026',
    semester: '1st',
    gender: 'Male',
    dob: '',
    email: '',
    phone: '',
    address: '',
    teacher: ''
  });
  const [formError, setFormError] = useState('');

  // Security & System Settings State
  const [settingsGeoEnabled, setSettingsGeoEnabled] = useState(false);
  const [settingsLat, setSettingsLat] = useState(28.6139);
  const [settingsLon, setSettingsLon] = useState(77.2090);
  const [settingsRadius, setSettingsRadius] = useState(100);
  const [settingsIpEnabled, setSettingsIpEnabled] = useState(false);
  const [settingsIpRanges, setSettingsIpRanges] = useState('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState('');
  const [settingsError, setSettingsError] = useState('');



  // Geolocation for attendance check-in scan
  const [userCoords, setUserCoords] = useState(null);
  const [geoTrackingError, setGeoTrackingError] = useState('');

  // Subject & Timetable States
  const subjectScope = subjectCacheKey(token) || token;
  const [rowsScope, setRowsScope] = useState(subjectScope);
  const [subjectRows, setSubjects] = useState(() => readSubjectCache(subjectCacheKey(token)) || []);
  const subjects = isDemoMode || rowsScope === subjectScope ? subjectRows : [];
  const [subjectLoadState, setSubjectLoadState] = useState('loading');
  const subjectRequest = useRef(0);
  const [schedules, setSchedules] = useState(() => {
    try {
      const cached = localStorage.getItem('cached_schedules');
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [teachers, setTeachers] = useState(() => {
    try {
      const cached = localStorage.getItem('cached_teachers');
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  useEffect(() => {
    if (isManualAttendanceOpen && selectedSubjectId) {
      setManualSubjectId(String(selectedSubjectId));
    }
  }, [isManualAttendanceOpen, selectedSubjectId]);

  useEffect(() => {
    if (activeTab !== 'attendance' || !token || userRole === 'student') return;
    systemApi.fetchCurrentAutoSession(token)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.active && data.session) {
          setAutoSessionInfo(data.session);
          if (!selectedSubjectId && data.session.subject_id) {
            setSelectedSubjectId(String(data.session.subject_id));
          }
        }
      })
      .catch(() => {});
  }, [activeTab, token, userRole, selectedSubjectId]);
  const [selectedTeacherSubjectId, setSelectedTeacherSubjectId] = useState('');
  const [selectedReportSubjectId, setSelectedReportSubjectId] = useState('');
  const [selectedTeacherLogSubjectId, setSelectedTeacherLogSubjectId] = useState('');
  const teacherSubjectInitRef = useRef('');

  const getTeacherSubjectStorageKey = useCallback((userObj) => {
    const uid = userObj?.details?.id || userObj?.id || userObj?.email || 'default';
    return `teacher_active_subject_${uid}`;
  }, []);

  const syncTeacherSubjectContext = useCallback((val, options = {}) => {
    const nextVal = val ? String(val) : '';
    const { persist = true } = options;
    setSelectedTeacherSubjectId(nextVal);
    if (persist && currentUser) {
      try {
        const key = getTeacherSubjectStorageKey(currentUser);
        localStorage.setItem(key, nextVal || '__ALL__');
      } catch { /* ignore */ }
    }
    if (nextVal) {
      setSelectedSubjectId(nextVal);
      setManualSubjectId(nextVal);
      setSelectedHistorySubjectId(nextVal);
      setSelectedTeacherLogSubjectId(nextVal);
      setSelectedReportSubjectId(nextVal);
    } else {
      setSelectedTeacherLogSubjectId('');
      setSelectedReportSubjectId('');
    }
  }, [currentUser, getTeacherSubjectStorageKey]);
  
  // Attendance Session Setup States for Teachers
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionDate, setSessionDate] = useState(getLocalDateString());
  const [sessionPeriod, setSessionPeriod] = useState('Period 1');
  const sessionHistoryRequestRef = useRef(0);
  const [sessionHistory, setSessionHistory] = useState(() => {
    try {
      const cached = localStorage.getItem('cached_session_history');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  // Session History Filter States
  const [selectedHistoryDept, setSelectedHistoryDept] = useState('');
  const [historyFilterDate, setHistoryFilterDate] = useState(getLocalDateString());
  const [historyFilterPeriod, setHistoryFilterPeriod] = useState('');
  const [selectedHistorySubjectId, setSelectedHistorySubjectId] = useState('');
  
  // Forms to create subjects/schedules
  const [newSubject, setNewSubject] = useState({ name: '', code: '', department: '', semester: '', teacher_id: '' });
  const [newSchedule, setNewSchedule] = useState({
    id: null,
    slot_type: 'class',
    title: '',
    subject_id: '',
    day_of_week: 'Monday',
    start_time: '09:00',
    end_time: '10:00'
  });
  const [subjectError, setSubjectError] = useState('');
  const [subjectSuccess, setSubjectSuccess] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleSuccess, setScheduleSuccess] = useState('');

  // Teaching Staff States
  const [newTeacher, setNewTeacher] = useState({ 
    name: '', 
    email: '', 
    password: '', 
    role: 'teacher',
    subject_name: '',
    subject_code: '',
    subject_department: ''
  });
  const [editingTeacher, setEditingTeacher] = useState(null);
  const [teacherError, setTeacherError] = useState('');
  const [teacherSuccess, setTeacherSuccess] = useState('');
  const [isSubmittingStudent, setIsSubmittingStudent] = useState(false);

  // Student Edit States
  const [editingStudent, setEditingStudent] = useState(null);
  const [showEditStudentModal, setShowEditStudentModal] = useState(false);
  const [editStudentError, setEditStudentError] = useState('');
  const [editStudentSuccess, setEditStudentSuccess] = useState('');

  useEffect(() => { showAddModalRef.current = showAddModal; }, [showAddModal]);
  useEffect(() => { showEditStudentModalRef.current = showEditStudentModal; }, [showEditStudentModal]);
  useEffect(() => { showWebcamModalRef.current = showWebcamModal; }, [showWebcamModal]);
  useEffect(() => { studentsRef.current = students; }, [students]);
  useEffect(() => { teachersRef.current = teachers; }, [teachers]);
  useEffect(() => { subjectsRef.current = subjects; }, [subjects]);

  const initialStudentDeepLinkRef = useRef(false);
  const initialTeacherDeepLinkRef = useRef(false);
  const initialSubjectDeepLinkRef = useRef(false);

  // Hydrate deep-linked Student / Teacher / Subject detail view from URL hash ONCE on initial data load
  useEffect(() => {
    try {
      const parts = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
      if (!initialStudentDeepLinkRef.current && students.length > 0) {
        initialStudentDeepLinkRef.current = true;
        if (parts[0] === 'students' && parts[1] && parts[1] !== 'register' && !showEditStudentModalRef.current) {
          const match = students.find(s => String(s.id) === parts[1]);
          if (match) {
            setEditingStudent({
              ...match,
              course: match.course || 'B.Tech',
              year: match.year || '2026',
              semester: match.semester || '1st',
              gender: match.gender || 'Male',
              dob: match.dob || '',
              phone: match.phone || '',
              address: match.address || '',
              teacher: match.teacher || '',
              password: '',
            });
            setShowEditStudentModal(true);
          }
        }
      }
      if (!initialSubjectDeepLinkRef.current && subjects.length > 0) {
        initialSubjectDeepLinkRef.current = true;
        if (parts[0] === 'teachers' && parts[1] === 'subjects' && parts[2] && parts[2] !== 'register' && !selectedSubjectDetailRef.current) {
          const subMatch = subjects.find(s => String(s.id) === parts[2]);
          if (subMatch) {
            setSelectedSubjectDetail(subMatch);
            setSubjectFormView('detail');
          }
        }
      }
      if (!initialTeacherDeepLinkRef.current && teachers.length > 0) {
        initialTeacherDeepLinkRef.current = true;
        if (parts[0] === 'teachers' && parts[1] && !['register', 'subjects', 'timetable'].includes(parts[1]) && teacherFormViewRef.current === 'list') {
          const tMatch = teachers.find(t => String(t.id) === parts[1]);
          if (tMatch) {
            setEditingTeacher({ ...tMatch, password: '' });
            setTeacherFormView('detail');
          }
        }
      }
    } catch { /* ignore */ }
  }, [students, teachers, subjects]);

  // Unified route scroll position preservation across all tabs, settings, students, and teachers sub-views
  const studentSubScrollKey = showAddModal
    ? 'register'
    : (showEditStudentModal && editingStudent?.id ? `edit:${editingStudent.id}` : '');
  const teacherSubScrollKey = teachersSubTab === 'directory'
    ? (teacherFormView === 'detail' && editingTeacher?.id ? `directory:detail:${editingTeacher.id}` : (teacherFormView !== 'list' ? `directory:${teacherFormView}` : 'directory:'))
    : teachersSubTab === 'subjects'
      ? (subjectFormView === 'detail' && selectedSubjectDetail?.id ? `subjects:detail:${selectedSubjectDetail.id}` : (subjectFormView !== 'list' ? `subjects:${subjectFormView}` : 'subjects:'))
      : (showScheduleForm ? 'planner:new-schedule' : 'planner:');
  const settingsDetailScrollKey = activeTab === 'settings' && settingsDetailRoute && settingsDetailRoute.sub === activeSubSetting
    ? `${settingsDetailRoute.sub}:${settingsDetailRoute.mode}:${settingsDetailRoute.id ?? ''}`
    : '';
  const disputeScrollKey = activeTab === 'disputes' && disputeRoute
    ? `${disputeRoute.mode}:${disputeRoute.id ?? ''}`
    : '';
  const faceReviewScrollKey = activeTab === 'face-review' && faceReviewRoute
    ? `${faceReviewRoute.mode}:${faceReviewRoute.id ?? ''}`
    : '';
  const notificationScrollKey = activeTab === 'notifications' && notificationRoute
    ? notificationRoute
    : '';
  const deviceScrollKey = activeTab === 'devices' && deviceRoute
    ? `${deviceRoute.mode ?? ''}:${deviceRoute.id ?? ''}`
    : '';
  const interventionScrollKey = activeTab === 'interventions' && interventionRoute
    ? `${interventionRoute.mode ?? ''}:${interventionRoute.id ?? ''}`
    : '';
  const lmsScrollKey = activeTab === 'lms' && lmsRoute
    ? lmsRoute
    : '';
  const payrollScrollKey = activeTab === 'payroll' && payrollRoute
    ? `${payrollRoute.mode ?? ''}:${payrollRoute.id ?? ''}`
    : '';
  const broadcastScrollKey = activeTab === 'broadcast' && broadcastRoute
    ? `${broadcastRoute.mode}:${broadcastRoute.id ?? ''}`
    : '';
  const logsScrollKey = activeTab === 'logs' && (getLogRouteId(selectedAuditLog) ?? routeLogId) != null
    ? `detail:${getLogRouteId(selectedAuditLog) ?? routeLogId}`
    : '';
  const sessionHistoryScrollKey = activeTab === 'session-history' && sessionHistoryRoute
    ? `detail:${sessionHistoryRoute}`
    : '';
  const calendarScrollKey = activeTab === 'calendar' && calendarRoute
    ? `${calendarRoute.mode}:${calendarRoute.id ?? ''}`
    : '';
  const reportScrollKey = activeTab === 'reports' && reportRoute
    ? `${reportRoute.mode}:${reportRoute.id ?? ''}`
    : '';
  const studentScrollKey = (activeTab === 'student-attendance' || (activeTab === 'dashboard' && userRole === 'student')) && studentRoute
    ? `${studentRoute.section ?? ''}:${studentRoute.mode ?? ''}:${studentRoute.id ?? ''}`
    : '';
  const activeSubDetailKey = activeTab === 'students'
    ? studentSubScrollKey
    : activeTab === 'teachers'
      ? teacherSubScrollKey
      : activeTab === 'settings'
        ? settingsDetailScrollKey
        : activeTab === 'disputes'
          ? disputeScrollKey
          : activeTab === 'face-review'
            ? faceReviewScrollKey
            : activeTab === 'notifications'
              ? notificationScrollKey
              : activeTab === 'broadcast'
            ? broadcastScrollKey
            : activeTab === 'logs'
              ? logsScrollKey
              : activeTab === 'session-history'
                ? sessionHistoryScrollKey
                : activeTab === 'calendar'
                  ? calendarScrollKey
                  : activeTab === 'reports'
                    ? reportScrollKey
                    : activeTab === 'dashboard' && ['feedback', 'share-feedback'].includes(activeDashboardSubTab)
                      ? (dashboardFeedbackDetail?.id != null ? `feedback:${dashboardFeedbackDetail.id}` : '')
                      : activeTab === 'devices'
                        ? deviceScrollKey
                        : activeTab === 'interventions'
                          ? interventionScrollKey
                          : activeTab === 'lms'
                            ? lmsScrollKey
                            : activeTab === 'payroll'
                              ? payrollScrollKey
                              : activeTab === 'student-profile'
                        ? (profileSection || '')
                        : (activeTab === 'student-attendance' || (activeTab === 'dashboard' && userRole === 'student') ? studentScrollKey : '');
  const computedRouteKey = getRouteScrollKey(activeTab, activeDashboardSubTab, activeSubSetting, activeSubDetailKey);

  useLayoutEffect(() => {
    if (!currentRouteKeyRef.current) {
      currentRouteKeyRef.current = computedRouteKey;
      routeNavStackRef.current = [computedRouteKey];
      return;
    }
    const nextKey = computedRouteKey;
    const prevKey = currentRouteKeyRef.current;
    if (nextKey === prevKey) return;

    const stack = routeNavStackRef.current;
    const folderItems = ['enterprise', 'extreme', 'ideas150', 'features7', 'new_features', 'wellness', 'ar_gamification'];
    const [pTab, , pSet, pDetail] = prevKey.split('|');
    const [nTab, , nSet, nDetail] = nextKey.split('|');
    const isBackToSettingsSubList =
      pTab === 'settings' && nTab === 'settings' && Boolean(pSet) && pSet === nSet && Boolean(pDetail) && !nDetail;
    const isMasterDetailStepBack =
      pTab === nTab &&
      pSet === nSet &&
      Boolean(pDetail) &&
      (
        !nDetail ||
        (pDetail.split(':').filter(Boolean).length > nDetail.split(':').filter(Boolean).length) ||
        (nDetail.split(':')[0] === pDetail.split(':')[0] && pDetail.split(':')[1] && !nDetail.split(':')[1])
      );
    const isBackToSubRoot =
      (prevKey.startsWith('dashboard|') && !prevKey.startsWith('dashboard||') && nextKey === 'dashboard|||') ||
      (pTab === 'settings' && Boolean(pSet) && nTab === 'settings' && !nSet) ||
      isBackToSettingsSubList ||
      isMasterDetailStepBack ||
      (prevKey.startsWith('settings||') && folderItems.some(f => prevKey.includes(`|${f}|`)) && nextKey.includes('|features_folder|')) ||
      ((prevKey === 'students|||register' || prevKey.startsWith('students|||edit:')) && nextKey === 'students|||') ||
      (prevKey.startsWith('teachers|||directory:') && !prevKey.endsWith(':') && nextKey === 'teachers|||directory:') ||
      (prevKey.startsWith('teachers|||subjects:') && !prevKey.endsWith(':') && nextKey === 'teachers|||subjects:') ||
      (prevKey === 'teachers|||planner:new-schedule' && (nextKey === 'teachers|||planner:' || nextKey.startsWith('teachers|||subjects:detail:')));
    const isBackInStack = stack.length >= 2 && stack[stack.length - 2] === nextKey;
    const shouldRestore = pendingBackActionRef.current || isBackToSubRoot || isBackInStack;
    pendingBackActionRef.current = false;

    if (!shouldRestore) {
      const curScroll = getScrollTop();
      // Preserve live scroll captured before React shrunk DOM height on short target views
      if (curScroll > 0 || scrollPositionsRef.current[prevKey] === undefined) {
        scrollPositionsRef.current[prevKey] = curScroll;
      }
    }

    scrollLockUntilRef.current = Date.now() + 260;
    currentRouteKeyRef.current = nextKey;

    const isTeacherSiblingTab =
      prevKey.startsWith('teachers|||') && prevKey.endsWith(':') &&
      nextKey.startsWith('teachers|||') && nextKey.endsWith(':');

    if (isBackInStack) {
      stack.pop();
    } else if (isTeacherSiblingTab && stack.length > 0) {
      stack[stack.length - 1] = nextKey;
    } else if (stack[stack.length - 1] !== nextKey) {
      stack.push(nextKey);
      if (stack.length > 30) stack.shift();
    }

    if (shouldRestore) {
      const targetY = scrollPositionsRef.current[nextKey] || 0;
      const restore = () => setScrollTop(targetY);
      restore();
      requestAnimationFrame(() => {
        restore();
        requestAnimationFrame(restore);
      });
      if (targetY > 0) {
        const t1 = setTimeout(() => {
          if (getScrollTop() < 20) restore();
          scrollLockUntilRef.current = 0;
        }, 90);
        return () => clearTimeout(t1);
      }
      scrollLockUntilRef.current = 0;
      return undefined;
    }

    setScrollTop(0);
    const rafId = requestAnimationFrame(() => {
      setScrollTop(0);
      scrollLockUntilRef.current = 0;
    });
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [computedRouteKey]);

  // Student Self Edit States
  const [showEditStudentSelfModal, setShowEditStudentSelfModal] = useState(false);
  const [editingStudentSelf, setEditingStudentSelf] = useState({ name: '', phone: '', address: '', gender: 'Male', dob: '' });
  const [editStudentSelfError, setEditStudentSelfError] = useState('');
  const [editStudentSelfSuccess, setEditStudentSelfSuccess] = useState('');

  // Teacher Self Edit States
  const [showEditTeacherSelfModal, setShowEditTeacherSelfModal] = useState(false);
  const [editingTeacherSelf, setEditingTeacherSelf] = useState({ name: '', email: '', subject_name: '', subject_code: '', subject_department: '' });
  const [editTeacherSelfError, setEditTeacherSelfError] = useState('');
  const [editTeacherSelfSuccess, setEditTeacherSelfSuccess] = useState('');



  // Fetch Dashboard Stats
  const fetchStats = async (authToken) => {
    if (isDemoMode) return;
    const usedToken = authToken || token;
    try {
      const res = await attendanceApi.fetchStats(usedToken);
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setStats(data);
        localStorage.setItem('cached_stats', JSON.stringify(data));
        localStorage.setItem('cached_stats_inst_id', String(currentUser?.institution_id || ''));
        localStorage.setItem('cached_stats_timestamp', Date.now().toString());
        localStorage.setItem('cached_stats_date', getLocalDateString());
        setServerWarmingUp(false);
      }
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  };



  // Fetch System Health & Telemetry
  const fetchSystemHealth = async (options = {}) => {
    if (isDemoMode) return;
    const isFresh = Boolean(options && options.fresh);
    try {
      const startTime = performance.now();
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      const detailedUrl = isFresh
        ? `${API_BASE_URL}/health/detailed?fresh=true&t=${Date.now()}`
        : `${API_BASE_URL}/health/detailed`;
      const fetchOpts = isFresh
        ? { headers, skipCache: true, skipDedupe: true }
        : { headers };
      let res = await fetchWithDedupe(detailedUrl, fetchOpts);
      if (!res.ok) {
        const basicUrl = isFresh
          ? `${API_BASE_URL}/health/?fresh=true&t=${Date.now()}`
          : `${API_BASE_URL}/health/`;
        res = await fetchWithDedupe(basicUrl, isFresh ? { skipCache: true, skipDedupe: true } : {});
      }
      const endTime = performance.now();
      setApiLatency(Math.round(endTime - startTime));
      const serverTimeHdr = res.headers?.get?.('X-Response-Time');
      if (serverTimeHdr) {
        const parsedMs = parseFloat(String(serverTimeHdr).replace(/[^0-9.]/g, ''));
        if (!Number.isNaN(parsedMs)) {
          setServerLatencyMs(Number(parsedMs.toFixed(1)));
        }
      }
      if (res.ok) {
        const data = await res.json();
        setSystemHealth(data);
      } else {
        setSystemHealth(prev => ({
          status: 'DEGRADED',
          database: 'UNKNOWN',
          models: { yunet: 'UNKNOWN', sface: 'UNKNOWN' },
          metrics: { cpu_percent: 0.0, memory_percent: 0.0, uptime_seconds: prev?.metrics?.uptime_seconds || 0 },
          platform: { system: 'UNKNOWN', release: 'UNKNOWN', python_version: 'UNKNOWN' }
        }));
      }
    } catch (err) {
      console.error('Error fetching system health:', err);
      setSystemHealth(prev => ({
        status: 'OFFLINE',
        database: 'OFFLINE',
        models: { yunet: 'OFFLINE', sface: 'OFFLINE' },
        metrics: { cpu_percent: 0.0, memory_percent: 0.0, uptime_seconds: prev?.metrics?.uptime_seconds || 0 },
        platform: { system: 'OFFLINE', release: 'OFFLINE', python_version: 'OFFLINE' }
      }));
      setApiLatency(-1);
      setServerLatencyMs(null);
    }
  };

  // Fetch Custom Departments
  const fetchDepartments = async (authToken) => {
    if (isDemoMode) return;
    const usedToken = authToken || token;
    if (!usedToken) return;
    try {
      const res = await systemApi.fetchDepartments(usedToken);
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setDepartmentsList(data);
        setDepartments(data.map(department => department.name));
      }
    } catch (err) {
      console.error('Error fetching departments:', err);
    }
  };

  // Sync form defaults with available departments
  useEffect(() => {
    if (departments && departments.length > 0) {
      const defaultDept = departments[0];
      setNewStudent(prev => ({ ...prev, dep: departments.includes(prev.dep) ? prev.dep : defaultDept }));
      setNewSubject(prev => ({ ...prev, department: departments.includes(prev.department) ? prev.department : defaultDept }));
      setNewTeacher(prev => ({ ...prev, subject_department: departments.includes(prev.subject_department) ? prev.subject_department : defaultDept }));
    }
  }, [departments]);

  // Whenever the active institution changes, wipe tenant-scoped state & caches and re-fetch fresh data
  const prevInstIdRef = useRef(currentUser?.institution_id);
  useEffect(() => {
    if (currentUser?.institution_id !== undefined && prevInstIdRef.current !== undefined && prevInstIdRef.current !== currentUser?.institution_id) {
      console.log(`Institution switched from ${prevInstIdRef.current} to ${currentUser.institution_id}. Purging tenant cache...`);
      localStorage.removeItem('cached_students');
      localStorage.removeItem('cached_students_timestamp');
      localStorage.removeItem('cached_stats');
      localStorage.removeItem('cached_stats_inst_id');
      localStorage.removeItem('cached_stats_timestamp');
      localStorage.removeItem('cached_stats_date');
      localStorage.removeItem('cached_logs');
      localStorage.removeItem('cached_logs_timestamp');
      localStorage.removeItem('cached_departments');
      localStorage.removeItem('cached_departmentsList');
      localStorage.removeItem('cached_teachers');
      localStorage.removeItem('cached_subjects');
      localStorage.removeItem('cached_schedules');
      localStorage.removeItem('cached_students_inst_id');
      
      setStudents([]);
      setLogs([]);
      setDepartments([]);
      setDepartmentsList([]);
      setTeachers([]);
      setSubjects([]);
      setSchedules([]);

      if (token) {
        fetchDepartments(token);
        fetchSubjects(token).then(() => fetchStudents(token));
        fetchTeachers(token);
        fetchStats(token);
        fetchLogs(token);
      }
    }
    prevInstIdRef.current = currentUser?.institution_id;
  }, [currentUser?.institution_id, token]);

  // Sync and purge mismatched tenant cached students whenever currentUser is known
  useEffect(() => {
    if (currentUser?.institution_id) {
      const currentInst = String(currentUser.institution_id);
      const cachedInst = localStorage.getItem('cached_students_inst_id');
      if (cachedInst && cachedInst !== currentInst) {
        console.warn(`[MULTI-TENANT] Invalidation: Cached students belong to inst ${cachedInst}, but current user is in inst ${currentInst}. Purging!`);
        localStorage.removeItem('cached_students');
        localStorage.removeItem('cached_students_inst_id');
        setStudents([]);
        fetchStudents(token);
      }
    }
  }, [currentUser?.institution_id, token]);

  // Fetch Registered Students
  const fetchStudents = async (authToken) => {
    if (isDemoMode) return;
    const usedToken = authToken || token;
    try {
      const res = await studentApi.listStudents(usedToken);
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        // Strict tenant safety filter
        const userInst = Number(currentUser?.institution_id || 1);
        const safeData = Array.isArray(data)
          ? data.filter(s => {
              if (s.institution_id === undefined || s.institution_id === null) return true;
              return Number(s.institution_id) === userInst;
            })
          : [];
        registerUserPhotos(safeData);
        setStudents(safeData);
        // Instant sync with dashboard stats so enrolled count updates with 0ms lag!
        setStats(prev => ({
          ...prev,
          total_students: safeData.length
        }));
        localStorage.setItem('cached_students', JSON.stringify(safeData));
        localStorage.setItem('cached_students_inst_id', String(userInst));
        localStorage.setItem('cached_students_timestamp', Date.now().toString());
      } else {
        console.warn(`fetchStudents returned status ${res.status}, retaining cached students`);
      }
    } catch (err) {
      console.error('Error fetching students:', err);
    }
  };

  // Fetch Attendance Logs (Supports options.limit with safe rich history preservation & newest-date sorting)
  const fetchLogs = async (authToken, options = {}) => {
    if (isDemoMode) return;
    const usedToken = typeof authToken === 'string' ? authToken : token;
    if (userRole === 'student') {
      fetchStudentLogs(usedToken);
    }
    try {
      const limitVal = options && options.limit ? options.limit : 1000;
      const res = await attendanceApi.fetchLogs(usedToken, 0, limitVal);
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const sorted = [...data].sort(compareAttendanceLogsNewestFirst);
          setLogs(prev => {
            if (options.limit && options.limit < 50 && prev && prev.length > sorted.length) {
              return prev;
            }
            return sorted;
          });
          if (!options.limit || options.limit >= 50) {
            writeScopedList('logs', sorted, usedToken);
            try {
              localStorage.setItem('cached_logs', JSON.stringify(sorted.slice(0, 200)));
              localStorage.setItem('cached_logs_timestamp', Date.now().toString());
            } catch { /* ignore */ }
          }
        }
      }
    } catch (err) {
      console.error('Error fetching logs, retaining cached data:', err);
    }
  };

  // Fetch subjects
  const fetchSubjects = async (authToken) => {
    if (isDemoMode) return;
    const usedToken = authToken || token;
    if (!usedToken) return;
    const request = ++subjectRequest.current;
    const key = subjectCacheKey(usedToken);
    const saved = readSubjectCache(key);
    const scope = key || usedToken;
    if (!saved && scope !== rowsScope) setSubjects([]);
    setRowsScope(scope);
    if (saved) setSubjects(saved);
    setSubjectLoadState(saved ? 'ready' : 'loading');
    try {
      const res = await systemApi.fetchSubjects(usedToken);
      if (request !== subjectRequest.current) return;
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) throw new Error('Subject list unavailable');
      const data = await res.json();
      if (request !== subjectRequest.current) return;
      if (!Array.isArray(data)) throw new Error('Invalid subject list');
      setSubjects(data);
      setSubjectLoadState('ready');
      try { if (key) localStorage.setItem(key, JSON.stringify(data)); } catch { /* Storage can be disabled. */ }
    } catch {
      if (request === subjectRequest.current) setSubjectLoadState('error');
    }
  };

  // Fetch active users counts (Admins only)
  const fetchActiveUsers = async () => {
    if (isDemoMode) return;
    await authFetchActiveUsers();
  };

  // Send heartbeat ping
  const sendHeartbeat = async () => {
    if (isDemoMode) return;
    await authSendHeartbeat();
  };

  // Fetch full subject session history (all dates + all periods fetched once & filtered at 0ms on client)
  const readCachedSubjectSessions = useCallback((subjKey, authToken) => {
    const usedToken = authToken || token;
    if (!subjKey) return [];
    if (subjKey === 'all') {
      const scopedSubjects = selectedHistoryDept
        ? subjects.filter(s => departmentsMatch(s.department, selectedHistoryDept))
        : subjects;
      const combined = scopedSubjects.flatMap(sub => readScopedList(`sh_${sub.id}`, usedToken) || []);
      return combined.sort(compareSessionsNewestFirst);
    }
    const scoped = readScopedList(`sh_${subjKey}`, usedToken);
    if (scoped) return scoped;
    try {
      const legacy = localStorage.getItem(`cached_session_history_${subjKey}`);
      const parsed = legacy ? JSON.parse(legacy) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [token, selectedHistoryDept, subjects, departmentsMatch, readScopedList]);

  const fetchSessionHistory = async (subjId = null, _dateVal = null, _periodVal = null) => {
    if (isDemoMode) return;
    const sId = subjId || selectedHistorySubjectId || selectedSubjectId || selectedTeacherSubjectId;
    if (!sId && subjects.length > 0) return;
    const reqId = ++sessionHistoryRequestRef.current;

    const loadSingleSubject = async (targetSubId) => {
      const res = await attendanceApi.fetchSessionHistory(token, targetSubId);
      if (res.status === 401) {
        const err = new Error('Unauthorized');
        err.status = 401;
        throw err;
      }
      if (!res.ok) {
        throw new Error(`Session history unavailable (HTTP ${res.status})`);
      }
      const data = await res.json();
      const sorted = Array.isArray(data) ? [...data].sort(compareSessionsNewestFirst) : [];
      if (targetSubId) {
        writeScopedList(`sh_${targetSubId}`, sorted, token);
      }
      return sorted;
    };

    try {
      let nextData = [];
      if (sId === 'all') {
        const scopedSubjects = selectedHistoryDept
          ? subjects.filter(s => departmentsMatch(s.department, selectedHistoryDept))
          : subjects;
        const settled = await Promise.allSettled(scopedSubjects.map(sub => loadSingleSubject(sub.id)));
        const merged = [];
        const seen = new Set();
        settled.forEach((entry) => {
          if (entry.status === 'fulfilled' && Array.isArray(entry.value)) {
            entry.value.forEach((sess) => {
              const dedupeKey = `${sess.subject_id || ''}|${sess.date}|${sess.period}`;
              if (!seen.has(dedupeKey)) {
                seen.add(dedupeKey);
                merged.push(sess);
              }
            });
          } else if (entry.status === 'rejected' && entry.reason?.status === 401) {
            throw entry.reason;
          }
        });
        nextData = merged.sort(compareSessionsNewestFirst);
      } else {
        nextData = await loadSingleSubject(sId);
      }

      if (reqId !== sessionHistoryRequestRef.current) return;
      setSessionHistory(nextData);
      try {
        localStorage.setItem('cached_session_history', JSON.stringify(nextData.slice(0, 150)));
        if (sId && sId !== 'all') {
          localStorage.setItem(`cached_session_history_${sId}`, JSON.stringify(nextData.slice(0, 150)));
        }
      } catch { /* storage fallback */ }
    } catch (err) {
      if (reqId !== sessionHistoryRequestRef.current) return;
      if (err.status === 401) {
        handleLogout();
        return;
      }
      console.error('Error fetching session history, retaining cached data:', err);
    }
  };

  // Handle Manual Attendance submission - uses new bulk POST endpoint
  const handleSubmitManualAttendance = async () => {
    const todayStr = getLocalDateString();
    if (manualDate && manualDate > todayStr) {
      setManualFeedback(`Future attendance date (${manualDate}) cannot be marked — this date has not arrived yet.`);
      playCyberSound('error');
      return;
    }
    const targetSubjectId = manualSubjectId || selectedSubjectId || '';
    const parsedSubjectId = parseInt(targetSubjectId, 10);
    if (!targetSubjectId || Number.isNaN(parsedSubjectId)) {
      alert('Please select a subject before submitting manual attendance.');
      return;
    }
    if (!manualSubjectId) {
      setManualSubjectId(targetSubjectId);
    }
    setIsSubmittingManual(true);
    setManualFeedback('');
    playCyberSound('click');

    const selectedSubject = subjects.find(sub => sub.id === parsedSubjectId);
    const subjectDept = selectedSubject ? selectedSubject.department : '';
    const classStudents = students.filter(s => !subjectDept || departmentsMatch(s.dep || s.department, subjectDept));

    if (classStudents.length === 0) {
      setManualFeedback(subjectDept ? `No students enrolled in department: ${subjectDept}.` : 'No students found for this subject.');
      playCyberSound('error');
      setIsSubmittingManual(false);
      return;
    }

    try {
      // Build bulk records array
      const records = classStudents.map(student => {
        const stateData = manualAttendanceData[student.id] || { status: 'Absent', remarks: '' };
        return {
          student_id: student.id,
          attendance_status: stateData.status,
          subject_id: parsedSubjectId,
          custom_date: manualDate,
          period: manualPeriod,
          remarks: stateData.remarks || null
        };
      });

      const coordinates = await attendanceCoordinates(settingsGeoEnabled);
      const response = await attendanceApi.submitManualAttendance(token, { records, ...coordinates });
      const result = await response.json().catch(() => null);
      if (!response.ok || !Number.isInteger(result?.success_count)) {
        throw new Error(typeof result?.detail === 'string' ? result.detail : `Register save could not be confirmed (HTTP ${response.status}). Please retry.`);
      }
      const errorDetail = Array.isArray(result.errors) && result.errors.length > 0 ? ` (${result.errors[0]})` : '';
      if (result.success_count === 0) {
        throw new Error(`No attendance records were saved for ${manualDate}, ${manualPeriod}.${errorDetail}`);
      }
      setManualFeedback(`Saved ${result.success_count} of ${records.length} attendance records for ${manualDate}, ${manualPeriod}.${errorDetail}`);
      playCyberSound(result.fail_count ? 'error' : 'success');
      setSelectedHistorySubjectId(String(parsedSubjectId));
      setHistoryFilterDate(manualDate);
      setHistoryFilterPeriod('');
      fetchSessionHistory(parsedSubjectId);
      fetchStats();
      fetchLogs();
    } catch (err) {
      setManualFeedback(err.message || 'Unable to confirm the save. Check your connection and retry.');
      playCyberSound('error');
    } finally {
      setIsSubmittingManual(false);
    }
  };

  // Toggle student attendance status manually
  const toggleStudentSessionAttendance = async (studentId, currentStatus, dateVal, periodVal, overrideSubjectId = null) => {
    const nextStatus = currentStatus === 'Present' ? 'Absent' : 'Present';
    if (isDemoMode) {
      setSessionHistory(prev => applyOptimisticSessionToggle(prev, studentId, nextStatus, dateVal, periodVal));
      playCyberSound('success');
      return;
    }

    const activeSubjectVal = overrideSubjectId || (selectedHistorySubjectId !== 'all' ? selectedHistorySubjectId : null) || selectedSubjectId || selectedTeacherSubjectId;
    setSessionHistory(prev => {
      const updated = applyOptimisticSessionToggle(prev, studentId, nextStatus, dateVal, periodVal);
      if (activeSubjectVal && activeSubjectVal !== 'all') {
        writeScopedList(`sh_${activeSubjectVal}`, updated, token);
      }
      return updated;
    });

    try {
      const res = await attendanceApi.toggleSessionStatus(token, {
        student_id: studentId,
        attendance_status: nextStatus,
        subject_id: activeSubjectVal ? parseInt(activeSubjectVal, 10) : null,
        custom_date: dateVal,
        custom_time: periodVal
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Failed to update status (HTTP ${res.status}).`);
      }

      playCyberSound('success');
      fetchSessionHistory(selectedHistorySubjectId || activeSubjectVal);
      fetchStats();
      fetchLogs();
    } catch (err) {
      if (err.status === 401) {
        handleLogout();
        return;
      }
      // Revert optimistic toggle if backend save failed
      fetchSessionHistory(selectedHistorySubjectId || activeSubjectVal);
      console.error('Error toggling student attendance:', err);
      alert(err.message || 'Failed to connect to backend server.');
    }
  };

  const handleUpdateAuditLogStatus = async (log, nextStatus) => {
    if (!log || !nextStatus) return { ok: false, error: 'Missing attendance log record.' };
    const matchTarget = (item) =>
      (log.record_id != null && item.record_id === log.record_id) ||
      (log.record_id == null &&
        String(item.id) === String(log.id) &&
        item.date === log.date &&
        item.time === log.time &&
        item.subject_id === log.subject_id);

    if (isDemoMode) {
      if (nextStatus === 'Absent') {
        setLogs(prev => prev.filter(item => !matchTarget(item)));
        setSelectedAuditLog(null);
        setRouteLogId(null);
        playCyberSound('success');
        return { ok: true, deleted: true, status: 'Absent' };
      }
      setLogs(prev => prev.map(item => (matchTarget(item) ? { ...item, attendance: nextStatus } : item)));
      setSelectedAuditLog(prev => (prev && matchTarget(prev) ? { ...prev, attendance: nextStatus } : prev));
      playCyberSound('success');
      return { ok: true, deleted: false, status: nextStatus };
    }

    const rawId = String(log.id || '').split('_')[0];
    const parsedStudentId = Number.parseInt(rawId, 10);
    try {
      const res = await attendanceApi.toggleSessionStatus(token, {
        record_id: log.record_id ?? null,
        student_id: Number.isNaN(parsedStudentId) ? null : parsedStudentId,
        attendance_status: nextStatus,
        subject_id: log.subject_id ?? null,
        custom_date: log.date,
        custom_time: log.time,
      });
      if (res.status === 401) {
        handleLogout();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.detail || `Failed to update status (HTTP ${res.status}).` };
      }

      const appliedStatus = data.attendance || nextStatus;
      const wasDeleted = Boolean(data.deleted || appliedStatus === 'Absent');
      if (wasDeleted) {
        setLogs(prev => prev.filter(item => !matchTarget(item)));
        setSelectedAuditLog(null);
        setRouteLogId(null);
      } else {
        setLogs(prev => prev.map(item => (matchTarget(item) ? { ...item, attendance: appliedStatus } : item)));
        setSelectedAuditLog(prev => (prev && matchTarget(prev) ? { ...prev, attendance: appliedStatus } : prev));
      }
      playCyberSound('success');
      fetchStats();
      fetchLogs();
      return { ok: true, deleted: wasDeleted, status: appliedStatus };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to update attendance status.' };
    }
  };

  // Fetch schedules
  const fetchSchedules = async (authToken) => {
    if (isDemoMode) return;
    const usedToken = authToken || token;
    try {
      const res = await systemApi.fetchSchedules(usedToken);
      if (res.ok) {
        const data = await res.json();
        setSchedules(data);
        localStorage.setItem('cached_schedules', JSON.stringify(data));
      }
    } catch (err) {
      console.error('Error fetching schedules:', err);
    }
  };

  // Fetch teachers
  const lastTeachersFetchTimeRef = useRef(0);
  const fetchTeachers = async (authToken, force = false, roleOverride = null) => {
    if (isDemoMode) return;
    const now = Date.now();
    if (!force && !authToken && teachers.length > 0 && now - lastTeachersFetchTimeRef.current < 60000) {
      return;
    }
    lastTeachersFetchTimeRef.current = now;
    const usedToken = authToken || token;
    const activeRole = String(roleOverride || userRoleRef.current || userRole || '').toLowerCase();
    try {
      const res = await teacherApi.listTeachers(usedToken, activeRole === 'teacher' ? 'teacher' : null);
      if (res.ok) {
        const data = await res.json();
        const teacherUsers = data.filter(u => u.role === 'teacher' || u.role === 'admin');
        registerUserPhotos(teacherUsers);
        setTeachers(teacherUsers);
        localStorage.setItem('cached_teachers', JSON.stringify(teacherUsers));
      }
    } catch (err) {
      console.error('Error fetching teachers:', err);
    }
  };

  // Student subject stats, leaves & disputes (0ms instant scoped cache + background sync)
  const [studentSubjectStats, setStudentSubjectStats] = useState({});
  const [studentLeaveRequests, setStudentLeaveRequests] = useState(() => readScopedList('student_leaves') || []);
  const [studentDisputes, setStudentDisputes] = useState(() => readScopedList('student_disputes') || []);
  const [adminLeaveRequests, setAdminLeaveRequests] = useState([]);
  const [isFetchingLeaves, setIsFetchingLeaves] = useState(false);

  const handleSetStudentLeaveRequests = useCallback((updater) => {
    setStudentLeaveRequests(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (Array.isArray(next) && token) {
        writeScopedList('student_leaves', next, token);
      }
      return Array.isArray(next) ? next : [];
    });
  }, [token, writeScopedList]);

  const handleSetStudentDisputes = useCallback((updater) => {
    setStudentDisputes(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (Array.isArray(next) && token) {
        writeScopedList('student_disputes', next, token);
      }
      return Array.isArray(next) ? next : [];
    });
  }, [token, writeScopedList]);

  const fetchStudentLeaves = async (authToken) => {
    if (isDemoMode) return;
    const usedToken = authToken || token;
    if (!usedToken) return;
    const cached = readScopedList('student_leaves', usedToken);
    if (cached) {
      setStudentLeaveRequests(prev => (prev.length > 0 ? prev : cached));
    }
    try {
      const res = await studentApi.fetchMyLeaves(usedToken);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : [];
        setStudentLeaveRequests(list);
        writeScopedList('student_leaves', list, usedToken);
      }
    } catch (err) {
      console.error('Error fetching student leaves:', err);
    }
  };

  const fetchStudentDisputes = useCallback(async (authToken) => {
    if (isDemoMode) return;
    const usedToken = authToken || token;
    if (!usedToken) return;
    const cached = readScopedList('student_disputes', usedToken);
    if (cached) {
      setStudentDisputes(prev => (prev.length > 0 ? prev : cached));
    }
    try {
      const res = await disputeApi.fetchMyDisputes(usedToken);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : [];
        setStudentDisputes(list);
        writeScopedList('student_disputes', list, usedToken);
      }
    } catch { /* silent background prefetch */ }
  }, [isDemoMode, token, readScopedList, writeScopedList]);

  const fetchAdminLeaves = async (authToken) => {
    if (isDemoMode) return;
    const usedToken = authToken || token;
    setIsFetchingLeaves(true);
    try {
      const res = await apiGet('/users/leaves', { token: usedToken });
      if (res.ok) {
        const data = await res.json();
        setAdminLeaveRequests(data);
      }
    } catch (err) {
      console.error('Error fetching admin leaves:', err);
    } finally {
      setIsFetchingLeaves(false);
    }
  };

  const fetchStudentSubjectStats = async (studentDept, studentId, authToken = null) => {
    if (isDemoMode) return;
    if (!studentDept || !studentId) return;
    const activeToken = authToken || token;
    if (!activeToken) return;

    // 0ms instant cached load
    try {
      const cached = localStorage.getItem(`cached_student_subject_stats_${studentId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') {
          setStudentSubjectStats(parsed);
        }
      }
    } catch { /* ignore */ }

    try {
      let subjectsList = await systemApi.fetchSubjects(activeToken);
      if (subjectsList && typeof subjectsList.json === 'function') {
        subjectsList = subjectsList.ok ? await subjectsList.json() : [];
      }
      if (!Array.isArray(subjectsList) || subjectsList.length === 0) return;

      const deptMatched = studentDept
        ? subjectsList.filter(sub => sub?.department && departmentsMatch(sub.department, studentDept))
        : subjectsList;
      const scopedSubjects = deptMatched.length > 0 ? deptMatched : subjectsList;

      const statsMap = {};
      await Promise.all(scopedSubjects.map(async (sub) => {
        try {
          const res = await attendanceApi.fetchMyReport(activeToken, sub.id);
          if (res.ok) {
            const data = await res.json();
            const myRecord = data?.students?.find(s => s.id === studentId);
            if (myRecord) {
              const pDays = myRecord.present_days || 0;
              const tDays = Math.max(myRecord.total_days || 0, pDays);
              const pct = Math.min(100.0, Math.max(0.0, Number(myRecord.percentage) || 0));
              statsMap[sub.id] = {
                subject_id: sub.id,
                subjectName: sub.name,
                subjectCode: sub.code,
                presentDays: pDays,
                totalDays: tDays,
                percentage: pct,
                lowAttendance: pct < 75.0 && tDays > 0
              };
            } else {
              statsMap[sub.id] = {
                subject_id: sub.id,
                subjectName: sub.name,
                subjectCode: sub.code,
                presentDays: 0,
                totalDays: 0,
                percentage: 0.0,
                lowAttendance: false
              };
            }
          }
        } catch (err) {
          if (err?.name !== 'AbortError') {
            console.error(`Error fetching stats for subject ${sub.id}:`, err);
          }
        }
      }));
      setStudentSubjectStats(statsMap);
      try {
        localStorage.setItem(`cached_student_subject_stats_${studentId}`, JSON.stringify(statsMap));
      } catch { /* ignore */ }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error('Error in fetchStudentSubjectStats:', err);
      }
    }
  };

  // WebSocket Client for Real-time Attendance Alerts
  useEffect(() => {
    if (!token || userRole === 'student') return undefined;

    let wsUrl = API_BASE_URL.replace('https://', 'wss://').replace('http://', 'ws://') + `/attendance/ws?token=${encodeURIComponent(token)}`;
    let socket;
    let reconnectTimeout;
    let active = true;

    const connect = () => {
      if (import.meta.env?.DEV) console.log('Connecting to WebSocket:', wsUrl);
      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        if (import.meta.env?.DEV) console.log('WebSocket connection established.');
        setWsConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.event === 'attendance_marked') {
            // Only trigger if it is for the current institution
            if (currentUser && data.institution_id === currentUser.institution_id) {
              // 1. Play success notification sound
              playCyberSound('success');
              
              // 2. Update scan status message
              setScanStatus(`Live: ${data.name} checked in (${data.status})`);
              addDiagnosticLog(`WS BROADCAST: ${data.name} marked ${data.status} at ${data.time}`);
              
              // 3. Trigger speech if voice enabled
              if (voiceEnabled) {
                handleSpeakText(`Welcome ${data.name}. Attendance registered.`);
              }

              // 4. Reload logs & stats dynamically
              fetchStats();
              fetchLogs();
            }
          }
        } catch (err) {
          console.error('Error parsing WS message:', err);
        }
      };

      socket.onclose = () => {
        if (import.meta.env?.DEV) console.log('WebSocket disconnected.');
        setWsConnected(false);
        if (active) {
          reconnectTimeout = setTimeout(connect, 5000);
        }
      };

      socket.onerror = (err) => {
        console.error('WebSocket error:', err);
        socket.close();
      };
    };

    connect();

    return () => {
      active = false;
      clearTimeout(reconnectTimeout);
      if (socket) {
        socket.close();
      }
    };
  }, [token, userRole, currentUser, voiceEnabled]);

  const lastSettingsFetchTimeRef = useRef(0);
  const fetchSystemSettings = async (force = false) => {
    if (isDemoMode) return;
    const now = Date.now();
    if (!force && now - lastSettingsFetchTimeRef.current < 60000) {
      return;
    }
    lastSettingsFetchTimeRef.current = now;
    try {
      const response = await systemApi.fetchSettings(token);
      if (!response.ok) throw new Error("Could not load institution settings");
      const data = await response.json();
      if (data) {
        setSettingsGeoEnabled(data.geofencing_enabled);
        setSettingsLat(data.center_latitude);
        setSettingsLon(data.center_longitude);
        setSettingsRadius(data.allowed_radius_meters);
        setSettingsIpEnabled(data.ip_restriction_enabled);
        setSettingsIpRanges(data.allowed_ip_ranges);
      }
    } catch (err) {
      console.error('Error fetching settings:', err);
    }
  };

  const saveSystemSettings = async () => {
    setIsSavingSettings(true);
    setSettingsMessage('');
    setSettingsError('');

    if (isDemoMode) {
      setTimeout(() => {
        setSettingsMessage('SIMULATOR ACTION: System settings updated locally.');
        setIsSavingSettings(false);
        setTimeout(() => setSettingsMessage(''), 3000);
      }, 400);
      return;
    }

    try {
      const payload = {
        geofencing_enabled: settingsGeoEnabled,
        center_latitude: parseFloat(settingsLat),
        center_longitude: parseFloat(settingsLon),
        allowed_radius_meters: parseFloat(settingsRadius),
        ip_restriction_enabled: settingsIpEnabled,
        allowed_ip_ranges: settingsIpRanges
      };
      const response = await systemApi.saveSettings(token, payload);
      if (!response.ok) throw new Error("Institution settings could not be saved.");
      setSettingsMessage('Settings updated successfully!');
      setTimeout(() => setSettingsMessage(''), 3000);
    } catch (err) {
      console.error('Error saving settings:', err);
      setSettingsError(err.message || 'Failed to update settings.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSpeak = (textEnglish) => {
    if (!textEnglish) return;
    const lower = textEnglish.toLowerCase();
    
    // Play electronic synth cue first
    if (lower.includes('failed') || lower.includes('error') || lower.includes('denied') || lower.includes('not recognized')) {
      playCyberSound('error');
    } else if (lower.includes('started') || lower.includes('liveness verified')) {
      playCyberSound('scan');
    } else {
      playCyberSound('success');
    }

    // AI Luxury Voice Announcement using Web Speech API
    if (soundEnabled && typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel(); // Cancel any ongoing speech
        const cleanText = textEnglish.replace(/[*#_`~]/g, '');
        const utterance = new SpeechSynthesisUtterance(cleanText);
        
        // Choose premium sounding voice if possible
        const voices = window.speechSynthesis.getVoices();
        const premiumVoice = voices.find(v => v.name.includes('Google US English') || v.name.includes('Natural') || v.lang.startsWith('en-'));
        if (premiumVoice) utterance.voice = premiumVoice;

        utterance.rate = voiceSpeed || 1.0;
        utterance.pitch = 1.05; // Slightly higher pitch for futuristic luxury aura
        utterance.volume = audioVolume || 0.6;
        
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        console.warn('Speech synthesis failed:', err);
      }
    }
  };

  // Webcam Capture & Training handlers

  const enrollmentRequest = useRef(0);
  const enrollUploadInputRef = useRef(null);
  const [enrollFacingMode, setEnrollFacingMode] = useState('user');
  const [enrollUploadFile, setEnrollUploadFile] = useState(null);
  const [enrollUploadPreview, setEnrollUploadPreview] = useState('');

  const startWebcam = async (overrideFacing) => {
    const mode = overrideFacing || enrollFacingMode || 'user';
    const request = ++enrollmentRequest.current;
    setWebcamError('');
    setWebcamBootActive(true);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: mode } }
      });
      if (request !== enrollmentRequest.current || !videoRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
    } catch (err) {
      if (request !== enrollmentRequest.current) return;
      setWebcamBootActive(false);
      setWebcamError(err.name === 'NotAllowedError' ? 'Allow camera access to register your face.' : 'Could not open the camera. Check the device and retry.');
    }
  };

  const toggleEnrollCamera = () => {
    playCyberSound('click');
    const next = enrollFacingMode === 'user' ? 'environment' : 'user';
    setEnrollFacingMode(next);
    if (enrollUploadPreview) {
      URL.revokeObjectURL(enrollUploadPreview);
      setEnrollUploadPreview('');
      setEnrollUploadFile(null);
    }
    startWebcam(next);
  };

  useEffect(() => {
    if (!showWebcamModal || !captureStudent?.id) return;
    startWebcam(enrollFacingMode);
    return stopWebcam;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showWebcamModal, captureStudent?.id]);

  const stopWebcam = () => {
    enrollmentRequest.current++;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setWebcamBootActive(false);
    setWebcamActive(false);
    setIsCapturing(false);
  };

  const closeWebcamModal = () => {
    stopWebcam();
    if (enrollUploadPreview) URL.revokeObjectURL(enrollUploadPreview);
    setEnrollUploadPreview('');
    setEnrollUploadFile(null);
    setEnrollFacingMode('user');
    setShowWebcamModal(false);
    setCaptureStudent(null);
    setCapturedCount(0);
    setWebcamError('');
  };

  // Start/stop face recognition attendance scanner
  const startAttendanceCam = async () => {
    playCyberSound('click');
    if (lockdownActive) {
      setAttendanceError('SECURITY LOCKDOWN ACTIVE: Camera interface blocked.');
      setScanStatus('Camera Error');
      return;
    }
    setAttendanceError('');
    setGeoTrackingError('');
    setScanStatus('Initializing location & camera...');

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserCoords({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          });
          addDiagnosticLog(`GPS Telemetry locked: lat=${position.coords.latitude.toFixed(4)}, lon=${position.coords.longitude.toFixed(4)}`);
        },
        (error) => {
          console.warn("Geolocation access denied/failed:", error);
          setGeoTrackingError("Location access denied. Please enable location permissions.");
          addDiagnosticLog('WARN: Geolocation permissions blocked.');
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
      );
    } else {
      setGeoTrackingError("Geolocation is not supported by your browser.");
      addDiagnosticLog('WARN: Geolocation not supported by client.');
    }

    setScannerBootActive(true);
    if (cameraScanSettings?.cameraSource === 'external') {
      if (!cameraScanSettings.externalIpUrl) {
        setScannerBootActive(false);
        setAttendanceError('Please configure WiFi Camera IP/URL in Settings first.');
        setScanStatus('Camera Error');
        addDiagnosticLog('ERROR: WiFi Camera URL not configured.');
        return;
      }
      setScanStatus('Connecting to WiFi IP Camera...');
      addDiagnosticLog('Optical feed: WiFi IP Camera (' + cameraScanSettings.externalIpUrl + ')');
      return;
    }

    try {
      // Release any stale camera tracks first so mobile browsers never throw NotReadableError
      if (attendanceStreamRef.current) {
        try {
          attendanceStreamRef.current.getTracks().forEach(track => track.stop());
        } catch { /* ignore */ }
        attendanceStreamRef.current = null;
      }
      // Fire native permissions non-blocking on web so user-gesture stays fresh for instant getUserMedia + play()
      requestNativePermissions().catch(() => {});
      const stream = await openCameraStream(cameraScanSettings.preset || 'turbo', attendanceFacingModeRef.current);
      attendanceStreamRef.current = stream;
      const vid = attendanceVideoRef.current;
      if (vid) {
        if (vid.srcObject !== stream) vid.srcObject = stream;
        vid.setAttribute('playsinline', 'true');
        vid.setAttribute('autoplay', 'true');
        vid.muted = true;
        const shouldMirror = attendanceFacingModeRef.current === 'user' && cameraScanSettings.mirrorPreview !== false;
        vid.style.transform = shouldMirror ? 'scaleX(-1)' : 'none';
        vid.play().catch((playErr) => {
          console.warn('Camera play() deferred:', playErr);
        });
      }
      handleScannerBootComplete();
    } catch (err) {
      setScannerBootActive(false);
      setAttendanceError("Camera access is blocked. Allow camera access from your browser's address-bar permissions, then try again.");
      setScanStatus('Camera Error');
      addDiagnosticLog('ERROR: Camera interface binding failed.');
    }
  };

  // Ensure video element always binds to active stream even if modal mounts after getUserMedia resolves
  useEffect(() => {
    if (!showScannerModal && !attendanceActive && !scannerBootActive) return;
    const vid = attendanceVideoRef.current;
    const stream = attendanceStreamRef.current;
    if (vid && stream) {
      if (vid.srcObject !== stream) vid.srcObject = stream;
      vid.setAttribute('playsinline', 'true');
      vid.setAttribute('autoplay', 'true');
      vid.muted = true;
      const shouldMirror = attendanceFacingModeRef.current === 'user' && cameraScanSettings.mirrorPreview !== false;
      vid.style.transform = shouldMirror ? 'scaleX(-1)' : 'none';
      vid.play().catch(() => {});
    }
  }, [showScannerModal, attendanceActive, scannerBootActive, cameraScanSettings.mirrorPreview]);

  const handleScannerBootComplete = useCallback(() => {
    setScannerBootActive(false);
    setAttendanceActive(true);
    setScanStatus('Scanning...');
    playCyberSound('success');
    addDiagnosticLog('Secure optical feed active: SEC_CAM_01');
    addDiagnosticLog('Initializing FaceMesh coordinate mapping...');
    handleSpeak("Scanner started. Ready for scanning.");
    const activeInstId = currentUser?.institution_id || 1;
    fastFaceEngine.syncEmbeddings(API_BASE_URL, token, activeInstId);
    offlineAttendanceQueue.flushQueue(API_BASE_URL, token, activeInstId);
    const video = attendanceVideoRef.current;
    if (video?.srcObject) {
      video.play().catch((err) => console.warn('Post-boot video play failed:', err));
    }
  }, []);

  const stopAttendanceCam = () => {
    try {
      playCyberSound('click');
      if (attendanceStreamRef.current) {
        try {
          attendanceStreamRef.current.getTracks().forEach(track => track.stop());
        } catch (err) {
          console.warn('Error stopping tracks:', err);
        }
        attendanceStreamRef.current = null;
      }
      if (attendanceVideoRef.current) {
        attendanceVideoRef.current.srcObject = null;
      }
      if (attendanceCanvasRef.current) {
        const canvas = attendanceCanvasRef.current;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
      setScannerBootActive(false);
      setAttendanceActive(false);
      dismissScannedStudent();
      setUserCoords(null);
      setGeoTrackingError('');
      setScanStatus('Camera Offline');
      setDiagnosticWarnings({ lighting: '', distance: '' });
      lastFaceBoxRef.current = null;
      lastFaceDetectedRef.current = false;
      setFaceDetected(false);
      recognitionBusyRef.current = false;
      if (faceDetectorRef.current) {
        try { faceDetectorRef.current.close(); } catch (err) { /* ignore */ }
        faceDetectorRef.current = null;
      }
      addDiagnosticLog('Ocular feed terminated.');
      try {
        handleSpeak("Scanner stopped.");
      } catch (err) {
        console.warn('Speech feedback failed:', err);
      }
    } catch (err) {
      console.error('Error in stopAttendanceCam:', err);
    }
  };

  const toggleAttendanceCameraFacing = async () => {
    playCyberSound('click');
    const currentFacing = attendanceFacingModeRef.current || attendanceFacingMode || 'user';
    const newFacingMode = currentFacing === 'user' ? 'environment' : 'user';
    attendanceFacingModeRef.current = newFacingMode;
    setAttendanceFacingMode(newFacingMode);
    addDiagnosticLog(`Switching attendance camera feed to: ${newFacingMode}`);

    if (attendanceActive || scannerBootActive) {
      if (attendanceStreamRef.current) {
        try {
          attendanceStreamRef.current.getTracks().forEach(track => track.stop());
        } catch (err) {
          console.warn('Error stopping tracks for switch:', err);
        }
        attendanceStreamRef.current = null;
      }
      if (attendanceVideoRef.current) {
        attendanceVideoRef.current.srcObject = null;
      }

      setScannerBootActive(true);
      setAttendanceActive(false);

      try {
        const stream = await openCameraStream(cameraScanSettings.preset || 'turbo', newFacingMode);
        attendanceStreamRef.current = stream;
        if (attendanceVideoRef.current) {
          attendanceVideoRef.current.srcObject = stream;
          attendanceVideoRef.current.setAttribute('playsinline', 'true');
          attendanceVideoRef.current.setAttribute('autoplay', 'true');
          attendanceVideoRef.current.muted = true;
          const shouldMirror = newFacingMode === 'user' && cameraScanSettings.mirrorPreview !== false;
          attendanceVideoRef.current.style.transform = shouldMirror ? 'scaleX(-1)' : 'none';
          attendanceVideoRef.current.play().catch((playErr) => {
            console.warn('Camera play() deferred:', playErr);
          });
        }
        handleScannerBootComplete();
      } catch (err) {
        setScannerBootActive(false);
        setAttendanceActive(false);
        setAttendanceError('Unable to switch camera. Please check permissions.');
        setScanStatus('Camera Error');
        addDiagnosticLog('ERROR: Camera switch interface binding failed.');
      }
    }
  };


   const triggerFaceRecognition = async ({ allowDirectFrame = false } = {}) => {
    const isExternal = cameraScanSettings?.cameraSource === 'external';
    const video = isExternal ? attendanceImageRef.current : attendanceVideoRef.current;
    if (!video || recognitionBusyRef.current) return;
    if (!isDemoMode && !livenessBypassRef.current && !livenessTokenRef.current) return;
    const hasClientFace = Boolean(lastLandmarksRef.current?.length || lastFaceDetectedRef.current);
    if (!hasClientFace && !(allowDirectFrame && (livenessBypassRef.current || isDemoMode))) {
      setScanStatus('No face detected — look at camera');
      return;
    }
    const preset = getCameraPreset(cameraScanSettings.preset || 'turbo');

    const blob = await captureFrameBlob(
      video,
      preset.captureWidth,
      preset.captureHeight,
      preset.jpegQuality
    );
    if (!blob) {
      livenessTokenRef.current = null;
      livenessStatusRef.current = 'verifying';
      setLivenessStatus('verifying');
      setLivenessMessage('Camera frame unavailable. Hold steady and retry.');
      return;
    }
    if (recognitionBusyRef.current ||
        (!isDemoMode && !livenessBypassRef.current && !livenessTokenRef.current)) return;
    recognitionBusyRef.current = true;
    let matchSuccess = false;

    if (isDemoMode) {
        setIsScanning(true);
        setScanStatus('Logging presence...');
        addDiagnosticLog('Signature acquisition: Compiling SFace vector locally...');
        
        setTimeout(() => {
          const candidates = students.length > 0 ? students : [
            { id: 101, name: 'Aarav Sharma', roll: '2023CSE01', dep: 'Computer Science' }
          ];
          const matched = candidates[Math.floor(Math.random() * candidates.length)];
          const confidenceVal = parseFloat((88.0 + Math.random() * 11.0).toFixed(1));
          const isMatchPass = !biometricConfidenceFilterEnabled || (confidenceVal / 100) >= biometricMatchThreshold;
          
          if (!isMatchPass) {
            setScanStatus(`Low Confidence: ${confidenceVal}% - Verification Failed`);
            playCyberSound('error');
            addDiagnosticLog(`WARNING: Biometric match rejected due to low confidence (${confidenceVal}% < ${Math.round(biometricMatchThreshold * 100)}%)`);
            setIsScanning(false);
            recognitionBusyRef.current = false;
            
            setTimeout(() => {
              eyeStateRef.current = 'open';
              livenessStatusRef.current = 'verifying';
              setLivenessStatus('verifying');
              setLivenessMessage(livenessBypassRef.current ? 'Scanning...' : 'Please blink your eyes to verify.');
              setScanStatus('Scanning...');
            }, 400);
            return;
          }
          const confidence = confidenceVal.toString();
          const newly_marked = Math.random() > 0.3;
          matchSuccess = true;
          
          setScanStatus(newly_marked ? `Recognized: ${matched.name} (${confidence}%)` : `Recognized: ${matched.name} (Attendance already recorded for this class today.)`);
          playCyberSound('success');
          triggerNativeHaptic('light');
          if (explorationSettings.confettiOnMatch) triggerConfettiBurst();
          
          const now = new Date();
          const timeStr = sessionActive ? sessionPeriod : now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          const dateStr = sessionActive ? sessionDate.split('-').reverse().join('/') : `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
          
          const matchedSubject = subjects.find(s => String(s.id) === String(effectiveSubId));
          const demoPhoto = matched.photo || matched.profile_pic || matched.details?.profile_pic || (matched.id ? `${API_BASE_URL}/students/${matched.id}/photo` : null);
          showScannedStudentWithTimeout({
            id: matched.id,
            name: matched.name,
            roll: matched.roll,
            dep: matched.dep,
            course: matched.course || null,
            photo: demoPhoto,
            time: timeStr,
            clockTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            date: dateStr,
            period: sessionActive ? sessionPeriod : resolvePeriodName(),
            subject_name: matchedSubject ? `${matchedSubject.name} (${matchedSubject.code})` : (effectiveSubId ? `Subject #${effectiveSubId}` : null),
            confidence: confidence,
            streak_days: matched.streak_days || 1,
            status: newly_marked ? 'Present' : 'Already Marked'
          });
          addDiagnosticLog(`MATCH FOUND: ${matched.name} (Accuracy: ${confidence}%)`);

          const mockFaceBox = lastFaceBoxRef.current ? [
            lastFaceBoxRef.current.x,
            lastFaceBoxRef.current.y,
            lastFaceBoxRef.current.w,
            lastFaceBoxRef.current.h
          ] : [100, 100, 150, 150];
          updateServerRecognizedFaces({
            faces: [{
              name: matched.name,
              confidence: confidenceVal,
              newly_marked: newly_marked,
              box: mockFaceBox
            }],
            timestamp: Date.now(),
            captureWidth: video instanceof HTMLVideoElement ? video.videoWidth || 640 : video.naturalWidth || 640,
            captureHeight: video instanceof HTMLVideoElement ? video.videoHeight || 480 : video.naturalHeight || 480,
          });
          
          if (newly_marked) {
            const newLog = {
              id: Date.now().toString(),
              roll: matched.roll,
              name: matched.name,
              department: matched.dep,
              date: dateStr,
              time: timeStr,
              attendance: 'Present',
              subject_id: selectedSubjectId ? parseInt(selectedSubjectId) : 1
            };
            setLogs(prev => [newLog, ...prev]);
            
            setStats(prev => ({
              ...prev,
              total_present_today: prev.total_present_today + 1,
              total_absent_today: Math.max(0, prev.total_absent_today - 1),
              average_attendance_rate: parseFloat((((prev.total_present_today + 1) / prev.total_students) * 100).toFixed(1))
            }));
            
            handleSpeak(`Attendance marked for ${matched.name}.`);
          } else {
            handleSpeak(`${matched.name}, your attendance is already marked.`);
          }
          
          setIsScanning(false);
          recognitionBusyRef.current = false;
          
          setTimeout(() => {
            // Note: Keep scannedStudent visible on screen until next scan or dismissal!
            updateServerRecognizedFaces(null);
            eyeStateRef.current = 'open';
            livenessStatusRef.current = 'verifying';
            setLivenessStatus('verifying');
            setLivenessMessage(livenessBypassRef.current ? 'Scanning...' : 'Please blink your eyes to verify.');
            setScanStatus('Scanning...');
            if (voiceAnnounceLiveness && !livenessBypassRef.current) {
              handleSpeak("Please blink your eyes to verify.");
            }
          }, 900);
          
        }, 250);
        return;
      }

      const formData = new FormData();
      formData.append('file', blob, 'frame.jpg');

      const effectiveSubId = selectedSubjectId || (currentUser?.details?.subject_id) || (subjects && subjects.length > 0 ? subjects[0].id : null);
      const activeInstId = currentUser?.institution_id || 1;

      try {
        setIsScanning(true);
        setScanStatus('Logging presence...');
        addDiagnosticLog('Signature acquisition: Compiling SFace vector...');
        
        const queryParams = new URLSearchParams();
        if (userCoords) {
          queryParams.append('latitude', userCoords.latitude);
          queryParams.append('longitude', userCoords.longitude);
        }
        if (effectiveSubId) {
          queryParams.append('subject_id', effectiveSubId);
        }
        const effectiveDate = (sessionActive && sessionDate) ? sessionDate : getLocalDateString();
        const effectivePeriod = sessionPeriod || resolvePeriodName();
        queryParams.append('custom_date', effectiveDate);
        queryParams.append('custom_time', effectivePeriod);

        if (livenessTokenRef.current) {
          queryParams.append('liveness_token', livenessTokenRef.current);
          livenessTokenRef.current = null;
        }

        const res = await fetch(`${API_BASE_URL}/attendance/recognize-frame?${queryParams.toString()}`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`
          },
          body: formData
        });

        if (res.ok) {
          const data = await res.json();
          if (data.results && data.results.length > 0) {
            const minRawThreshold = biometricMatchThreshold >= 0.80
              ? 0.40 + (biometricMatchThreshold - 0.80) * 0.78
              : Math.max(0.42, biometricMatchThreshold);
            const validMatches = data.results.filter((m) => {
              const confidenceVal = parseFloat(m.confidence);
              const rawScore = m.raw_score !== undefined && m.raw_score !== null ? parseFloat(m.raw_score) : (confidenceVal / 100);
              return !m.staged_for_review && !m.branch_mismatch && (m.newly_marked || m.already_marked) && (!biometricConfidenceFilterEnabled || rawScore >= minRawThreshold);
            });

            if (validMatches.length === 0) {
              const branchMismatch = data.results.find((m) => m.branch_mismatch);
              const stagedMatch = data.results.find((m) => m.staged_for_review);
              if (branchMismatch) {
                const msg = branchMismatch.status || `${branchMismatch.name || 'Student'} belongs to a different department than the selected subject.`;
                setScanStatus(msg);
                setLivenessMessage(msg);
                addDiagnosticLog(`BRANCH MISMATCH: ${msg}`);
              } else if (stagedMatch) {
                const msg = stagedMatch.status || 'Low-confidence face capture staged for admin review.';
                setScanStatus(msg);
                setLivenessMessage(msg);
                addDiagnosticLog(`STAGED FOR REVIEW: ${msg}`);
              } else {
                setScanStatus('Low confidence on all detected faces — adjust position/lighting');
                setLivenessMessage('Move slightly closer or improve lighting, then blink again.');
              }
              playCyberSound('error');
              setIsScanning(false);
              return;
            }

            matchSuccess = true;
            const newlyMarkedList = validMatches.filter((m) => m.newly_marked);
            const alreadyCount = validMatches.filter((m) => m.already_marked).length;
            const totalFacesInFrame = Number(data?.metrics?.faces_detected ?? validMatches.length) || validMatches.length;
            const unmatchedCount = Math.max(0, totalFacesInFrame - data.results.length);
            const count = validMatches.length;
            if (totalFacesInFrame > 1 || count > 1) {
              setScanStatus(`${totalFacesInFrame} faces · ${newlyMarkedList.length} marked · ${alreadyCount} already · ${unmatchedCount} unmatched`);
            } else {
              const m = validMatches[0];
              setScanStatus(m.newly_marked ? `Recognized: ${m.name} (${m.confidence}%)` : `${m.name}: Attendance already recorded today.`);
            }

            const primary = validMatches[0];
            const isSingleAlready = !primary.newly_marked;

            if (newlyMarkedList.length > 0) {
              playCyberSound('success');
              if (explorationSettings.confettiOnMatch) triggerConfettiBurst();
              triggerHaptic([40, 30, 40]);
              triggerNativeHaptic('medium');
              recordScan(newlyMarkedList.length);
            } else {
              playCyberSound('click');
              triggerHaptic(20);
              triggerNativeHaptic('light');
            }

            const now = new Date();
            const timeStr = effectivePeriod;
            const dateStr = (sessionActive && sessionDate) ? sessionDate.split('-').reverse().join('/') : `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

            const matchedSubject = subjects.find(s => String(s.id) === String(effectiveSubId));
            const matchedRecord = students.find(s => 
              (primary.user_id && (s.id === primary.user_id || String(s.id) === String(primary.user_id))) ||
              (primary.roll && s.roll === primary.roll) ||
              (primary.name && s.name && s.name.toLowerCase() === primary.name.toLowerCase())
            );

            // Resolve student photo from API payload, matched student cache, or backend endpoint
            let resolvedPhoto = primary.photo || 
              matchedRecord?.profile_pic || 
              matchedRecord?.details?.profile_pic || 
              null;
            
            if (!resolvedPhoto && primary.user_id) {
              resolvedPhoto = `${API_BASE_URL}/students/${primary.user_id}/photo`;
            }

            showScannedStudentWithTimeout({
              id: primary.user_id,
              name: primary.name,
              roll: primary.roll,
              dep: primary.dep || matchedRecord?.dep || 'Academic',
              course: primary.course || matchedRecord?.course || null,
              semester: primary.semester || matchedRecord?.semester || null,
              photo: resolvedPhoto,
              time: timeStr,
              clockTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              date: dateStr,
              period: effectivePeriod,
              period_label: getPeriodSlotLabel(effectivePeriod),
              subject_name: matchedSubject ? `${matchedSubject.name} (${matchedSubject.code})` : 'Class Session',
              confidence: primary.confidence,
              streak_days: primary.streak_days || matchedRecord?.streak_days || 1,
              status: isSingleAlready ? 'Already Marked' : 'Present',
              already_marked: isSingleAlready,
              isOffline: false,
              sync_status: 'SYNCED'
            });
            
            const capDims = getCaptureDimensions(video, preset.captureWidth, preset.captureHeight);
            updateServerRecognizedFaces({
              faces: validMatches,
              timestamp: Date.now(),
              captureWidth: capDims.width,
              captureHeight: capDims.height,
            });

            if (data.metrics) {
              addDiagnosticLog(`FAST INFERENCE: Detect ${data.metrics.detect_ms || 0}ms | Match ${data.metrics.match_ms || 0}ms | Total ${data.metrics.server_total_ms || 0}ms`);
            }

            validMatches.forEach((matched) => {
              addDiagnosticLog(`MATCH FOUND: ${matched.name} (Accuracy: ${matched.confidence}%)`);
              setRecognizedStudents((prev) => {
                if (prev.some((s) => s.id === matched.user_id)) return prev;
                return [{
                  id: matched.user_id,
                  name: matched.name,
                  roll: matched.roll,
                  dep: matched.dep,
                  time: timeStr,
                  date: dateStr,
                  status: matched.newly_marked ? 'Present' : 'Already Marked',
                }, ...prev];
              });
            });

            fetchStats();
            fetchLogs();

            if (newlyMarkedList.length > 1) {
              handleSpeak(`Attendance marked for ${newlyMarkedList.length} students.`);
              speakScanner(`${newlyMarkedList.length} students marked!`);
            } else if (newlyMarkedList.length === 1) {
              handleSpeak(`Attendance marked for ${newlyMarkedList[0].name}.`);
              speakScanner(`${newlyMarkedList[0].name} marked!`);
            } else if (count === 1) {
              handleSpeak(`${primary.name}, your attendance is already marked.`);
              speakScanner(`${primary.name}, already marked today!`);
            } else {
              handleSpeak(`${count} students recognized. All already marked.`);
              speakScanner("All already marked today!");
            }
          } else {
            playCyberSound('error');
            const reason = data.diagnostic_reason;
            if (reason === 'no_enrolled_faces') {
              setScanStatus('No enrolled faces');
              setLivenessMessage('No student face photos enrolled in this institute yet.');
              addDiagnosticLog('Match failed: 0 enrolled student face templates in institution.');
            } else if (reason === 'no_face_in_frame') {
              setScanStatus('No clear face detected');
              setLivenessMessage('Hold your face steady inside the frame with clear lighting.');
              addDiagnosticLog('Match failed: Detector could not isolate a clear face in frame.');
            } else {
              setScanStatus('No confirmed match');
              setLivenessMessage('Face did not match any enrolled student — check enrollment photo or lighting.');
              addDiagnosticLog('Match failed: Face signature unrecognized');
            }
            handleSpeak("No enrolled match confirmed.");
          }
        } else if (res.status === 403) {
          playCyberSound('error');
          const errData = await res.json();
          const detail = errData.detail || (geofenceStatus?.distance ? `You are outside the campus attendance area (${geofenceStatus.distance}m away).` : 'You are outside the campus attendance area.');
          if (String(detail).toLowerCase().includes('liveness') || String(detail).toLowerCase().includes('blink')) {
            setLivenessBypass(false);
            livenessBypassRef.current = false;
            livenessStatusRef.current = 'verifying';
            setLivenessStatus('verifying');
          }
          setScanStatus(detail);
          addDiagnosticLog('SECURITY ALERT: Geofence boundaries breached');
          handleSpeak("Access denied.");
        } else {
          playCyberSound('error');
          const errData = await res.json().catch(() => ({}));
          const detail = typeof errData?.detail === 'string' && errData.detail.trim()
            ? errData.detail.trim()
            : `Scanning failed (HTTP ${res.status}).`;
          setScanStatus(detail);
          setLivenessMessage(detail);
          addDiagnosticLog(`ERROR: Frame matching failed (${res.status}): ${detail}`);
          handleSpeak("Scanning failed.");
        }
      } catch (err) {
        console.error('Error matching face embedding:', err);
        setScanStatus('Verification unavailable');
        setLivenessMessage('Could not confirm attendance. Check the connection and retry.');
      } finally {
        setIsScanning(false);
        recognitionBusyRef.current = false;
        
        // Cooldown configuration (give errors enough time to remain readable)
        const cooldownTime = matchSuccess ? 900 : 2500;
        
        setTimeout(() => {
          // Note: Keep scannedStudent visible on screen until next scan or manual dismissal!
          updateServerRecognizedFaces(null);
          eyeStateRef.current = 'open';
          livenessStatusRef.current = 'verifying';
          setLivenessStatus('verifying');
          setLivenessMessage(livenessBypassRef.current ? 'Scanning...' : 'Please blink your eyes to verify.');
          setScanStatus('Scanning...');
          if (voiceAnnounceLiveness && !matchSuccess && !livenessBypassRef.current) {
            handleSpeak("Please blink your eyes to verify.");
          }
        }, cooldownTime);
      }
  };

  // Apply theme class to body and update localStorage
  useEffect(() => {
    document.body.setAttribute('data-theme', activeTheme);
    localStorage.setItem('theme', activeTheme);
    addDiagnosticLog(`Interface theme set to: ${activeTheme.toUpperCase()}`);
  }, [activeTheme]);

  // Periodic metrics updates for live scanner HUD (only when camera active)
  useEffect(() => {
    const cameraActive = attendanceActive || webcamActive || studentWebcamActive || scannerBootActive;
    if (!cameraActive) return undefined;

    const intervalMs = isMobileView ? 2500 : 1000;
    const interval = setInterval(() => {
      setHudMetrics({
        fps: (29.3 + Math.random() * 1.3).toFixed(1),
        lighting: Math.floor(86 + Math.random() * 10) + '%',
        quality: Math.random() > 0.15 ? 'EXCELLENT' : 'OPTIMAL'
      });
    }, intervalMs);
    return () => clearInterval(interval);
  }, [attendanceActive, webcamActive, studentWebcamActive, scannerBootActive, isMobileView]);

  // Web Audio Cabin Hum Drone Simulation
  useEffect(() => {
    if (!ambientHumActive) return;
    
    let audioCtx;
    let osc1, osc2;
    let filter;
    let gainNode;
    
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audioCtx = new AudioContext();
      
      filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      
      const isActive = isScanning || attendanceActive || webcamActive || studentWebcamActive;
      filter.frequency.setValueAtTime(isActive ? 280 : 130, audioCtx.currentTime);
      
      gainNode = audioCtx.createGain();
      gainNode.gain.setValueAtTime(ambientHumVolume * 0.5, audioCtx.currentTime);
      
      osc1 = audioCtx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(isActive ? 65 : 55, audioCtx.currentTime);
      
      osc2 = audioCtx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(isActive ? 65.5 : 55.4, audioCtx.currentTime);
      
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      
      osc1.start();
      osc2.start();
      
    } catch (err) {
      console.error("Hum Drone error:", err);
    }
    
    return () => {
      try {
        if (osc1) osc1.stop();
        if (osc2) osc2.stop();
        if (audioCtx) audioCtx.close();
      } catch { /* ignore fallback error */ }
    };
  }, [ambientHumActive, ambientHumVolume, isScanning, attendanceActive, webcamActive, studentWebcamActive]);

  const fpsRef = useRef('30.0');
  useEffect(() => {
    fpsRef.current = hudMetrics.fps;
  }, [hudMetrics.fps]);

  // HTML5 Canvas Neural Mesh Graph Animation
  useEffect(() => {
    if (activeTab !== 'dashboard' || !token || !neuralMeshCanvas) return;
    const canvas = neuralMeshCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    let animationFrameId;
    const primaryColor = activeTheme === 'matrix' ? '#047857' :
                          activeTheme === 'obsidian' ? '#b91c1c' :
                          activeTheme === 'violet' ? '#6d28d9' : '#785927';
    
    // Convert hex color to rgb for custom opacity
    const hexToRgb = (hex) => {
      const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return result ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16)
      } : { r: 120, g: 89, b: 39 };
    };
    const rgb = hexToRgb(primaryColor);
    
    const particleCount = 28;
    const particles = [];
    
    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = parent.clientWidth || 300;
      const h = parent.clientHeight || 260;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        // Distribute or reposition particles that are out of bounds or initialized at 0
        particles.forEach(p => {
          if (p.x === 0 || p.x > w) p.x = Math.random() * w;
          if (p.y === 0 || p.y > h) p.y = Math.random() * h;
        });
      }
    };
    
    // Initialize particles
    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: 0, // will be set by resizeCanvas
        y: 0,
        vx: (Math.random() - 0.5) * 0.7,
        vy: (Math.random() - 0.5) * 0.7,
        radius: Math.random() * 2 + 1.5,
        pulseSpeed: 0.03 + Math.random() * 0.04,
        pulseValue: Math.random(),
        isHub: i % 6 === 0, // Every 6th particle is a hub node
        label: i % 6 === 0 ? `N-${String(i).padStart(2, '0')}` : null,
        status: i % 12 === 0 ? 'ACTIVE' : (i % 18 === 0 ? 'SYNCING' : null)
      });
    }
    
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    let mouse = { x: null, y: null };
    const handleMouseMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
    };
    const handleMouseLeave = () => {
      mouse.x = null;
      mouse.y = null;
    };
    
    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);
    
    let ripples = [];
    const handleCanvasClick = (e) => {
      const rect = canvas.getBoundingClientRect();
      ripples.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        radius: 0,
        maxRadius: 100,
        speed: 2.5,
        opacity: 0.8
      });
      playCyberSound('click');
    };
    canvas.addEventListener('click', handleCanvasClick);
    
    let scanY = 0;
    let rotationAngle = 0;
    
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const w = canvas.width;
      const h = canvas.height;
      
      // 1. Draw Background Dot Grid
      ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.05)`;
      const gridSpacing = 30;
      for (let x = 0; x < w; x += gridSpacing) {
        for (let y = 0; y < h; y += gridSpacing) {
          ctx.beginPath();
          ctx.arc(x, y, 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      
      // 2. Draw Horizontal/Vertical Laser Grid Lines (subtle)
      ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.02)`;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (let x = 0; x < w; x += 60) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0; y < h; y += 60) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      
      // 3. Update & Draw Scanner Sweep line
      scanY += 0.8;
      if (scanY > h) scanY = 0;
      
      // Scanner sweep line gradient
      const scanGrad = ctx.createLinearGradient(0, scanY - 15, 0, scanY + 3);
      scanGrad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
      scanGrad.addColorStop(0.8, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.05)`);
      scanGrad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.25)`);
      
      ctx.fillStyle = scanGrad;
      ctx.fillRect(0, scanY - 15, w, 15);
      
      ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.5)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, scanY);
      ctx.lineTo(w, scanY);
      ctx.stroke();
      
      // 4. Update & Draw Click Ripples
      ripples = ripples.filter(r => r.radius < r.maxRadius);
      ripples.forEach(r => {
        r.radius += r.speed;
        r.opacity = 1 - (r.radius / r.maxRadius);
        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = 1;
        ctx.globalAlpha = r.opacity;
        
        // Ring 1
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.stroke();
        
        // Ring 2 (dashed)
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius * 0.7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      });
      ctx.globalAlpha = 1.0;
      
      // 5. Update & Draw Particles (Neural Nodes)
      particles.forEach((p, idx) => {
        p.x += p.vx;
        p.y += p.vy;
        
        // Bounce on borders
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
        
        // Interaction with mouse cursor
        if (mouse.x !== null && mouse.y !== null) {
          const dx = mouse.x - p.x;
          const dy = mouse.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 80) {
            // Push away gently
            p.x -= (dx / dist) * 0.5;
            p.y -= (dy / dist) * 0.5;
          }
        }
        
        // Interaction with Click Ripples
        ripples.forEach(r => {
          const dx = p.x - r.x;
          const dy = p.y - r.y;
          const dist = Math.hypot(dx, dy);
          if (Math.abs(dist - r.radius) < 6) {
            p.x += (dx / dist) * 2;
            p.y += (dy / dist) * 2;
          }
        });
        
        // Calculate scanning proximity glow
        const distFromScan = Math.abs(p.y - scanY);
        const scanGlow = distFromScan < 25 ? (1 - distFromScan / 25) * 0.6 : 0;
        
        p.pulseValue += p.pulseSpeed;
        const baseGlow = 0.3 + Math.sin(p.pulseValue) * 0.2;
        const totalGlow = Math.min(1.0, baseGlow + scanGlow);
        
        // Draw connection lines
        for (let j = idx + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dist = Math.hypot(p.x - p2.x, p.y - p2.y);
          if (dist < 80) {
            const lineOpacity = (1 - (dist / 80)) * (p.isHub || p2.isHub ? 0.35 : 0.15);
            ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${lineOpacity})`;
            ctx.lineWidth = p.isHub && p2.isHub ? 1.2 : 0.8;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            
            // Draw flowing data pulses along active lines
            if (p.isHub || p2.isHub || idx % 4 === 0) {
              const speedFactor = p.isHub ? 1500 : 2500;
              const t = (Date.now() / speedFactor + idx * 0.15) % 1.0;
              const px = p.x + (p2.x - p.x) * t;
              const py = p.y + (p2.y - p.y) * t;
              ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${lineOpacity * 2.5})`;
              ctx.beginPath();
              ctx.arc(px, py, 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        
        // Draw Node Graphics
        ctx.globalAlpha = totalGlow;
        if (p.isHub) {
          // Hub Node is a complex square & target crosshair
          ctx.strokeStyle = primaryColor;
          ctx.lineWidth = 1.2;
          ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.2)`;
          
          ctx.beginPath();
          ctx.rect(p.x - 4, p.y - 4, 8, 8);
          ctx.fill();
          ctx.stroke();
          
          ctx.beginPath();
          ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
          ctx.stroke();
          
          // Draw text label next to hub node
          if (p.label) {
            ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.7)`;
            ctx.font = '8px monospace';
            ctx.fillText(p.label, p.x + 8, p.y - 3);
            if (p.status) {
              ctx.fillStyle = p.status === 'ACTIVE' ? '#10b981' : '#f59e0b';
              ctx.fillText(p.status, p.x + 8, p.y + 6);
            }
          }
        } else {
          // Regular node is a simple dot with outer glow ring
          ctx.fillStyle = primaryColor;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          
          ctx.strokeStyle = primaryColor;
          ctx.lineWidth = 0.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * 2, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1.0;
      });
      
      // 6. Draw Mouse Targeting Reticle & Brackets
      if (mouse.x !== null && mouse.y !== null) {
        rotationAngle += 0.015;
        
        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = 1;
        
        // Rotating outer ring
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        
        // Rotating inner tick rings
        ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.5)`;
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, 14, rotationAngle, rotationAngle + Math.PI * 0.4);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, 14, rotationAngle + Math.PI, rotationAngle + Math.PI * 1.4);
        ctx.stroke();
        
        // Center cross
        ctx.strokeStyle = primaryColor;
        ctx.beginPath();
        ctx.moveTo(mouse.x - 5, mouse.y);
        ctx.lineTo(mouse.x + 5, mouse.y);
        ctx.moveTo(mouse.x, mouse.y - 5);
        ctx.lineTo(mouse.x, mouse.y + 5);
        ctx.stroke();
        
        // Corner Brackets
        const bs = 25; // bracket offset
        const bl = 5;  // bracket length
        // Top-left
        ctx.beginPath();
        ctx.moveTo(mouse.x - bs, mouse.y - bs + bl);
        ctx.lineTo(mouse.x - bs, mouse.y - bs);
        ctx.lineTo(mouse.x - bs + bl, mouse.y - bs);
        ctx.stroke();
        // Top-right
        ctx.beginPath();
        ctx.moveTo(mouse.x + bs, mouse.y - bs + bl);
        ctx.lineTo(mouse.x + bs, mouse.y - bs);
        ctx.lineTo(mouse.x + bs - bl, mouse.y - bs);
        ctx.stroke();
        // Bottom-left
        ctx.beginPath();
        ctx.moveTo(mouse.x - bs, mouse.y + bs - bl);
        ctx.lineTo(mouse.x - bs, mouse.y + bs);
        ctx.lineTo(mouse.x - bs + bl, mouse.y + bs);
        ctx.stroke();
        // Bottom-right
        ctx.beginPath();
        ctx.moveTo(mouse.x + bs, mouse.y + bs - bl);
        ctx.lineTo(mouse.x + bs, mouse.y + bs);
        ctx.lineTo(mouse.x + bs - bl, mouse.y + bs);
        ctx.stroke();
        
        // Monospace telemetry printout
        ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.8)`;
        ctx.font = '8px monospace';
        ctx.fillText(`TARGET: LOCK`, mouse.x + bs + 5, mouse.y - 8);
        ctx.fillText(`X:${Math.round(mouse.x)} Y:${Math.round(mouse.y)}`, mouse.x + bs + 5, mouse.y + 4);
        ctx.fillText(`SYNC: 100%`, mouse.x + bs + 5, mouse.y + 16);
        
        // Connect mouse reticle to the 3 nearest particles
        const sorted = [...particles].map(p => ({
          p, dist: Math.hypot(p.x - mouse.x, p.y - mouse.y)
        })).sort((a, b) => a.dist - b.dist);
        
        for (let i = 0; i < Math.min(3, sorted.length); i++) {
          const nearest = sorted[i];
          if (nearest.dist < 120) {
            ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(1 - nearest.dist / 120) * 0.3})`;
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(mouse.x, mouse.y);
            ctx.lineTo(nearest.p.x, nearest.p.y);
            ctx.stroke();
          }
        }
      }
      
      // 7. Render HUD Digital Logs overlay on the canvas edges
      ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.78)`;
      ctx.font = '7.5px monospace';
      ctx.fillText(`[NEURAL_ENGINE: OK]`, 10, 15);
      ctx.fillText(`[LIVENESS: SECURE]`, 10, 27);
      ctx.fillText(`[BANDWIDTH: 10Gbps]`, 10, 39);
      
      const themeLabel = activeTheme === 'matrix' ? 'MATRIX_CORE' :
                         activeTheme === 'obsidian' ? 'OBSIDIAN_CORE' :
                         activeTheme === 'violet' ? 'VIOLET_CORE' : 'GOLDEN_CORE';
      ctx.fillText(`[LINK: ${themeLabel}]`, w - 100, 15);
      ctx.fillText(`[BEACONS: ${particleCount} ACTIVE]`, w - 100, 27);
      ctx.fillText(`[FPS: ${fpsRef.current || '60'} HZ]`, w - 100, 39);
      
      animationFrameId = requestAnimationFrame(draw);
    };
    
    draw();
    
    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resizeCanvas);
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mouseleave', handleMouseLeave);
      canvas.removeEventListener('click', handleCanvasClick);
    };
  }, [activeTab, token, activeTheme, neuralMeshCanvas]);



  const policyVersion = useRef(0);
  const policySaving = useRef(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [checkingLockdownStatus, setCheckingLockdownStatus] = useState(false);
  const [scannerPolicyMessage, setScannerPolicyMessage] = useState('');
  const [policyMessage, setPolicyMessage] = useState('');
  useEffect(() => {
    setLockdownActive(false);
    setAllowSundayAttendance(false);
    if (!token || isDemoMode) return;
    let active = true;
    const refresh = async () => {
      if (policySaving.current) return;
      const version = ++policyVersion.current;
      try {
        const res = await fetch(`${API_BASE_URL}/settings/campus-policy`, {headers: {Authorization: `Bearer ${token}`}, cache: 'no-store'});
        if (!res.ok) return;
        const policy = await res.json();
        if (!active || version !== policyVersion.current) return;
        setLockdownActive(policy.locked);
        setAllowSundayAttendance(Boolean(policy.allow_sunday_attendance));
        const biometricPolicy = JSON.stringify([policy.similarity, policy.blink_ear, policy.confidence_filter, policy.strict_liveness]);
        if (policy.similarity != null && lastBiometricPolicyRef.current !== biometricPolicy) {
          setAntiSpoofingThreshold(policy.blink_ear);
          setBiometricConfidenceFilterEnabled(policy.confidence_filter);
          setBiometricMatchThreshold(policy.similarity);
          setLivenessBypass(!policy.strict_liveness);
          lastBiometricPolicyRef.current = biometricPolicy;
        }
      } catch { /* Server-side policy continues to apply. */ }
    };
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [token, isDemoMode, API_BASE_URL]);
  const saveCampusPolicy = async (changes) => {
    if (policySaving.current) return;
    if (isDemoMode) {
      setPolicyMessage('Sign in with your institution admin account to change campus policy.');
      return;
    }
    policySaving.current = true;
    ++policyVersion.current;
    setSavingPolicy(true);
    setPolicyMessage('Saving campus policy…');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`${API_BASE_URL}/settings/campus-policy`, {method: 'PUT', signal: controller.signal,
        headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}, body: JSON.stringify(changes)});
      const policy = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof policy?.detail === 'string' ? policy.detail : `Campus policy service returned HTTP ${res.status}.`);
      if (typeof policy?.locked !== 'boolean' || ('locked' in changes && policy.locked !== changes.locked))
        throw new Error('The server did not confirm the requested campus policy.');
      if ('strict_liveness' in changes && policy.strict_liveness !== changes.strict_liveness)
        throw new Error('The server did not confirm the blink setting.');
      if ('allow_sunday_attendance' in changes && Boolean(policy?.allow_sunday_attendance) !== Boolean(changes.allow_sunday_attendance))
        throw new Error('The server did not confirm the Sunday attendance setting.');
      setLockdownActive(policy.locked);
      if ('allow_sunday_attendance' in policy) {
        setAllowSundayAttendance(Boolean(policy.allow_sunday_attendance));
      }
      if (policy.similarity != null) {
        lastBiometricPolicyRef.current = JSON.stringify([policy.similarity, policy.blink_ear, policy.confidence_filter, policy.strict_liveness]);
        if ('strict_liveness' in changes) {
          setLivenessBypass(!policy.strict_liveness);
        }
      }
      setPolicyMessage('Campus policy saved.');
      return true;
    } catch (err) {
      setPolicyMessage(err.name === 'AbortError' ? 'Confirmation timed out. Check the current campus status before retrying.' : err.message);
    } finally {
      clearTimeout(timer);
      policySaving.current = false;
      setSavingPolicy(false);
    }
  };

  // Automatic camera shutoff when lockdown is activated
  useEffect(() => {
    if (lockdownActive) {
      stopAttendanceCam();
      stopStudentWebcam();
      addDiagnosticLog('EMERGENCY LOCKDOWN: Terminated camera feeds.');
    }
  }, [lockdownActive]);



  // Auto-start camera when scanner modal opens — removes need for a separate "Start Scanner" click
  useEffect(() => {
    if (!showScannerModal) return undefined;
    setScannerPolicyMessage('');
    if (attendanceActive || scannerBootActive) return undefined;
    // Short delay allows the modal's <video> element to mount in the DOM first
    const autoStartTimer = setTimeout(() => {
      startAttendanceCam();
    }, 220);
    return () => clearTimeout(autoStartTimer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showScannerModal]);

  // Fast client-side face detection (BlazeFace) — runs every frame for instant feedback
  useEffect(() => {
    const isExternal = cameraScanSettings?.cameraSource === 'external';
    const video = isExternal ? attendanceImageRef.current : attendanceVideoRef.current;
    if (!attendanceActive || !video) {
      return undefined;
    }

    let active = true;
    let detectRafId = null;
    let detectTimerId = null;
    let detectSending = false;
    let pendingDetectorClose = false;
    const preset = getCameraPreset(cameraScanSettings.preset || 'turbo');

    const runDetector = async () => {
      try {
        const detector = await createFaceDetector({
          minDetectionConfidence: preset.faceDetectionConfidence ?? 0.42,
        });
        if (!active) {
          detector.close();
          return;
        }
        faceDetectorRef.current = detector;

        detector.onResults((results) => {
          if (!attendanceActive) return;

          const hasDetection = results.detections?.length > 0;
          if (hasDetection) {
            const isVideo = video instanceof HTMLVideoElement;
            const w = isVideo ? video.videoWidth : video.naturalWidth;
            const h = isVideo ? video.videoHeight : video.naturalHeight;
            const boxes = results.detections.map(det => extractFaceBox(det, w || 640, h || 480)).filter(Boolean);
            lastFaceBoxesRef.current = boxes;
            lastFaceBoxRef.current = boxes[0] || null;
            lastFaceDetectedRef.current = true;
            setFaceDetected(true);
            setLiveFaceGrid(boxes.map((b, idx) => ({
              id: `face-${idx}`,
              name: idx === 0 ? 'Primary Face' : `Face #${idx + 1}`,
              confidence: b.score || 0.85,
              status: livenessStatusRef.current === 'verified' ? 'Verified' : 'Detecting',
            })));
            if (livenessStatusRef.current === 'verifying') {
              if (livenessBypassRef.current) {
                if (!recognitionBusyRef.current) {
                  livenessStatusRef.current = 'verified';
                  setLivenessStatus('verified');
                  setLivenessMessage('Verifying face...');
                  setScanStatus('Scanning...');
                  triggerFaceRecognition();
                }
              } else {
                const isClosed = eyeStateRef.current === 'closed';
                setScanStatus(isClosed ? 'Blink detected • Now open eyes' : 'Please blink your eyes');
              }
            }
          } else {
            lastFaceBoxesRef.current = [];
            lastFaceBoxRef.current = null;
            lastFaceDetectedRef.current = false;
            setFaceDetected(false);
            setLiveFaceGrid([]);
            if (livenessStatusRef.current === 'verifying' && !lastLandmarksRef.current?.length) {
              setLivenessMessage('Position face in frame');
              setScanStatus('Position face in frame');
            }
          }
        });

        const isMobileDevice = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
        const detectIntervalMs = isMobileDevice ? 130 : 65;

        const detectLoop = async () => {
          if (!active || !attendanceActive) return;
          const isVideo = video instanceof HTMLVideoElement;
          const isReady = isVideo ? (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.videoHeight > 0) : (video.complete && video.naturalWidth > 0);
          if (isReady && !detectSending) {
            detectSending = true;
            try {
              await detector.send({ image: video });
            } catch (err) {
              console.error('Face detection frame error:', err);
            } finally {
              detectSending = false;
              if (pendingDetectorClose) {
                try { detector.close(); } catch { /* ignore */ }
                return;
              }
            }
            if (cameraScanSettings.autoFocusBox !== false && lastFaceBoxesRef.current?.length && !lastLandmarksRef.current?.length) {
              const canvas = attendanceCanvasRef.current;
              if (canvas) {
                const w = isVideo ? video.videoWidth : video.naturalWidth;
                const h = isVideo ? video.videoHeight : video.naturalHeight;
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.clearRect(0, 0, canvas.width, canvas.height);
                }
              }
            } else {
              const canvas = attendanceCanvasRef.current;
              if (canvas) {
                const ctx = canvas.getContext('2d');
                if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
              }
            }
          }
          if (active && attendanceActive) {
            detectTimerId = setTimeout(() => {
              if (active && attendanceActive) detectRafId = requestAnimationFrame(detectLoop);
            }, detectIntervalMs);
          }
        };
        detectTimerId = setTimeout(detectLoop, 120);
      } catch (err) {
        console.error('Face detection init failed:', err);
        addDiagnosticLog('WARN: Fast face detector unavailable — using mesh-only mode.');
      }
    };

    runDetector();

    return () => {
      active = false;
      if (detectRafId) cancelAnimationFrame(detectRafId);
      if (detectTimerId) clearTimeout(detectTimerId);
      if (faceDetectorRef.current) {
        if (detectSending) {
          pendingDetectorClose = true;
        } else {
          try { faceDetectorRef.current.close(); } catch (err) { /* ignore */ }
        }
        faceDetectorRef.current = null;
      }
    };
  }, [attendanceActive, cameraScanSettings.preset, cameraScanSettings.autoFocusBox]);

  const [meshLibraryState, setMeshLibraryState] = useState('idle');
  const needsMeshLibrary = activeTab === 'attendance' || showScannerModal || attendanceActive;
  useEffect(() => {
    if (!needsMeshLibrary) return;
    if (typeof window.FaceMesh === 'function') {
      setMeshLibraryState('ready');
      return;
    }
    const script = document.createElement('script');
    script.src = '/mediapipe/face_mesh.js';
    script.async = true;
    setMeshLibraryState('pending');
    script.onload = () => setMeshLibraryState(typeof window.FaceMesh === 'function' ? 'ready' : 'error');
    script.onerror = () => setMeshLibraryState('error');
    document.head.appendChild(script);
    return () => {
      script.onload = null;
      script.onerror = null;
      script.remove();
    };
  }, [needsMeshLibrary]);

  // Initialize and run FaceMesh liveness detection loop
  useEffect(() => {
    const isExternal = cameraScanSettings?.cameraSource === 'external';
    const video = isExternal ? attendanceImageRef.current : attendanceVideoRef.current;
    if (!attendanceActive || !video) {
      livenessStatusRef.current = 'pending';
      setLivenessStatus('pending');
      setLivenessMessage('Camera Offline');
      if (faceMeshRef.current) {
        faceMeshRef.current.close();
        faceMeshRef.current = null;
      }
      return;
    }

    if (meshLibraryState === 'idle' || meshLibraryState === 'pending') {
      setLivenessMessage('Preparing blink check…');
      return;
    }
    const hasFaceMesh = typeof window.FaceMesh === 'function';
    livenessStatusRef.current = 'verifying';
    setLivenessStatus('verifying');
    setLivenessMessage(
      hasFaceMesh
        ? 'Please blink your eyes to verify.'
        : 'Blink detector unavailable. Check network/CDN or enable Liveness Bypass in settings.'
    );
    eyeStateRef.current = 'open';
    addDiagnosticLog('Biometric acquisition initialized: Blink pattern required.');

    if (voiceAnnounceLiveness && hasFaceMesh) {
      handleSpeak("Please blink your eyes to verify.");
    }

    if (!hasFaceMesh) {
      addDiagnosticLog('ERROR: window.FaceMesh script failed to load.');
      return undefined;
    }

    const faceMesh = new window.FaceMesh({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
    });

    const preset = getCameraPreset(cameraScanSettings.preset || 'turbo');
    faceMesh.setOptions({
      maxNumFaces: 1, // The blink check uses only the primary face.
      refineLandmarks: preset.refineLandmarks,
      minDetectionConfidence: preset.minDetectionConfidence,
      minTrackingConfidence: Math.max(0.5, preset.minDetectionConfidence - 0.05),
    });

    let active = true;
    let challenge = null;
    let stepIndex = 0;
    let requestPending = false;
    let generation = 0;
    let retryAt = 0;
    let openFrames = 0;
    let closedAt = null;
    let closedEar = null;
    let previousFrame = 0;
    let faceLostAt = null;
    let baselineOpenEar = 0.27;
    const resetGesture = () => {
      openFrames = 0;
      closedAt = null;
      closedEar = null;
      eyeStateRef.current = 'open';
    };
    async function advance(step, measurement) {
      const version = generation;
      requestPending = true;
      try {
        if (!challenge) {
          const next = await startLivenessChallenge(API_BASE_URL, token);
          if (!active || version !== generation || livenessBypassRef.current) return;
          challenge = next;
          stepIndex = 0;
        } else {
          const result = await reportLivenessStep(API_BASE_URL, token, challenge.challenge_id, step, measurement);
          if (!active || version !== generation || livenessBypassRef.current) return;
          if (!result.valid) {
            const gestureErr = new Error('Blink not detected clearly. Hold steady and blink naturally.');
            gestureErr.isGestureError = true;
            throw gestureErr;
          }
          stepIndex++;
          if (result.completed && result.liveness_token) {
            challenge = null;
            livenessTokenRef.current = result.liveness_token;
            livenessStatusRef.current = 'verified';
            setLivenessStatus('verified');
            setLivenessMessage('Blink check complete. Matching your face…');
            triggerFaceRecognition();
          }
        }
      } catch (err) {
        if (active && version === generation) {
          challenge = null;
          const isAuthErr = err?.status === 401 || err?.status === 403;
          const isNetErr = !err?.isGestureError && (err?.isServerError || err?.name === 'TypeError');
          retryAt = performance.now() + (isNetErr ? 3500 : 1500);
          if (isAuthErr) {
            setLivenessMessage('Session expired — please sign in again.');
          } else if (isNetErr) {
            setLivenessMessage('Server unreachable for blink check. Check internet & retry.');
          } else {
            setLivenessMessage('Blink not detected clearly. Hold steady and blink naturally.');
          }
        }
      } finally {
        if (active && version === generation) {
          requestPending = false;
          previousFrame = performance.now();
        }
      }
    }
    let lastMode = livenessBypassRef.current;
    faceMesh.onResults((results) => {
      if (!active) return;
      if (lastMode !== livenessBypassRef.current) {
        lastMode = livenessBypassRef.current;
        generation++;
        challenge = null;
        requestPending = false;
        retryAt = 0;
        resetGesture();
      }

      if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
        faceLostAt = null;
        const landmarks = results.multiFaceLandmarks[0];
        lastLandmarksRef.current = landmarks;
        lastFaceDetectedRef.current = true;
        setFaceDetected(true);
        const framingHint = assessFaceQualityFromLandmarks(landmarks);
        const lightHint = assessFrameBrightness(video);
        setScannerQualityHint(framingHint || lightHint || '');

        if (livenessBypassRef.current) {
          if (livenessStatusRef.current === 'verifying') {
            livenessStatusRef.current = 'verified';
            setLivenessStatus('verified');
            setLivenessMessage('Verifying face...');
            addDiagnosticLog('Liveness verification: BYPASSED (Instant scan active)');
            triggerFaceRecognition();
          }
        } else {
          const width = video.videoWidth || video.naturalWidth;
          const height = video.videoHeight || video.naturalHeight;
          const leftEAR = calculateEAR(landmarks, LEFT_EYE_INDICES, width, height);
          const rightEAR = calculateEAR(landmarks, RIGHT_EYE_INDICES, width, height);
          const now = performance.now();
          if (livenessStatusRef.current !== 'verifying' || requestPending) {
            previousFrame = now;
            return;
          }
          if (now < retryAt) {
            previousFrame = now;
            return;
          }
          if (!Number.isFinite(leftEAR) || !Number.isFinite(rightEAR) || (previousFrame > 0 && now - previousFrame > 2200)) resetGesture();
          previousFrame = now;
          if (!challenge && !isDemoMode) {
            setLivenessMessage('Preparing blink check...');
            advance();
            return;
          }
          const avgEar = (leftEAR + rightEAR) / 2;
          const step = challenge?.sequence_labels[stepIndex] || 'blink';
          const effectiveThreshold = Number.isFinite(antiSpoofingThresholdRef.current) ? antiSpoofingThresholdRef.current : 0.18;
          const openThreshold = Math.max(0.19, Math.min(0.25, baselineOpenEar * 0.86));
          const closeThreshold = Math.min(openThreshold - 0.025, Math.max(effectiveThreshold, baselineOpenEar * 0.79));
          const open = avgEar >= openThreshold;
          const closed = avgEar <= closeThreshold;
          if (open && closedAt === null) {
            baselineOpenEar = baselineOpenEar * 0.85 + avgEar * 0.15;
          }
          if (closedAt !== null && now - closedAt > 1600) resetGesture();
          if (open && closedAt !== null) {
            const elapsed = now - closedAt;
            const measurement = closedEar;
            resetGesture();
            setEyeState('open');
            if (elapsed > 0 && elapsed <= 1600 && step === 'blink') {
              if (!isDemoMode) advance('blink', measurement);
              else {
                livenessStatusRef.current = 'verified';
                setLivenessStatus('verified');
                triggerFaceRecognition();
              }
            }
          } else if (open) {
            openFrames = Math.min(openFrames + 1, 6);
            if (openFrames >= 1 && step === 'open') {
              advance('open', avgEar);
            }
          } else if (closed && openFrames >= 1 && closedAt === null) {
            closedAt = now;
            closedEar = avgEar;
            eyeStateRef.current = 'closed';
            setEyeState('closed');
          }
          if (livenessStatusRef.current === 'verifying') setLivenessMessage(
            step === 'open' ? 'Look at the camera with both eyes open.' :
            closedAt !== null ? 'Open your eyes to complete blink.' : 'Blink once naturally now.');
        }
      } else {
        const now = performance.now();
        if (faceLostAt === null) faceLostAt = now;
        lastLandmarksRef.current = null;
        faceLockStartRef.current = null;
        if (now - faceLostAt > 500) {
          setScannerQualityHint('No face detected in frame');
          setLivenessMessage('No face detected — position your face in the center');
          if (livenessStatusRef.current === 'verifying') {
            setScanStatus('No face in frame');
          }
        }
        if (now - faceLostAt > 1500) {
          resetGesture();
          generation++;
          challenge = null;
          requestPending = false;
        }
      }

    });

    faceMeshRef.current = faceMesh;

    let meshRafId = null;
    let meshTimerId = null;
    let meshSending = false;
    let pendingMeshClose = false;
    const isMobileMesh = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    const meshIntervalMs = isMobileMesh ? 85 : 45;

    const sendFrames = async () => {
      if (!active || !attendanceActive) return;

      const isVideo = video instanceof HTMLVideoElement;
      const isReady = isVideo ? (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.videoHeight > 0) : (video.complete && video.naturalWidth > 0);
      if (isReady && !meshSending) {
        const skip = livenessBypassRef.current ? preset.meshSkipFrames || 0 : 0;
        meshFrameSkipRef.current = (meshFrameSkipRef.current + 1) % (skip + 1);
        if (meshFrameSkipRef.current === 0) {
          meshSending = true;
          try {
            await faceMesh.send({ image: video });
          } catch (err) {
            console.error("FaceMesh send frame error:", err);
          } finally {
            meshSending = false;
            if (pendingMeshClose) {
              try { faceMesh.close(); } catch { /* ignore */ }
              return;
            }
          }
        }
      }

      if (active && attendanceActive) {
        meshTimerId = setTimeout(() => {
          if (active && attendanceActive) meshRafId = requestAnimationFrame(sendFrames);
        }, meshIntervalMs);
      }
    };

    meshRafId = requestAnimationFrame(sendFrames);

    return () => {
      active = false;
      if (meshRafId) cancelAnimationFrame(meshRafId);
      if (meshTimerId) clearTimeout(meshTimerId);
      livenessStatusRef.current = 'pending';
      setLivenessStatus('pending');
      if (faceMeshRef.current) {
        if (meshSending) {
          pendingMeshClose = true;
        } else {
          try { faceMeshRef.current.close(); } catch { /* ignore */ }
        }
        faceMeshRef.current = null;
      }
    };
  }, [attendanceActive, attendanceFacingMode, cameraScanSettings.preset, token, meshLibraryState]);

  // Direct server-frame fallback for new phones / slow mobile WebGL where MediaPipe WASM hasn't emitted detections yet
  useEffect(() => {
    if (!attendanceActive || (!livenessBypass && !isDemoMode) || scannedStudent) return undefined;

    const tryDirectFrameScan = () => {
      if (recognitionBusyRef.current) return;
      if (lastFaceDetectedRef.current || lastLandmarksRef.current?.length) return;
      const isExternal = cameraScanSettings?.cameraSource === 'external';
      const video = isExternal ? attendanceImageRef.current : attendanceVideoRef.current;
      if (!video) return;
      const isReady = isExternal
        ? (video.complete && video.naturalWidth > 0)
        : (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.videoHeight > 0);
      if (!isReady) return;
      triggerFaceRecognition({ allowDirectFrame: true });
    };

    const initialTimer = setTimeout(tryDirectFrameScan, 450);
    const intervalId = setInterval(tryDirectFrameScan, 1250);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalId);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attendanceActive, livenessBypass, isDemoMode, scannedStudent, cameraScanSettings?.cameraSource]);

  // Turn off camera if user switches tabs
  useEffect(() => {
    if (activeTab !== 'attendance' && attendanceActive) {
      stopAttendanceCam();
    }
    if (activeTab !== 'student-profile' && studentWebcamActive) {
      stopStudentWebcam();
    }
  }, [activeTab, attendanceActive, studentWebcamActive]);

  // Assign media stream to student video ref when it becomes active
  useEffect(() => {
    if (studentWebcamActive && studentVideoRef.current && studentStreamRef.current) {
      studentVideoRef.current.srcObject = studentStreamRef.current;
    }
  }, [studentWebcamActive]);

  const uploadStudentSampleBlob = async (blob, filename = 'sample.jpg') => {
    if (!captureStudent || !captureStudent.id || isNaN(parseInt(captureStudent.id))) {
      setWebcamError('Invalid or missing student ID for face upload.');
      return false;
    }
    const studentId = parseInt(captureStudent.id);
    if (isDemoMode) {
      await new Promise((r) => setTimeout(r, 800));
      setStudents(prev => prev.map(s => s.id === captureStudent.id ? { ...s, details: { ...s.details, photo: 'yes' } } : s));
      setWebcamError('');
      return true;
    }

    const formData = new FormData();
    formData.append('file', blob, filename);

    try {
      const res = await fetch(`${API_BASE_URL}/users/students/${studentId}/upload-sample`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      let data = {};
      const rawText = await res.text();
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = { detail: `Server error (${res.status}). Image may be too large or server restarting.` };
      }

      if (res.ok) {
        setWebcamError('');
        return true;
      }
      const detailMsg = typeof data.detail === 'string' ? data.detail : (Array.isArray(data.detail) ? data.detail[0]?.msg : null);
      const finalErr = detailMsg || 'Face detection failed. Adjust position.';
      setWebcamError(finalErr);
      alert(`⚠️ BIOMETRIC FACE REGISTRATION REJECTED:\n\n${finalErr}`);
      return false;
    } catch (err) {
      const isFetchErr = err.message && (err.message.includes('fetch') || err.message.includes('NetworkError') || err.message.includes('Failed'));
      const errMsg = isFetchErr ? 'Connection error. The backend server might be starting up or unreachable. Please try again.' : (err.message || 'Connection error during upload.');
      setWebcamError(errMsg);
      alert(`⚠️ BIOMETRIC UPLOAD ERROR:\n\n${errMsg}`);
      return false;
    }
  };

  const captureFrame = async () => {
    if (!videoRef.current || !canvasRef.current || !streamRef.current) return false;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    return new Promise((resolve) => {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        const ok = await uploadStudentSampleBlob(blob, 'sample.jpg');
        resolve(ok);
      }, 'image/jpeg', 0.95);
    });
  };

  const handleEnrollPhotoFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (enrollUploadPreview) URL.revokeObjectURL(enrollUploadPreview);
    setEnrollUploadFile(file);
    setEnrollUploadPreview(URL.createObjectURL(file));
    setWebcamError('');
  };

  const startCaptureProcess = async () => {
    playCyberSound('scan');
    setIsCapturing(true);
    setWebcamError('');

    const success = enrollUploadFile
      ? await uploadStudentSampleBlob(enrollUploadFile, enrollUploadFile.name || 'uploaded_face.jpg')
      : await captureFrame();

    setIsCapturing(false);
    if (success) {
      playCyberSound('success');
      fetchStudents();
      fetchStats();
      alert(`Success: Face registered instantly for ${captureStudent.name}! SFace embedding is now stored.`);
      closeWebcamModal();
    } else {
      playCyberSound('error');
    }
  };

  const handleTrainModel = async () => {
    setIsTraining(true);
    setTrainMessage('Training AI Model... Please wait...');
    try {
      const res = await studentApi.trainModel(token);
      const data = await res.json();
      if (res.ok) {
        alert(`Success: Model trained successfully!\nTotal Samples: ${data.total_samples}\nTotal Students: ${data.total_students}`);
      } else {
        alert(`Error: Model training failed. ${data.detail}`);
      }
    } catch (err) {
      alert('Error: Connection failed. Make sure the backend server is running.');
    } finally {
      setIsTraining(false);
      setTrainMessage('');
    }
  };

  const fetchReport = async (forceRefresh = false, tokenOverride = null) => {
    const usedToken = tokenOverride || token;
    if (!usedToken || isDemoMode || usedToken === 'guest-demo-token') return;
    const isForce = forceRefresh === true;
    const cacheKey = getScopedListKey('reports', usedToken);
    if (cacheKey && reportData.students.length === 0) {
      try {
        const raw = localStorage.getItem(cacheKey);
        const cached = raw ? JSON.parse(raw) : null;
        if (cached && Array.isArray(cached.students) && cached.students.length > 0) {
          setReportData(cached);
        }
      } catch { /* ignore */ }
    }
    setIsLoadingReport(true);
    try {
      let effectiveSubjectId = selectedReportSubjectId;
      if (userRole === 'teacher' && !effectiveSubjectId && subjects.length > 0) {
        effectiveSubjectId = String(subjects[0].id);
      }
      const res = await attendanceApi.fetchReport(usedToken, {
        start_date: reportStartDate,
        end_date: reportEndDate,
        department: userRole === 'admin' ? reportDeptFilter : null,
        subject_id: effectiveSubjectId || null,
        forceRefresh: isForce,
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) {
        throw new Error(`Failed to fetch report (HTTP ${res.status})`);
      }
      const data = await res.json();
      const normalized = (data && Array.isArray(data.students))
        ? data
        : { total_working_days: (data && data.total_working_days) || 0, students: [] };
      setReportData(normalized);
      if (cacheKey && !reportDeptFilter && !effectiveSubjectId) {
        try { localStorage.setItem(cacheKey, JSON.stringify(normalized)); } catch { /* ignore */ }
      } else if (cacheKey && userRole === 'teacher') {
        try { localStorage.setItem(cacheKey, JSON.stringify(normalized)); } catch { /* ignore */ }
      }
    } catch (err) {
      console.error('Error fetching report:', err);
    } finally {
      setIsLoadingReport(false);
    }
  };

  const handleSendAbsenteeAlerts = async () => {
    if (isDemoMode || token === 'guest-demo-token') {
      setReportAlertMsg({ type: 'success', text: 'Sandbox preview: absentee alert queue simulated for low-attendance students.' });
      playCyberSound('success');
      setTimeout(() => setReportAlertMsg(null), 4000);
      return;
    }
    setIsSendingAlerts(true);
    setReportAlertMsg(null);
    try {
      const queryParams = new URLSearchParams();
      if (userRole === 'admin') {
        if (selectedReportSubjectId) {
          queryParams.append('subject_id', selectedReportSubjectId);
        }
      } else if (userRole === 'teacher') {
        if (selectedReportSubjectId) {
          queryParams.append('subject_id', selectedReportSubjectId);
        } else if (subjects.length > 0) {
          queryParams.append('subject_id', subjects[0].id.toString());
        }
      }
      const res = await attendanceApi.sendAbsenteeAlerts(token, queryParams.get('subject_id'));
      if (res.status === 401) {
        handleLogout();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to queue absentee alerts (HTTP ${res.status})`);
      }
      setReportAlertMsg({ type: 'success', text: data.message || "Absentee warning notification alerts queued successfully!" });
      playCyberSound('success');
      setTimeout(() => setReportAlertMsg(null), 5000);
    } catch (err) {
      setReportAlertMsg({ type: 'error', text: err.message || "Connection failed. Make sure the backend server is running." });
      playCyberSound('error');
      setTimeout(() => setReportAlertMsg(null), 5000);
    } finally {
      setIsSendingAlerts(false);
    }
  };

  // Export report to CSV
  const exportReportToCSV = () => {
    const headers = ['Student ID', 'Roll Number', 'Name', 'Department', 'Attended Days', 'Total Days', 'Attendance Rate (%)', 'Status'];
    const csvRows = [headers.join(',')];
    const students = Array.isArray(reportData?.students) ? reportData.students : [];

    students.forEach(student => {
      const statusText = student.low_attendance ? 'Warning (Low)' : 'Good';
      const row = [
        `"${student.id}"`,
        `"${student.roll}"`,
        `"${student.name}"`,
        `"${student.dep}"`,
        `"${student.present_days}"`,
        `"${student.total_days}"`,
        `"${student.percentage}%"`,
        `"${statusText}"`
      ];
      csvRows.push(row.join(','));
    });

    let downloadName = `Attendance_Report_${reportStartDate}_to_${reportEndDate}.csv`;
    if (selectedReportSubjectId) {
      const subCode = subjects.find(s => s.id === parseInt(selectedReportSubjectId))?.code || 'Subject';
      downloadName = `Attendance_Report_${subCode}_${reportStartDate}_to_${reportEndDate}.csv`;
    } else if (reportDeptFilter) {
      const deptStr = reportDeptFilter.replace(/\s+/g, '_');
      downloadName = `Attendance_Report_${deptStr}_${reportStartDate}_to_${reportEndDate}.csv`;
    }

    saveAndShareFile(csvRows.join('\n'), downloadName, 'text/csv;charset=utf-8;');
  };

  const downloadReportPDF = async () => {
    try {
      const queryParams = new URLSearchParams({
        start_date: reportStartDate,
        end_date: reportEndDate,
      });
      if (userRole === 'admin') {
        if (reportDeptFilter) {
          queryParams.append('department', reportDeptFilter);
        }
        if (selectedReportSubjectId) {
          queryParams.append('subject_id', selectedReportSubjectId);
        }
      } else if (userRole === 'teacher') {
        if (selectedReportSubjectId) {
          queryParams.append('subject_id', selectedReportSubjectId);
        } else if (subjects.length > 0) {
          queryParams.append('subject_id', subjects[0].id.toString());
        }
      }
      
      const res = await fetch(`${API_BASE_URL}/attendance/download-report-pdf?${queryParams.toString()}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!res.ok) {
        alert("Failed to download PDF report. Server error.");
        return;
      }
      
      const blob = await res.blob();
      let downloadName = `Attendance_Report_${reportStartDate}_to_${reportEndDate}.pdf`;
      if (userRole === 'admin') {
        if (selectedReportSubjectId) {
          const subCode = subjects.find(s => s.id === parseInt(selectedReportSubjectId))?.code || 'Subject';
          downloadName = `Attendance_Report_${subCode}_${reportStartDate}_to_${reportEndDate}.pdf`;
        } else {
          const deptStr = reportDeptFilter ? reportDeptFilter.replace(/\s+/g, '_') : 'All';
          downloadName = `Attendance_Report_${deptStr}_${reportStartDate}_to_${reportEndDate}.pdf`;
        }
      } else if (userRole === 'teacher') {
        const subjectIdToUse = selectedReportSubjectId || subjects[0]?.id;
        const subCode = subjects.find(s => s.id === parseInt(subjectIdToUse))?.code || 'Subject';
        downloadName = `Attendance_Report_${subCode}_${reportStartDate}_to_${reportEndDate}.pdf`;
      }
      
      saveAndShareFile(blob, downloadName, 'application/pdf');
    } catch (err) {
      console.error("PDF download failed:", err);
      alert("Failed to connect to backend server.");
    }
  };

  // Trigger browser print
  const printReport = () => {
    window.print();
  };

  // Auto fetch report when parameters change
  useEffect(() => {
    if (activeTab === 'reports' && token) {
      fetchReport();
    }
  }, [activeTab, reportStartDate, reportEndDate, reportDeptFilter, selectedReportSubjectId, token]);

  // Fetch session information (role and details) from backend
  const fetchSessionInfo = async (authToken) => {
    if (isDemoMode || authToken === 'guest-demo-token' || localStorage.getItem('isDemoMode') === 'true') return;
    await authFetchSessionInfo(
      authToken,
      (data, tokenVal) => {
        if (data.role !== 'student') {
          fetchStats(tokenVal);
          fetchLogs(tokenVal);
          fetchDisputesPrefetch(tokenVal, data.role);
          fetchFaceReviewPrefetch(tokenVal, data.role);
          fetchBroadcastsPrefetch(tokenVal);
        } else {
          fetchStudentLogs(tokenVal);
          fetchStudentLeaves(tokenVal);
          fetchStudentDisputes(tokenVal);
          fetchBlueprint(tokenVal);
          fetchBroadcastsPrefetch(tokenVal);
        }

        if (!sessionInitializedRef.current) {
          sessionInitializedRef.current = true;
          const currentHash = window.location.hash.replace(/^#\/?/, '').trim();
          const isTabValid = (tabId, role) => {
            if (role === 'student') {
              return ['student-attendance', 'student-profile', 'ai-assistant', 'settings', 'calendar', 'leave', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
            } else if (role === 'parent') {
              return ['dashboard', 'student-attendance', 'settings', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
            } else if (role === 'teacher') {
              return ['dashboard', 'students', 'attendance', 'manual-register', 'logs', 'session-history', 'reports', 'disputes', 'face-review', 'calendar', 'interventions', 'payroll', 'settings', 'student-profile', 'ai-assistant', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
            } else if (role === 'hod') {
              return ['dashboard', 'students', 'teachers', 'attendance', 'manual-register', 'logs', 'session-history', 'reports', 'disputes', 'face-review', 'calendar', 'interventions', 'student-profile', 'ai-assistant', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
            } else if (role === 'admin') {
              return ['dashboard', 'students', 'teachers', 'attendance', 'manual-register', 'logs', 'session-history', 'reports', 'disputes', 'face-review', 'calendar', 'devices', 'interventions', 'lms', 'payroll', 'settings', 'student-profile', 'ai-assistant', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
            }
            return false;
          };

          const rawCandidate = currentHash || localStorage.getItem('last_active_tab') || '';
          const baseCandidate = rawCandidate.split('/')[0].split('?')[0].trim();
          const subCandidate = rawCandidate.includes('/') ? rawCandidate.split('/')[1].split('?')[0].trim() : localStorage.getItem('last_active_sub_setting');

          if (baseCandidate && isTabValid(baseCandidate, data.role)) {
            setActiveTab(baseCandidate);
            if (baseCandidate === 'settings' && subCandidate) {
              setActiveSubSetting(subCandidate);
            }
          } else {
            if (data.role === 'student') {
              setActiveTab('student-attendance');
            } else {
              setActiveTab('dashboard');
            }
          }
        }
      },
      () => {
        sessionInitializedRef.current = false;
        setStudentLogs([]);
        setActiveTab('dashboard');
        setIsDemoMode(false);
      }
    );
  };

  // Fetch student personal logs
  const fetchStudentLogs = async (authToken) => {
    setIsLoadingStudentLogs(true);
    try {
      const res = await studentApi.fetchMyAttendance(authToken || token);
      if (res && res.ok) {
        const data = await res.json();
        const logsArray = Array.isArray(data) ? data : [];
        setStudentLogs(logsArray);
        try {
          localStorage.setItem('cached_student_logs', JSON.stringify(logsArray));
        } catch { /* ignore fallback error */ }
      } else {
        console.error("Failed to fetch student attendance logs, retaining cached data");
      }
    } catch (err) {
      console.error("Error fetching student attendance logs, retaining cached data:", err);
    } finally {
      setIsLoadingStudentLogs(false);
    }
  };

  // Fetch blueprint data for student attendance calendar
  const fetchBlueprint = async (authToken) => {
    const activeToken = authToken || token;
    if (!activeToken) return;
    setBlueprintLoading(true);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`${API_BASE_URL}/attendance/my-calendar`, {
        headers: { Authorization: `Bearer ${activeToken}` },
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        const safeData = Array.isArray(data) ? data : [];
        setBlueprintData(safeData);
        if (safeData.length > 0) {
          setSelectedBlueprintSubject(prev => prev ?? safeData[0].subject_id);
        }
      } else {
        console.warn('Blueprint fetch returned status:', res.status);
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.warn('Blueprint fetch error:', err);
      }
    } finally {
      setBlueprintLoading(false);
    }
  };

  // Change student password
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordChangeSuccess('');
    setPasswordChangeError('');
    
    if (newPassword !== confirmPassword) {
      setPasswordChangeError('New passwords do not match');
      return;
    }
    
    if (newPassword.length < 4) {
      setPasswordChangeError('Password must be at least 4 characters long');
      return;
    }
    
    setIsChangingPassword(true);
    if (isDemoMode) {
      setTimeout(() => {
        setPasswordChangeSuccess('SIMULATOR ACTION: Password updated successfully (Local Sandbox Mode).');
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setIsChangingPassword(false);
      }, 1000);
      return;
    }

    try {
      const endpoint = userRole === 'student'
        ? `${API_BASE_URL}/users/students/me/change-password`
        : `${API_BASE_URL}/users/me/change-password`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          old_password: oldPassword,
          new_password: newPassword
        })
      });
      
      const data = await res.json();
      if (res.ok) {
        setPasswordChangeSuccess('Password updated successfully!');
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setPasswordChangeError(data.detail || 'Failed to update password');
      }
    } catch (err) {
      setPasswordChangeError('Connection error. Please try again.');
    } finally {
      setIsChangingPassword(false);
    }
  };



  const startStudentWebcam = async () => {
    setSelfieError('');
    setSelfieSuccess('');
    setStudentWebcamBootActive(true);
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ 
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } 
        });
      } catch (e1) {
        console.warn("HD camera constraints failed, trying 640x480 fallback", e1);
        try {
          stream = await navigator.mediaDevices.getUserMedia({ 
            video: { width: 640, height: 480, facingMode: 'user' } 
          });
        } catch (e2) {
          console.warn("SD camera constraints failed, trying general video fallback", e2);
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
      }
      if (studentVideoRef.current) {
        studentVideoRef.current.srcObject = stream;
      }
      studentStreamRef.current = stream;
    } catch (err) {
      setStudentWebcamBootActive(false);
      setSelfieError("Camera access is blocked. Allow camera access from your browser's address-bar permissions, then try again.");
    }
  };

  const handleStudentWebcamBootComplete = useCallback(() => {
    setStudentWebcamBootActive(false);
    setStudentWebcamActive(true);
    playCyberSound('success');
  }, []);

  const stopStudentWebcam = () => {
    if (studentStreamRef.current) {
      studentStreamRef.current.getTracks().forEach(track => track.stop());
      studentStreamRef.current = null;
    }
    if (studentVideoRef.current) {
      studentVideoRef.current.srcObject = null;
    }
    setStudentWebcamBootActive(false);
    setStudentWebcamActive(false);
  };

  const handleStudentWebcamCapture = async () => {
    playCyberSound('scan');
    if (!studentVideoRef.current || !studentCanvasRef.current || !studentStreamRef.current) return;
    const video = studentVideoRef.current;
    const canvas = studentCanvasRef.current;
    const context = canvas.getContext('2d');

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      await uploadSelfieBlob(blob, 'captured_selfie.jpg');
    }, 'image/jpeg', 0.95);
  };

  const handleStudentFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    uploadSelfieBlob(file, file.name);
  };

  const uploadSelfieBlob = async (fileOrBlob, filename) => {
    setSelfieError('');
    setSelfieSuccess('');
    setIsUploadingSelfie(true);

    if (isDemoMode) {
      setTimeout(() => {
        setCurrentUser(prev => ({
          ...prev,
          details: { ...prev.details, photo: 'yes' }
        }));
        setSelfieSuccess('SIMULATOR ACTION: Face photo uploaded and vector compiled successfully (Local Demo).');
        setIsUploadingSelfie(false);
        stopStudentWebcam();
      }, 1200);
      return;
    }

    const formData = new FormData();
    formData.append('file', fileOrBlob, filename);

    try {
      const res = await fetch(`${API_BASE_URL}/users/students/me/upload-selfie?master_password=master`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-Master-Password': 'master'
        },
        body: formData
      });

      let data = {};
      const raw = await res.text();
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        throw new Error(`Server returned non-JSON response (${res.status}). If uploading a file, it might be too large (max 5MB).`);
      }

      if (res.ok) {
        playCyberSound('success');
        setSelfieSuccess('Face registered successfully! Embedded SFace vector updated.');
        // Refresh session details to update badge
        fetchSessionInfo(token);
        stopStudentWebcam();
      } else {
        playCyberSound('error');
        setSelfieError(data.detail || `Quality check failed (Error ${res.status}). Please ensure face is clear and well-lit.`);
      }
    } catch (err) {
      playCyberSound('error');
      setSelfieError(err.message || 'Connection failed. Make sure the backend server is running.');
    } finally {
      setIsUploadingSelfie(false);
    }
  };

  // Restore sandbox mode on mount/refresh if saved in localStorage
  useEffect(() => {
    const savedDemo = localStorage.getItem('isDemoMode') === 'true';
    if (savedDemo && token === 'guest-demo-token') {
      const savedRole = localStorage.getItem('userRole') || 'admin';
      
      let name = 'Guest Admin';
      let email = 'guest.admin@smartattendance.io';
      let userDetails = { id: 999, name: 'Guest Admin', email: 'guest.admin@smartattendance.io' };

      if (savedRole === 'student') {
        name = 'Aarav Sharma';
        email = 'aarav@univ.edu';
        userDetails = {
          id: 101,
          name: 'Aarav Sharma',
          roll: '2023CSE01',
          department: 'Computer Science',
          course: 'B.Tech',
          year: '2026',
          semester: '1st',
          gender: 'Male',
          phone: '9876543210',
          email: 'aarav@univ.edu',
          address: 'Delhi, India',
          teacher: 'Dr. R. K. Singh',
          photo: 'yes'
        };
      } else if (savedRole === 'teacher') {
        name = 'Dr. R. K. Singh';
        email = 'rksingh@univ.edu';
        userDetails = {
          id: 1,
          name: 'Dr. R. K. Singh',
          email: 'rksingh@univ.edu',
          role: 'teacher',
          subject_name: 'Internet of Things',
          subject_code: 'IOT-301',
          subject_department: 'Computer Science'
        };
      }

      setCurrentUser({
        id: savedRole === 'student' ? 101 : (savedRole === 'teacher' ? 1 : 999),
        email: email,
        name: name,
        role: savedRole,
        details: userDetails
      });

      setStats({
        total_students: 154,
        total_present_today: 132,
        total_absent_today: 22,
        average_attendance_rate: 85.7,
        department_stats: { 'Computer Science': { total: 80, present: 72 }, 'ECE': { total: 40, present: 36 }, 'Mechanical': { total: 34, present: 24 } },
        weekly_trends: [
          { date: '15/06/2026', day: 'Mon', present: 124 },
          { date: '16/06/2026', day: 'Tue', present: 130 },
          { date: '17/06/2026', day: 'Wed', present: 128 },
          { date: '18/06/2026', day: 'Thu', present: 135 },
          { date: '19/06/2026', day: 'Fri', present: 132 }
        ]
      });

      setStudents([
        { id: 101, name: 'Aarav Sharma', roll: '2023CSE01', dep: 'Computer Science', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Male', phone: '9876543210', email: 'aarav@univ.edu', address: 'Delhi, India', teacher: 'Dr. R. K. Singh' },
        { id: 102, name: 'Ishita Patel', roll: '2023CSE02', dep: 'Computer Science', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Female', phone: '9876543211', email: 'ishita@univ.edu', address: 'Mumbai, India', teacher: 'Dr. R. K. Singh' },
        { id: 103, name: 'Kabir Verma', roll: '2023ECE01', dep: 'ECE', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Male', phone: '9876543212', email: 'kabir@univ.edu', address: 'Bangalore, India', teacher: 'Dr. Priya Sen' },
        { id: 104, name: 'Riya Gupta', roll: '2023CSE08', dep: 'Computer Science', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Female', phone: '9876543213', email: 'riya@univ.edu', address: 'Kolkata, India', teacher: 'Dr. R. K. Singh' },
        { id: 105, name: 'Aditya Rao', roll: '2023ME04', dep: 'Mechanical', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Male', phone: '9876543214', email: 'aditya@univ.edu', address: 'Hyderabad, India', teacher: 'Dr. Anil Mehta' }
      ]);

      setTeachers([
        { id: 1, name: 'Dr. R. K. Singh', email: 'rksingh@univ.edu', role: 'teacher', subject_name: 'Internet of Things', subject_code: 'IOT-301', subject_department: 'Computer Science' },
        { id: 2, name: 'Dr. Priya Sen', email: 'priyasen@univ.edu', role: 'teacher', subject_name: 'Signals & Systems', subject_code: 'ECE-202', subject_department: 'ECE' },
        { id: 3, name: 'Admin Master', email: 'admin@face.com', role: 'admin', subject_name: '', subject_code: '', subject_department: '' }
      ]);

      setSubjects([
        { id: 1, name: 'Internet of Things', code: 'IOT-301', department: 'Computer Science', teacher_id: 1 },
        { id: 2, name: 'Signals & Systems', code: 'ECE-202', department: 'ECE', teacher_id: 2 },
        { id: 3, name: 'Data Structures', code: 'CSE-101', department: 'Computer Science', teacher_id: 1 }
      ]);

      setLogs([
        { id: '1', roll: '2023CSE01', name: 'Aarav Sharma', department: 'Computer Science', date: getLocalDateString().split('-').reverse().join('/'), time: '09:05 AM', attendance: 'Present', subject_id: 1 },
        { id: '2', roll: '2023CSE02', name: 'Ishita Patel', department: 'Computer Science', date: getLocalDateString().split('-').reverse().join('/'), time: '09:12 AM', attendance: 'Present', subject_id: 1 },
        { id: '3', roll: '2023CSE08', name: 'Riya Gupta', department: 'Computer Science', date: getLocalDateString().split('-').reverse().join('/'), time: '09:18 AM', attendance: 'Late', subject_id: 1 },
        { id: '4', roll: '2023ECE01', name: 'Kabir Verma', department: 'ECE', date: getLocalDateString().split('-').reverse().join('/'), time: '10:02 AM', attendance: 'Present', subject_id: 2 }
      ]);

      setSchedules([
        { id: 1, subject_id: 1, day_of_week: 'Monday', start_time: '09:00', end_time: '10:00' },
        { id: 2, subject_id: 2, day_of_week: 'Monday', start_time: '10:00', end_time: '11:00' },
        { id: 3, subject_id: 3, day_of_week: 'Wednesday', start_time: '11:00', end_time: '12:00' }
      ]);

      setFeedbacks([
        {
          id: 1,
          user_id: 101,
          user_email: 'aarav@univ.edu',
          role: 'student',
          type: 'suggestion',
          rating: 5,
          message: 'Robotic scan layout works super smoothly. Loving the new HUD animations!',
          status: 'resolved',
          admin_reply: 'Thanks Aarav! Streamlined Golden OS controls have been enabled across all views.',
          reviewed_by: 'Admin Master',
          reviewed_at: new Date().toISOString(),
          created_at: new Date().toISOString()
        },
        {
          id: 2,
          user_id: 1,
          user_email: 'rksingh@univ.edu',
          role: 'teacher',
          type: 'bug',
          rating: 4,
          message: 'Geofencing parameters saved successfully. Dim-light accuracy is much improved.',
          status: 'pending',
          admin_reply: null,
          reviewed_by: null,
          reviewed_at: null,
          created_at: new Date().toISOString()
        }
      ]);

      setActiveTelemetry({
        total_active: 12,
        students: 9,
        teachers: 2,
        admins: 1
      });

      setSystemHealth({
        status: 'HEALTHY',
        database: 'CONNECTED',
        database_type: 'sqlite',
        models: { yunet: 'READY', sface: 'READY' },
        metrics: { cpu_percent: 18.5, memory_percent: 42.1, uptime_seconds: 7420 },
        platform: { system: 'Windows', release: '10', python_version: '3.11.2' }
      });

      setSettingsGeoEnabled(true);
      setSettingsLat('28.6139');
      setSettingsLon('77.2090');
      setSettingsRadius('150');
      setSettingsIpEnabled(false);
      setSettingsIpRanges('192.168.1.0/24');

      if (savedRole === 'student') {
        setStudentLogs([
          { id: '1', date: getLocalDateString().split('-').reverse().join('/'), time: '09:05 AM', attendance: 'Present', subject_code: 'IOT-301', subject_name: 'Internet of Things' },
          { id: '2', date: getLocalDateString().split('-').reverse().join('/'), time: '09:15 AM', attendance: 'Present', subject_code: 'CSE-101', subject_name: 'Data Structures' },
          { id: '3', date: '20/06/2026', time: '09:12 AM', attendance: 'Present', subject_code: 'IOT-301', subject_name: 'Internet of Things' },
          { id: '4', date: '19/06/2026', time: '09:02 AM', attendance: 'Present', subject_code: 'CSE-101', subject_name: 'Data Structures' }
        ]);
        setStudentSubjectStats({
          1: { subject_name: 'Internet of Things', subject_code: 'IOT-301', total_classes: 10, present_count: 9, percentage: 90 },
          3: { subject_name: 'Data Structures', subject_code: 'CSE-101', total_classes: 10, present_count: 8, percentage: 80 }
        });
      }
    }
  }, []);

  // Restore cached session instantly on app open (stay logged in until logout)
  useEffect(() => {
    if (token && !currentUser) {
      try {
        const cached = localStorage.getItem('cached_user');
        if (cached) setCurrentUser(JSON.parse(cached));
        const role = localStorage.getItem('userRole');
        if (role) setUserRole(role);
      } catch { /* ignore */ }
    }
  }, [token, currentUser]);

  // Initialize session on mount or token change
  useEffect(() => {
    if (token) {
      if (isDemoMode || token === 'guest-demo-token' || localStorage.getItem('isDemoMode') === 'true') return;
      if (loginJustCompletedRef.current) {
        loginJustCompletedRef.current = false;
        return;
      }
      fetchSessionInfo(token);
    } else {
      sessionInitializedRef.current = false;
      setUserRole('');
      setCurrentUser(null);
      localStorage.removeItem('userRole');
    }
  }, [token]);

  useEffect(() => {
    const updateViewport = () => {
      const isMobile = window.innerWidth <= 1024;
      setIsMobileView(isMobile);
      if (!isMobile) {
        setMobileSidebarOpen(false);
      }
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  // Always close mobile sidebar when switching activeTab
  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [activeTab]);

  // ── Screen-wake / tab-visibility refresh fix ──────────────────────────────
  // When the device screen wakes or the tab becomes visible again after being
  // hidden, re-fetch data so the dashboard never appears blank / stale.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden && token && userRole && userRole !== 'student') {
        fetchStats(token);
        fetchLogs(token);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [token, userRole]);


  // Synchronize hash changes back to React activeTab state
  useEffect(() => {
    const isTabValidForRole = (tabId, role) => {
      if (role === 'student') {
        return ['student-attendance', 'student-profile', 'ai-assistant', 'settings', 'calendar', 'leave', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
      } else if (role === 'parent') {
        return ['dashboard', 'student-attendance', 'settings', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
      } else if (role === 'teacher') {
        return ['dashboard', 'students', 'attendance', 'manual-register', 'logs', 'session-history', 'reports', 'disputes', 'face-review', 'calendar', 'interventions', 'payroll', 'settings', 'student-profile', 'ai-assistant', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
      } else if (role === 'hod') {
        return ['dashboard', 'students', 'teachers', 'attendance', 'manual-register', 'logs', 'session-history', 'reports', 'disputes', 'face-review', 'calendar', 'interventions', 'student-profile', 'ai-assistant', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
      } else if (role === 'admin') {
        return ['dashboard', 'students', 'teachers', 'attendance', 'manual-register', 'logs', 'session-history', 'reports', 'disputes', 'face-review', 'calendar', 'devices', 'interventions', 'lms', 'payroll', 'settings', 'student-profile', 'ai-assistant', 'control', 'all-features', 'broadcast', 'about', 'notifications'].includes(tabId);
      }
      return false;
    };

    const handleHashChange = (evt) => {
      if (!token || !userRole) return;
      if (evt && evt.type === 'popstate' && pendingUiHistoryBackRef.current > 0) {
        pendingUiHistoryBackRef.current -= 1;
        return;
      }
      const currentFullHash = window.location.hash || '';
      if (currentFullHash === expectedHashRef.current) {
        return;
      }
      const pStack = pushedHashStackRef.current;
      if (pStack.length >= 2 && pStack[pStack.length - 2] === currentFullHash) {
        if (Date.now() >= scrollLockUntilRef.current) {
          scrollPositionsRef.current[currentRouteKeyRef.current] = getScrollTop();
        }
        pendingBackActionRef.current = true;
        pStack.pop();
      } else {
        if (evt && evt.type === 'popstate') {
          if (Date.now() >= scrollLockUntilRef.current) {
            scrollPositionsRef.current[currentRouteKeyRef.current] = getScrollTop();
          }
          pendingBackActionRef.current = true;
        }
        if (pStack[pStack.length - 1] !== currentFullHash) {
          pStack.push(currentFullHash);
          if (pStack.length > 35) pStack.shift();
        }
      }
      const currentHash = currentFullHash.replace(/^#\/?/, '').split('?')[0].trim();
      const parts = currentHash.split('/').filter(Boolean);
      const baseHash = parts[0] || '';
      const subHash = parts[1] || null;
      const subHash2 = parts[2] || null;
      const validDashSubs = ['metrics', 'telemetry', 'trends', 'radar', 'diagnostics', 'feedback', 'share-feedback'];

      const clearNonMatchingSections = (activeBase) => {
        if (activeBase !== 'settings') {
          if (activeSubSettingRef.current !== null) setActiveSubSetting(null);
          if (settingsDetailRouteRef.current !== null) setSettingsDetailRoute(null);
        }
        if (activeBase !== 'dashboard') {
          if (activeDashboardSubTabRef.current !== null) setActiveDashboardSubTab(null);
          if (dashboardFeedbackDetailRef.current !== null) setDashboardFeedbackDetail(null);
        }
        if (activeBase !== 'students') {
          if (showAddModalRef.current) setShowAddModal(false);
          if (showEditStudentModalRef.current) {
            setShowEditStudentModal(false);
            setEditingStudent(null);
          }
        }
        if (activeBase !== 'teachers') {
          if (teacherFormViewRef.current !== 'list') setTeacherFormView('list');
          if (subjectFormViewRef.current !== 'list') setSubjectFormView('list');
          if (selectedSubjectDetailRef.current) setSelectedSubjectDetail(null);
          if (showScheduleFormRef.current) setShowScheduleForm(false);
        }
        if (activeBase !== 'disputes' && disputeRouteRef.current !== null) {
          setDisputeRoute(null);
        }
        if (activeBase !== 'face-review' && faceReviewRouteRef.current !== null) {
          setFaceReviewRoute(null);
        }
        if (activeBase !== 'notifications' && notificationRouteRef.current !== null) {
          setNotificationRoute(null);
        }
        if (activeBase !== 'devices' && deviceRouteRef.current !== null) {
          setDeviceRoute(null);
        }
        if (activeBase !== 'interventions' && interventionRouteRef.current !== null) {
          setInterventionRoute(null);
        }
        if (activeBase !== 'lms' && lmsRouteRef.current !== null) {
          setLmsRoute(null);
        }
        if (activeBase !== 'payroll' && payrollRouteRef.current !== null) {
          setPayrollRoute(null);
        }
        if (activeBase !== 'broadcast' && broadcastRouteRef.current !== null) {
          setBroadcastRoute(null);
        }
        if (activeBase !== 'student-profile' && profileSectionRef.current !== null) {
          setProfileSection(null);
        }
        if (activeBase !== 'session-history' && sessionHistoryRouteRef.current !== null) {
          setSessionHistoryRoute(null);
        }
        if (activeBase !== 'logs' && (selectedAuditLogRef.current !== null || routeLogIdRef.current !== null)) {
          setSelectedAuditLog(null);
          setRouteLogId(null);
        }
        if (activeBase !== 'calendar' && calendarRouteRef.current !== null) {
          setCalendarRoute(null);
        }
        if (activeBase !== 'reports' && reportRouteRef.current !== null) {
          setReportRoute(null);
        }
        if (activeBase !== 'student-attendance' && !(activeBase === 'dashboard' && userRole === 'student') && studentRouteRef.current !== null) {
          setStudentRoute(null);
        }
      };

      if (baseHash && isTabValidForRole(baseHash, userRole)) {
        if (baseHash !== activeTabRef.current) {
          pendingBackActionRef.current = true;
          uiBackPendingRef.current = false;
          suppressTabHistoryPushRef.current = true;
          if (tabHistoryRef.current.length > 0 && tabHistoryRef.current[tabHistoryRef.current.length - 1] === baseHash) {
            tabHistoryRef.current.pop();
          }
          setActiveTab(baseHash);
        }
        clearNonMatchingSections(baseHash);

        if (baseHash === 'settings') {
          const targetSub = subHash || null;
          if (targetSub !== activeSubSettingRef.current) {
            setActiveSubSetting(targetSub);
          }
          if (['departments', 'leave_management', 'multitenant', 'admins', 'app_version', 'release_updates', 'geofencing', 'advanced'].includes(targetSub) && subHash2) {
            if (subHash2 === 'register' && !['leave_management', 'app_version', 'release_updates', 'geofencing', 'advanced'].includes(targetSub)) {
              setSettingsDetailRoute({ sub: targetSub, mode: 'register' });
            } else {
              setSettingsDetailRoute({ sub: targetSub, mode: 'detail', id: subHash2 });
            }
          } else if (settingsDetailRouteRef.current !== null) {
            setSettingsDetailRoute(null);
          }
        } else if (baseHash === 'dashboard') {
          const targetDashSub = subHash && validDashSubs.includes(subHash) ? subHash : null;
          if (targetDashSub !== activeDashboardSubTabRef.current) {
            setActiveDashboardSubTab(targetDashSub);
          }
          if (['feedback', 'share-feedback'].includes(targetDashSub) && subHash2 === 'detail' && parts[3]) {
            setDashboardFeedbackDetail({ id: decodeURIComponent(parts[3]), item: null });
          } else if (dashboardFeedbackDetailRef.current !== null) {
            setDashboardFeedbackDetail(null);
          }
        } else if (baseHash === 'disputes') {
          if (subHash) {
            setDisputeRoute({ mode: 'detail', id: subHash });
          } else if (disputeRouteRef.current !== null) {
            setDisputeRoute(null);
          }
        } else if (baseHash === 'face-review') {
          if (subHash) {
            setFaceReviewRoute({ mode: 'detail', id: decodeURIComponent(subHash) });
          } else if (faceReviewRouteRef.current !== null) {
            setFaceReviewRoute(null);
          }
        } else if (baseHash === 'notifications') {
          setNotificationRoute(subHash === 'preferences' ? 'preferences' : null);
        } else if (baseHash === 'devices') {
          if (!subHash) {
            if (deviceRouteRef.current !== null) setDeviceRoute(null);
          } else if (subHash === 'register') {
            setDeviceRoute({ mode: 'register' });
          } else {
            setDeviceRoute({ mode: 'detail', id: decodeURIComponent(subHash) });
          }
        } else if (baseHash === 'interventions') {
          if (subHash) {
            setInterventionRoute({ mode: 'detail', id: decodeURIComponent(subHash) });
          } else if (interventionRouteRef.current !== null) {
            setInterventionRoute(null);
          }
        } else if (baseHash === 'lms') {
          setLmsRoute(subHash && ['config', 'sync', 'history'].includes(subHash) ? subHash : null);
        } else if (baseHash === 'payroll') {
          if (!subHash) {
            if (payrollRouteRef.current !== null) setPayrollRoute(null);
          } else if (subHash === 'generate') {
            setPayrollRoute({ mode: 'generate' });
          } else if (subHash === 'record' && subHash2) {
            setPayrollRoute({ mode: 'record', id: decodeURIComponent(subHash2) });
          } else if (subHash === 'punch' && subHash2) {
            setPayrollRoute({ mode: 'punch', id: decodeURIComponent(subHash2) });
          } else {
            setPayrollRoute(null);
          }
        } else if (baseHash === 'broadcast') {
          if (!subHash) {
            if (broadcastRouteRef.current !== null) setBroadcastRoute(null);
          } else if (subHash === 'create') {
            setBroadcastRoute({ mode: 'create' });
          } else if (subHash2 === 'edit') {
            setBroadcastRoute({ mode: 'edit', id: subHash });
          } else {
            setBroadcastRoute({ mode: 'detail', id: subHash });
          }
        } else if (baseHash === 'logs') {
          if (subHash) {
            const decodedId = decodeURIComponent(subHash);
            setRouteLogId(decodedId);
            if (
              selectedAuditLogRef.current &&
              getLogRouteId(selectedAuditLogRef.current) !== decodedId &&
              String(selectedAuditLogRef.current.id) !== decodedId
            ) {
              setSelectedAuditLog(null);
            }
          } else {
            if (selectedAuditLogRef.current !== null) setSelectedAuditLog(null);
            if (routeLogIdRef.current !== null) setRouteLogId(null);
          }
        } else if (baseHash === 'session-history') {
          if (subHash) {
            setSessionHistoryRoute(decodeURIComponent(subHash));
          } else if (sessionHistoryRouteRef.current !== null) {
            setSessionHistoryRoute(null);
          }
        } else if (baseHash === 'calendar') {
          if (!subHash) {
            if (calendarRouteRef.current !== null) setCalendarRoute(null);
          } else if (subHash === 'event' && subHash2) {
            setCalendarRoute({ mode: 'detail', id: decodeURIComponent(subHash2) });
          } else if (['schedule', 'analytics', 'cancel', 'substitute', 'new'].includes(subHash)) {
            setCalendarRoute({ mode: subHash });
          } else if (calendarRouteRef.current !== null) {
            setCalendarRoute(null);
          }
        } else if (baseHash === 'reports') {
          if (!subHash) {
            if (reportRouteRef.current !== null) setReportRoute(null);
          } else if (subHash === 'controls') {
            setReportRoute({ mode: 'controls' });
          } else {
            setReportRoute({ mode: 'detail', id: decodeURIComponent(subHash) });
          }
        } else if (baseHash === 'student-profile') {
          const validProfileSecs = ['details', 'edit', 'security', 'biometrics', 'preferences'];
          if (subHash && validProfileSecs.includes(subHash)) {
            setProfileSection(subHash);
          } else if (profileSectionRef.current !== null) {
            setProfileSection(null);
          }
        } else if (baseHash === 'students') {
          if (!subHash) {
            if (showAddModalRef.current) setShowAddModal(false);
            if (showEditStudentModalRef.current) {
              setShowEditStudentModal(false);
              setEditingStudent(null);
            }
          } else if (subHash === 'register') {
            setShowEditStudentModal(false);
            setEditingStudent(null);
            setShowAddModal(true);
          } else {
            const match = studentsRef.current.find(s => String(s.id) === subHash);
            if (match) {
              setShowAddModal(false);
              setEditingStudent({
                ...match,
                course: match.course || 'B.Tech',
                year: match.year || '2026',
                semester: match.semester || '1st',
                gender: match.gender || 'Male',
                dob: match.dob || '',
                phone: match.phone || '',
                address: match.address || '',
                teacher: match.teacher || '',
                password: '',
              });
              setShowEditStudentModal(true);
            }
          }
        } else if (baseHash === 'teachers') {
          if (!subHash) {
            setTeachersSubTab('directory');
            setTeacherFormView('list');
            setSubjectFormView('list');
            setSelectedSubjectDetail(null);
            setShowScheduleForm(false);
            setEditingTeacher(null);
          } else if (subHash === 'register') {
            setTeachersSubTab('directory');
            setEditingTeacher(null);
            setTeacherFormView('register');
            setSubjectFormView('list');
            setShowScheduleForm(false);
          } else if (subHash === 'subjects') {
            setTeachersSubTab('subjects');
            setTeacherFormView('list');
            setShowScheduleForm(false);
            if (!subHash2) {
              setSubjectFormView('list');
              setSelectedSubjectDetail(null);
            } else if (subHash2 === 'register') {
              setSelectedSubjectDetail(null);
              setSubjectFormView('register');
            } else {
              const subMatch = subjectsRef.current.find(s => String(s.id) === subHash2);
              if (subMatch) {
                setSelectedSubjectDetail(subMatch);
                setSubjectFormView('detail');
              } else {
                setSubjectFormView('list');
              }
            }
          } else if (subHash === 'timetable') {
            setTeachersSubTab('planner');
            setTeacherFormView('list');
            setSubjectFormView('list');
            setShowScheduleForm(subHash2 === 'new');
          } else {
            const tMatch = teachersRef.current.find(t => String(t.id) === subHash);
            setTeachersSubTab('directory');
            setSubjectFormView('list');
            setShowScheduleForm(false);
            if (tMatch) {
              setEditingTeacher({ ...tMatch, password: '' });
              setTeacherFormView('detail');
            } else {
              setTeacherFormView('list');
            }
          }
        } else if (baseHash === 'student-attendance') {
          setStudentRoute(parseStudentHashParts(parts));
        }
        expectedHashRef.current = currentFullHash;
      } else {
        const fallback = userRole === 'student' ? 'student-attendance' : 'dashboard';
        if (fallback !== activeTabRef.current) {
          suppressTabHistoryPushRef.current = true;
          setActiveTab(fallback);
        }
        clearNonMatchingSections(fallback);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handleHashChange);
    };
  }, [token, userRole]);

  // Synchronize React activeTab, sub-tabs, students, teachers, and settings sub-views cleanly to window.history
  useEffect(() => {
    if (token && userRole && activeTab) {
      const settingsDetailSeg = activeTab === 'settings' && activeSubSetting && settingsDetailRoute?.sub === activeSubSetting
        ? (settingsDetailRoute.mode === 'register'
            ? '/register'
            : (settingsDetailRoute.id != null ? `/${settingsDetailRoute.id}` : ''))
        : '';
      const expectedHash = activeTab === 'settings' && activeSubSetting
        ? `#/${activeTab}/${activeSubSetting}${settingsDetailSeg}`
        : activeTab === 'dashboard' && activeDashboardSubTab
          ? (['feedback', 'share-feedback'].includes(activeDashboardSubTab) && dashboardFeedbackDetail?.id != null
              ? `#/${activeTab}/${activeDashboardSubTab}/detail/${encodeURIComponent(dashboardFeedbackDetail.id)}`
              : `#/${activeTab}/${activeDashboardSubTab}`)
          : activeTab === 'students' && showAddModal
            ? '#/students/register'
            : activeTab === 'students' && showEditStudentModal && editingStudent?.id
              ? `#/students/${editingStudent.id}`
              : activeTab === 'teachers' && teachersSubTab === 'directory' && teacherFormView === 'register'
                ? '#/teachers/register'
                : activeTab === 'teachers' && teachersSubTab === 'directory' && teacherFormView === 'detail' && editingTeacher?.id
                  ? `#/teachers/${editingTeacher.id}`
                  : activeTab === 'teachers' && teachersSubTab === 'subjects' && subjectFormView === 'register'
                    ? '#/teachers/subjects/register'
                    : activeTab === 'teachers' && teachersSubTab === 'subjects' && subjectFormView === 'detail' && selectedSubjectDetail?.id
                      ? `#/teachers/subjects/${selectedSubjectDetail.id}`
                      : activeTab === 'teachers' && teachersSubTab === 'subjects'
                        ? '#/teachers/subjects'
                        : activeTab === 'teachers' && teachersSubTab === 'planner' && showScheduleForm
                          ? '#/teachers/timetable/new'
                          : activeTab === 'teachers' && teachersSubTab === 'planner'
                            ? '#/teachers/timetable'
                            : activeTab === 'disputes' && disputeRoute?.id != null
                              ? `#/disputes/${disputeRoute.id}`
                              : activeTab === 'broadcast' && broadcastRoute?.mode === 'create'
                                ? '#/broadcast/create'
                                : activeTab === 'broadcast' && broadcastRoute?.mode === 'edit' && broadcastRoute?.id != null
                                  ? `#/broadcast/${broadcastRoute.id}/edit`
                                  : activeTab === 'broadcast' && broadcastRoute?.mode === 'detail' && broadcastRoute?.id != null
                                    ? `#/broadcast/${broadcastRoute.id}`
                                    : activeTab === 'logs' && (getLogRouteId(selectedAuditLog) ?? routeLogId) != null
                                      ? `#/logs/${encodeURIComponent(getLogRouteId(selectedAuditLog) ?? routeLogId)}`
                                      : activeTab === 'session-history' && sessionHistoryRoute
                                        ? `#/session-history/${encodeURIComponent(sessionHistoryRoute)}`
                                        : activeTab === 'calendar' && calendarRoute?.mode === 'detail' && calendarRoute?.id != null
                                          ? `#/calendar/event/${encodeURIComponent(calendarRoute.id)}`
                                          : activeTab === 'calendar' && calendarRoute?.mode
                                            ? `#/calendar/${calendarRoute.mode}`
                                            : activeTab === 'reports' && reportRoute?.mode === 'controls'
                                              ? '#/reports/controls'
                                              : activeTab === 'reports' && reportRoute?.mode === 'detail' && reportRoute?.id != null
                                                ? `#/reports/${encodeURIComponent(reportRoute.id)}`
                                                : activeTab === 'student-attendance' && studentRoute?.section
                                                  ? buildStudentRouteHash(studentRoute)
                                                  : activeTab === 'student-profile' && profileSection
                                                    ? `#/student-profile/${profileSection}`
                                                    : activeTab === 'face-review' && faceReviewRoute?.id != null
                                                      ? `#/face-review/${encodeURIComponent(faceReviewRoute.id)}`
                                                      : activeTab === 'notifications' && notificationRoute === 'preferences'
                                                        ? '#/notifications/preferences'
                                                        : activeTab === 'devices' && deviceRoute?.mode === 'register'
                                                          ? '#/devices/register'
                                                          : activeTab === 'devices' && deviceRoute?.mode === 'detail' && deviceRoute?.id != null
                                                            ? `#/devices/${encodeURIComponent(deviceRoute.id)}`
                                                            : activeTab === 'interventions' && interventionRoute?.id != null
                                                              ? `#/interventions/${encodeURIComponent(interventionRoute.id)}`
                                                              : activeTab === 'lms' && lmsRoute
                                                                ? `#/lms/${lmsRoute}`
                                                                : activeTab === 'payroll' && payrollRoute?.mode === 'generate'
                                                                  ? '#/payroll/generate'
                                                                  : activeTab === 'payroll' && (payrollRoute?.mode === 'record' || payrollRoute?.mode === 'punch') && payrollRoute?.id != null
                                                                    ? `#/payroll/${payrollRoute.mode}/${encodeURIComponent(payrollRoute.id)}`
                                                                    : `#/${activeTab}`;

      if (pushedHashStackRef.current.length === 0) {
        const seedHash = window.location.hash || expectedHash;
        pushedHashStackRef.current = [seedHash];
        expectedHashRef.current = seedHash;
      }

      const wasUiBack = uiBackPendingRef.current;
      uiBackPendingRef.current = false;

      if (window.location.hash !== expectedHash) {
        const stack = pushedHashStackRef.current;
        const isTeacherRootHash = (h) => ['#/teachers', '#/teachers/subjects', '#/teachers/timetable'].includes(h);
        const topHash = stack[stack.length - 1];

        if (wasUiBack && stack.length >= 2 && stack[stack.length - 2] === expectedHash) {
          stack.pop();
          expectedHashRef.current = expectedHash;
          pendingUiHistoryBackRef.current += 1;
          window.history.back();
        } else if (
          (isTeacherRootHash(topHash) && isTeacherRootHash(expectedHash)) ||
          (topHash === '#/calendar/new' && expectedHash === '#/calendar/schedule')
        ) {
          stack[stack.length - 1] = expectedHash;
          expectedHashRef.current = expectedHash;
          window.history.replaceState(window.history.state, '', expectedHash);
        } else if (wasUiBack) {
          if (stack.length > 0) stack[stack.length - 1] = expectedHash;
          else stack.push(expectedHash);
          expectedHashRef.current = expectedHash;
          window.history.replaceState(window.history.state, '', expectedHash);
        } else {
          if (topHash !== expectedHash) {
            stack.push(expectedHash);
            if (stack.length > 35) stack.shift();
          }
          expectedHashRef.current = expectedHash;
          window.history.pushState(null, '', expectedHash);
        }
      } else {
        expectedHashRef.current = expectedHash;
      }
    } else if (!token && !localStorage.getItem('token') && !sessionStorage.getItem('token')) {
      // Only clear hash if the user is truly logged out
      pushedHashStackRef.current = [];
      expectedHashRef.current = '';
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    }
  }, [
    activeTab,
    activeDashboardSubTab,
    dashboardFeedbackDetail?.id,
    activeSubSetting,
    showAddModal,
    showEditStudentModal,
    editingStudent?.id,
    teachersSubTab,
    teacherFormView,
    editingTeacher?.id,
    subjectFormView,
    selectedSubjectDetail?.id,
    showScheduleForm,
    settingsDetailRoute?.sub,
    settingsDetailRoute?.mode,
    settingsDetailRoute?.id,
    disputeRoute?.mode,
    disputeRoute?.id,
    broadcastRoute?.mode,
    broadcastRoute?.id,
    selectedAuditLog?.record_id,
    selectedAuditLog?.id,
    routeLogId,
    sessionHistoryRoute,
    calendarRoute?.mode,
    calendarRoute?.id,
    reportRoute?.mode,
    reportRoute?.id,
    studentRoute?.section,
    studentRoute?.mode,
    studentRoute?.id,
    studentRoute?.subjectId,
    profileSection,
    faceReviewRoute?.mode,
    faceReviewRoute?.id,
    notificationRoute,
    deviceRoute?.mode,
    deviceRoute?.id,
    interventionRoute?.mode,
    interventionRoute?.id,
    lmsRoute,
    payrollRoute?.mode,
    payrollRoute?.id,
    token,
    userRole,
  ]);

  useEffect(() => {
    if (!showWebcamModal || !captureStudent) return;
    if (!window.history.state?.enrollWebcam) {
      window.history.pushState({ enrollWebcam: true }, '', window.location.hash || '#/students');
    }
    enrollWebcamBackRef.current = (fromHistory) => {
      enrollWebcamBackRef.current = null;
      stopWebcam();
      setShowWebcamModal(false);
      setCaptureStudent(null);
      if (!fromHistory && window.history.state?.enrollWebcam) window.history.back();
    };
    return () => { enrollWebcamBackRef.current = null; };
  }, [showWebcamModal, captureStudent]);

  useEffect(() => {
    if (!showScannerModal || activeTab !== 'attendance') return;
    if (!window.history.state?.attendanceScanner) {
      window.history.pushState({ attendanceScanner: true }, '', '#/attendance');
    }
    scannerBackRef.current = (fromHistory) => {
      scannerBackRef.current = null;
      stopAttendanceCam();
      setShowScannerModal(false);
      setSessionActive(false);
      if (!fromHistory && window.history.state?.attendanceScanner) window.history.back();
    };
    return () => { scannerBackRef.current = null; };
  }, [showScannerModal, activeTab]);

  const setDashboardSubTabPreservingScroll = useCallback((nextSub) => {
    scrollPositionsRef.current[currentRouteKeyRef.current] = getScrollTop();
    setDashboardFeedbackDetail(null);
    setActiveDashboardSubTab(nextSub);
  }, []);

  const setSubSettingPreservingScroll = useCallback((nextSub) => {
    scrollPositionsRef.current[currentRouteKeyRef.current] = getScrollTop();
    setActiveSubSetting(nextSub);
  }, []);

  const navigateToTab = useCallback((tabId) => {
    scrollPositionsRef.current[currentRouteKeyRef.current] = getScrollTop();
    if (activeTab && activeTab !== tabId && !['login', 'signup'].includes(activeTab)) {
      const historyArr = tabHistoryRef.current;
      if (historyArr[historyArr.length - 1] !== activeTab) {
        historyArr.push(activeTab);
        if (historyArr.length > 25) historyArr.shift();
      }
    }
    setActiveTab(tabId);
    setActiveSubSetting(null);
    setDisputeRoute(null);
    setFaceReviewRoute(null);
    setNotificationRoute(null);
    setDeviceRoute(null);
    setInterventionRoute(null);
    setLmsRoute(null);
    setPayrollRoute(null);
    setBroadcastRoute(null);
    setSessionHistoryRoute(null);
    setStudentRoute(null);
    setProfileSection(null);
    setSelectedAuditLog(null);
    setRouteLogId(null);
    setMobileSidebarOpen(false);
    setMobileControlOpen(false);
    playCyberSound('click');
    if (tabId === 'attendance' && sessionActive) {
      setShowScannerModal(true);
    }
  }, [activeTab, sessionActive, playCyberSound]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (token) setUniversalSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [token]);

  const handleUniversalSearchNavigate = useCallback((action) => {
    playCyberSound('click');
    setUniversalSearchOpen(false);
    if (action === 'attendance') navigateToTab('attendance');
    else if (action === 'students') navigateToTab('students');
    else if (action === 'extreme') {
      setActiveTab('settings');
      setActiveSubSetting('extreme');
      setMobileSidebarOpen(false);
      setMobileControlOpen(false);
    } else if (action === 'settings') {
      setActiveTab('settings');
      setActiveSubSetting(null);
      setMobileSidebarOpen(false);
      setMobileControlOpen(false);
    }
  }, [navigateToTab]);

  const handleBottomScan = useCallback(() => {
    playCyberSound('click');
    triggerNativeHaptic();
    setActiveSubSetting(null);
    setMobileSidebarOpen(false);
    setMobileControlOpen(false);
    if (sessionActive) {
      setActiveTab('attendance');
      setShowScannerModal(true);
    } else {
      navigateToTab('attendance');
    }
  }, [sessionActive, navigateToTab, playCyberSound]);

  const checkServerConnection = async () => {
    try {
      const ok = await wakeBackend(API_BASE_URL, 10000);
      if (ok) {
        setServerWarmingUp(false);
        return true;
      }
    } catch (err) {
      console.log("Server health check failed, warming up...", err);
    }
    if (stats) {
      setServerWarmingUp(false);
      return true;
    }
    return false;
  };

  // Silent pre-warm on mount; only surface warming state if a ping fails after 10s
  useEffect(() => {
    let isMounted = true;
    let intervalId = null;
    const warmup = async () => {
      const isConnected = await checkServerConnection();
      if (!isConnected && isMounted) {
        setServerWarmingUp(true);
        intervalId = setInterval(async () => {
          const success = await checkServerConnection();
          if (success) {
            clearInterval(intervalId);
            intervalId = null;
            if (isMounted) setServerWarmingUp(false);
          }
        }, 5000);
      }
    };
    warmup();
    return () => {
      isMounted = false;
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  // Load core data once after login (Instant 0ms parallel background hydration)
  useEffect(() => {
    if (!token || !userRole) return;
    if (isDemoMode || token === 'guest-demo-token') return;

    if (loginBootstrapDoneRef.current) {
      loginBootstrapDoneRef.current = false;
      return;
    }

    let isMounted = true;
    
    const initializeData = () => {
      if (!isMounted) return;
      
      // Parallel background fetch - UI is already hydrated from cache in 0 milliseconds!
      if (userRole === 'student') {
        prefetchStudentQrPass(API_BASE_URL, token).catch(() => null);
        Promise.allSettled([
          fetchStudentLogs(token),
          fetchStudentLeaves(),
          fetchStudentDisputes(token),
          fetchBlueprint(token),
          fetchCalendarPrefetch(token),
          fetchSchedules(token),
          currentUser?.details ? fetchStudentSubjectStats(currentUser.details.dep, currentUser.details.id) : Promise.resolve()
        ]);
      } else if (userRole === 'teacher') {
        // Wave 1 (0ms critical Home data only — keeps initial teacher login fast)
        Promise.allSettled([
          fetchStats(token),
          fetchSubjects(token),
          fetchStudents(token),
          fetchLogs(token, { limit: 25 }),
          fetchSchedules(token),
        ]);
        // Wave 2 (Deferred secondary directory prefetches after Home paints)
        setTimeout(() => {
          if (!isMounted) return;
          Promise.allSettled([
            fetchDepartments(token),
            fetchDisputesPrefetch(token, userRole),
            fetchFaceReviewPrefetch(token, userRole),
            fetchBroadcastsPrefetch(token),
            fetchCalendarPrefetch(token),
            fetchLogs(token, { limit: 400 }),
          ]);
        }, 1200);
      } else {
        // Admin: prioritize core Home data first, defer heavy aggregations
        Promise.allSettled([
          fetchStats(token),
          fetchLogs(token, { limit: 50 }),
          fetchStudents(token),
          fetchSubjects(token),
          fetchDepartments(token),
        ]);
        setTimeout(() => {
          if (!isMounted) return;
          Promise.allSettled([
            fetchSessionHistory(),
            fetchDisputesPrefetch(token, userRole),
            fetchFaceReviewPrefetch(token, userRole),
            fetchBroadcastsPrefetch(token),
            fetchCalendarPrefetch(token),
            fetchReport(false, token),
            fetchLogs(token, { limit: 1000 }),
          ]);
        }, 900);
      }

      // Silent non-blocking server warmup
      wakeBackend(API_BASE_URL, 3000).then(ok => {
        if (ok && isMounted) {
          setServerWarmingUp(false);
        }
      }).catch(() => {});
    };

    initializeData();

    return () => {
      isMounted = false;
    };
  }, [token, userRole]);

  // Heartbeat ping loop for all logged-in users
  useEffect(() => {
    if (!token) return undefined;
    
    // Send initial heartbeat immediately
    sendHeartbeat();
    
    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      sendHeartbeat();
    }, 60000); // every 60 seconds
    
    return () => clearInterval(interval);
  }, [token]);

  // Polling loop for active users (Admins only, on Dashboard tab)
  useEffect(() => {
    if (!token || userRole !== 'admin' || activeTab !== 'dashboard') return undefined;
    
    fetchActiveUsers();
    
    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetchActiveUsers();
    }, 30000); // every 30 seconds
    
    return () => clearInterval(interval);
  }, [token, userRole, activeTab]);

  // Refresh data when switching tabs (On-demand fetching per tab)
  useEffect(() => {
    if (!token || !userRole) return;
    if (userRole === 'student' && !['student-attendance', 'student-profile', 'ai-assistant', 'calendar'].includes(activeTab)) return;

    switch (activeTab) {
      case 'dashboard': {
        // Skip duplicate burst right after login/bootstrap (within 4s)
        const now = Date.now();
        if (now - lastDashboardSyncRef.current < 4000) break;
        lastDashboardSyncRef.current = now;
        fetchStats();
        fetchLogs(token, { limit: 20 });
        if (userRole === 'admin' || userRole === 'teacher') fetchStudents();
        break;
      }
      case 'control':
      case 'all-features':
        fetchDisputesPrefetch(token, userRole);
        fetchFaceReviewPrefetch(token, userRole);
        fetchBroadcastsPrefetch(token);
        fetchCalendarPrefetch(token);
        fetchReport(false, token);
        break;
      case 'disputes':
        fetchDisputesPrefetch(token, userRole);
        break;
      case 'face-review':
        fetchFaceReviewPrefetch(token, userRole);
        break;
      case 'broadcast':
        fetchBroadcastsPrefetch(token);
        break;
      case 'calendar':
        fetchCalendarPrefetch(token);
        fetchSubjects();
        if (userRole === 'admin' || userRole === 'teacher') {
          fetchStudents();
          fetchTeachers();
        }
        break;
      case 'students':
        fetchSubjects().then(() => fetchStudents());
        break;
      case 'logs':
        fetchSubjects();
        fetchStudents();
        fetchLogs();
        break;
      case 'attendance':
        fetchSubjects();
        fetchStats();
        break;
      case 'manual-register':
        fetchSubjects();
        fetchStudents();
        break;
      case 'reports':
        fetchSubjects();
        fetchDepartments();
        fetchReport(false);
        break;
      case 'session-history':
        fetchSubjects();
        fetchStudents();
        break;
      case 'settings':
        if (userRole === 'admin') {
          fetchSystemSettings();
          fetchTeachers();
        }
        break;
      case 'teachers':
        if (userRole === 'admin') {
          fetchTeachers();
          fetchSchedules();
          fetchSubjects();
        }
        break;
      case 'leaves':
        if (userRole === 'admin' || userRole === 'teacher') {
          fetchAdminLeaves();
        }
        break;
      case 'feedback':
        if (userRole === 'admin') {
          fetchFeedbacks();
        }
        break;
      case 'student-attendance':
        fetchStudentLogs(token);
        fetchSubjects(token);
        fetchBlueprint(token);
        fetchStudentLeaves(token);
        fetchStudentDisputes(token);
        fetchBroadcastsPrefetch(token);
        fetchCalendarPrefetch(token);
        {
          const sDept = currentUser?.details?.dep || currentUser?.department || currentUser?.dep;
          const sId = currentUser?.details?.id || currentUser?.id;
          if (sDept && sId) {
            fetchStudentSubjectStats(sDept, sId, token);
          }
        }
        break;
      default:
        break;
    }
  }, [activeTab, token, userRole]);

  useEffect(() => {
    if (token && activeTab === 'settings' && activeSubSetting === 'leave_management' && ['admin', 'teacher', 'hod'].includes(userRole)) {
      fetchAdminLeaves(token);
    }
  }, [activeTab, activeSubSetting, token, userRole]);

  // Throttled background polling (paused when browser tab is hidden)
  useEffect(() => {
    if (!token || !userRole || userRole === 'student') return;
    if (activeTab !== 'dashboard' && activeTab !== 'logs') return;

    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (activeTab === 'dashboard') {
        fetchStats();
        fetchLogs(token, { limit: 10 });
      } else if (activeTab === 'logs') {
        fetchLogs();
      }
    }, 30000); // 30s background poll
    return () => clearInterval(interval);
  }, [token, userRole, activeTab]);

  // System Health telemetry loop (staggered 900ms on overview load to avoid MySQL connection burst contention; instant on Diagnostics view)
  useEffect(() => {
    if (token && userRole && userRole !== 'student' && activeTab === 'dashboard') {
      const delay = activeDashboardSubTabRef.current === 'diagnostics' ? 0 : 900;
      const bootTimer = setTimeout(() => {
        fetchSystemHealth();
      }, delay);
      const interval = setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        fetchSystemHealth();
      }, 60000);
      return () => {
        clearTimeout(bootTimer);
        clearInterval(interval);
      };
    }
  }, [token, userRole, activeTab]);


  // For teachers, automatically preselect currently active scheduled class if reliably resolved
  useEffect(() => {
    let cancel = false;
    if (userRole === 'teacher' && currentUser && currentUser.details && subjects.length > 0 && token) {
      const teacherSubjects = subjects.filter(s => s.teacher_id === currentUser.details.id);
      if (teacherSubjects.length > 0) {
        const resolveScheduledSubject = async () => {
          let targetSubIdStr = null;
          try {
            const res = await systemApi.fetchCurrentAutoSession(token);
            if (res && res.active && res.session?.subject_id) {
              const scheduledSubId = res.session.subject_id;
              if (teacherSubjects.some(s => s.id === scheduledSubId)) {
                targetSubIdStr = scheduledSubId.toString();
              }
            }
          } catch {
            // API/network lookup failed — preserve existing manual selection state
          }

          if (cancel || !targetSubIdStr) return;

          // Auto-select ONLY if a valid active scheduled class was resolved and current selection is unselected/invalid
          if (!selectedSubjectId || !teacherSubjects.some(s => s.id === parseInt(selectedSubjectId, 10))) {
            setSelectedSubjectId(targetSubIdStr);
          }
          if (!selectedTeacherSubjectId || !teacherSubjects.some(s => s.id === parseInt(selectedTeacherSubjectId, 10))) {
            setSelectedTeacherSubjectId(targetSubIdStr);
          }
          if (!selectedTeacherLogSubjectId || !teacherSubjects.some(s => s.id === parseInt(selectedTeacherLogSubjectId, 10))) {
            setSelectedTeacherLogSubjectId(targetSubIdStr);
          }
          if (!selectedReportSubjectId || !teacherSubjects.some(s => s.id === parseInt(selectedReportSubjectId, 10))) {
            setSelectedReportSubjectId(targetSubIdStr);
          }
        };

        resolveScheduledSubject();
      }
    }
    return () => { cancel = true; };
  }, [userRole, currentUser, subjects, token, selectedSubjectId, selectedTeacherSubjectId, selectedTeacherLogSubjectId, selectedReportSubjectId]);


  // Initialize Session History filters
  useEffect(() => {
    if (subjects.length > 0) {
      if (userRole === 'admin') {
        const uniqueDepts = [...new Set(subjects.map(s => s.department))];
        if (uniqueDepts.length > 0 && !selectedHistoryDept) {
          setSelectedHistoryDept(uniqueDepts[0]);
        }
        
        const dept = selectedHistoryDept || (uniqueDepts.length > 0 ? uniqueDepts[0] : '');
        const deptSubjects = subjects.filter(s => s.department === dept);
        if (deptSubjects.length > 0) {
          const firstSubIdStr = deptSubjects[0].id.toString();
          if (
            !selectedHistorySubjectId ||
            (selectedHistorySubjectId !== 'all' && !deptSubjects.some(s => s.id.toString() === selectedHistorySubjectId))
          ) {
            setSelectedHistorySubjectId(firstSubIdStr);
          }
        } else {
          setSelectedHistorySubjectId('');
        }
      } else if (userRole === 'teacher' && currentUser?.details) {
        if (!selectedHistorySubjectId || (selectedHistorySubjectId !== 'all' && !subjects.some(s => s.id.toString() === selectedHistorySubjectId))) {
          const preferredId = selectedTeacherSubjectId || selectedSubjectId;
          const teacherSub = (preferredId && subjects.find(s => s.id.toString() === String(preferredId)))
            || subjects.find(s => s.teacher_id === currentUser.details.id)
            || subjects[0];
          if (teacherSub) {
            setSelectedHistorySubjectId(teacherSub.id.toString());
          }
        }
      }
    }
  }, [userRole, currentUser, subjects, selectedHistoryDept, selectedHistorySubjectId, selectedTeacherSubjectId, selectedSubjectId]);

  // Restore or lock teacher active subject across page refreshes
  useEffect(() => {
    if (userRole !== 'teacher' || !currentUser || !Array.isArray(subjects) || subjects.length === 0) return;
    const storageKey = getTeacherSubjectStorageKey(currentUser);

    if (subjects.length === 1) {
      const onlyId = String(subjects[0].id);
      if (selectedTeacherSubjectId !== onlyId || selectedSubjectId !== onlyId) {
        syncTeacherSubjectContext(onlyId, { persist: true });
      }
      teacherSubjectInitRef.current = storageKey;
      return;
    }

    if (teacherSubjectInitRef.current !== storageKey) {
      teacherSubjectInitRef.current = storageKey;
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved && saved !== '__ALL__' && subjects.some(s => String(s.id) === String(saved))) {
          syncTeacherSubjectContext(saved, { persist: false });
          return;
        }
        if (saved === '__ALL__') {
          syncTeacherSubjectContext('', { persist: false });
          return;
        }
      } catch { /* ignore */ }
    }
  }, [userRole, currentUser, subjects, selectedTeacherSubjectId, selectedSubjectId, getTeacherSubjectStorageKey, syncTeacherSubjectContext]);

  // Hydrate full multi-date/multi-period session history at 0ms and background-prefetch subjects so filters apply instantly
  useEffect(() => {
    if (activeTab !== 'session-history' || !token) return;
    if (selectedHistorySubjectId) {
      const cached = readCachedSubjectSessions(selectedHistorySubjectId, token);
      if (cached.length > 0) {
        setSessionHistory(cached);
      }
      fetchSessionHistory(selectedHistorySubjectId);
    }
    if (userRole === 'admin' && subjects.length > 1) {
      subjects.slice(0, 10).forEach((sub) => {
        const sid = String(sub.id);
        if (sid === String(selectedHistorySubjectId)) return;
        attendanceApi.fetchSessionHistory(token, sub.id)
          .then(res => (res.ok ? res.json() : null))
          .then(data => {
            if (Array.isArray(data)) {
              const sorted = [...data].sort(compareSessionsNewestFirst);
              writeScopedList(`sh_${sub.id}`, sorted, token);
            }
          })
          .catch(() => {});
      });
    }
  }, [activeTab, selectedHistorySubjectId, token, userRole, subjects.length]);


  const getRoleMismatchMessage = (expectedRole, actualRole) => {
    const portalNames = { student: 'Student', teacher: 'Teacher', admin: 'Admin' };
    const expected = portalNames[expectedRole] || expectedRole;
    const actual = portalNames[actualRole] || actualRole;
    return `This is a ${actual} account. Please navigate to the correct "${expected} Portal" to log in.`;
  };

  const handleExploreGuest = (selectedRole = 'admin') => {
    playCyberSound('success');
    sessionInitializedRef.current = true;
    localStorage.setItem('isDemoMode', 'true');
    localStorage.setItem('token', 'guest-demo-token');
    localStorage.setItem('userRole', selectedRole);
    setIsDemoMode(true);
    setToken('guest-demo-token');
    setUserRole(selectedRole);
    setActiveTab(selectedRole === 'student' ? 'student-attendance' : 'dashboard');
    setActiveSubSetting(null);

    let name = 'Guest Admin';
    let email = 'guest.admin@smartattendance.io';
    let userDetails = { id: 999, name: 'Guest Admin', email: 'guest.admin@smartattendance.io' };

    if (selectedRole === 'student') {
      name = 'Aarav Sharma';
      email = 'aarav@univ.edu';
      userDetails = {
        id: 101,
        name: 'Aarav Sharma',
        roll: '2023CSE01',
        department: 'Computer Science',
        course: 'B.Tech',
        year: '2026',
        semester: '1st',
        gender: 'Male',
        phone: '9876543210',
        email: 'aarav@univ.edu',
        address: 'Delhi, India',
        teacher: 'Dr. R. K. Singh',
        photo: 'yes'
      };
    } else if (selectedRole === 'teacher') {
      name = 'Dr. R. K. Singh';
      email = 'rksingh@univ.edu';
      userDetails = {
        id: 1,
        name: 'Dr. R. K. Singh',
        email: 'rksingh@univ.edu',
        role: 'teacher',
        subject_name: 'Internet of Things',
        subject_code: 'IOT-301',
        subject_department: 'Computer Science'
      };
    }

    setCurrentUser({
      id: selectedRole === 'student' ? 101 : (selectedRole === 'teacher' ? 1 : 999),
      email: email,
      name: name,
      role: selectedRole,
      details: userDetails
    });

    loadMockDemoData();

    if (selectedRole === 'student') {
      setStudentLogs([
        { id: '1', date: getLocalDateString().split('-').reverse().join('/'), time: '09:05 AM', attendance: 'Present', subject_code: 'IOT-301', subject_name: 'Internet of Things' },
        { id: '2', date: getLocalDateString().split('-').reverse().join('/'), time: '09:15 AM', attendance: 'Present', subject_code: 'CSE-101', subject_name: 'Data Structures' },
        { id: '3', date: '20/06/2026', time: '09:12 AM', attendance: 'Present', subject_code: 'IOT-301', subject_name: 'Internet of Things' },
        { id: '4', date: '19/06/2026', time: '09:02 AM', attendance: 'Present', subject_code: 'CSE-101', subject_name: 'Data Structures' }
      ]);
      setStudentSubjectStats({
        1: { subject_name: 'Internet of Things', subject_code: 'IOT-301', total_classes: 10, present_count: 9, percentage: 90 },
        3: { subject_name: 'Data Structures', subject_code: 'CSE-101', total_classes: 10, present_count: 8, percentage: 80 }
      });
    }
  };

  const loadMockDemoData = () => {
    setStats({
      total_students: 154,
      total_present_today: 132,
      total_absent_today: 22,
      average_attendance_rate: 85.7,
      department_stats: { 'Computer Science': { total: 80, present: 72 }, 'ECE': { total: 40, present: 36 }, 'Mechanical': { total: 34, present: 24 } },
      weekly_trends: [
        { date: '15/06/2026', day: 'Mon', present: 124 },
        { date: '16/06/2026', day: 'Tue', present: 130 },
        { date: '17/06/2026', day: 'Wed', present: 128 },
        { date: '18/06/2026', day: 'Thu', present: 135 },
        { date: '19/06/2026', day: 'Fri', present: 132 }
      ]
    });

    setStudents([
      { id: 101, name: 'Aarav Sharma', roll: '2023CSE01', dep: 'Computer Science', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Male', phone: '9876543210', email: 'aarav@univ.edu', address: 'Delhi, India', teacher: 'Dr. R. K. Singh' },
      { id: 102, name: 'Ishita Patel', roll: '2023CSE02', dep: 'Computer Science', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Female', phone: '9876543211', email: 'ishita@univ.edu', address: 'Mumbai, India', teacher: 'Dr. R. K. Singh' },
      { id: 103, name: 'Kabir Verma', roll: '2023ECE01', dep: 'ECE', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Male', phone: '9876543212', email: 'kabir@univ.edu', address: 'Bangalore, India', teacher: 'Dr. Priya Sen' },
      { id: 104, name: 'Riya Gupta', roll: '2023CSE08', dep: 'Computer Science', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Female', phone: '9876543213', email: 'riya@univ.edu', address: 'Kolkata, India', teacher: 'Dr. R. K. Singh' },
      { id: 105, name: 'Aditya Rao', roll: '2023ME04', dep: 'Mechanical', course: 'B.Tech', year: '2026', semester: '1st', gender: 'Male', phone: '9876543214', email: 'aditya@univ.edu', address: 'Hyderabad, India', teacher: 'Dr. Anil Mehta' }
    ]);

    setTeachers([
      { id: 1, name: 'Dr. R. K. Singh', email: 'rksingh@univ.edu', role: 'teacher', subject_name: 'Internet of Things', subject_code: 'IOT-301', subject_department: 'Computer Science' },
      { id: 2, name: 'Dr. Priya Sen', email: 'priyasen@univ.edu', role: 'teacher', subject_name: 'Signals & Systems', subject_code: 'ECE-202', subject_department: 'ECE' },
      { id: 3, name: 'Admin Master', email: 'admin@face.com', role: 'admin', subject_name: '', subject_code: '', subject_department: '' }
    ]);

    setSubjects([
      { id: 1, name: 'Internet of Things', code: 'IOT-301', department: 'Computer Science', teacher_id: 1 },
      { id: 2, name: 'Signals & Systems', code: 'ECE-202', department: 'ECE', teacher_id: 2 },
      { id: 3, name: 'Data Structures', code: 'CSE-101', department: 'Computer Science', teacher_id: 1 }
    ]);

    setLogs([
      { id: '1', roll: '2023CSE01', name: 'Aarav Sharma', department: 'Computer Science', date: getLocalDateString().split('-').reverse().join('/'), time: '09:05 AM', attendance: 'Present', subject_id: 1 },
      { id: '2', roll: '2023CSE02', name: 'Ishita Patel', department: 'Computer Science', date: getLocalDateString().split('-').reverse().join('/'), time: '09:12 AM', attendance: 'Present', subject_id: 1 },
      { id: '3', roll: '2023CSE08', name: 'Riya Gupta', department: 'Computer Science', date: getLocalDateString().split('-').reverse().join('/'), time: '09:18 AM', attendance: 'Late', subject_id: 1 },
      { id: '4', roll: '2023ECE01', name: 'Kabir Verma', department: 'ECE', date: getLocalDateString().split('-').reverse().join('/'), time: '10:02 AM', attendance: 'Present', subject_id: 2 }
    ]);

    setSchedules([
      { id: 1, slot_type: 'class', subject_id: 1, subject_name: 'Data Structures & Algorithms', subject_code: 'CS301', day_of_week: 'Monday', start_time: '10:00', end_time: '11:30' },
      { id: 2, slot_type: 'recess', subject_id: null, title: 'Lunch Recess', subject_name: 'Lunch Recess', subject_code: 'RECESS', day_of_week: 'Monday', start_time: '13:00', end_time: '14:00' },
      { id: 3, slot_type: 'class', subject_id: 2, subject_name: 'Digital Signal Processing', subject_code: 'EC302', day_of_week: 'Monday', start_time: '15:30', end_time: '17:00' },
      { id: 4, slot_type: 'class', subject_id: 3, subject_name: 'Thermodynamics Lab', subject_code: 'ME204', day_of_week: 'Saturday', start_time: '10:00', end_time: '12:00' }
    ]);

    setFeedbacks([
      {
        id: 1,
        user_id: 101,
        user_email: 'aarav@univ.edu',
        role: 'student',
        type: 'suggestion',
        rating: 5,
        message: 'Robotic scan layout works super smoothly. Loving the new HUD animations!',
        status: 'resolved',
        admin_reply: 'Thanks Aarav! Streamlined Golden OS controls have been enabled across all views.',
        reviewed_by: 'Admin Master',
        reviewed_at: new Date().toISOString(),
        created_at: new Date().toISOString()
      },
      {
        id: 2,
        user_id: 1,
        user_email: 'rksingh@univ.edu',
        role: 'teacher',
        type: 'bug',
        rating: 4,
        message: 'Geofencing parameters saved successfully. Dim-light accuracy is much improved.',
        status: 'pending',
        admin_reply: null,
        reviewed_by: null,
        reviewed_at: null,
        created_at: new Date().toISOString()
      }
    ]);

    setActiveTelemetry({
      total_active: 12,
      students: 9,
      teachers: 2,
      admins: 1
    });

    setSystemHealth({
      status: 'HEALTHY',
      database: 'CONNECTED',
      database_type: 'sqlite',
      models: { yunet: 'READY', sface: 'READY' },
      metrics: { cpu_percent: 18.5, memory_percent: 42.1, uptime_seconds: 7420 },
      platform: { system: 'Windows', release: '10', python_version: '3.11.2' }
    });

    setSettingsGeoEnabled(true);
    setSettingsLat('28.6139');
    setSettingsLon('77.2090');
    setSettingsRadius('150');
    setSettingsIpEnabled(false);
    setSettingsIpRanges('192.168.1.0/24');
    setReportData({
      total_working_days: 22,
      students: [
        { id: 101, roll: '2023CSE01', name: 'Aarav Sharma', department: 'Computer Science', attended_days: 20, total_days: 22, percentage: 90.9, status: 'Eligible' },
        { id: 102, roll: '2023CSE02', name: 'Ishita Patel', department: 'Computer Science', attended_days: 19, total_days: 22, percentage: 86.4, status: 'Eligible' },
        { id: 103, roll: '2023ECE01', name: 'Kabir Verma', department: 'ECE', attended_days: 17, total_days: 22, percentage: 77.3, status: 'Eligible' },
        { id: 104, roll: '2023CSE08', name: 'Riya Gupta', department: 'Computer Science', attended_days: 14, total_days: 22, percentage: 63.6, status: 'Shortage' },
        { id: 105, roll: '2023ME04', name: 'Aditya Rao', department: 'Mechanical', attended_days: 12, total_days: 22, percentage: 54.5, status: 'Shortage' },
      ]
    });
  };

  // Shared post-login data hydrator: loads Home essentials immediately & defers heavy secondary queries
  const hydratePortalOnLogin = (newToken, meData) => {
    lastDashboardSyncRef.current = Date.now();
    if (meData.role === 'student') {
      const studentDept = meData.details?.dep || meData.department || meData.dep;
      const studentId = meData.details?.id || meData.id;
      prefetchStudentQrPass(API_BASE_URL, newToken).catch(() => null);
      Promise.allSettled([
        fetchStudentLogs(newToken),
        fetchStudentLeaves(newToken),
        fetchStudentDisputes(newToken),
        fetchBlueprint(newToken),
        fetchSubjects(newToken),
        fetchSchedules(newToken),
        fetchBroadcastsPrefetch(newToken),
        fetchCalendarPrefetch(newToken),
        ...(studentDept && studentId ? [fetchStudentSubjectStats(studentDept, studentId, newToken)] : [])
      ]);
      return;
    }

    if (meData.role === 'teacher') {
      // Wave 1: lightweight essentials for instant Teacher Home load
      Promise.allSettled([
        fetchStats(newToken),
        fetchSubjects(newToken),
        fetchStudents(newToken),
        fetchLogs(newToken, { limit: 25 }),
        fetchSchedules(newToken),
      ]);
      // Wave 2: defer secondary directories so DB connections stay unblocked
      setTimeout(() => {
        Promise.allSettled([
          fetchDepartments(newToken),
          fetchDisputesPrefetch(newToken, meData.role),
          fetchFaceReviewPrefetch(newToken, meData.role),
          fetchBroadcastsPrefetch(newToken),
          fetchCalendarPrefetch(newToken),
          fetchLogs(newToken, { limit: 400 }),
        ]);
      }, 1200);
      return;
    }

    // Admin Wave 1 + deferred Wave 2
    Promise.allSettled([
      fetchDepartments(newToken),
      fetchStats(newToken),
      fetchLogs(newToken, { limit: 50 }),
      fetchSubjects(newToken),
      fetchStudents(newToken),
    ]);
    setTimeout(() => {
      Promise.allSettled([
        fetchSchedules(newToken),
        fetchAdminLeaves(newToken),
        fetchDisputesPrefetch(newToken, meData.role),
        fetchFaceReviewPrefetch(newToken, meData.role),
        fetchBroadcastsPrefetch(newToken),
        fetchCalendarPrefetch(newToken),
        fetchReport(false, newToken),
        fetchTeachers(newToken, false, meData.role),
        fetchFeedbacks(newToken, meData.role),
        fetchLogs(newToken, { limit: 1000 }),
      ]);
    }, 900);
  };

  // Handle SSO Login (delegated to AuthContext)
  const handleSsoLogin = async (provider, emailHint) => {
    await authHandleSsoLogin(provider, emailHint, ({ token: newToken, currentUser: meData }) => {
      loginJustCompletedRef.current = true;
      loginBootstrapDoneRef.current = true;
      hydratePortalOnLogin(newToken, meData);
    });
  };

  // Handle Login submission (delegated to AuthContext)
  const handleLogin = async (e, rememberMe = true) => {
    await authHandleLogin(e, ({ token: newToken, currentUser: meData }) => {
      loginJustCompletedRef.current = true;
      loginBootstrapDoneRef.current = true;
      sessionInitializedRef.current = true;
      clearApiClientCache();
      if (meData.role === 'student') {
        setActiveTab('student-attendance');
        try { window.location.hash = '#/student-attendance'; } catch { /* ignore */ }
      } else {
        setActiveTab('dashboard');
        try { window.location.hash = '#/dashboard'; } catch { /* ignore */ }
      }
      hydratePortalOnLogin(newToken, meData);
    }, rememberMe);
  };

  // Handle Logout (delegated to AuthContext) - complete state and cache isolation
  const handleLogout = () => {
    clearApiClientCache();
    authHandleLogout(() => {
      resetTenant();
      sessionInitializedRef.current = false;
      loginBootstrapDoneRef.current = false;
      loginJustCompletedRef.current = false;
      setStats(null);
      setStudents([]);
      setTeachers([]);
      setLogs([]);
      setStudentLogs([]);
      setStudentSubjectStats({});
      setStudentLeaveRequests([]);
      setStudentDisputes([]);
      setStudentRoute(null);
      setBlueprintData([]);
      setDisputesQueue([]);
      setDisputesLoaded(false);
      setBroadcastsList([]);
      setBroadcastsLoaded(false);
      setDisputeRoute(null);
      setBroadcastRoute(null);
      setSessionHistoryRoute(null);
      setCalendarEvents([]);
      setCalendarEventsLoaded(false);
      setCalendarMetrics(null);
      setCalendarRoute(null);
      setReportData({ total_working_days: 0, students: [] });
      setReportRoute(null);
      setSessionHistory([]);
      setSelectedAuditLog(null);
      setRouteLogId(null);
      try {
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith('sg_') || k.startsWith('cached_session_history')) localStorage.removeItem(k);
        });
      } catch { /* ignore */ }
      setSelectedSubjectId('');
      setManualSubjectId('');
      setSelectedTeacherSubjectId('');
      setSelectedTeacherLogSubjectId('');
      setSelectedHistorySubjectId('');
      setSelectedReportSubjectId('');
      teacherSubjectInitRef.current = '';
      setManualFeedback('');
      setActiveDashboardSubTab(null);
      setActiveSubSetting(null);
      tabHistoryRef.current = [];
      setActiveTab('');
      setIsDemoMode(false);
      try {
        if (typeof window !== 'undefined') {
          window.location.hash = '';
        }
      } catch { /* ignore */ }
    });
  };







  // Delete Student
  const handleDeleteStudent = async (id) => {
    if (!window.confirm('Are you sure you want to delete this student? All attendance records for this student will also be deleted.')) {
      return;
    }

    if (isDemoMode) {
      setStudents(prev => prev.filter(s => s.id !== id));
      alert('SIMULATOR ACTION: Student profile deleted locally.');
      return;
    }

    // Immediately remove from local state + cached logs for instant UI consistency
    const removedStudent = students.find(s => s.id === id);
    const removedRoll = String(removedStudent?.roll || '').trim().toLowerCase();
    setStudents(prev => {
      const next = prev.filter(s => s.id !== id);
      try {
        localStorage.setItem('cached_students', JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
    setLogs(prev => {
      const next = prev.filter(log => {
        const rawId = String(log?.id || '').trim();
        const baseId = rawId.split('_')[0];
        const lRoll = String(log?.roll || '').trim().toLowerCase();
        return rawId !== String(id) && baseId !== String(id) && (!removedRoll || lRoll !== removedRoll);
      });
      writeScopedList('logs', next, token);
      return next;
    });

    try {
      const res = await studentApi.deleteStudent(token, id);
      if (res && !res.ok && res.status !== 404) {
        const errData = await res.json().catch(() => ({}));
        console.warn('Backend returned deletion warning:', errData);
      }
      fetchStudents();
      fetchStats();
      fetchLogs();
    } catch (err) {
      console.error('Error deleting student:', err);
      // Even if network fails, the student is kept removed from local view
    }
  };

  // Bulk Delete Students
  const handleBulkDeleteStudents = async () => {
    if (selectedStudentIds.size === 0) return;
    if (!window.confirm(`Are you sure you want to delete the ${selectedStudentIds.size} selected students? All attendance records for these students will also be deleted.`)) {
      return;
    }

    if (isDemoMode) {
      const idsToDelete = Array.from(selectedStudentIds);
      setStudents(prev => prev.filter(s => !idsToDelete.includes(s.id)));
      setSelectedStudentIds(new Set());
      alert('SIMULATOR ACTION: Selected student profiles deleted locally.');
      return;
    }

    try {
      setIsLoading(true);
      const idsToDelete = Array.from(selectedStudentIds);
      let successCount = 0;
      let failCount = 0;
      for (const id of idsToDelete) {
        try {
          await studentApi.deleteStudent(token, id);
          successCount++;
        } catch {
          failCount++;
        }
      }
      setSelectedStudentIds(new Set());
      setLogs(prev => {
        const idSet = new Set(idsToDelete.map(String));
        const next = prev.filter(log => !idSet.has(String(log?.id || '').split('_')[0]));
        writeScopedList('logs', next, token);
        return next;
      });
      fetchStudents();
      fetchStats();
      fetchLogs();
      alert(`Bulk deletion complete: ${successCount} deleted successfully, ${failCount} failed.`);
    } catch (err) {
      console.error('Error during bulk student delete:', err);
    } finally {
      setIsLoading(false);
    }
  };


  // Add Student
  const handleAddStudent = async (e) => {
    e.preventDefault();
    setFormError('');
    setStudentError('');

    // Quick validation
    if (!newStudent.name || !newStudent.roll || !newStudent.email) {
      const msg = 'Name, Roll Number, and Email are required.';
      setFormError(msg);
      setStudentError(msg);
      return;
    }

    setIsSubmittingStudent(true);

    if (isDemoMode) {
      const added = { ...newStudent, id: newStudent.id ? parseInt(newStudent.id, 10) : Date.now() };
      setStudents(prev => [...prev, added]);
      setShowAddModal(false);
      // Reset form
      setNewStudent({
        id: '',
        name: '',
        roll: '',
        dep: departments[0] || '',
        course: 'B.Tech',
        year: '2026',
        semester: '1st',
        gender: 'Male',
        dob: '',
        email: '',
        phone: '',
        address: '',
        teacher: ''
      });
      setIsSubmittingStudent(false);
      alert('SIMULATOR ACTION: Student profile registered locally.');
      return;
    }

    try {
      const payload = {
        ...newStudent,
        id: newStudent.id ? parseInt(newStudent.id, 10) : null
      };
      const res = await studentApi.createStudent(token, payload);
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        const detailMsg = typeof errorData.detail === 'string' ? errorData.detail : (Array.isArray(errorData.detail) ? errorData.detail[0]?.msg : null);
        throw new Error(detailMsg || `Student registration failed (HTTP ${res.status}).`);
      }
      const data = await res.json();
      setStudents(prev => Array.isArray(prev) ? [...prev.filter(s => s.id !== data.id), data] : [data]);
      fetchStudents();
      fetchStats();
      setShowAddModal(false);
      setFormError('');
      setStudentError('');
      playCyberSound('success');
      addDiagnosticLog(`Student "${data.name}" registered; password setup email queued for ${data.email || 'student'}.`);
      // Reset form
      setNewStudent({
        id: '',
        name: '',
        roll: '',
        dep: departments[0] || '',
        course: 'B.Tech',
        year: '2026',
        semester: '1st',
        gender: 'Male',
        dob: '',
        email: '',
        phone: '',
        address: '',
        teacher: ''
      });
    } catch (err) {
      const errMsg = err.message || 'Failed to register student.';
      setFormError(errMsg);
      setStudentError(errMsg);
      alert(`⚠️ REGISTRATION REJECTED:\n\n${errMsg}`);
    } finally {
      setIsSubmittingStudent(false);
    }
  };

  // Update Student Details
  const handleUpdateStudent = async (e) => {
    e.preventDefault();
    setEditStudentError('');
    setEditStudentSuccess('');

    if (!editingStudent.name || !editingStudent.roll || !editingStudent.email) {
      setEditStudentError('Name, Roll, and Email are required.');
      return;
    }

    if (isDemoMode) {
      setStudents(prev => prev.map(s => s.id === editingStudent.id ? editingStudent : s));
      setShowEditStudentModal(false);
      alert('SIMULATOR ACTION: Student profile details updated locally.');
      return;
    }

    try {
      const payload = {
        name: editingStudent.name,
        roll: editingStudent.roll,
        dep: editingStudent.dep,
        course: editingStudent.course,
        year: editingStudent.year,
        semester: editingStudent.semester,
        gender: editingStudent.gender,
        dob: editingStudent.dob,
        email: editingStudent.email,
        phone: editingStudent.phone,
        address: editingStudent.address,
        teacher: editingStudent.teacher,
        password: editingStudent.password ? editingStudent.password : undefined
      };
      const res = await studentApi.updateStudent(token, editingStudent.id, payload);
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        const detailMsg = typeof errorData.detail === 'string' ? errorData.detail : (Array.isArray(errorData.detail) ? errorData.detail[0]?.msg : null);
        throw new Error(detailMsg || `Student update failed (HTTP ${res.status}).`);
      }
      setEditStudentSuccess('Student details updated successfully!');
      fetchStudents();
      setTimeout(() => {
        setShowEditStudentModal(false);
        setEditingStudent(null);
        setEditStudentSuccess('');
      }, 1500);
    } catch (err) {
      setEditStudentError(err.message || 'Failed to update student details.');
    }
  };

  const handleUpdateStudentSelf = async (e) => {
    e.preventDefault();
    setEditStudentSelfError('');
    setEditStudentSelfSuccess('');

    if (!editingStudentSelf.name) {
      setEditStudentSelfError('Full Name is required.');
      return;
    }

    try {
      const payload = {
        name: editingStudentSelf.name,
        phone: editingStudentSelf.phone,
        address: editingStudentSelf.address,
        gender: editingStudentSelf.gender,
        dob: editingStudentSelf.dob
      };
      await studentApi.updateSelf(token, payload);
      setEditStudentSelfSuccess('Your profile details updated successfully!');
      fetchSessionInfo(token);
      setTimeout(() => {
        setShowEditStudentSelfModal(false);
        setEditStudentSelfSuccess('');
      }, 1500);
    } catch (err) {
      setEditStudentSelfError(err.message || 'Failed to update profile details.');
    }
  };

  const handleUpdateTeacherSelf = async (e) => {
    e.preventDefault();
    setEditTeacherSelfError('');
    setEditTeacherSelfSuccess('');

    if (!editingTeacherSelf.name) {
      setEditTeacherSelfError('Name is required.');
      return;
    }
    if (!editingTeacherSelf.email) {
      setEditTeacherSelfError('Email is required.');
      return;
    }

    try {
      const payload = {
        name: editingTeacherSelf.name,
        email: editingTeacherSelf.email
      };
      if (userRole === 'teacher') {
        payload.subject_name = editingTeacherSelf.subject_name;
        payload.subject_code = editingTeacherSelf.subject_code;
        payload.subject_department = editingTeacherSelf.subject_department;
      }

      await teacherApi.updateSelf(token, payload);
      setEditTeacherSelfSuccess('Profile details updated successfully!');
      fetchSessionInfo(token);
      setTimeout(() => {
        setShowEditTeacherSelfModal(false);
        setEditTeacherSelfSuccess('');
      }, 1500);
    } catch (err) {
      setEditTeacherSelfError(err.message || 'Failed to update profile details.');
    }
  };

  // Add Teaching Staff Account
  const handleAddTeacher = async (e) => {
    e.preventDefault();
    setTeacherError('');
    setTeacherSuccess('');

    if (!newTeacher.name || !newTeacher.email || !newTeacher.password) {
      setTeacherError('All fields are required.');
      return;
    }

    if (isDemoMode) {
      const added = { ...newTeacher, id: Date.now() };
      setTeachers(prev => [...prev, added]);
      setTeacherSuccess('SIMULATOR ACTION: Teacher registered locally.');
      setNewTeacher({ 
        name: '', 
        email: '', 
        password: '', 
        role: 'teacher',
        subject_name: '',
        subject_code: '',
        subject_department: departments[0] || ''
      });
      return;
    }

    const roleName = newTeacher.role === 'admin' ? 'Admin' : 'Teacher';

    // Master key verification required for registering any new staff in default workspace OR for creating admins in any workspace
    let masterPass = '';
    if (currentUser?.institution_id === 1 || newTeacher.role === 'admin') {
      masterPass = await requestMasterPassword('🔐 Master Key Verification Required', `Enter Master Password to register new ${roleName} "${newTeacher.name}":`);
      if (!masterPass) {
        setTeacherError('Registration cancelled. Master key is required to register new staff.');
        return;
      }
    }

    try {
      const res = await fetch(`${API_BASE_URL}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Master-Password': masterPass || ''
        },
        body: JSON.stringify(newTeacher)
      });
      let data = {};
      try {
        data = await res.json();
      } catch {
        data = { detail: `Server responded with status ${res.status}: ${res.statusText || 'Request failed'}` };
      }
      if (res.ok) {
        playCyberSound('success');
        setTeacherSuccess(`${roleName} registered successfully!`);
        fetchTeachers();
        setNewTeacher({ 
          name: '', 
          email: '', 
          password: '', 
          role: 'teacher',
          subject_name: '',
          subject_code: '',
          subject_department: departments[0] || ''
        });
      } else {
        playCyberSound('error');
        setTeacherError(data.detail || `Failed to register ${roleName.toLowerCase()}.`);
      }
    } catch (err) {
      console.error('Teacher registration error:', err);
      setTeacherError(err.message || 'Connection failed. Please check network connectivity.');
    }
  };

  // Update Teaching Staff Account
  const handleUpdateTeacher = async (e) => {
    e.preventDefault();
    setTeacherError('');
    setTeacherSuccess('');

    if (!editingTeacher.name || !editingTeacher.email) {
      setTeacherError('Name and Email are required.');
      return;
    }

    if (isDemoMode) {
      setTeachers(prev => prev.map(t => t.id === editingTeacher.id ? editingTeacher : t));
      pendingBackActionRef.current = true;
      uiBackPendingRef.current = true;
      setTeacherFormView('list');
      setEditingTeacher(null);
      setTeacherSuccess('SIMULATOR ACTION: Teacher profile updated locally.');
      return;
    }

    try {
      const payload = {
        name: editingTeacher.name,
        email: editingTeacher.email,
        password: editingTeacher.password ? editingTeacher.password : undefined,
        role: editingTeacher.role,
        subject_name: editingTeacher.subject_name || '',
        subject_code: editingTeacher.subject_code || '',
        subject_department: editingTeacher.subject_department || (departments[0] || '')
      };
      await teacherApi.updateTeacher(token, editingTeacher.id, payload);
      setTeacherSuccess('Teacher details updated successfully!');
      fetchTeachers();
      pendingBackActionRef.current = true;
      uiBackPendingRef.current = true;
      setTeacherFormView('list');
      setEditingTeacher(null);
    } catch (err) {
      setTeacherError(err.message || 'Connection failed.');
    }
  };

  // Approve Pending Teacher Account
  const handleApproveTeacher = async (id) => {
    setTeacherError('');
    setTeacherSuccess('');
    if (isDemoMode) {
      setTeachers(prev => prev.map(t => t.id === id ? { ...t, is_active: true } : t));
      setEditingTeacher(prev => (prev && prev.id === id ? { ...prev, is_active: true } : prev));
      setTeacherSuccess('SIMULATOR ACTION: Teacher approved locally.');
      return;
    }
    try {
      const updated = await teacherApi.approveTeacher(token, id);
      setTeachers(prev => prev.map(t => t.id === id ? { ...t, ...updated, is_active: true } : t));
      setEditingTeacher(prev => (prev && prev.id === id ? { ...prev, ...updated, is_active: true } : prev));
      setTeacherSuccess('Teacher account approved! They can now log in.');
    } catch (err) {
      setTeacherError(err.message || 'Failed to approve teacher.');
    }
  };

  // Delete Teaching Staff Account
  const handleDeleteTeacher = async (id) => {
    if (!window.confirm('Are you sure you want to delete this teacher account?')) {
      return;
    }

    if (isDemoMode) {
      setTeachers(prev => prev.filter(t => t.id !== id));
      setTeacherSuccess('SIMULATOR ACTION: Teacher deleted locally.');
      return;
    }

    const masterPass = await requestMasterPassword('🔐 Master Key Verification Required', 'Enter Master Password to delete this teacher account:');
    if (!masterPass) {
      setTeacherError('Deletion cancelled. Master key is required.');
      return;
    }
    setTeacherError('');
    setTeacherSuccess('');
    try {
      const res = await fetch(`${API_BASE_URL}/users/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-Master-Password': masterPass
        }
      });
      const data = await res.json();
      if (res.ok) {
        setTeacherSuccess('Teacher account deleted.');
        fetchTeachers();
      } else {
        setTeacherError(data.detail || 'Failed to delete teacher.');
      }
    } catch (err) {
      setTeacherError('Connection failed.');
    }
  };

  // Bulk Delete Teachers
  const handleBulkDeleteTeachers = async () => {
    if (selectedTeacherIds.size === 0) return;
    if (!window.confirm(`Are you sure you want to delete the ${selectedTeacherIds.size} selected teacher accounts?`)) {
      return;
    }

    if (isDemoMode) {
      const idsToDelete = Array.from(selectedTeacherIds);
      setTeachers(prev => prev.filter(t => !idsToDelete.includes(t.id)));
      setSelectedTeacherIds(new Set());
      setTeacherSuccess('SIMULATOR ACTION: Selected teachers deleted locally.');
      return;
    }

    const masterPass = await requestMasterPassword('🔐 Master Key Verification Required', `Enter Master Password to bulk delete ${selectedTeacherIds.size} teacher accounts:`);
    if (!masterPass) {
      setTeacherError('Deletion cancelled. Master key is required.');
      return;
    }
    setTeacherError('');
    setTeacherSuccess('');

    try {
      setIsLoading(true);
      const idsToDelete = Array.from(selectedTeacherIds);
      let successCount = 0;
      let failCount = 0;
      for (const id of idsToDelete) {
        const res = await fetch(`${API_BASE_URL}/users/${id}`, {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${token}`,
            'X-Master-Password': masterPass
          }
        });
        if (res.ok) {
          successCount++;
        } else {
          failCount++;
        }
      }
      setSelectedTeacherIds(new Set());
      setTeacherSuccess(`Bulk deletion complete: ${successCount} deleted, ${failCount} failed.`);
      fetchTeachers();
    } catch (err) {
      console.error('Error bulk deleting teachers:', err);
      setTeacherError('An error occurred during bulk deletion.');
    } finally {
      setIsLoading(false);
    }
  };


  const handleAddSubject = async (e) => {
    e.preventDefault();
    setSubjectError('');
    setSubjectSuccess('');

    if (!newSubject.name || !newSubject.code || !newSubject.department) {
      setSubjectError('Name, Code, and Department are required.');
      return;
    }

    if (isDemoMode) {
      const added = { ...newSubject, id: Date.now(), teacher_id: newSubject.teacher_id ? parseInt(newSubject.teacher_id) : null };
      setSubjects(prev => [...prev, added]);
      setSubjectSuccess('SIMULATOR ACTION: Subject registered locally.');
      setNewSubject({ name: '', code: '', department: departments[0] || '', semester: '', teacher_id: '' });
      return;
    }

    try {
      const payload = {
        name: newSubject.name,
        code: newSubject.code,
        department: newSubject.department,
        semester: newSubject.semester || null,
        teacher_id: newSubject.teacher_id ? parseInt(newSubject.teacher_id) : null
      };
      const res = await systemApi.createSubject(token, payload);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(typeof errData?.detail === 'string' ? errData.detail : 'Failed to register subject.');
      }
      setSubjectSuccess('Subject registered successfully!');
      await fetchSubjects();
      setNewSubject({ name: '', code: '', department: departments[0] || '', semester: '', teacher_id: '' });
    } catch (err) {
      setSubjectError(err.message || 'Failed to register subject.');
    }
  };

  const handleAssignTeacherSubject = async (teacherId, subjectId) => {
    if (!teacherId || !subjectId) return;
    setTeacherError('');
    setTeacherSuccess('');
    try {
      const res = await teacherApi.assignSubjects(token, Number(teacherId), [Number(subjectId)]);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to assign subject.');
      }
      await fetchSubjects();
      setTeacherSuccess('Subject assigned to teacher!');
    } catch (err) {
      setTeacherError(err.message || 'Failed to assign subject.');
    }
  };

  const handleUnassignTeacherSubject = async (teacherId, subjectId) => {
    if (!teacherId || !subjectId) return;
    setTeacherError('');
    setTeacherSuccess('');
    try {
      const res = await teacherApi.unassignSubject(token, Number(teacherId), Number(subjectId));
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to unassign subject.');
      }
      await fetchSubjects();
      setTeacherSuccess('Subject unassigned.');
    } catch (err) {
      setTeacherError(err.message || 'Failed to unassign subject.');
    }
  };

  const handleDeleteSubject = async (subjectId) => {
    if (!subjectId) return;
    if (!window.confirm('Delete this subject? Its weekly timetable slots will also be removed, while past attendance logs are preserved.')) return;
    setSubjectError('');
    setSubjectSuccess('');
    if (isDemoMode) {
      setSubjects(prev => prev.filter(s => s.id !== subjectId));
      setSchedules(prev => prev.filter(sc => sc.subject_id !== subjectId));
      setSelectedSubjectDetail(null);
      setSubjectFormView('list');
      setSubjectSuccess('SIMULATOR ACTION: Subject deleted locally.');
      return;
    }
    try {
      const res = await systemApi.deleteSubject(token, subjectId);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to delete subject.');
      }
      await Promise.all([fetchSubjects(), fetchSchedules()]);
      setSelectedSubjectDetail(null);
      setSubjectFormView('list');
      setSubjectSuccess('Subject deleted successfully.');
    } catch (err) {
      setSubjectError(err.message || 'Failed to delete subject.');
    }
  };

  const EMPTY_SCHEDULE_FORM = {
    id: null,
    slot_type: 'class',
    title: '',
    subject_id: '',
    day_of_week: 'Monday',
    start_time: '09:00',
    end_time: '10:00'
  };

  const handleAddSchedule = async (e) => {
    e.preventDefault();
    setScheduleError('');
    setScheduleSuccess('');

    const slotType = newSchedule.slot_type === 'recess' ? 'recess' : 'class';
    if (!newSchedule.day_of_week || !newSchedule.start_time || !newSchedule.end_time) {
      setScheduleError('Please select day, start time, and end time.');
      return;
    }
    if (newSchedule.start_time >= newSchedule.end_time) {
      setScheduleError('End time must be after start time.');
      return;
    }
    if (slotType === 'class' && !newSchedule.subject_id) {
      setScheduleError('Please choose a subject or switch slot type to Recess / Break.');
      return;
    }

    const matchedSubject = subjects.find(s => String(s.id) === String(newSchedule.subject_id));
    const payload = {
      slot_type: slotType,
      subject_id: slotType === 'recess' ? null : parseInt(newSchedule.subject_id, 10),
      title: slotType === 'recess' ? ((newSchedule.title || '').trim() || 'Recess / Break') : null,
      day_of_week: newSchedule.day_of_week,
      start_time: newSchedule.start_time,
      end_time: newSchedule.end_time
    };

    if (isDemoMode) {
      const localItem = {
        ...payload,
        id: newSchedule.id || Date.now(),
        subject_name: slotType === 'recess' ? payload.title : (matchedSubject?.name || 'Subject'),
        subject_code: slotType === 'recess' ? 'RECESS' : (matchedSubject?.code || ''),
        department: matchedSubject?.department || null
      };
      setSchedules(prev =>
        newSchedule.id
          ? prev.map(item => (item.id === newSchedule.id ? localItem : item))
          : [...prev, localItem]
      );
      setScheduleSuccess(newSchedule.id ? 'Schedule updated locally.' : 'Schedule added locally.');
      setNewSchedule(EMPTY_SCHEDULE_FORM);
      setShowScheduleForm(false);
      return;
    }

    try {
      const res = newSchedule.id
        ? await systemApi.updateSchedule(token, newSchedule.id, payload)
        : await systemApi.createSchedule(token, payload);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(typeof data?.detail === 'string' ? data.detail : `Unable to save schedule (HTTP ${res.status}).`);
      }
      setScheduleSuccess(newSchedule.id ? 'Schedule updated successfully!' : 'Schedule registered successfully!');
      await fetchSchedules();
      setNewSchedule(EMPTY_SCHEDULE_FORM);
      setShowScheduleForm(false);
    } catch (err) {
      setScheduleError(err.message || 'Failed to save schedule.');
    }
  };

  const handleDeleteSchedule = async (scheduleId) => {
    setScheduleError('');
    setScheduleSuccess('');
    if (isDemoMode) {
      setSchedules(prev => prev.filter(sc => sc.id !== scheduleId));
      setScheduleSuccess('Schedule slot removed.');
      return true;
    }
    try {
      const res = await systemApi.deleteSchedule(token, scheduleId);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(typeof data?.detail === 'string' ? data.detail : `Unable to delete schedule (HTTP ${res.status}).`);
      }
      setScheduleSuccess('Schedule slot deleted.');
      await fetchSchedules();
      return true;
    } catch (err) {
      setScheduleError(err.message || 'Failed to delete schedule.');
      return false;
    }
  };

  const handleCellClick = (day, startTime = '09:00', endTime = '10:00', existingSlot = null) => {
    setScheduleError('');
    setScheduleSuccess('');
    if (existingSlot) {
      setNewSchedule({
        id: existingSlot.id,
        slot_type: existingSlot.slot_type === 'recess' ? 'recess' : 'class',
        title: existingSlot.title || (existingSlot.slot_type === 'recess' ? existingSlot.subject_name : '') || '',
        subject_id: existingSlot.subject_id ? String(existingSlot.subject_id) : '',
        day_of_week: existingSlot.day_of_week || day,
        start_time: existingSlot.start_time || startTime,
        end_time: existingSlot.end_time || endTime
      });
    } else {
      setNewSchedule({
        id: null,
        slot_type: 'class',
        title: '',
        subject_id: '',
        day_of_week: day,
        start_time: startTime,
        end_time: endTime
      });
    }
    playCyberSound('click');
  };

  // Export logs to CSV
  const exportToCSV = () => {
    const headers = ['ID', 'Roll Number', 'Name', 'Department', 'Time', 'Date', 'Status'];
    const csvRows = [headers.join(',')];

    const logsToExport = selectedLogIds.size > 0
      ? filteredLogs.filter(log => selectedLogIds.has(log.id))
      : filteredLogs;

    logsToExport.forEach(log => {
      const row = [
        `"${log.id}"`,
        `"${log.roll}"`,
        `"${log.name}"`,
        `"${log.department}"`,
        `"${log.time}"`,
        `"${log.date}"`,
        `"${log.attendance}"`
      ];
      csvRows.push(row.join(','));
    });

    saveAndShareFile(csvRows.join('\n'), `Attendance_Logs_${getLocalDateString()}.csv`, 'text/csv;charset=utf-8;');
  };

  // Stable, flicker-free institution display name
  const displayInstitutionName = useMemo(() => {
    const rawUserInst = currentUser?.institution_name || currentUser?.details?.institution_name;
    if (rawUserInst && !['default', 'default institution'].includes(rawUserInst.toLowerCase().trim())) {
      return rawUserInst;
    }
    if (tenantBranding?.name && !['default institution'].includes(tenantBranding.name.toLowerCase().trim())) {
      return tenantBranding.name;
    }
    if (currentUser?.institution_slug && currentUser.institution_slug !== 'default') {
      return currentUser.institution_slug.toUpperCase();
    }
    return tenantBranding?.name || "Smart Attendance";
  }, [currentUser, tenantBranding]);

  // Filtering lists
  // Filtering lists (Memoized for high performance)
  const filteredStudents = useMemo(() => {
    if (!students || !Array.isArray(students)) return [];
    const query = (studentSearch || '').toLowerCase().trim();
    const normalizeDeptStr = (str) => (str || '').toLowerCase().replace(/[\s\(\)\_\-]/g, '');

    return students.filter(student => {
      if (!student) return false;
      // Multi-tenant check: ensure student belongs to current user's institution
      if (currentUser?.institution_id && student.institution_id && Number(student.institution_id) !== Number(currentUser.institution_id)) {
        return false;
      }
      const sName = (student.name || '').toLowerCase();
      const sRoll = (student.roll || '').toLowerCase();
      const sId = (student.id !== undefined && student.id !== null) ? String(student.id).toLowerCase() : '';

      const matchesSearch = !query || sName.includes(query) || sRoll.includes(query) || sId.includes(query);
      
      let matchesDept = true;
      const sDept = student.dep || student.department || '';
      const normSDept = normalizeDeptStr(sDept);
      
      if (userRole === 'admin') {
        const normFilter = normalizeDeptStr(studentDeptFilter);
        matchesDept = !studentDeptFilter || 
                      sDept === studentDeptFilter || 
                      normSDept === normFilter || 
                      (normFilter.length >= 3 && normSDept.includes(normFilter)) || 
                      (normSDept.length >= 3 && normFilter.includes(normSDept));
      } else if (userRole === 'teacher') {
        const normSemTok = (val) => {
          const m = String(val || '').match(/(\d+)/);
          return m ? m[1] : String(val || '').trim().toLowerCase();
        };
        const isAssignedToMe = (s) =>
          s.teacher_id === currentUser?.details?.id ||
          (Array.isArray(s.assigned_teachers) && s.assigned_teachers.some(a => a.teacher_id === currentUser?.details?.id));
        if (subjects.length === 0) {
          matchesDept = true;
        } else if (selectedTeacherSubjectId) {
          const sub = subjects.find(s => s.id === parseInt(selectedTeacherSubjectId, 10));
          const deptOk = sub ? (!sub.department || departmentsMatch(sDept, sub.department)) : true;
          const semOk = sub && sub.semester && student.semester
            ? normSemTok(sub.semester) === normSemTok(student.semester)
            : true;
          matchesDept = deptOk && semOk;
        } else {
          const assignedSubs = subjects.filter(isAssignedToMe);
          const scopeSubs = assignedSubs.length > 0 ? assignedSubs : subjects;
          matchesDept = scopeSubs.some(s => {
            const deptOk = !s.department || departmentsMatch(sDept, s.department);
            const semOk = s.semester && student.semester
              ? normSemTok(s.semester) === normSemTok(student.semester)
              : true;
            return deptOk && semOk;
          });
        }
      }
      return matchesSearch && matchesDept;
    });
  }, [students, studentSearch, userRole, studentDeptFilter, subjects, selectedTeacherSubjectId, currentUser, departmentsMatch]);

  const filteredLogs = useMemo(() => {
    const activeLogs = filterActiveStudentLogs(logs, students);
    const q = logSearch.trim().toLowerCase();
    const targetIsoDate = normalizeToIsoDate(logDateFilter);

    return activeLogs
      .filter(log => {
        const matchesSearch =
          !q ||
          (log.name || '').toLowerCase().includes(q) ||
          (log.roll || '').toLowerCase().includes(q) ||
          (log.subject_name || '').toLowerCase().includes(q) ||
          (log.period_label || log.period || '').toLowerCase().includes(q);

        let matchesDept = true;
        if (userRole === 'admin') {
          if (logDeptFilter) {
            const logSubj = log.subject_id != null ? subjects.find(s => s.id === log.subject_id) : null;
            const candidateDept = log.department || logSubj?.department || '';
            matchesDept =
              candidateDept === logDeptFilter ||
              departmentsMatch(candidateDept, logDeptFilter);
          }
        } else if (userRole === 'teacher') {
          const isAssignedToMe = (s) =>
            s.teacher_id === currentUser?.details?.id ||
            (Array.isArray(s.assigned_teachers) && s.assigned_teachers.some(a => a.teacher_id === currentUser?.details?.id));
          const teacherSubjectIds = subjects
            .filter(isAssignedToMe)
            .map(s => s.id);
          const activeSubId = selectedTeacherLogSubjectId || selectedTeacherSubjectId;
          if (activeSubId) {
            matchesDept = log.subject_id === parseInt(activeSubId, 10);
          } else if (teacherSubjectIds.length > 0) {
            const teacherDepts = subjects
              .filter(isAssignedToMe)
              .map(s => s.department);
            matchesDept =
              teacherSubjectIds.includes(log.subject_id) ||
              (log.subject_id == null && teacherDepts.some(td => departmentsMatch(log.department, td)));
          }
        }

        const matchesDate = !targetIsoDate || normalizeToIsoDate(log.date) === targetIsoDate;
        const attStatus = (log.attendance || '').toLowerCase();
        const matchesQuickFilter =
          quickFilterStatus === 'all' ||
          attStatus === quickFilterStatus;

        return matchesSearch && matchesDept && matchesDate && matchesQuickFilter;
      })
      .sort(compareAttendanceLogsNewestFirst);
  }, [logs, students, logSearch, userRole, logDeptFilter, subjects, currentUser, selectedTeacherLogSubjectId, logDateFilter, quickFilterStatus, departmentsMatch]);

  const presentToday = stats?.total_present_today ?? 0;
  const liveActivities = useMemo(() => {
    const items = [];
    logs.slice(0, 15).forEach((log, i) => {
      const isPresent = (log.attendance || '').toLowerCase() === 'present' || (log.attendance || '').toLowerCase() === 'late';
      items.push({
        id: `log-${log.id || i}`,
        type: isPresent ? 'present' : 'absent',
        text: `${log.name} — ${log.attendance} (${log.date} ${log.time || ''})`,
      });
    });
    recognizedStudents.slice(0, 5).forEach((s, i) => {
      items.push({
        id: `scan-${i}`,
        type: 'scan',
        text: `${s.name} scanned via face recognition at ${s.time}`,
      });
    });
    if (items.length === 0 && presentToday > 0) {
      items.push({ id: 'stat', type: 'present', text: `${presentToday} students present today` });
    }
    return items;
  }, [logs, recognizedStudents, presentToday]);

  // Role-scoped dashboard stats: Teachers see only their branch/subject students, Admin sees whole campus
  const scopedDashboardStats = useMemo(() => {
    if (userRole !== 'teacher') return stats;
    const baseStats = stats || {
      total_students: 0,
      total_present_today: 0,
      total_absent_today: 0,
      total_late_today: 0,
      average_attendance_rate: 0,
      weekly_trends: [],
      department_stats: {},
    };

    const teacherStudents = filteredStudents && filteredStudents.length > 0 ? filteredStudents : students;
    if (teacherStudents && teacherStudents.length > 0) {
      const studentIds = new Set(teacherStudents.map(s => String(s.id)));
      const todayDash = getLocalDateString();
      const todaySlash = todayDash.split('-').reverse().join('/');

      if (baseStats.total_students > 0 && baseStats.total_students <= teacherStudents.length) {
        return baseStats;
      }

      const teacherTodayLogs = (logs || []).filter(l => (l.date === todaySlash || l.date === todayDash) && studentIds.has(String(l.id)));
      const presentSet = new Set(teacherTodayLogs.filter(l => (l.attendance || '').toLowerCase() === 'present').map(l => String(l.id)));
      const presentToday = presentSet.size;
      const absentToday = Math.max(0, teacherStudents.length - presentToday);
      const avgRate = teacherStudents.length > 0 ? Math.round((presentToday / teacherStudents.length) * 100) : 0;

      return {
        ...baseStats,
        total_students: teacherStudents.length,
        total_present_today: presentToday,
        total_absent_today: absentToday,
        average_attendance_rate: avgRate,
      };
    }
    return baseStats;
  }, [userRole, stats, filteredStudents, students, logs]);

  // Role-scoped live activity: Teachers only see logs for their branch/subjects (Today's scans only)
  const dashboardRecentLogs = useMemo(() => {
    if (!logs) return [];
    let list = userRole === 'teacher' ? filteredLogs : logs;
    const subMap = {};
    if (subjects && subjects.length > 0) {
      subjects.forEach(s => {
        if (s && s.id) {
          subMap[s.id] = s.name + (s.code ? ` (${s.code})` : '');
        }
      });
    }

    // Filter to ONLY today's scans!
    const todayList = list.filter(l => isTodayDate(l.date));

    return todayList.map(l => {
      const sName = l.subject_name || (l.subject_id ? (subMap[l.subject_id] || `Subject #${l.subject_id}`) : 'General Attendance');
      const pName = l.period || resolvePeriodName(l.time || '');
      const pLabel = l.period_label || getPeriodSlotLabel(pName);
      return {
        ...l,
        subject_name: sName,
        period: pName,
        period_label: pLabel
      };
    }).sort((a, b) => {
      const idA = parseInt(a.id, 10) || 0;
      const idB = parseInt(b.id, 10) || 0;
      if (idA && idB && idA !== idB) return idB - idA;
      const strA = `${a.date || ''} ${a.time || ''}`;
      const strB = `${b.date || ''} ${b.time || ''}`;
      return strB.localeCompare(strA);
    });
  }, [logs, userRole, filteredLogs, subjects]);



  // Login Page View
  if (token && !currentUser) {
    return (
      <div className="flex-center" style={{ 
        minHeight: '100vh', 
        background: 'radial-gradient(circle at center, #0a0f1d 0%, #04060b 100%)', 
        color: '#00f2fe', 
        flexDirection: 'column', 
        gap: '24px', 
        padding: '24px', 
        textAlign: 'center',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'monospace'
      }}>
        {/* Neon scanline sweeping the page */}
        <div style={{
          position: 'absolute',
          top: 0, left: 0, right: 0,
          height: '4px',
          background: 'linear-gradient(90deg, transparent, #00f2fe, transparent)',
          boxShadow: '0 0 12px #00f2fe',
          opacity: 0.35,
          animation: 'scanlineSweep 3s infinite ease-in-out'
        }} />

        {/* Futuristic robotic grid backdrop */}
        <div style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'linear-gradient(rgba(0, 242, 254, 0.015) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 242, 254, 0.015) 1px, transparent 1px)',
          backgroundSize: '30px 30px',
          pointerEvents: 'none'
        }} />

        {/* Concentric spinning robotic core rings */}
        <div style={{ position: 'relative', width: '100px', height: '100px', margin: '0 auto' }}>
          {/* Outer fast spinning ring */}
          <div style={{
            position: 'absolute', inset: 0,
            border: '3px dashed rgba(0, 242, 254, 0.2)',
            borderTopColor: '#00f2fe',
            borderBottomColor: '#00f2fe',
            borderRadius: '50%',
            animation: 'spin 1.2s linear infinite'
          }} />
          {/* Middle counter-spinning ring */}
          <div style={{
            position: 'absolute', inset: '12px',
            border: '2px solid rgba(0, 242, 254, 0.1)',
            borderLeftColor: 'rgba(0, 242, 254, 0.6)',
            borderRightColor: 'rgba(0, 242, 254, 0.6)',
            borderRadius: '50%',
            animation: 'spin 1.8s linear infinite reverse'
          }} />
          {/* Inner pulsing diagnostic core */}
          <div style={{
            position: 'absolute', inset: '26px',
            background: 'radial-gradient(circle, rgba(0, 242, 254, 0.4) 0%, transparent 70%)',
            borderRadius: '50%',
            border: '1px solid rgba(0, 242, 254, 0.3)',
            animation: 'pulseCore 1.5s ease-in-out infinite'
          }} />
        </div>

        {/* Animated Robotic Title */}
        <div style={{ zIndex: 10 }}>
          <h2 style={{ 
            fontFamily: '"Share Tech Mono", "Share Tech", "Outfit", monospace', 
            fontWeight: 800,
            fontSize: '1.75rem',
            letterSpacing: '0.16em', 
            margin: 0,
            textTransform: 'uppercase',
            background: 'linear-gradient(90deg, #ffffff, #00f2fe, #ffffff)',
            backgroundSize: '200% auto',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            animation: 'shineText 4s linear infinite',
            textShadow: '0 0 15px rgba(0, 242, 254, 0.4)'
          }}>
            {(displayInstitutionName || "SMART ATTENDANCE SYSTEM").toUpperCase()}
          </h2>
          <p style={{ 
            fontSize: '0.72rem', 
            letterSpacing: '0.4em', 
            color: 'rgba(0, 242, 254, 0.5)',
            textTransform: 'uppercase',
            margin: '8px 0 0 0',
            animation: 'flickerText 2.5s infinite alternate'
          }}>
            SYSTEM INITIALIZATION SEQUENCE ACTIVE
          </p>
        </div>

        {/* Small terminal readouts detailing mock subsystems booting */}
        <div style={{
          background: 'rgba(5, 8, 16, 0.65)',
          border: '1px solid rgba(0, 242, 254, 0.12)',
          borderRadius: '8px',
          padding: '12px 20px',
          fontSize: '0.68rem',
          color: 'rgba(0, 242, 254, 0.75)',
          fontFamily: 'monospace',
          maxWidth: '380px',
          textAlign: 'left',
          boxShadow: 'inset 0 0 10px rgba(0, 242, 254, 0.05)',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          zIndex: 10
        }}>
          <div>&gt; AUTHENTICATING ACCESS CREDENTIALS...</div>
          <div style={{ color: '#10b981' }}>&gt; SECURE TOKEN LOCKED (AES-256)</div>
          <div>&gt; CONNECTING SYSTEM CORE APIS...</div>
        </div>

        {sessionFetchError && (
          <div style={{ zIndex: 10, marginTop: '10px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', padding: '15px 25px', borderRadius: '8px', maxWidth: '450px' }}>
            <p style={{ color: '#ef4444', fontSize: '0.9rem', marginBottom: '15px' }}>
              Failed to connect to the backend server. The database might be sleeping, or you are experiencing connectivity issues.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
              <button 
                onClick={() => fetchSessionInfo(token)} 
                className="action-btn"
                style={{ background: 'rgba(0, 242, 254, 0.1)', border: '1px solid #00f2fe', color: '#00f2fe', padding: '6px 12px', borderRadius: '4px', fontSize: '0.8rem', cursor: 'pointer' }}
              >
                Retry Connection
              </button>
              <button 
                onClick={handleLogout} 
                className="action-btn"
                style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #ef4444', color: '#ef4444', padding: '6px 12px', borderRadius: '4px', fontSize: '0.8rem', cursor: 'pointer' }}
              >
                Logout / Reset
              </button>
            </div>
          </div>
        )}
        <style>{`
          @keyframes spin { to { transform: rotate(360deg); } }
          @keyframes scanlineSweep {
            0% { top: 0%; }
            50% { top: 100%; }
            100% { top: 0%; }
          }
          @keyframes pulseCore {
            0%, 100% { transform: scale(0.9); opacity: 0.5; }
            50% { transform: scale(1.1); opacity: 1; }
          }
          @keyframes shineText {
            to { background-position: 200% center; }
          }
          @keyframes flickerText {
            0%, 100% { opacity: 0.75; }
            45% { opacity: 0.8; }
            50% { opacity: 0.35; }
            55% { opacity: 0.9; }
          }
        `}</style>
      </div>
    );
  }

  if (token && lockdownActive) {
    return (
      <main
        className="campus-pause"
        style={{
          minHeight: '100dvh',
          width: '100%',
          background: 'linear-gradient(155deg, #fbf8f1 0%, #f3ecdc 55%, #f9f6ef 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px 14px',
          boxSizing: 'border-box'
        }}
      >
        <section
          className="golden-os-window"
          aria-labelledby="pause-heading"
          style={{
            width: '100%',
            maxWidth: '430px',
            borderRadius: '22px',
            border: '1px solid #dfd4be',
            boxShadow: '0 22px 48px rgba(72, 56, 26, 0.10)',
            overflow: 'hidden'
          }}
        >
          <div className="golden-os-body" style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }} aria-hidden="true">
                  <ShieldAlert size={20} />
                </span>
                <div>
                  <h1 id="pause-heading" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800, color: '#25231f', lineHeight: 1.2 }}>
                    Campus Access Paused
                  </h1>
                </div>
              </div>
            </div>

            <div className="golden-os-list-shell">
              <div className="golden-os-list-row" style={{ cursor: 'default' }}>
                <span style={{ color: '#696358', fontSize: '0.82rem' }}>This Device Scanner</span>
                <strong style={{ color: '#dc2626', fontSize: '0.82rem' }}>Suspended</strong>
              </div>
              <div className="golden-os-list-row" style={{ cursor: 'default' }}>
                <span style={{ color: '#696358', fontSize: '0.82rem' }}>Campus Scanner Fleet</span>
                <strong style={{ color: lockdownFleetSummary.offline > 0 || lockdownFleetSummary.pending > 0 ? '#b45309' : '#25231f', fontSize: '0.78rem', textAlign: 'right' }}>
                  {lockdownFleetSummary.loading
                    ? 'Checking scanners…'
                    : lockdownFleetSummary.error
                      ? lockdownFleetSummary.error
                      : lockdownFleetSummary.total > 0
                        ? `${lockdownFleetSummary.online} Confirmed · ${lockdownFleetSummary.offline} Offline · ${lockdownFleetSummary.pending} Pending`
                        : '0 External Scanners (Web/Mobile Paused)'}
                </strong>
              </div>
              <div className="golden-os-list-row" style={{ cursor: 'default' }}>
                <span style={{ color: '#696358', fontSize: '0.82rem' }}>Account</span>
                <strong style={{ color: '#25231f', fontSize: '0.82rem', textTransform: 'capitalize' }}>
                  {currentUser?.name || currentUser?.email || userRole}
                </strong>
              </div>
              <div className="golden-os-list-row" style={{ cursor: 'default' }}>
                <span style={{ color: '#696358', fontSize: '0.82rem' }}>Campus</span>
                <strong style={{ color: '#785927', fontSize: '0.82rem' }}>
                  {currentUser?.institution_name || tenantBranding?.name || 'Smart Attendance'}
                </strong>
              </div>
            </div>

            {policyMessage && policyMessage !== 'Campus policy saved.' && (() => {
              const isAlert = policyMessage.toLowerCase().includes('still locked') ||
                policyMessage.toLowerCase().includes('unable') ||
                policyMessage.toLowerCase().includes('error');
              return (
                <div
                  role="status"
                  style={{
                    padding: '9px 12px',
                    borderRadius: '10px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    background: isAlert ? '#fef2f2' : '#faf5ea',
                    border: `1px solid ${isAlert ? '#fecaca' : '#e4d8bd'}`,
                    color: isAlert ? '#b91c1c' : '#6e4e1c',
                  }}
                >
                  {policyMessage}
                </div>
              );
            })()}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {userRole === 'admin' && (
                <button
                  type="button"
                  className="golden-os-primary-action"
                  style={{ width: '100%', justifyContent: 'center' }}
                  disabled={savingPolicy || checkingLockdownStatus}
                  onClick={() => {
                    playCyberSound('click');
                    saveCampusPolicy({ locked: false });
                  }}
                >
                  {savingPolicy ? 'Restoring access…' : 'Restore Campus Access'}
                </button>
              )}

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  className="golden-os-feedback-filter-btn"
                  style={{ flex: 1, justifyContent: 'center', padding: '10px 12px', opacity: checkingLockdownStatus ? 0.7 : 1 }}
                  disabled={checkingLockdownStatus || savingPolicy}
                  onClick={async () => {
                    playCyberSound('click');
                    if (isDemoMode) {
                      setPolicyMessage('Campus is still locked by administrator.');
                      return;
                    }
                    setCheckingLockdownStatus(true);
                    setPolicyMessage('Checking campus status…');
                    try {
                      const res = await fetch(`${API_BASE_URL}/settings/campus-policy`, {
                        headers: { Authorization: `Bearer ${token}` },
                        cache: 'no-store'
                      });
                      if (!res.ok) {
                        setPolicyMessage(`Unable to check campus status (HTTP ${res.status}).`);
                        return;
                      }
                      const pol = await res.json().catch(() => null);
                      const stillLocked = Boolean(pol?.locked);
                      setLockdownActive(stillLocked);
                      if ('allow_sunday_attendance' in (pol || {})) {
                        setAllowSundayAttendance(Boolean(pol.allow_sunday_attendance));
                      }
                      if (stillLocked) {
                        setPolicyMessage('Campus is still locked by administrator.');
                      } else {
                        setPolicyMessage('');
                      }
                    } catch {
                      setPolicyMessage('Unable to reach server. Please check connection and retry.');
                    } finally {
                      setCheckingLockdownStatus(false);
                    }
                  }}
                >
                  {checkingLockdownStatus ? 'Checking…' : 'Check Status'}
                </button>
                <button
                  type="button"
                  className="golden-os-feedback-filter-btn"
                  style={{ flex: 1, justifyContent: 'center', padding: '10px 12px', color: '#dc2626', borderColor: '#fecaca', background: '#fef2f2' }}
                  onClick={() => handleLogout()}
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>
    );
  }
  if (!token || pendingPasswordResetToken) {
    return (
      <LoginPortal
        loginRole={loginRole}
        setLoginRole={setLoginRole}
        loginEmail={loginEmail}
        setLoginEmail={setLoginEmail}
        loginPassword={loginPassword}
        setLoginPassword={setLoginPassword}
        loginWorkspaceSlug={loginWorkspaceSlug}
        setLoginWorkspaceSlug={setLoginWorkspaceSlug}
        authError={authError}
        onClearAuthError={() => setAuthError('')}
        onTenantSwitch={switchTenant}
        isLoading={isLoading}
        isWakingOnSubmit={isWakingOnSubmit}
        serverWarmingUp={serverWarmingUp}
        onWakeServer={async () => {
          const ok = await wakeBackend(API_BASE_URL, 45000);
          if (ok) setServerWarmingUp(false);
        }}
        onSubmit={handleLogin}
        onSsoLogin={handleSsoLogin}
        onExploreGuest={handleExploreGuest}
        initialResetToken={pendingPasswordResetToken}
        onClearInitialResetToken={() => {
          setPendingPasswordResetToken('');
          if (token) handleLogout();
        }}
      />
    );
  }

  // Dashboard Main View
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', width: '100%' }}>
      {/* ===== VIRTUAL ID CARD MODAL ===== */}
      {showVirtualId && (
        <VirtualIdCardModal
          currentUser={currentUser}
          token={token}
          API_BASE_URL={API_BASE_URL}
          onClose={() => setShowVirtualId(false)}
        />
      )}
      {showQrScannerModal && (
        <QrScannerModal
          period={sessionPeriod}
          geofenceEnabled={settingsGeoEnabled}
          token={token}
          API_BASE_URL={API_BASE_URL}
          selectedSubjectId={selectedSubjectId}
          subjects={subjects}
          onClose={() => setShowQrScannerModal(false)}
          onStudentCheckedIn={(student) => {
            const timeStr = sessionActive ? sessionPeriod : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const dateStr = sessionActive ? sessionDate.split('-').reverse().join('/') : `${String(new Date().getDate()).padStart(2, '0')}/${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;
            
            setRecognizedStudents((prev) => {
              if (prev.some((s) => s.id === student.id)) return prev;
              return [{
                id: student.id,
                name: student.name,
                roll: student.roll,
                dep: student.dep,
                time: timeStr,
                date: dateStr,
                status: 'Present',
              }, ...prev];
            });
            fetchStats();
            fetchLogs();
            if (window.speechSynthesis) {
              const utterance = new SpeechSynthesisUtterance(`Attendance marked for ${student.name}`);
              window.speechSynthesis.speak(utterance);
            }
          }}
          playCyberSound={playCyberSound}
          addDiagnosticLog={addDiagnosticLog}
        />
      )}
      {showKioskModal && (
        <ClassroomKioskModal
          isOpen={showKioskModal}
          onClose={() => setShowKioskModal(false)}
          token={token}
          currentUser={currentUser}
          selectedSubjectId={selectedSubjectId}
          sessionDate={sessionDate}
          sessionPeriod={sessionPeriod}
          onStudentCheckedIn={(student) => {
            const timeStr = sessionActive ? sessionPeriod : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const dateStr = sessionActive ? sessionDate.split('-').reverse().join('/') : `${String(new Date().getDate()).padStart(2, '0')}/${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;
            setRecognizedStudents((prev) => {
              if (prev.some((s) => s.id === student.id || s.roll === student.roll)) return prev;
              return [{
                id: student.id,
                name: student.name,
                roll: student.roll,
                dep: student.dep || student.department,
                time: timeStr,
                date: dateStr,
                status: 'Present',
              }, ...prev];
            });
            fetchStats();
            fetchLogs();
          }}
          playCyberSound={playCyberSound}
          addDiagnosticLog={addDiagnosticLog}
        />
      )}
      {showSmartCardModal && (
        <SmartCardNfcModal
          isOpen={showSmartCardModal}
          onClose={() => setShowSmartCardModal(false)}
          token={token}
          selectedSubjectId={selectedSubjectId}
          sessionDate={sessionDate}
          sessionPeriod={sessionPeriod}
          onStudentCheckedIn={(student) => {
            const timeStr = sessionActive ? sessionPeriod : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const dateStr = sessionActive ? sessionDate.split('-').reverse().join('/') : `${String(new Date().getDate()).padStart(2, '0')}/${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;
            setRecognizedStudents((prev) => {
              if (prev.some((s) => s.id === student.id || s.roll === student.roll)) return prev;
              return [{
                id: student.id,
                name: student.name,
                roll: student.roll,
                dep: student.dep || student.department,
                time: timeStr,
                date: dateStr,
                status: 'Present',
              }, ...prev];
            });
            fetchStats();
            fetchLogs();
          }}
          playCyberSound={playCyberSound}
          addDiagnosticLog={addDiagnosticLog}
        />
      )}
      {isDemoMode && (
        <div style={{
          background: 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)',
          color: '#000000',
          padding: '8px 16px',
          fontSize: '0.8rem',
          fontWeight: 800,
          textAlign: 'center',
          letterSpacing: '0.08em',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          boxShadow: '0 4px 15px rgba(245, 158, 11, 0.25)',
          zIndex: 9999,
          position: 'relative',
          fontFamily: 'monospace'
        }}>
          <span>⚠️ SIMULATION ACCESS MATRIX ACTIVE • LOCAL GUEST SANDBOX • REAL RECORDS PRESERVED</span>
        </div>
      )}
      <div className="app-container app-with-fx">

      {/* In-App Update Banner & Download Toast */}
      <UpdateNotification
        updateAvailable={updateAvailable}
        updateDismissed={updateDismissed}
        setUpdateDismissed={setUpdateDismissed}
        setUpdateAvailable={setUpdateAvailable}
        updateDownloadedToast={updateDownloadedToast}
        setUpdateDownloadedToast={setUpdateDownloadedToast}
        serverLatestVersion={serverLatestVersion}
        isMobileView={isMobileView}
      />

      {/* Welcome & Onboarding modals permanently disabled */}

      <OfflineBanner />

      {/* ===== FULLSCREEN SCANNER MODAL ===== */}
      {showScannerModal && (
        <div id="scanner-modal-overlay" className="clean-camera-overlay">
          <div className="clean-camera-inner">
            {/* Modal Floating Header */}
            <div className="clean-camera-header">
              <button
                onClick={() => {
                  if (scannerBackRef.current) scannerBackRef.current(false);
                  else {
                    stopAttendanceCam();
                    setShowScannerModal(false);
                    setSessionActive(false);
                    setActiveTab('attendance');
                  }
                }}
                className="clean-back-btn"
                aria-label="Go back"
              >
                <ArrowLeft size={22} color="#fff" />
              </button>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <h1 className="clean-scanner-title">Face Attendance</h1>
              </div>

              {/* Floating Camera Controls (Right) */}
              <div className="clean-scanner-top-controls">
                {/* Liveness / Eye Blink Security Control (Line across eye when OFF, illuminated green when ON) */}
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    try { playCyberSound('click'); } catch (_) {}
                    setScannerPolicyMessage('');
                    const prevBypass = livenessBypassRef.current;
                    const nextBypass = !prevBypass;
                    // Optimistic 0ms UI + scanner update so single tap always responds immediately
                    setLivenessBypass(nextBypass);
                    livenessBypassRef.current = nextBypass;
                    livenessTokenRef.current = null;
                    eyeStateRef.current = 'open';
                    setEyeState('open');
                    setAttendanceError('');
                    if (nextBypass) {
                      livenessStatusRef.current = 'verified';
                      setLivenessStatus('verified');
                      setLivenessMessage('Instant face scan active (Liveness off)');
                      setScanStatus('Scanning...');
                      addDiagnosticLog('Liveness verification: BYPASSED (Instant scan active)');
                      if (attendanceActive && !recognitionBusyRef.current && (lastLandmarksRef.current?.length || lastFaceDetectedRef.current)) {
                        triggerFaceRecognition();
                      }
                    } else {
                      livenessStatusRef.current = 'verifying';
                      setLivenessStatus('verifying');
                      setLivenessMessage('Please blink your eyes to verify.');
                      setScanStatus('Blink to verify');
                      addDiagnosticLog('Liveness verification: ACTIVE (Blink pattern required)');
                    }
                    if ((userRole === 'admin' || userRole === 'teacher') && !isDemoMode) {
                      saveCampusPolicy({ strict_liveness: !nextBypass }).then((saved) => {
                        if (!saved) {
                          setLivenessBypass(prevBypass);
                          livenessBypassRef.current = prevBypass;
                          setScannerPolicyMessage('Blink setting could not be saved. Tap the eye button to retry.');
                        }
                      });
                    }
                  }}
                  className={`clean-camera-icon-btn ${!livenessBypass ? 'is-liveness-active' : 'is-liveness-off'}`}
                  title={livenessBypass ? 'Liveness blink check is OFF — click to activate' : 'Liveness blink check is ON — click to turn off'}
                  aria-label={livenessBypass ? 'Activate Eye Blink Check' : 'Deactivate Eye Blink Check'}
                  aria-pressed={!livenessBypass}
                >
                  {livenessBypass ? (
                    <EyeOff size={18} color="rgba(255, 255, 255, 0.45)" />
                  ) : (
                    <Eye size={18} color="#34d399" />
                  )}
                </button>

                {/* Flip Camera Icon Button */}
                {(attendanceActive || scannerBootActive) && (
                  <button
                    type="button"
                    onClick={toggleAttendanceCameraFacing}
                    className="clean-camera-icon-btn"
                    title="Switch Front/Back Camera"
                    aria-label="Switch Camera"
                  >
                    <SwitchCamera size={17} />
                  </button>
                )}

                {/* Stop / Start Camera Button */}
                <button
                  type="button"
                  onClick={() => {
                    try {
                      playCyberSound('click');
                    } catch (_) {}
                    if (attendanceActive || scannerBootActive) {
                      stopAttendanceCam();
                    } else {
                      startAttendanceCam();
                    }
                  }}
                  className="clean-camera-toggle"
                  style={{
                    borderColor: (attendanceActive || scannerBootActive) ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.4)',
                    background: (attendanceActive || scannerBootActive) ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                    color: '#ffffff',
                  }}
                  title="Toggle Camera"
                >
                  <Camera size={15} color={(attendanceActive || scannerBootActive) ? '#f87171' : '#34d399'} />
                  <span>{(attendanceActive || scannerBootActive) ? 'Stop' : 'Start'}</span>
                </button>
              </div>
            </div>

            {/* Floating State Status Bar (Directly below header) */}
            <div className={`clean-scanner-state-bar state-${scannerStateInfo.type}`}>
              {scannerStateInfo.icon}
              <span>{scannerStateInfo.text}</span>
            </div>

            {/* Camera Viewport */}
            <div className={`clean-camera-viewport ${scannedStudent ? (scannedStudent.already_marked || scannedStudent.status === 'Already Marked' ? 'scanner-already-border' : 'scanner-verified-border') : (attendanceError ? 'scanner-failed-border' : '')}`}>
              {/* Corner brackets overlay - clean HUD */}
              <CameraAttractHud
                active={attendanceActive}
                mode="attendance"
                livenessStatus={
                  scannedStudent
                    ? 'verified'
                    : (scannerStateInfo?.type === 'failed' || attendanceError)
                      ? 'failed'
                      : (scannerStateInfo?.type === 'recognizing' || livenessStatus === 'verified')
                        ? 'matching'
                        : livenessStatus
                }
                isAlreadyMarked={Boolean(scannedStudent?.already_marked || scannedStudent?.status === 'Already Marked')}
                qualityHint={scannerQualityHint}
                clean={true}
              />

              {/* Video or Image element based on cameraSource */}
              {cameraScanSettings?.cameraSource === 'external' ? (
                <img
                  ref={attendanceImageRef}
                  src={(attendanceActive || scannerBootActive) ? cameraScanSettings.externalIpUrl : ''}
                  crossOrigin="anonymous"
                  className={scannerBootActive ? 'scanner-video-booting' : ''}
                  style={{
                    width: '100%', height: '100%', objectFit: 'cover',
                    transform: (attendanceFacingMode === 'user' && cameraScanSettings.mirrorPreview !== false) ? 'scaleX(-1)' : 'none',
                    display: (attendanceActive || scannerBootActive) ? 'block' : 'none',
                  }}
                  onLoad={() => {
                    if (scannerBootActive) {
                      handleScannerBootComplete();
                    }
                  }}
                  onError={() => {
                    setScannerBootActive(false);
                    setAttendanceError('Failed to load WiFi IP Camera feed. Please verify the URL and connection.');
                    setScanStatus('Camera Error');
                  }}
                />
              ) : (
                <video
                  ref={attendanceVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={scannerBootActive ? 'scanner-video-booting' : ''}
                  style={{
                    width: '100%', height: '100%', objectFit: 'cover',
                    transform: (attendanceFacingMode === 'user' && cameraScanSettings.mirrorPreview !== false) ? 'scaleX(-1)' : 'none',
                    display: (attendanceActive || scannerBootActive) ? 'block' : 'none',
                  }}
                />
              )}

              <canvas
                ref={attendanceCanvasRef}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: (attendanceFacingMode === 'user' && cameraScanSettings.mirrorPreview !== false) ? 'scaleX(-1)' : 'none',
                  pointerEvents: 'none',
                  zIndex: 6,
                  display: attendanceActive && cameraScanSettings.autoFocusBox !== false ? 'block' : 'none',
                }}
              />

              {/* ===== NAMED FACE RECOGNITION OVERLAY ===== */}
              {serverRecognizedFaces && serverRecognizedFaces.faces && serverRecognizedFaces.faces.map((face, idx) => {
                if (!face.box) return null;
                if (!face.newly_marked) return null;
                const containerWidth = 640;
                const containerHeight = 480;
                const boxLeft = `${(face.box[0] / (serverRecognizedFaces.captureWidth || containerWidth)) * 100}%`;
                const boxTop = `${(face.box[1] / (serverRecognizedFaces.captureHeight || containerHeight)) * 100}%`;
                const boxWidth = `${(face.box[2] / (serverRecognizedFaces.captureWidth || containerWidth)) * 100}%`;
                const boxHeight = `${(face.box[3] / (serverRecognizedFaces.captureHeight || containerHeight)) * 100}%`;
                const themeColor = '#10b981';

                return (
                  <div key={idx} style={{
                    position: 'absolute',
                    left: boxLeft,
                    top: boxTop,
                    width: boxWidth,
                    height: boxHeight,
                    zIndex: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    animation: 'scaleIn 0.25s ease-out',
                    pointerEvents: 'none',
                  }}>
                    <div style={{
                      position: 'absolute',
                      top: '105%',
                      whiteSpace: 'nowrap',
                      background: 'rgba(16, 185, 129, 0.92)',
                      border: `1px solid ${themeColor}`,
                      borderRadius: '6px',
                      padding: '4px 10px',
                      backdropFilter: 'blur(8px)',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                    }}>
                      <span style={{
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: '0.8rem',
                        letterSpacing: '0.05em',
                      }}>
                        {face.name ? face.name.toUpperCase() : 'IDENTIFIED'}
                      </span>
                      <span style={{
                        color: 'rgba(255,255,255,0.9)',
                        fontSize: '0.65rem',
                        marginTop: '2px',
                      }}>
                        {face.confidence ? `${face.confidence}%` : ''} · PRESENT
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Camera Offline / Click to Start View */}
              {!attendanceActive && !scannerBootActive && (
                <div className="clean-offline-placeholder">
                  {scanStatus === 'Camera Error' || attendanceError ? (
                    <>
                      <AlertCircle size={36} color="#ef4444" />
                      <p style={{ color: '#ef4444', fontSize: '0.82rem', fontWeight: 600, margin: '8px 0 0' }}>
                        {attendanceError || 'CAMERA CONNECTION ERROR'}
                      </p>
                      <button
                        onClick={startAttendanceCam}
                        className="btn-primary"
                        style={{ marginTop: '12px' }}
                      >
                        Retry Camera
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="clean-spinner" />
                      <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.82rem', fontWeight: 500, margin: '8px 0 0' }}>
                        INITIALIZING CAMERA...
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Floating Card: Structured Scanner Receipt when verified, or Instruction Pill / Fallbacks */}
            {scannedStudent ? (
              <ScannerSuccessReceipt
                student={scannedStudent}
                lang={appLang}
                onDismiss={dismissScannedStudent}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', alignItems: 'center' }}>
                <div className="scanner-instruction-pill">
                  <div
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      backgroundColor: attendanceError ? '#ef4444' : livenessStatus === 'verified' ? '#10b981' : '#987235',
                      flexShrink: 0
                    }}
                  />
                  <p className="scanner-instruction-text">
                    {savingPolicy ? 'Saving blink setting…' : scannerPolicyMessage ? scannerPolicyMessage : attendanceError
                      ? attendanceError
                      : livenessMessage && attendanceActive 
                        ? livenessMessage 
                        : "Position your face in the center"}
                  </p>
                </div>
                {attendanceError && (
                  <ScannerFallbackOptions
                    onManualMark={() => {
                      setShowScannerModal(false);
                      setIsManualAttendanceOpen(true);
                    }}
                    onQrScan={() => {
                      alert('QR Mode: Please present student QR identity badge.');
                    }}
                    lang={appLang}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
      
      {/* Mobile Sidebar Backdrop */}
      {isMobileView && mobileSidebarOpen && (
        <div 
          className="sidebar-backdrop" 
          onClick={() => setMobileSidebarOpen(false)} 
        />
      )}

      {/* Sidebar navigation (Desktop rail + Mobile slide-over drawer) */}
      <aside 
        className={`sidebar ${mobileSidebarOpen ? 'open' : ''}`}
        style={{
          overflowY: 'auto',
          overflowX: 'hidden',
          maxHeight: '100vh',
          display: 'flex',
          flexDirection: 'column'
        }}
        onClick={(e) => {
          if (e.target.closest('.nav-item')) {
            setMobileSidebarOpen(false);
          }
        }}
      >
        {/* Compact Golden Gate Profile Strip */}
        {currentUser && (
          <button
            type="button"
            className={`golden-sidebar-profile ${activeTab === 'student-profile' ? 'is-active' : ''}`}
            onClick={() => { setActiveTab('student-profile'); playCyberSound('click'); setMobileSidebarOpen(false); }}
            title="Open My Profile"
          >
            {currentUser.profile_pic ? (
              <img
                src={currentUser.profile_pic}
                alt={currentUser.name}
                style={{ width: '30px', height: '30px', borderRadius: '999px', objectFit: 'cover', border: '1.5px solid #916d30', flexShrink: 0 }}
              />
            ) : (
              <div style={{ width: '30px', height: '30px', borderRadius: '999px', background: 'linear-gradient(135deg, #8c672a, #5c4218)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.78rem', flexShrink: 0 }}>
                {(currentUser.name || currentUser.email || 'U').charAt(0).toUpperCase()}
              </div>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ color: '#2b2112', fontSize: '0.88rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.25 }}>
                {currentUser.name || currentUser.email}
              </div>
            </div>
            <ChevronRight size={14} style={{ color: '#9e8a64', flexShrink: 0 }} />
          </button>
        )}

        <ul className="nav-links" style={{ flex: 1 }}>
          {userRole === 'student' ? (
            <>
              <div className="golden-sidebar-group">
                <div className="nav-section-title">Portal</div>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'student-attendance' ? 'active' : ''}`}
                    onClick={() => { navigateToTab('student-attendance'); }}
                  >
                    <AppleIconBadge icon={TrendingUp} tone="blue" size={26} iconSize={14} />
                    <span>My Attendance</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'calendar' ? 'active' : ''}`}
                    onClick={() => { navigateToTab('calendar'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Calendar} tone="orange" size={26} iconSize={14} />
                    <span>Academic Calendar</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'broadcast' ? 'active' : ''}`}
                    onClick={() => { navigateToTab('broadcast'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Megaphone} tone="pink" size={26} iconSize={14} />
                    <span>Campus Notices</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'student-profile' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('student-profile'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Users} tone="teal" size={26} iconSize={14} />
                    <span>My Profile</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'ai-assistant' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('ai-assistant'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Bot} tone="purple" size={26} iconSize={14} />
                    <span>AI Assistant</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
              </div>
            </>
          ) : (
            <>
              {/* CORE SECTION */}
              <div className="golden-sidebar-group">
                <div className="nav-section-title">Core</div>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('dashboard'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={TrendingUp} tone="blue" size={26} iconSize={14} />
                    <span>Dashboard</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'attendance' ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab('attendance');
                      setMobileSidebarOpen(false);
                      playCyberSound('click');
                      if (sessionActive) {
                        setShowScannerModal(true);
                      }
                    }}
                  >
                    <AppleIconBadge icon={Video} tone="green" size={26} iconSize={14} />
                    <span>Face Attendance</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'logs' ? 'active' : ''}`}
                    onClick={() => { navigateToTab('logs'); }}
                  >
                    <AppleIconBadge icon={FileSpreadsheet} tone="teal" size={26} iconSize={14} />
                    <span>Attendance Logs</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'students' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('students'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Users} tone="indigo" size={26} iconSize={14} />
                    <span>Students</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                {userRole === 'admin' && (
                  <li>
                    <button
                      className={`nav-item ${activeTab === 'teachers' ? 'active' : ''}`}
                      onClick={() => { setActiveTab('teachers'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                    >
                      <AppleIconBadge icon={Users} tone="purple" size={26} iconSize={14} />
                      <span>Teachers</span>
                      <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                    </button>
                  </li>
                )}
              </div>

              {/* MANAGEMENT SECTION */}
              <div className="golden-sidebar-group">
                <div className="nav-section-title">Management</div>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'calendar' ? 'active' : ''}`}
                    onClick={() => { navigateToTab('calendar'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Calendar} tone="orange" size={26} iconSize={14} />
                    <span>Academic Calendar</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'broadcast' ? 'active' : ''}`}
                    onClick={() => { navigateToTab('broadcast'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Megaphone} tone="pink" size={26} iconSize={14} />
                    <span>Campus Notices</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'reports' ? 'active' : ''}`}
                    onClick={() => { navigateToTab('reports'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={BookOpen} tone="green" size={26} iconSize={14} />
                    <span>Reports & Alerts</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                {(userRole === 'admin' || userRole === 'teacher') && (
                  <li>
                    <button
                      className={`nav-item ${activeTab === 'disputes' ? 'active' : ''}`}
                      onClick={() => { navigateToTab('disputes'); }}
                    >
                      <AppleIconBadge icon={ShieldAlert} tone="red" size={26} iconSize={14} />
                      <span>Disputes & Requests</span>
                      <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                    </button>
                  </li>
                )}
              </div>

              {/* SYSTEM SECTION */}
              <div className="golden-sidebar-group">
                <div className="nav-section-title">System & Settings</div>
                {(userRole === 'admin' || userRole === 'teacher') && (
                  <li>
                    <button
                      className={`nav-item ${activeTab === 'control' || activeTab === 'all-features' ? 'active' : ''}`}
                      onClick={() => { navigateToTab('control'); setMobileSidebarOpen(false); }}
                    >
                      <AppleIconBadge icon={LayoutGrid} tone="indigo" size={26} iconSize={14} />
                      <span>Control Center</span>
                      <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                    </button>
                  </li>
                )}
                {(userRole === 'admin' || userRole === 'teacher' || userRole === 'student') && (
                  <li>
                    <button
                      className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
                      onClick={() => { navigateToTab('settings'); setMobileSidebarOpen(false); }}
                    >
                      <AppleIconBadge icon={ShieldCheck} tone="slate" size={26} iconSize={14} />
                      <span>{userRole === 'student' ? 'Settings & Status' : 'System Settings'}</span>
                      <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                    </button>
                  </li>
                )}
                <li>
                  <button
                    className={`nav-item ${activeTab === 'student-profile' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('student-profile'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Users} tone="teal" size={26} iconSize={14} />
                    <span>My Profile</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
                <li>
                  <button
                    className={`nav-item ${activeTab === 'ai-assistant' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('ai-assistant'); setMobileSidebarOpen(false); playCyberSound('click'); }}
                  >
                    <AppleIconBadge icon={Bot} tone="purple" size={26} iconSize={14} />
                    <span>AI Assistant</span>
                    <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </button>
                </li>
              </div>
            </>
          )}
        </ul>

        {/* Footer Actions */}
        <div className="golden-sidebar-footer">
          <button
            onClick={() => navigateToTab('about')}
            className={`nav-item ${activeTab === 'about' ? 'active' : ''}`}
            style={{
              width: '100%',
              border: activeTab === 'about' ? '1px solid #785927' : '1px solid #e2d4b4',
              background: activeTab === 'about' ? 'linear-gradient(135deg, #785927 0%, #5e441b 100%)' : 'rgba(255, 255, 255, 0.92)',
              color: activeTab === 'about' ? '#ffffff' : '#5c4218',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              borderRadius: '12px',
              padding: '9px 12px',
              fontWeight: 600,
              fontSize: '0.84rem'
            }}
          >
            <AppleIconBadge icon={Info} tone="blue" size={24} iconSize={13} />
            <span>About System</span>
          </button>

          <button
            onClick={() => { setMobileSidebarOpen(false); handleLogout(); }}
            className="nav-item"
            style={{
              width: '100%',
              border: '1px solid #f2c6c6',
              background: '#fff5f5',
              color: '#b91c1c',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              borderRadius: '12px',
              padding: '9px 12px',
              fontWeight: 700,
              fontSize: '0.84rem'
            }}
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Panel */}
      <main
        className="main-content"
        onClickCapture={(e) => {
          if (!e.target?.closest?.('.back-icon-btn')) {
            swipeOnlyNavRef.current = false;
          }
        }}
        onTouchStart={(e) => {
          if (typeof window === 'undefined' || window.innerWidth > 1024 || !token || !userRole) return;
          if (e.touches.length !== 1) return;
          const target = e.target;
          if (target?.closest?.('input, textarea, select, [contenteditable="true"], [data-no-swipe], table, .weekly-timetable-scroll')) return;
          dockSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
        }}
        onTouchEnd={(e) => {
          const start = dockSwipeRef.current;
          dockSwipeRef.current = null;
          if (!start || !e.changedTouches?.[0]) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          const dt = Date.now() - start.t;
          if (dt > 600 || Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.55) return;

          const dockOrder = userRole === 'student'
            ? ['student-attendance', 'settings', 'ai-assistant', 'student-profile']
            : ['dashboard', 'students', 'attendance', 'settings', 'control'];
          const normalizedTab =
            userRole !== 'student' && ['all-features', 'reports', 'session-history', 'teachers'].includes(activeTab)
              ? 'control'
              : activeTab;
          const currentIdx = dockOrder.indexOf(normalizedTab);
          if (currentIdx === -1) return;

          const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
          if (nextIdx >= 0 && nextIdx < dockOrder.length) {
            swipeOnlyNavRef.current = true;
            playCyberSound('click');
            navigateToTab(dockOrder[nextIdx]);
          }
        }}
      >
        {/* Header */}
        <header className={`flex-between header-container ${activeTab === 'ai-assistant' ? 'hide-on-mobile' : ''}`} style={{ marginBottom: activeTab === 'ai-assistant' ? '8px' : '16px' }}>
          <div className="header-title-area" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
              {((tabHistoryRef.current.length > 0 && activeTab !== 'dashboard' && activeTab !== 'student-attendance') || ((activeTab === 'student-attendance' || (activeTab === 'dashboard' && userRole === 'student')) && studentRoute !== null) || (activeTab === 'student-profile' && profileSection !== null) || (activeTab === 'settings' && activeSubSetting !== null) || (activeTab === 'dashboard' && activeDashboardSubTab !== null) || (activeTab === 'students' && (showAddModal || showEditStudentModal)) || (activeTab === 'teachers' && (teacherFormView !== 'list' || subjectFormView !== 'list' || showScheduleForm)) || (activeTab === 'logs' && (selectedAuditLog !== null || routeLogId !== null)) || ['face-review', 'disputes', 'devices', 'calendar', 'interventions', 'lms', 'payroll', 'session-history', 'broadcast', 'logs', 'reports', 'about', 'notifications', 'manual-register'].includes(activeTab)) && (
                <button
                  type="button"
                  onClick={handleNavigateBack}
                  className="back-icon-btn active-haptic"
                  style={{
                    width: '36px',
                    height: '36px',
                    minWidth: '36px',
                    borderRadius: '10px',
                    border: '1px solid #e4dfd5',
                    background: '#ffffff',
                    color: '#25231f',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                    boxShadow: '0 1px 2px rgba(0,0,0,0.04)'
                  }}
                  title="Go Back"
                  aria-label="Go Back"
                >
                  <ArrowLeft size={18} />
                </button>
              )}
              <div className={activeTab === 'ai-assistant' ? 'hide-on-mobile' : ''} style={{ flex: 1, minWidth: 0 }}>
                <h1 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, wordBreak: 'normal' }}>
                  {activeTab === 'dashboard' && (() => {
                    if (userRole === 'student') return getStudentRouteTitle(studentRoute);
                    if (activeDashboardSubTab === 'metrics' || activeDashboardSubTab === 'telemetry') return 'Attendance Metrics';
                    if (activeDashboardSubTab === 'trends' || activeDashboardSubTab === 'radar') return 'Attendance Trends';
                    if (activeDashboardSubTab === 'diagnostics') return 'System Diagnostics';
                    if (activeDashboardSubTab === 'feedback' && userRole === 'admin') return 'User Feedback';
                    if (activeDashboardSubTab === 'feedback' || activeDashboardSubTab === 'share-feedback') {
                      return dashboardFeedbackDetail ? 'Feedback Details' : 'Feedback & Reviews';
                    }
                    return 'Dashboard';
                  })()}
                  {activeTab === 'students' && (
                    showAddModal ? 'Register Student' : (showEditStudentModal && editingStudent ? editingStudent.name : 'Student Directory')
                  )}
                  {activeTab === 'teachers' && (() => {
                    if (teachersSubTab === 'directory') {
                      if (teacherFormView === 'register') return 'Register Teacher';
                      if (teacherFormView === 'detail' && editingTeacher) return editingTeacher.name;
                    } else if (teachersSubTab === 'subjects') {
                      if (subjectFormView === 'register') return 'Register Subject';
                      if (subjectFormView === 'detail' && selectedSubjectDetail) return selectedSubjectDetail.name;
                    } else if (teachersSubTab === 'planner' && showScheduleForm) {
                      return newSchedule?.id ? 'Edit Schedule' : 'New Schedule';
                    }
                    return 'Teacher Directory';
                  })()}
                  {activeTab === 'logs' && (() => {
                    const activeLog = selectedAuditLog || (routeLogId != null ? findLogByRouteId(filteredLogs, routeLogId) : null);
                    return activeLog?.name || (routeLogId != null ? `Record #${routeLogId}` : 'Attendance Logs');
                  })()}
                  {activeTab === 'attendance' && 'Take Attendance'}
                  {activeTab === 'manual-register' && 'Manual Register'}
                  {activeTab === 'reports' && (() => {
                    if (reportRoute?.mode === 'controls') return 'Report Controls & Exports';
                    if (reportRoute?.mode === 'detail') {
                      return reportRoute.item?.name ||
                        reportData.students?.find(s => String(s.id) === String(reportRoute.id))?.name ||
                        `Student Report #${reportRoute.id}`;
                    }
                    return 'Reports & Analytics';
                  })()}
                  {activeTab === 'session-history' && (() => {
                    if (!sessionHistoryRoute) return 'Session History';
                    const slotPart = sessionHistoryRoute.split('|')[1] || '';
                    return (getPeriodSlotLabel ? getPeriodSlotLabel(slotPart) : slotPart) || 'Session Register';
                  })()}
                  {activeTab === 'disputes' && (() => {
                    if (disputeRoute?.mode === 'detail') {
                      return disputeRoute.item?.student_name ||
                        disputesQueue.find(d => String(d.id) === String(disputeRoute.id))?.student_name ||
                        `Dispute #${disputeRoute.id}`;
                    }
                    return 'Attendance Disputes';
                  })()}
                  {activeTab === 'face-review' && (
                    faceReviewRoute?.mode === 'detail'
                      ? (faceReviewRoute.item?.candidate_name || `Review #${faceReviewRoute.id}`)
                      : 'Face Match Review'
                  )}
                  {activeTab === 'calendar' && (() => {
                    if (calendarRoute?.mode === 'schedule') return 'Institutional Schedule';
                    if (calendarRoute?.mode === 'analytics') return 'Protection Analytics';
                    if (calendarRoute?.mode === 'cancel') return 'Cancel Class Session';
                    if (calendarRoute?.mode === 'substitute') return 'Substitute Delegation';
                    if (calendarRoute?.mode === 'new') return 'Schedule Event';
                    if (calendarRoute?.mode === 'detail') {
                      return calendarRoute.item?.title ||
                        calendarEvents.find(e => String(e.id) === String(calendarRoute.id))?.title ||
                        `Event #${calendarRoute.id}`;
                    }
                    return 'Academic Calendar';
                  })()}
                  {activeTab === 'devices' && (() => {
                    if (deviceRoute?.mode === 'register') return 'Onboard Attendance Kiosk';
                    if (deviceRoute?.mode === 'detail') return deviceRoute.item?.name || `Device #${deviceRoute.id}`;
                    return 'External Hardware & Scanners';
                  })()}
                  {activeTab === 'interventions' && (() => {
                    if (interventionRoute?.mode === 'detail') return interventionRoute.item?.student_name || `Intervention #${interventionRoute.id}`;
                    return 'Attendance Interventions';
                  })()}
                  {activeTab === 'lms' && (() => {
                    if (lmsRoute === 'config') return 'LMS Provider Credentials';
                    if (lmsRoute === 'sync') return 'Sync Operations';
                    if (lmsRoute === 'history') return 'Sync Telemetry History';
                    return 'SIS & Enterprise LMS Sync';
                  })()}
                  {activeTab === 'payroll' && (() => {
                    if (payrollRoute?.mode === 'generate') return 'Generate Monthly Payroll';
                    if (payrollRoute?.mode === 'record') return payrollRoute.item?.staff_name || `Payroll #${payrollRoute.id}`;
                    if (payrollRoute?.mode === 'punch') return payrollRoute.item?.staff_name || `Punch Log #${payrollRoute.id}`;
                    return 'Staff Attendance & Payroll';
                  })()}
                  {activeTab === 'broadcast' && (() => {
                    if (broadcastRoute?.mode === 'create') return 'Publish Notice';
                    if (broadcastRoute?.mode === 'edit') return 'Edit Notice';
                    if (broadcastRoute?.mode === 'detail') {
                      return broadcastRoute.item?.title ||
                        broadcastsList.find(n => String(n.id) === String(broadcastRoute.id))?.title ||
                        `Notice #${broadcastRoute.id}`;
                    }
                    return 'Campus Notices';
                  })()}
                  {activeTab === 'student-attendance' && getStudentRouteTitle(studentRoute)}
                  {activeTab === 'student-profile' && (() => {
                    const pTitles = {
                      details: 'Personal Details',
                      edit: 'Edit Profile',
                      security: 'Change Password',
                      biometrics: 'Biometric Face Profile',
                      preferences: 'Interface & Audio',
                    };
                    return (profileSection && pTitles[profileSection]) || 'My Profile';
                  })()}
                  {activeTab === 'settings' && (() => {
                    if (!activeSubSetting) return 'Settings Directory';
                    if (settingsDetailRoute && settingsDetailRoute.sub === activeSubSetting) {
                      if (activeSubSetting === 'departments') {
                        if (settingsDetailRoute.mode === 'register') return 'Register Department';
                        return settingsDetailRoute.item?.name ||
                          departmentsList.find(d => String(d.id) === String(settingsDetailRoute.id))?.name ||
                          'Department Details';
                      }
                      if (activeSubSetting === 'leave_management') {
                        return settingsDetailRoute.item?.student_name ||
                          adminLeaveRequests.find(r => String(r.id) === String(settingsDetailRoute.id))?.student_name ||
                          'Leave Request';
                      }
                      if (activeSubSetting === 'multitenant') {
                        if (settingsDetailRoute.mode === 'register') return 'Register Institution';
                        return settingsDetailRoute.item?.name || 'Institution Details';
                      }
                      if (activeSubSetting === 'admins') {
                        if (settingsDetailRoute.mode === 'register') return 'Register Admin';
                        return settingsDetailRoute.item?.name ||
                          teachers.find(u => u.role === 'admin' && String(u.id) === String(settingsDetailRoute.id))?.name ||
                          'Administrator Details';
                      }
                      if (activeSubSetting === 'app_version') {
                        const avTitles = { status: 'Version & Sync Status', confirm: 'Confirm Installed Version' };
                        return avTitles[settingsDetailRoute.id] || 'App Version';
                      }
                      if (activeSubSetting === 'release_updates') {
                        const relTitles = {
                          beta: 'Owner Beta Rollout',
                          public: 'Public Update Banner',
                          publish: 'Build & Publish Version',
                          info: 'Current Release & Links',
                        };
                        return relTitles[settingsDetailRoute.id] || 'Release Console';
                      }
                      if (activeSubSetting === 'geofencing') {
                        const geoTitles = {
                          gps: 'GPS Geofence',
                          ip: 'Wi-Fi / IP Gate',
                          sunday: 'Sunday Holiday Policy',
                          lockdown: 'Campus Lockdown',
                        };
                        return geoTitles[settingsDetailRoute.id] || 'Campus Security';
                      }
                      if (activeSubSetting === 'advanced') {
                        const bioTitles = {
                          matching: 'Face Match Threshold',
                          liveness: 'Liveness & Blink',
                          diagnostics: 'AI & Diagnostics',
                        };
                        return bioTitles[settingsDetailRoute.id] || 'Face & Biometrics';
                      }
                    }
                    const subTitles = {
                      geofencing: 'Campus Security',
                      advanced: 'Face & Biometrics',
                      profile: 'My Profile & Credentials',
                      admins: 'Staff & Administrator Accounts',
                      departments: 'Departments & Branches',
                      leave_management: 'Leave Management',
                      app_version: 'App Version',
                      multitenant: 'Campus & Institution Registry',
                      release_updates: 'Release Console',
                      features_folder: 'Advanced Features',
                      enterprise: 'Enterprise Configuration',
                      extreme: 'Extreme Security Settings',
                      ideas150: 'Product Roadmap & Ideas',
                      features7: 'Enterprise 7 Suite',
                      new_features: 'Next-Gen Capabilities',
                      wellness: 'Student Wellness Portal',
                      ar_gamification: 'AR & Gamification Settings',
                      premium: 'Plan & Billing'
                    };
                    return subTitles[activeSubSetting] || 'System Settings';
                  })()}
                  {activeTab === 'ai-assistant' && 'AI Assistant'}
                  {activeTab === 'about' && 'About System'}
                  {activeTab === 'notifications' && (notificationRoute === 'preferences' ? 'Notification Preferences' : 'Notifications')}
                  {(activeTab === 'control' || activeTab === 'all-features') && 'Control Center'}
                </h1>
              </div>
            </div>

            {/* Web-only App Download Icon + Notification Bell + Dark Mode Toggle + Sidebar Menu — shown ONLY on main Home page (Admin/Teacher & Student) */}
            {((activeTab === 'dashboard' && activeDashboardSubTab === null) || (activeTab === 'student-attendance' && studentRoute === null)) && (
              <>
                {!isAppInstalled && (
                  <button
                    type="button"
                    className="app-download-header-btn"
                onClick={handleAppDownloadClick}
                aria-label="Download App"
                title="Install Desktop App / Download Android APK"
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderRadius: '10px',
                  width: '38px',
                  height: '38px',
                  padding: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  marginRight: '8px',
                  flexShrink: 0,
                  filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.2))',
                }}
              >
                <svg width="38" height="38" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="dlBgGrad" x1="10" y1="4" x2="54" y2="60" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#add43c" />
                      <stop offset="55%" stopColor="#92bd27" />
                      <stop offset="100%" stopColor="#729b17" />
                    </linearGradient>
                    <clipPath id="dlClip">
                      <rect x="2" y="2" width="60" height="58" rx="14" />
                    </clipPath>
                  </defs>
                  <rect x="2" y="4" width="60" height="58" rx="14" fill="#527010" opacity="0.35" />
                  <g clipPath="url(#dlClip)">
                    <rect x="2" y="2" width="60" height="58" rx="14" fill="url(#dlBgGrad)" />
                    <path
                      d="M38.5 13.5 L62 37 V60 H42.5 L31 48.5 L18 33.5 L26 24.5 Z"
                      fill="#5a7b12"
                      opacity="0.55"
                    />
                    <rect x="3.5" y="3.5" width="57" height="55" rx="12.5" stroke="#d5ef7b" strokeOpacity="0.45" strokeWidth="1.5" />
                    <path
                      d="M27.2 13.5h9.6c1.2 0 2.2 1 2.2 2.2v15.8h5.8c1.7 0 2.6 2 1.4 3.3L33.4 48.6c-.8.8-2 .8-2.8 0L17.8 34.8c-1.2-1.3-.3-3.3 1.4-3.3H25V15.7c0-1.2 1-2.2 2.2-2.2z"
                      fill="#ffffff"
                    />
                  </g>
                </svg>
              </button>
            )}
            {desktopInstallHint && (
              <div
                role="status"
                style={{
                  position: 'fixed',
                  top: '64px',
                  right: '16px',
                  zIndex: 9999,
                  maxWidth: '320px',
                  background: darkMode ? '#1e293b' : '#ffffff',
                  color: darkMode ? '#f8fafc' : '#0f172a',
                  border: darkMode ? '1px solid rgba(148, 163, 184, 0.3)' : '1px solid rgba(15, 23, 42, 0.14)',
                  borderRadius: '12px',
                  padding: '10px 12px',
                  boxShadow: '0 10px 28px rgba(0, 0, 0, 0.22)',
                  fontSize: '12.5px',
                  lineHeight: 1.45,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <span>{desktopInstallHint}</span>
                  <button
                    type="button"
                    onClick={() => setDesktopInstallHint('')}
                    aria-label="Close"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: '14px',
                      lineHeight: 1,
                      padding: '0 2px',
                    }}
                  >
                    ×
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => { setDesktopInstallHint(''); triggerApkDownload(); }}
                  style={{
                    alignSelf: 'flex-start',
                    background: 'rgba(114, 155, 23, 0.14)',
                    color: darkMode ? '#bef264' : '#4d7c0f',
                    border: '1px solid rgba(114, 155, 23, 0.35)',
                    borderRadius: '7px',
                    padding: '4px 9px',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Download Android APK
                </button>
              </div>
            )}
            <NotificationBell
              unreadCount={realtimeUnreadCount}
              onClick={() => navigateToTab('notifications')}
              playCyberSound={playCyberSound}
            />
            <button
              type="button"
              className="dark-mode-toggle-btn"
              onClick={() => {
                playCyberSound('click');
                setDarkMode(prev => !prev);
              }}
              aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              style={{
                background: darkMode
                  ? 'linear-gradient(145deg, #ffb340 0%, #ff9500 100%)'
                  : 'linear-gradient(145deg, #475569 0%, #1e293b 100%)',
                border: 'none',
                borderRadius: '10px',
                color: '#ffffff',
                width: '38px',
                height: '38px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                marginRight: '8px',
                transition: 'all 0.2s ease',
                flexShrink: 0,
                boxShadow: darkMode
                  ? '0 3px 8px rgba(255, 149, 0, 0.35), inset 0 1px 0 rgba(255,255,255,0.35)'
                  : '0 3px 8px rgba(15, 23, 42, 0.22), inset 0 1px 0 rgba(255,255,255,0.2)',
              }}
            >
              {darkMode ? <Sun size={18} strokeWidth={2.2} color="#ffffff" /> : <Moon size={18} strokeWidth={2.2} color="#ffffff" />}
            </button>

            <button 
              type="button"
              className="hamburger-btn" 
              onClick={() => {
                playCyberSound('click');
                triggerHaptic();
                setMobileSidebarOpen(prev => !prev);
              }}
              aria-label="Open Navigation Menu"
              title="Open Navigation Menu"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <line x1="3" y1="18" x2="21" y2="18"></line>
              </svg>
            </button>
              </>
            )}
          </div>
          
          <div className="header-actions">
            {/* Campus Broadcast & Notices Button for All Credentials */}
            <button 
              type="button"
              className="hover-elevate active-haptic"
              onClick={() => { playCyberSound('click'); navigateToTab('broadcast'); }}
              title={userRole === 'admin' ? "Campus Broadcast & Dispatch" : "Campus Notice Board & Official Circulars"}
              aria-label="Campus Notice Board"
              style={{
                padding: '7px 12px',
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.8rem',
                fontWeight: 600,
                background: activeTab === 'broadcast' ? '#faf5ea' : 'rgba(255, 255, 255, 0.95)',
                border: activeTab === 'broadcast' ? '1.5px solid #785927' : '1px solid #cfc8ba',
                color: activeTab === 'broadcast' ? '#684c20' : '#46423b',
                cursor: 'pointer',
                minHeight: '36px',
                boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                transition: 'all 0.15s ease'
              }}
            >
              <Megaphone size={14} color="#785927" />
              <span>{userRole === 'admin' ? 'Broadcast' : 'Notices'}</span>
            </button>

            {/* Accessibility & Language Modal Trigger */}
            <button 
              className="header-action-desktop-only"
              onClick={() => { playCyberSound('click'); setShowAccessibilityModal(true); }}
              title="Language & Accessibility Settings"
              aria-label="Language & Accessibility Settings"
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.8rem',
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                color: 'var(--color-text-main)',
                cursor: 'pointer',
                minHeight: '38px',
                minWidth: '38px'
              }}
            >
              <Globe size={15} />
              <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{appLang === 'hi' ? 'हिन्दी' : 'EN'}</span>
            </button>
            {userRole === 'student' && (
              <button 
                onClick={() => { playCyberSound('click'); handleLogout(); }}
                style={{ 
                  padding: '8px 14px', 
                  borderRadius: '8px', 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '6px', 
                  fontSize: '0.8rem', 
                  background: 'rgba(239, 68, 68, 0.1)', 
                  border: '1px solid rgba(239, 68, 68, 0.2)', 
                  color: '#ef4444',
                  fontWeight: 600,
                  cursor: 'pointer',
                  marginRight: '8px'
                }}
              >
                <LogOut size={14} />
                Sign Out
              </button>
            )}
            {activeTab === 'broadcast' && broadcastRoute?.mode !== 'detail' && broadcastRoute?.mode !== 'create' && broadcastRoute?.mode !== 'edit' && (
              <button
                type="button"
                className={`golden-os-feedback-filter-btn ${broadcastSearchOpen ? 'active' : ''}`}
                aria-label={broadcastSearchOpen ? 'Close search' : 'Search notices'}
                title={broadcastSearchOpen ? 'Close search' : 'Search notices'}
                onClick={() => {
                  if (playCyberSound) playCyberSound('click');
                  setBroadcastSearchOpen(prev => {
                    if (prev) setBroadcastSearchQuery('');
                    return !prev;
                  });
                }}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0,
                  flexShrink: 0,
                }}
              >
                {broadcastSearchOpen ? <X size={17} strokeWidth={2.5} color="#ffffff" /> : <Search size={17} />}
              </button>
            )}
            {activeTab === 'disputes' && disputeRoute?.mode !== 'detail' && (
              <button
                type="button"
                className={`golden-os-feedback-filter-btn ${disputeSearchOpen ? 'active' : ''}`}
                aria-label={disputeSearchOpen ? 'Close search' : 'Search disputes'}
                title={disputeSearchOpen ? 'Close search' : 'Search disputes'}
                onClick={() => {
                  if (playCyberSound) playCyberSound('click');
                  setDisputeSearchOpen(prev => {
                    if (prev) setDisputeSearchQuery('');
                    return !prev;
                  });
                }}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0,
                  flexShrink: 0,
                }}
              >
                {disputeSearchOpen ? <X size={17} strokeWidth={2.5} color="#ffffff" /> : <Search size={17} />}
              </button>
            )}
            {activeTab === 'logs' && (
              <AttendanceRegistersHeaderAction
                exportToCSV={exportToCSV}
                filteredLogs={filteredLogs}
              />
            )}
            {activeTab === 'reports' && (
              <AttendanceReportsHeaderAction
                printReport={printReport}
                exportReportToCSV={exportReportToCSV}
                downloadReportPDF={downloadReportPDF}
                handleSendAbsenteeAlerts={handleSendAbsenteeAlerts}
                reportData={reportData}
                isSendingAlerts={isSendingAlerts}
                onOpenControls={() => setReportRoute({ mode: 'controls' })}
              />
            )}
          </div>
        </header>

        {serverWarmingUp && !stats && (
          <div className="glass-panel" style={{
            background: 'rgba(245, 158, 11, 0.08)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            color: '#f59e0b',
            borderRadius: '16px',
            padding: '20px 24px',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            boxShadow: '0 8px 30px rgba(245, 158, 11, 0.04)',
            animation: 'pulse 2s infinite',
            textAlign: 'left'
          }}>
            <AlertCircle size={28} style={{ color: '#f59e0b', flexShrink: 0 }} />
            <div style={{ fontSize: '0.9rem', lineHeight: '1.5' }}>
              <strong style={{ display: 'block', marginBottom: '4px', color: '#fff', fontSize: '1.05rem', fontFamily: 'Outfit, sans-serif' }}>
                ⚠️ Cloud Server Is Warming Up
              </strong>
              <span>
                Our cloud server goes to sleep after 15 minutes of inactivity to save resources. We are waking it up now. Please wait (~45 seconds) for background services to initialize. Once ready, this message will disappear and your data will load automatically.
              </span>
            </div>
          </div>
        )}

        {/* Tab Content */}
        {activeTab === 'dashboard' && (
          userRole === 'parent' ? (
            <ParentDashboardView
              token={token}
              currentUser={currentUser}
              navigateToTab={navigateToTab}
              playCyberSound={playCyberSound}
              setShowNotificationDrawer={() => navigateToTab('notifications')}
            />
          ) : userRole === 'hod' ? (
            <HodDashboardView
              token={token}
              currentUser={currentUser}
              navigateToTab={navigateToTab}
              playCyberSound={playCyberSound}
            />
          ) : userRole === 'student' ? (
            <StudentAttendanceDashboardView
              studentLogs={studentLogs}
              studentSubjectStats={studentSubjectStats}
              blueprintData={blueprintData}
              blueprintLoading={blueprintLoading}
              selectedBlueprintSubject={selectedBlueprintSubject}
              setSelectedBlueprintSubject={setSelectedBlueprintSubject}
              blueprintCalendarDate={blueprintCalendarDate}
              setBlueprintCalendarDate={setBlueprintCalendarDate}
              geofenceStatus={geofenceStatus}
              setGeofenceStatus={setGeofenceStatus}
              studentLeaveRequests={studentLeaveRequests}
              setStudentLeaveRequests={handleSetStudentLeaveRequests}
              studentDisputes={studentDisputes}
              setStudentDisputes={handleSetStudentDisputes}
              fetchStudentDisputes={fetchStudentDisputes}
              token={token}
              API_BASE_URL={API_BASE_URL}
              subjects={subjects}
              schedules={schedules}
              allowSundayAttendance={allowSundayAttendance}
              fetchBlueprint={fetchBlueprint}
              fetchStudentLogs={fetchStudentLogs}
              fetchStudentLeaves={fetchStudentLeaves}
              exportToCSV={exportToCSV}
              setShowVirtualId={setShowVirtualId}
              setShowDisputeModal={setShowDisputeModal}
              setDisputePrefillSession={setDisputePrefillSession}
              setShowFeedbackModal={setShowFeedbackModal}
              feedbackState={feedbackState}
              showBlueprintDayModal={showBlueprintDayModal}
              setShowBlueprintDayModal={setShowBlueprintDayModal}
              blueprintDayModalDate={blueprintDayModalDate}
              setBlueprintDayModalDate={setBlueprintDayModalDate}
              appLang={appLang}
              playCyberSound={playCyberSound}
              currentUser={currentUser}
              onNavigateToCalendar={() => { navigateToTab('calendar'); playCyberSound('click'); }}
              onNavigateTab={navigateToTab}
              routeView={studentRoute}
              setRouteView={setStudentRoute}
            />
          ) : (
            <AdminTeacherDashboardView
              fetchStats={fetchStats}
              fetchLogs={fetchLogs}
              activeDashboardSubTab={activeDashboardSubTab}
              setActiveDashboardSubTab={setDashboardSubTabPreservingScroll}
              subjects={subjects}
              schedules={schedules}
              dashboardRecentLogs={dashboardRecentLogs}
              filteredStudents={filteredStudents}
              attendanceActive={attendanceActive}
              scannerBootActive={scannerBootActive}
              wsConnected={wsConnected}
              selectedSubjectId={selectedSubjectId}
              sessionPeriod={sessionPeriod}
              sessionDate={sessionDate}
              setSessionDate={setSessionDate}
              manualSubjectId={manualSubjectId}
              setManualSubjectId={setManualSubjectId}
              manualPeriod={manualPeriod}
              setManualPeriod={setManualPeriod}
              manualDate={manualDate}
              setManualDate={setManualDate}
              setSelectedSubjectId={setSelectedSubjectId}
              setSessionPeriod={setSessionPeriod}
              setSessionActive={setSessionActive}
              setActiveTab={setActiveTab}
              setShowScannerModal={setShowScannerModal}
              startAttendanceCam={startAttendanceCam}
              stopAttendanceCam={stopAttendanceCam}
              setIsManualAttendanceOpen={setIsManualAttendanceOpen}
              exportToCSV={exportToCSV}
              appLang={appLang}
              stats={stats}
              scopedDashboardStats={scopedDashboardStats}
              selectedTeacherSubjectId={selectedTeacherSubjectId}
              setSelectedTeacherSubjectId={syncTeacherSubjectContext}
              isMobileView={isMobileView}
              setSelectedAuditLog={(log) => {
                if (log) {
                  navigateToTab('logs');
                  setSelectedAuditLog(log);
                } else {
                  setSelectedAuditLog(null);
                  setRouteLogId(null);
                }
              }}
              liveActivities={liveActivities}
              activeTelemetry={activeTelemetry}
              chartRef1={chartRef1}
              chartWidth1={chartWidth1}
              chartRef2={chartRef2}
              chartWidth2={chartWidth2}
              hudMetrics={hudMetrics}
              neuralMeshCanvasRef={neuralMeshCanvasRef}
              systemHealth={systemHealth}
              apiLatency={apiLatency}
              serverLatencyMs={serverLatencyMs}
              healthLoading={healthLoading}
              setHealthLoading={setHealthLoading}
              fetchSystemHealth={fetchSystemHealth}
              isLoadingFeedbacks={isLoadingFeedbacks}
              feedbacks={feedbacks}
              reviewFeedback={reviewFeedback}
              fetchFeedbacks={fetchFeedbacks}
              feedbackState={feedbackState}
              dashboardFeedbackDetail={dashboardFeedbackDetail}
              setDashboardFeedbackDetail={setDashboardFeedbackDetail}
            />
          )
        )}

        {activeTab === 'students' && (
          <StudentsDirectoryView
            studentSearch={studentSearch}
            setStudentSearch={setStudentSearch}
            studentDeptFilter={studentDeptFilter}
            setStudentDeptFilter={setStudentDeptFilter}
            departments={departments}
            filteredStudents={filteredStudents}
            selectedStudentIds={selectedStudentIds}
            setSelectedStudentIds={setSelectedStudentIds}
            handleBulkDeleteStudents={handleBulkDeleteStudents}
            handleDeleteStudent={handleDeleteStudent}
            setCaptureStudent={setCaptureStudent}
            setShowWebcamModal={setShowWebcamModal}
            editingStudent={editingStudent}
            setEditingStudent={setEditingStudent}
            showEditStudentModal={showEditStudentModal}
            setShowEditStudentModal={setShowEditStudentModal}
            handleUpdateStudent={handleUpdateStudent}
            editStudentError={editStudentError}
            setEditStudentError={setEditStudentError}
            editStudentSuccess={editStudentSuccess}
            setEditStudentSuccess={setEditStudentSuccess}
            serverWarmingUp={serverWarmingUp}
            subjects={subjects}
            newStudent={newStudent}
            setNewStudent={setNewStudent}
            showAddModal={showAddModal}
            setShowAddModal={setShowAddModal}
            handleAddStudent={handleAddStudent}
            formError={formError}
            setFormError={setFormError}
            studentError={studentError}
            setStudentError={setStudentError}
            isSubmittingStudent={isSubmittingStudent}
            isMobileView={isMobileView}
            onCloseSubView={handleNavigateBack}
          />
        )}

        {activeTab === 'teachers' && userRole === 'admin' && (
          <TeachersDirectoryView
            editingTeacher={editingTeacher}
            setEditingTeacher={setEditingTeacher}
            teacherError={teacherError}
            setTeacherError={setTeacherError}
            teacherSuccess={teacherSuccess}
            setTeacherSuccess={setTeacherSuccess}
            newTeacher={newTeacher}
            setNewTeacher={setNewTeacher}
            handleUpdateTeacher={handleUpdateTeacher}
            handleAddTeacher={handleAddTeacher}
            handleApproveTeacher={handleApproveTeacher}
            handleAssignTeacherSubject={handleAssignTeacherSubject}
            handleUnassignTeacherSubject={handleUnassignTeacherSubject}
            departments={departments}
            selectedTeacherIds={selectedTeacherIds}
            setSelectedTeacherIds={setSelectedTeacherIds}
            handleBulkDeleteTeachers={handleBulkDeleteTeachers}
            teachers={teachers}
            subjects={subjects}
            schedules={schedules}
            handleCellClick={handleCellClick}
            subjectError={subjectError}
            subjectSuccess={subjectSuccess}
            handleAddSubject={handleAddSubject}
            handleDeleteSubject={handleDeleteSubject}
            newSubject={newSubject}
            setNewSubject={setNewSubject}
            scheduleError={scheduleError}
            setScheduleError={setScheduleError}
            scheduleSuccess={scheduleSuccess}
            setScheduleSuccess={setScheduleSuccess}
            handleAddSchedule={handleAddSchedule}
            handleDeleteSchedule={handleDeleteSchedule}
            newSchedule={newSchedule}
            setNewSchedule={setNewSchedule}
            handleDeleteTeacher={handleDeleteTeacher}
            isMobileView={isMobileView}
            timetableSubTab={teachersSubTab}
            setTimetableSubTab={setTeachersSubTab}
            teacherView={teacherFormView}
            setTeacherView={setTeacherFormView}
            subjectView={subjectFormView}
            setSubjectView={setSubjectFormView}
            selectedSubjectDetail={selectedSubjectDetail}
            setSelectedSubjectDetail={setSelectedSubjectDetail}
            showScheduleForm={showScheduleForm}
            setShowScheduleForm={setShowScheduleForm}
            onOpenScheduleFromSubject={() => {
              scheduleReturnTargetRef.current = 'subject-detail';
              setTeachersSubTab('planner');
              setShowScheduleForm(true);
            }}
            onCloseSubView={handleNavigateBack}
          />
        )}

        {activeTab === 'logs' && (
          <AttendanceRegistersView
            logSearch={logSearch}
            setLogSearch={setLogSearch}
            logDeptFilter={logDeptFilter}
            setLogDeptFilter={setLogDeptFilter}
            logDateFilter={logDateFilter}
            setLogDateFilter={setLogDateFilter}
            quickFilterStatus={quickFilterStatus}
            setQuickFilterStatus={setQuickFilterStatus}
            selectedAuditLog={selectedAuditLog}
            setSelectedAuditLog={(log) => {
              setSelectedAuditLog(log);
              setRouteLogId(getLogRouteId(log));
            }}
            routeLogId={routeLogId}
            onCloseSubView={handleNavigateBack}
            filteredLogs={filteredLogs}
            allLogs={logs}
            students={students}
            departments={departments}
            subjects={subjects}
            selectedSubjectId={selectedSubjectId}
            exportToCSV={exportToCSV}
            shiftDate={shiftDate}
            getPeriodSlotLabel={getPeriodSlotLabel}
            onRefresh={() => fetchLogs(token)}
            onUpdateLogStatus={handleUpdateAuditLogStatus}
            isMobileView={isMobileView}
          />
        )}

        {activeTab === 'attendance' && (
          <LiveScannerSessionHubView
            sessionActive={sessionActive}
            setSessionActive={setSessionActive}
            sessionDate={sessionDate}
            setSessionDate={setSessionDate}
            sessionPeriod={sessionPeriod}
            setSessionPeriod={setSessionPeriod}
            selectedSubjectId={userRole === 'teacher' ? (selectedTeacherSubjectId || selectedSubjectId) : selectedSubjectId}
            lockedSubjectId={userRole === 'teacher' ? selectedTeacherSubjectId : ''}
            setSelectedSubjectId={(val) => {
              if (userRole === 'teacher') {
                syncTeacherSubjectContext(val);
              } else {
                setSelectedSubjectId(val);
                if (val) setManualSubjectId(String(val));
              }
            }}
            lockdownActive={lockdownActive}
            setLockdownActive={locked => saveCampusPolicy({locked})}
            allowSundayAttendance={allowSundayAttendance}
            onToggleSundayAttendance={val => saveCampusPolicy({ allow_sunday_attendance: val })}
            userRole={userRole}
            savingPolicy={savingPolicy}
            attendanceActive={attendanceActive}
            scannerBootActive={scannerBootActive}
            recognizedStudents={recognizedStudents}
            setRecognizedStudents={setRecognizedStudents}
            scanStatus={scanStatus}
            livenessStatus={livenessStatus}
            subjectLoadState={subjectLoadState}
            reloadSubjects={() => fetchSubjects(token)}
            subjects={subjects}
            setShowScannerModal={setShowScannerModal}
            setShowQrScannerModal={setShowQrScannerModal}
            setShowKioskModal={setShowKioskModal}
            setShowSmartCardModal={setShowSmartCardModal}
            setIsManualAttendanceOpen={setIsManualAttendanceOpen}
            setManualSubjectId={setManualSubjectId}
            setManualDate={setManualDate}
            setManualPeriod={setManualPeriod}
            setManualAttendanceData={setManualAttendanceData}
            setManualSearchQuery={setManualSearchQuery}
            stopAttendanceCam={stopAttendanceCam}
            shiftDate={shiftDate}
          />
        )}

        {isManualAttendanceOpen && (
          <ManualAttendanceRegisterView
            subjects={subjects}
            students={students}
            allLogs={logs}
            manualSubjectId={manualSubjectId}
            setManualSubjectId={setManualSubjectId}
            setSelectedSubjectId={setSelectedSubjectId}
            manualDate={manualDate}
            setManualDate={setManualDate}
            setSessionDate={setSessionDate}
            manualPeriod={manualPeriod}
            setManualPeriod={setManualPeriod}
            setSessionPeriod={setSessionPeriod}
            manualAttendanceData={manualAttendanceData}
            setManualAttendanceData={setManualAttendanceData}
            manualSearchQuery={manualSearchQuery}
            setManualSearchQuery={setManualSearchQuery}
            manualFeedback={manualFeedback}
            setManualFeedback={setManualFeedback}
            isSubmittingManual={isSubmittingManual}
            onSubmitRegister={handleSubmitManualAttendance}
            onCancel={() => setIsManualAttendanceOpen(false)}
            onOpenQrScanner={() => {
              setIsManualAttendanceOpen(false);
              setShowQrScannerModal(true);
            }}
            departmentsMatch={departmentsMatch}
            getLocalDateString={getLocalDateString}
            allowSundayAttendance={allowSundayAttendance}
            onToggleSundayAttendance={val => saveCampusPolicy({ allow_sunday_attendance: val })}
            userRole={userRole}
            savingPolicy={savingPolicy}
            playCyberSound={playCyberSound}
          />
        )}

        {activeTab === 'session-history' && (
          <SessionHistoryView
            allLogs={logs}
            students={students}
            departments={departments}
            selectedSubjectId={selectedSubjectId}
            logDeptFilter={logDeptFilter}
            setLogDeptFilter={setLogDeptFilter}
            logSearch={logSearch}
            setLogSearch={setLogSearch}
            onUpdateLogStatus={handleUpdateAuditLogStatus}
            onSelectLog={(log) => {
              setSelectedAuditLog(log);
              navigateToTab('logs');
            }}
            selectedHistoryDept={selectedHistoryDept}
            setSelectedHistoryDept={setSelectedHistoryDept}
            selectedHistorySubjectId={selectedHistorySubjectId}
            setSelectedHistorySubjectId={setSelectedHistorySubjectId}
            historyFilterDate={historyFilterDate}
            setHistoryFilterDate={setHistoryFilterDate}
            historyFilterPeriod={historyFilterPeriod}
            setHistoryFilterPeriod={setHistoryFilterPeriod}
            sessionHistory={sessionHistory}
            subjects={subjects}
            toggleStudentSessionAttendance={toggleStudentSessionAttendance}
            shiftDate={shiftDate}
            getPeriodSlotLabel={getPeriodSlotLabel}
            routeSessionKey={sessionHistoryRoute}
            setRouteSessionKey={setSessionHistoryRoute}
            onCloseSubView={handleNavigateBack}
            onRefresh={() => fetchSessionHistory(selectedHistorySubjectId)}
            isMobileView={isMobileView}
          />
        )}

        {activeTab === 'reports' && (
          <AttendanceReportsView
            reportStartDate={reportStartDate}
            setReportStartDate={setReportStartDate}
            reportEndDate={reportEndDate}
            setReportEndDate={setReportEndDate}
            reportDeptFilter={reportDeptFilter}
            setReportDeptFilter={setReportDeptFilter}
            selectedReportSubjectId={selectedReportSubjectId}
            setSelectedReportSubjectId={setSelectedReportSubjectId}
            reportData={reportData}
            isLoadingReport={isLoadingReport}
            departments={departments}
            subjects={subjects}
            stats={stats}
            fetchReport={fetchReport}
            printReport={printReport}
            exportReportToCSV={exportReportToCSV}
            downloadReportPDF={downloadReportPDF}
            handleSendAbsenteeAlerts={handleSendAbsenteeAlerts}
            isSendingAlerts={isSendingAlerts}
            shiftDate={shiftDate}
            reportAlertMsg={reportAlertMsg}
            setReportAlertMsg={setReportAlertMsg}
            routeView={reportRoute}
            setRouteView={setReportRoute}
            onCloseSubView={handleNavigateBack}
          />
        )}

        {activeTab === 'disputes' && (
          <AttendanceDisputesQueue
            token={token}
            currentUser={currentUser}
            playCyberSound={playCyberSound}
            disputesData={disputesQueue}
            hasLoadedData={disputesLoaded}
            onDisputesChange={(nextList) => {
              setDisputesQueue(nextList);
              setDisputesLoaded(true);
              writeScopedList('disputes', nextList, token);
            }}
            routeView={disputeRoute}
            setRouteView={setDisputeRoute}
            onCloseSubView={handleNavigateBack}
            onDisputeUpdated={async () => {
              await fetchLogs();
              await fetchStats();
            }}
            isSearchOpen={disputeSearchOpen}
            searchQuery={disputeSearchQuery}
            setSearchQuery={setDisputeSearchQuery}
          />
        )}

        {activeTab === 'face-review' && (
          <LowConfidenceReviewQueue
            token={token}
            currentUser={currentUser}
            isDemoMode={isDemoMode}
            playCyberSound={playCyberSound}
            reviewsData={faceReviewQueue}
            hasLoadedData={faceReviewLoaded}
            onReviewsChange={(nextList) => {
              setFaceReviewQueue(nextList);
              setFaceReviewLoaded(true);
              writeScopedList('face_review', nextList, token);
            }}
            routeView={faceReviewRoute}
            setRouteView={setFaceReviewRoute}
            onCloseSubView={handleNavigateBack}
          />
        )}

        {activeTab === 'calendar' && (
          <AcademicCalendarView 
            token={token} 
            currentUser={currentUser} 
            playCyberSound={playCyberSound}
            eventsData={calendarEvents}
            hasLoadedData={calendarEventsLoaded}
            onEventsChange={(nextList) => {
              setCalendarEvents(nextList);
              setCalendarEventsLoaded(true);
              writeScopedList('cal_events', nextList);
            }}
            initialMetrics={calendarMetrics}
            onMetricsChange={(nextMetrics) => {
              setCalendarMetrics(nextMetrics);
              try {
                const mKey = getScopedListKey('cal_metrics');
                if (mKey && nextMetrics) localStorage.setItem(mKey, JSON.stringify(nextMetrics));
              } catch { /* ignore */ }
            }}
            subjects={subjects}
            students={students}
            teachers={teachers}
            routeView={calendarRoute}
            setRouteView={setCalendarRoute}
            onCloseSubView={handleNavigateBack}
          />
        )}

        {activeTab === 'devices' && (
          <DeviceHealthDashboard 
            token={token} 
            currentUser={currentUser} 
            playCyberSound={playCyberSound}
            isDemoMode={isDemoMode}
            routeView={deviceRoute}
            setRouteView={setDeviceRoute}
          />
        )}

        {activeTab === 'interventions' && (
          <InterventionsManagementView 
            token={token} 
            currentUser={currentUser} 
            playCyberSound={playCyberSound}
            isDemoMode={isDemoMode}
            routeView={interventionRoute}
            setRouteView={setInterventionRoute}
          />
        )}

        {activeTab === 'lms' && (
          <LmsSyncIntegrationView 
            token={token} 
            currentUser={currentUser} 
            playCyberSound={playCyberSound}
            isDemoMode={isDemoMode}
            routeView={lmsRoute}
            setRouteView={setLmsRoute}
          />
        )}

        {activeTab === 'payroll' && (
          <StaffPayrollView 
            token={token} 
            currentUser={currentUser} 
            playCyberSound={playCyberSound}
            isDemoMode={isDemoMode}
            routeView={payrollRoute}
            setRouteView={setPayrollRoute}
          />
        )}

        {activeTab === 'broadcast' && (
          <CampusBroadcastCenterView
            token={token}
            currentUser={currentUser}
            userRole={userRole}
            playCyberSound={playCyberSound}
            triggerHaptic={triggerHaptic}
            institutionName={currentUser?.institution_name || 'Smart Attendance System'}
            broadcastsData={broadcastsList}
            hasLoadedData={broadcastsLoaded}
            onBroadcastsChange={(nextList) => {
              setBroadcastsList(nextList);
              setBroadcastsLoaded(true);
              writeScopedList('broadcasts', nextList, token);
            }}
            routeView={broadcastRoute}
            setRouteView={setBroadcastRoute}
            onCloseSubView={handleNavigateBack}
            isSearchOpen={broadcastSearchOpen}
            searchQuery={broadcastSearchQuery}
            setSearchQuery={setBroadcastSearchQuery}
          />
        )}

        {activeTab === 'settings' && (
          <div className="settings-section" style={{ width: '100%', maxWidth: '100%', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '20px', boxSizing: 'border-box' }}>
            {activeSubSetting === null ? (
              <SettingsDirectoryHub
                openTeachers={() => navigateToTab('teachers')}
                openMyProfile={() => navigateToTab('student-profile')}
                setActiveSubSetting={setSubSettingPreservingScroll}
                playCyberSound={playCyberSound}
                userRole={userRole}
                currentUser={currentUser}
                getActiveTenantSlug={getActiveTenantSlug}
                handleManualCheck={handleManualCheck}
                fetchAdminLeaves={fetchAdminLeaves}
                adminLeaveRequests={adminLeaveRequests}
                appVersion={APP_VERSION}
              />
            ) : (
              <div>
                {/* ===== MERGED SECURITY PERIMETER, GEOFENCING & EMERGENCY LOCKDOWN CONSOLE ===== */}
                {(activeSubSetting === 'geofencing' || activeSubSetting === 'ip' || activeSubSetting === 'lockdown') && userRole === 'admin' && (
                  <GeofenceSettings
                    policyMessage={policyMessage}
                    savingPolicy={savingPolicy}
                    userRole={userRole}
                    settingsGeoEnabled={settingsGeoEnabled}
                    setSettingsGeoEnabled={setSettingsGeoEnabled}
                    settingsLat={settingsLat}
                    setSettingsLat={setSettingsLat}
                    settingsLon={settingsLon}
                    setSettingsLon={setSettingsLon}
                    settingsRadius={settingsRadius}
                    setSettingsRadius={setSettingsRadius}
                    settingsIpEnabled={settingsIpEnabled}
                    setSettingsIpEnabled={setSettingsIpEnabled}
                    settingsIpRanges={settingsIpRanges}
                    setSettingsIpRanges={setSettingsIpRanges}
                    lockdownActive={lockdownActive}
                    setLockdownActive={locked => saveCampusPolicy({locked})}
                    allowSundayAttendance={allowSundayAttendance}
                    setAllowSundayAttendance={val => saveCampusPolicy({ allow_sunday_attendance: val })}
                    isSavingSettings={isSavingSettings}
                    saveSystemSettings={saveSystemSettings}
                    settingsMessage={settingsMessage}
                    setSettingsMessage={setSettingsMessage}
                    settingsError={settingsError}
                    setSettingsError={setSettingsError}
                    addDiagnosticLog={addDiagnosticLog}
                    playCyberSound={playCyberSound}
                    routeView={settingsDetailRoute?.sub === 'geofencing' ? settingsDetailRoute : null}
                    setRouteView={setSettingsDetailRoute}
                  />
                )}

            {/* ===== MERGED SYSTEM THEME, CYBER AUDIO & SYNTH EQUALIZER STUDIO ===== */}
            {(activeSubSetting === 'themes' || activeSubSetting === 'equalizer') && (
              <ThemeEqualizerSettings
                crtOverlayEnabled={crtOverlayEnabled}
                setCrtOverlayEnabled={setCrtOverlayEnabled}
                ambientHumActive={ambientHumActive}
                setAmbientHumActive={setAmbientHumActive}
              />
            )}

            {/* ===== PRODUCTIVITY & ENTERPRISE HUB (Lazy Loaded Modules) ===== */}
            <Suspense fallback={<div style={{ padding: '32px', textAlign: 'center', color: '#696358', fontSize: '0.9rem' }}><span style={{ display: 'inline-block', width: '18px', height: '18px', border: '2px solid #cfc8ba', borderTopColor: '#785927', borderRadius: '50%', animation: 'spin 0.6s linear infinite', marginRight: '8px', verticalAlign: 'middle' }}></span>Loading module...</div>}>
            {activeSubSetting === 'productivity' && (
              <>
                <AdvancedFeaturesHub
                  apiBaseUrl={API_BASE_URL}
                  token={token}
                  userRole={userRole}
                  currentUser={currentUser}
                />
                <div style={{ marginTop: '20px' }}>
                  <CameraSettingsPanel onChange={setCameraScanSettings} />
                </div>
              </>
            )}

            {activeSubSetting === 'exploration' && (
              <ExplorationLab
                isPremium={hasPremiumAccess}
                onApply={setExplorationSettings}
              />
            )}

            {activeSubSetting === 'futuristic' && (
              <FuturisticFeaturesHub
                apiBaseUrl={API_BASE_URL}
                token={token}
                userRole={userRole}
                currentUser={currentUser}
                isOwner={currentUser?.email?.trim()?.toLowerCase() === 'rajkishorock@gmail.com'}
                geofenceSettings={{
                  center_latitude: parseFloat(localStorage.getItem('geo_lat') || '0'),
                  center_longitude: parseFloat(localStorage.getItem('geo_lng') || '0'),
                  allowed_radius_meters: parseFloat(localStorage.getItem('geo_radius') || '200'),
                }}
                releaseSettings={{
                  betaActive: false,
                  updateActive: updateActiveFlag,
                  latestVersion: serverLatestVersion,
                }}
                onNavigateSettings={(sub) => setSubSettingPreservingScroll(sub)}
              />
            )}

            {/* ── CONSOLIDATED FEATURES FOLDER VIEW ─────────────────────────── */}
            {activeSubSetting === 'features_folder' && (
              <FeaturesDirectoryHub
                setActiveSubSetting={setActiveSubSetting}
                playCyberSound={playCyberSound}
                userRole={userRole}
              />
            )}

            {activeSubSetting === 'enterprise' && userRole !== 'student' && (
              <IndustryEnterpriseHub
                apiBaseUrl={API_BASE_URL}
                token={token}
                userRole={userRole}
                offlineQueueCount={getOfflineQueue().length}
                onOpenScanner={() => { setActiveTab('attendance'); setShowScannerModal(true); }}
              />
            )}

            {activeSubSetting === 'extreme' && (
              <ExtremeLevelHub
                apiBaseUrl={API_BASE_URL}
                token={token}
                userRole={userRole}
                students={students}
                onOpenSearch={() => setUniversalSearchOpen(true)}
              />
            )}

            {activeSubSetting === 'ideas150' && (
              <Ideas150Hub
                apiBaseUrl={API_BASE_URL}
                token={token}
                userRole={userRole}
              />
            )}

            {/* ── New 40 Features Hub ───────────────────────────────────────── */}
            {activeSubSetting === 'new_features' && (
              <NewFeaturesHub
                apiBaseUrl={API_BASE_URL}
                token={token}
                userRole={userRole}
              />
            )}

            {/* ── Wellness + Counselor Panel ────────────────────────────────── */}
            {activeSubSetting === 'wellness' && (
              <WellnessCounselorPanel
                apiBaseUrl={API_BASE_URL}
                user={currentUser}
                token={token}
                userRole={userRole}
                students={students}
              />
            )}

            {/* ── AR + Gamification Portal ──────────────────────────────────── */}
            {activeSubSetting === 'ar_gamification' && (
              <ARGamificationPortal
                apiBaseUrl={API_BASE_URL}
                user={currentUser}
                token={token}
                userRole={userRole}
                institutionId={currentUser?.institution_id}
                students={students}
              />
            )}

            {(activeSubSetting === 'features7' || activeSubSetting === 'enterprise7') && (
              <Enterprise7FeaturesHub
                apiBaseUrl={API_BASE_URL}
                token={token}
                userRole={userRole}
                students={students}
                onMsg={(msg) => console.log('[EnterpriseHub Msg]', msg)}
              />
            )}

            {activeSubSetting === 'premium' && userRole === 'admin' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <PremiumUpgradeHub
                  apiBaseUrl={API_BASE_URL}
                  token={token}
                  currentUser={currentUser}
                  onPlanActivated={(plan) => setSubscriptionPlan(plan)}
                />
                <p style={{ color: '#696358', fontSize: '0.82rem', margin: 0 }}>
                  Premium grant/revoke ke liye Futuristic Hub → Premium Control tab use karein.
                </p>
              </div>
            )}
            </Suspense>

            {activeSubSetting === 'app_version' && (
              <AppVersionSettings
                currentUser={currentUser}
                userRole={userRole}
                serverLatestVersion={serverLatestVersion}
                updateActiveFlag={updateActiveFlag}
                handleManualCheck={handleManualCheck}
                setUpdateAvailable={setUpdateAvailable}
                setUpdateDismissed={setUpdateDismissed}
                playCyberSound={playCyberSound}
                setActiveSubSetting={setActiveSubSetting}
                routeView={settingsDetailRoute?.sub === 'app_version' ? settingsDetailRoute : null}
                setRouteView={setSettingsDetailRoute}
              />
            )}

            {/* ===== ADVANCED SYSTEM CONFIG & EXTREME SECURITY CONSOLE ===== */}
            {activeSubSetting === 'advanced' && (
              <AdvancedBiometricSettings
                biometricConfidenceFilterEnabled={biometricConfidenceFilterEnabled}
                setBiometricConfidenceFilterEnabled={setBiometricConfidenceFilterEnabled}
                biometricMatchThreshold={biometricMatchThreshold}
                setBiometricMatchThreshold={setBiometricMatchThreshold}
                antiSpoofingThreshold={antiSpoofingThreshold}
                setAntiSpoofingThreshold={setAntiSpoofingThreshold}
                livenessBypass={livenessBypass}
                setLivenessBypass={setLivenessBypass}
                aiCognitiveLevel={aiCognitiveLevel}
                setAiCognitiveLevel={setAiCognitiveLevel}
                diagnosticLevel={diagnosticLevel}
                setDiagnosticLevel={setDiagnosticLevel}
                userRole={userRole}
                playCyberSound={playCyberSound}
                savingPolicy={savingPolicy}
                policyMessage={policyMessage}
                onSavePolicy={() => saveCampusPolicy({
                  similarity: biometricMatchThreshold,
                  blink_ear: antiSpoofingThreshold,
                  strict_liveness: !livenessBypass,
                  confidence_filter: biometricConfidenceFilterEnabled
                })}
                routeView={settingsDetailRoute?.sub === 'advanced' ? settingsDetailRoute : null}
                setRouteView={setSettingsDetailRoute}
              />
            )}

            {/* ===== ADMIN ACCOUNT PROFILE SECTION ===== */}
            {activeSubSetting === 'profile' && (
              <AdminProfileSettings
                token={token}
                currentUser={currentUser}
                setCurrentUser={setCurrentUser}
                isDemoMode={isDemoMode}
                userRole={userRole}
                playCyberSound={playCyberSound}
                handleLogout={handleLogout}
                onNavigate={navigateToTab}
              />
            )}

            {/* ===== ADMIN ACCOUNT REGISTRATION SECTION ===== */}
            {activeSubSetting === 'admins' && userRole === 'admin' && (
              <AdminUserManagement
                token={token}
                currentUser={currentUser}
                isDemoMode={isDemoMode}
                playCyberSound={playCyberSound}
                teachers={teachers}
                fetchTeachers={fetchTeachers}
                requestMasterPassword={requestMasterPassword}
                routeView={settingsDetailRoute?.sub === 'admins' ? settingsDetailRoute : null}
                setRouteView={setSettingsDetailRoute}
                onCloseSubView={handleNavigateBack}
              />
            )}

            {/* DEPARTMENTS MANAGEMENT VIEW */}
            {activeSubSetting === 'departments' && userRole === 'admin' && (
              <DepartmentSettings
                token={token}
                isDemoMode={isDemoMode}
                playCyberSound={playCyberSound}
                departments={departments}
                departmentsList={departmentsList}
                students={students}
                subjects={subjects}
                fetchDepartments={async () => { clearApiClientCache(); await Promise.all([fetchDepartments(), fetchSubjects(), fetchStudents()]); }}
                requestMasterPassword={requestMasterPassword}
                routeView={settingsDetailRoute?.sub === 'departments' ? settingsDetailRoute : null}
                setRouteView={setSettingsDetailRoute}
                onCloseSubView={handleNavigateBack}
              />
            )}

            {/* MULTI-TENANT INSTITUTION MANAGEMENT (Only visible on DEFAULT tenant to system owner) */}
            {activeSubSetting === 'multitenant' && getActiveTenantSlug() === 'default' && currentUser?.institution_id === 1 && (
              <InstitutionManagement
                token={token}
                isDemoMode={isDemoMode}
                playCyberSound={playCyberSound}
                requestMasterPassword={requestMasterPassword}
                routeView={settingsDetailRoute?.sub === 'multitenant' ? settingsDetailRoute : null}
                setRouteView={setSettingsDetailRoute}
                onCloseSubView={handleNavigateBack}
              />
            )}

            {/* LEAVE MANAGEMENT SUB-VIEW */}
            {activeSubSetting === 'leave_management' && (
              <LeaveManagementSettings
                token={token}
                playCyberSound={playCyberSound}
                adminLeaveRequests={adminLeaveRequests}
                isFetchingLeaves={isFetchingLeaves}
                fetchAdminLeaves={fetchAdminLeaves}
                routeView={settingsDetailRoute?.sub === 'leave_management' ? settingsDetailRoute : null}
                setRouteView={setSettingsDetailRoute}
                onCloseSubView={handleNavigateBack}
              />
            )}

            {/* SYSTEM RELEASE UPDATES (Visible to Admins and System Owner) */}
            {activeSubSetting === 'release_updates' && (userRole === 'admin' || currentUser?.email?.trim()?.toLowerCase() === 'rajkishorock@gmail.com') && (
              <ReleaseSettings
                token={token}
                userRole={userRole}
                isDemoMode={isDemoMode}
                playCyberSound={playCyberSound}
                addDiagnosticLog={addDiagnosticLog}
                routeView={settingsDetailRoute?.sub === 'release_updates' ? settingsDetailRoute : null}
                setRouteView={setSettingsDetailRoute}
              />
            )}

          </div>
        )}
      </div>
    )}

        {activeTab === 'student-attendance' && (
          <StudentAttendanceDashboardView
            studentLogs={studentLogs}
            studentSubjectStats={studentSubjectStats}
            blueprintData={blueprintData}
            blueprintLoading={blueprintLoading}
            selectedBlueprintSubject={selectedBlueprintSubject}
            setSelectedBlueprintSubject={setSelectedBlueprintSubject}
            blueprintCalendarDate={blueprintCalendarDate}
            setBlueprintCalendarDate={setBlueprintCalendarDate}
            geofenceStatus={geofenceStatus}
            setGeofenceStatus={setGeofenceStatus}
            studentLeaveRequests={studentLeaveRequests}
            setStudentLeaveRequests={handleSetStudentLeaveRequests}
            studentDisputes={studentDisputes}
            setStudentDisputes={handleSetStudentDisputes}
            fetchStudentDisputes={fetchStudentDisputes}
            token={token}
            API_BASE_URL={API_BASE_URL}
            subjects={subjects}
            schedules={schedules}
            allowSundayAttendance={allowSundayAttendance}
            fetchBlueprint={fetchBlueprint}
            fetchStudentLeaves={fetchStudentLeaves}
            exportToCSV={exportToCSV}
            setShowVirtualId={setShowVirtualId}
            setShowDisputeModal={setShowDisputeModal}
            setDisputePrefillSession={setDisputePrefillSession}
            setShowFeedbackModal={setShowFeedbackModal}
            feedbackState={feedbackState}
            showBlueprintDayModal={showBlueprintDayModal}
            setShowBlueprintDayModal={setShowBlueprintDayModal}
            blueprintDayModalDate={blueprintDayModalDate}
            setBlueprintDayModalDate={setBlueprintDayModalDate}
            appLang={appLang}
            onNavigateToCalendar={() => { navigateToTab('calendar'); playCyberSound('click'); }}
            onNavigateTab={navigateToTab}
            routeView={studentRoute}
            setRouteView={setStudentRoute}
          />
        )}

        {activeTab === 'student-profile' && (
          <StudentProfileView
            activeSection={profileSection}
            onSelectSection={(nextSec) => {
              scrollPositionsRef.current[currentRouteKeyRef.current] = getScrollTop();
              setProfileSection(nextSec);
            }}
            setEditingStudentSelf={setEditingStudentSelf}
            setEditStudentSelfError={setEditStudentSelfError}
            setEditStudentSelfSuccess={setEditStudentSelfSuccess}
            setShowEditStudentSelfModal={setShowEditStudentSelfModal}
            setEditingTeacherSelf={setEditingTeacherSelf}
            setEditTeacherSelfError={setEditTeacherSelfError}
            setEditTeacherSelfSuccess={setEditTeacherSelfSuccess}
            setShowEditTeacherSelfModal={setShowEditTeacherSelfModal}
            studentVideoRef={studentVideoRef}
            studentCanvasRef={studentCanvasRef}
            studentWebcamActive={studentWebcamActive}
            studentWebcamBootActive={studentWebcamBootActive}
            startStudentWebcam={startStudentWebcam}
            stopStudentWebcam={stopStudentWebcam}
            handleStudentWebcamCapture={handleStudentWebcamCapture}
            handleStudentFileSelect={handleStudentFileSelect}
            handleStudentWebcamBootComplete={handleStudentWebcamBootComplete}
            isUploadingSelfie={isUploadingSelfie}
            selfieError={selfieError}
            selfieSuccess={selfieSuccess}
            hudMetrics={hudMetrics}
            oldPassword={oldPassword}
            setOldPassword={setOldPassword}
            newPassword={newPassword}
            setNewPassword={setNewPassword}
            confirmPassword={confirmPassword}
            setConfirmPassword={setConfirmPassword}
            passwordChangeError={passwordChangeError}
            passwordChangeSuccess={passwordChangeSuccess}
            isChangingPassword={isChangingPassword}
            handleChangePassword={handleChangePassword}
            token={token}
            API_BASE_URL={API_BASE_URL}
          />
        )}

        {activeTab === 'ai-assistant' && (
          <CyberBotWidget
            activeTab={activeTab}
            onGoBack={handleNavigateBack}
            onOpenMenu={() => {
              playCyberSound('click');
              setMobileSidebarOpen(true);
            }}
          />
        )}

        {activeTab === 'about' && (
          <AboutSystemPage
            displayInstitutionName={displayInstitutionName}
            currentUser={currentUser}
            userRole={userRole}
            serverLatestVersion={serverLatestVersion}
            updateActiveFlag={updateActiveFlag}
            onCheckUpdate={handleManualCheck}
            onOpenPrivacy={() => setShowPrivacyPolicy(true)}
            onOpenReleaseNotes={() => {
              navigateToTab('settings');
              setActiveSubSetting('app_version');
            }}
            playCyberSound={playCyberSound}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationDrawerModal
            inlinePage
            routeView={notificationRoute}
            setRouteView={setNotificationRoute}
            token={token}
            notifications={cachedNotifications}
            isLoading={notificationsLoading}
            loadError={notificationsError}
            onRefresh={refreshNotifications}
            onMarkAllRead={markAllNotificationsRead}
            onDeleteItem={deleteNotificationItem}
            playCyberSound={playCyberSound}
            onNotificationClick={handleNotificationClick}
          />
        )}

        {(activeTab === 'control' || activeTab === 'all-features') && (
          <ControlCenterView
            userRole={userRole}
            currentUser={currentUser}
            onNavigate={navigateToTab}
            onLogout={handleLogout}
            playCyberSound={playCyberSound}
            triggerHaptic={triggerHaptic}
            appVersion={APP_VERSION}
          />
        )}
      </main>

      {/* Dedicated student edit & registration pages now render inline inside StudentsDirectoryView */}

      {/* Edit Student Self Modal */}
      {showEditStudentSelfModal && editingStudentSelf && (
        <div className="modal-overlay" style={{ position: 'fixed', left: 0, top: 0, width: '100vw', height: '100vh', zIndex: 100050, overflowY: 'auto', padding: '40px 16px', display: 'block' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '640px', padding: '32px', margin: '0 auto' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '24px', color: '#25231f' }}>Edit Profile Information</h3>
            
            {editStudentSelfError && (
              <div className="flex-center" style={{ gap: '8px', padding: '12px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '8px', color: '#ef4444', fontSize: '0.875rem', marginBottom: '20px' }}>
                <AlertCircle size={16} />
                <span>{editStudentSelfError}</span>
              </div>
            )}

            {editStudentSelfSuccess && (
              <div className="flex-center" style={{ gap: '8px', padding: '12px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '8px', color: '#10b981', fontSize: '0.875rem', marginBottom: '20px' }}>
                <CheckCircle2 size={16} />
                <span>{editStudentSelfSuccess}</span>
              </div>
            )}

            <form onSubmit={handleUpdateStudentSelf}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input 
                  type="text" 
                  className="form-input" 
                  value={editingStudentSelf.name}
                  onChange={e => setEditingStudentSelf({...editingStudentSelf, name: e.target.value})}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                <div className="form-group">
                  <label className="form-label">Phone Number</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    value={editingStudentSelf.phone}
                    onChange={e => setEditingStudentSelf({...editingStudentSelf, phone: e.target.value})}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Gender</label>
                  <select 
                    className="form-input"
                    value={editingStudentSelf.gender}
                    onChange={e => setEditingStudentSelf({...editingStudentSelf, gender: e.target.value})}
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                <div className="form-group">
                  <label className="form-label">Date of Birth</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="e.g. 15/08/2005"
                    value={editingStudentSelf.dob}
                    onChange={e => setEditingStudentSelf({...editingStudentSelf, dob: e.target.value})}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Home Address</label>
                <input 
                  type="text" 
                  className="form-input" 
                  value={editingStudentSelf.address}
                  onChange={e => setEditingStudentSelf({...editingStudentSelf, address: e.target.value})}
                />
              </div>

              {/* Biometric Self-Enrollment Buttons for Student */}
              <div style={{ marginTop: '24px', padding: '18px', background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.25)', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#a78bfa' }}>
                    🧬 My Biometric Profile Setup (Face ID)
                  </span>
                  <span style={{ fontSize: '0.72rem', background: 'rgba(167, 139, 250, 0.2)', color: '#c4b5fd', padding: '2px 8px', borderRadius: '8px' }}>
                    SELF-SERVICE BIOMETRICS
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '12px' }}>
                  <button
                    type="button"
                    onClick={() => { setShowEditStudentSelfModal(false); navigateToTab('attendance'); playCyberSound('click'); }}
                    style={{ padding: '10px 14px', borderRadius: '10px', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid #38bdf8', color: '#38bdf8', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  >
                    📸 Scan & Register Face
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '16px', justifyContent: 'flex-end', marginTop: '32px' }}>
                <button type="button" onClick={() => { setShowEditStudentSelfModal(false); }} className="btn-secondary" style={{ padding: '12px 24px', borderRadius: '8px' }}>
                  Cancel
                </button>
                <button type="submit" className="bg-gradient-btn" style={{ padding: '12px 32px', borderRadius: '8px', fontWeight: 600 }}>
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Teacher/Admin Self Modal */}
      {showEditTeacherSelfModal && editingTeacherSelf && (
        <div className="modal-overlay" style={{ position: 'fixed', left: 0, top: 0, width: '100vw', height: '100vh', zIndex: 100050, overflowY: 'auto', padding: '40px 16px', display: 'block' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '640px', padding: '32px', margin: '0 auto' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '24px', color: '#25231f' }}>Edit Profile Information</h3>
            
            {editTeacherSelfError && (
              <div className="flex-center" style={{ gap: '8px', padding: '12px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '8px', color: '#ef4444', fontSize: '0.875rem', marginBottom: '20px' }}>
                <AlertCircle size={16} />
                <span>{editTeacherSelfError}</span>
              </div>
            )}

            {editTeacherSelfSuccess && (
              <div className="flex-center" style={{ gap: '8px', padding: '12px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '8px', color: '#10b981', fontSize: '0.875rem', marginBottom: '20px' }}>
                <CheckCircle2 size={16} />
                <span>{editTeacherSelfSuccess}</span>
              </div>
            )}

            <form onSubmit={handleUpdateTeacherSelf}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input 
                  type="text" 
                  className="form-input" 
                  value={editingTeacherSelf.name}
                  onChange={e => setEditingTeacherSelf({...editingTeacherSelf, name: e.target.value})}
                  required
                />
              </div>

              <div className="form-group" style={{ marginTop: '20px' }}>
                <label className="form-label">Email Address</label>
                <input 
                  type="email" 
                  className="form-input" 
                  value={editingTeacherSelf.email}
                  onChange={e => setEditingTeacherSelf({...editingTeacherSelf, email: e.target.value})}
                  required
                />
              </div>

              {userRole === 'teacher' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginTop: '20px' }}>
                    <div className="form-group">
                      <label className="form-label">Assigned Subject Name</label>
                      <input 
                        type="text" 
                        className="form-input" 
                        value={editingTeacherSelf.subject_name}
                        onChange={e => setEditingTeacherSelf({...editingTeacherSelf, subject_name: e.target.value})}
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">Subject Code</label>
                      <input 
                        type="text" 
                        className="form-input" 
                        value={editingTeacherSelf.subject_code}
                        onChange={e => setEditingTeacherSelf({...editingTeacherSelf, subject_code: e.target.value})}
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ marginTop: '20px' }}>
                    <label className="form-label">Subject Department</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      value={editingTeacherSelf.subject_department}
                      onChange={e => setEditingTeacherSelf({...editingTeacherSelf, subject_department: e.target.value})}
                    />
                  </div>
                </>
              )}

              <div style={{ display: 'flex', gap: '16px', justifyContent: 'flex-end', marginTop: '32px' }}>
                <button type="button" onClick={() => { setShowEditTeacherSelfModal(false); }} className="btn-secondary" style={{ padding: '12px 24px', borderRadius: '8px' }}>
                  Cancel
                </button>
                <button type="submit" className="bg-gradient-btn" style={{ padding: '12px 32px', borderRadius: '8px', fontWeight: 600 }}>
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Minimalist Face Registration Modal (matches clean dark Camera Scanner + Flip + Photo Upload) */}
      {showWebcamModal && captureStudent && (
        <div className="enroll-overlay">
          <section className="enroll-camera enroll-camera-minimal" role="dialog" aria-modal="true" aria-labelledby="enroll-heading">
            <header>
              <div>
                <h2 id="enroll-heading">Register Face</h2>
                <p>{captureStudent.name} · {captureStudent.roll}</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  aria-label="Flip camera"
                  title={enrollFacingMode === 'user' ? 'Switch to Back Camera' : 'Switch to Front Camera'}
                  disabled={isCapturing}
                  onClick={toggleEnrollCamera}
                >
                  <SwitchCamera size={18} />
                </button>
                <button type="button" aria-label="Close camera" disabled={isCapturing} onClick={closeWebcamModal}>
                  <X size={18} />
                </button>
              </div>
            </header>

            <div className="enroll-preview enroll-preview-minimal">
              {enrollUploadPreview ? (
                <img
                  src={enrollUploadPreview}
                  alt="Uploaded face preview"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{ transform: enrollFacingMode === 'user' ? 'scaleX(-1)' : 'none' }}
                  onPlaying={() => {
                    if (videoRef.current?.srcObject && streamRef.current === videoRef.current.srcObject) {
                      setWebcamBootActive(false);
                      setWebcamActive(true);
                    }
                  }}
                />
              )}
              {(webcamActive || enrollUploadPreview) && (
                <div className="enroll-corner-guide" aria-hidden="true">
                  <span /><span /><span /><span />
                </div>
              )}
              <canvas ref={canvasRef} hidden />
              <input
                ref={enrollUploadInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleEnrollPhotoFileChange}
              />
            </div>

            <footer>
              <p role="status">
                {webcamError
                  || (isCapturing
                    ? 'Registering face…'
                    : enrollUploadPreview
                      ? 'Photo ready — tap Register Face to save.'
                      : webcamBootActive
                        ? 'Opening camera…'
                        : webcamActive
                          ? 'Look at the camera — no blink needed.'
                          : 'Camera unavailable — you can upload a photo.')}
              </p>
              <div className="enroll-actions-row">
                <button
                  type="button"
                  className="enroll-upload-btn"
                  disabled={isCapturing}
                  onClick={() => {
                    if (enrollUploadPreview) {
                      URL.revokeObjectURL(enrollUploadPreview);
                      setEnrollUploadPreview('');
                      setEnrollUploadFile(null);
                      startWebcam(enrollFacingMode);
                    } else {
                      enrollUploadInputRef.current?.click();
                    }
                  }}
                >
                  <Upload size={16} />
                  <span>{enrollUploadPreview ? 'Use Camera' : 'Upload Photo'}</span>
                </button>
                <button
                  type="button"
                  className="enroll-register-btn"
                  disabled={isCapturing || (!enrollUploadFile && webcamBootActive)}
                  onClick={(webcamActive || enrollUploadFile) ? startCaptureProcess : () => startWebcam(enrollFacingMode)}
                >
                  <Camera size={16} />
                  <span>
                    {isCapturing
                      ? 'Saving…'
                      : (webcamActive || enrollUploadFile)
                        ? 'Register Face'
                        : webcamBootActive
                          ? 'Opening…'
                          : 'Retry Camera'}
                  </span>
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}


      {/* Training Status Overlay */}
      {isTraining && (
        <div className="flex-center modal-overlay" style={{ position: 'fixed', left: 0, top: 0, width: '100vw', height: '100vh', zIndex: 100050, flexDirection: 'column', gap: '24px' }}>
          <div style={{ width: '64px', height: '64px', border: '4px solid rgba(16,185,129,0.1)', borderTopColor: '#10b981', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
          <h3 className="text-gradient" style={{ background: 'linear-gradient(135deg, #10b981, #059669)', fontSize: '1.5rem', fontWeight: 600, animation: 'pulse 1.5s infinite' }}>
            {trainMessage}
          </h3>
          <p style={{ color: '#9ca3af', fontSize: '0.9rem' }}>Scanning datasets, preprocessing images and retraining classifier.xml...</p>
        </div>
      )}





      {/* Attendance Dispute Modal (Phase 2) */}
      <AttendanceDisputeModal
        isOpen={showDisputeModal}
        onClose={() => {
          setShowDisputeModal(false);
          setDisputePrefillSession(null);
        }}
        token={token}
        currentUser={currentUser}
        subjects={subjects}
        prefillSession={disputePrefillSession}
        playCyberSound={playCyberSound}
        API_BASE_URL={API_BASE_URL}
      />

      {/* Multi-Sample Face Enrollment Modal (Phase 7) */}
      <FaceEnrollmentModal
        isOpen={showFaceEnrollModal}
        onClose={() => {
          setShowFaceEnrollModal(false);
          setFaceEnrollStudent(null);
        }}
        student={faceEnrollStudent}
        token={token}
        playCyberSound={playCyberSound}
        onEnrollmentSuccess={() => {
          if (typeof fetchStudents === 'function') fetchStudents();
        }}
      />

      {/* Biometric Fallback System Modal (Phase 9) */}
      <BiometricFallbackModal
        isOpen={showFallbackModal}
        onClose={() => setShowFallbackModal(false)}
        token={token}
        currentUser={currentUser}
        subjects={subjects}
        playCyberSound={playCyberSound}
      />

      {/* Feedback Submission Modal */}
      <FeedbackModal feedbackState={feedbackState} />



      {/* Floating Siri-style Dynamic Orb Voice Assistant */}
      {token && isVoiceAssistantMode && (
        <div style={{ position: 'fixed', bottom: '90px', right: '24px', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {/* Glowing holographic soundwave circles */}
          <div style={{
            position: 'absolute',
            width: '40px',
            height: '40px',
            borderRadius: '50%',
            border: `1.5px solid ${isListeningSpeech ? '#ef4444' : '#00f2fe'}`,
            opacity: 0.6,
            animation: 'radarWave 1.6s infinite linear'
          }} />
          <div style={{
            position: 'absolute',
            width: '40px',
            height: '40px',
            borderRadius: '50%',
            border: `1px solid ${isListeningSpeech ? '#ef4444' : '#00f2fe'}`,
            opacity: 0.4,
            animation: 'radarWave 1.6s infinite linear',
            animationDelay: '0.8s'
          }} />
          {/* Wave visualizer lines */}
          <div style={{
            position: 'absolute',
            display: 'flex',
            gap: '2px',
            alignItems: 'center',
            justifyContent: 'center',
            width: '50px',
            height: '20px',
            pointerEvents: 'none'
          }}>
            {[...Array(6)].map((_, i) => (
              <div 
                key={i} 
                style={{
                  width: '2px',
                  height: '4px',
                  background: isListeningSpeech ? '#ef4444' : '#00f2fe',
                  borderRadius: '1px',
                  boxShadow: `0 0 6px ${isListeningSpeech ? '#ef4444' : '#00f2fe'}`,
                  animation: 'orbPulse 1.2s infinite ease-in-out',
                  animationDelay: `${i * 0.15}s`
                }} 
              />
            ))}
          </div>
          
          <div 
            onClick={stopVoiceAssistantMode}
            className={`floating-voice-orb ${isListeningSpeech ? 'listening' : 'processing'}`}
            title="Click to stop Voice Assistant"
            style={{
              position: 'relative',
              width: '24px',
              height: '24px',
              borderRadius: '50%',
              cursor: 'pointer',
              boxShadow: isListeningSpeech 
                ? '0 0 15px #ef4444, inset 0 0 5px rgba(255, 255, 255, 0.5)' 
                : '0 0 15px #00f2fe, inset 0 0 5px rgba(255, 255, 255, 0.5)',
              background: isListeningSpeech ? '#ef4444' : '#00f2fe',
              animation: 'orbPulse 1.5s infinite ease-in-out',
              transition: 'all 0.3s ease'
            }}
          />
        </div>
      )}

      <MobileControlPanel
        open={mobileControlOpen}
        onClose={() => setMobileControlOpen(false)}
        userRole={userRole}
        activeTab={activeTab}
        onNavigate={navigateToTab}
        onLogout={handleLogout}
      />

      <ConsentModal
        open={showConsentModal && !!token}
        onAccept={handleConsentAccept}
        onDecline={() => setShowConsentModal(false)}
      />
      {token && (
        <UniversalSearch
          apiBaseUrl={API_BASE_URL}
          token={token}
          open={universalSearchOpen}
          onClose={() => setUniversalSearchOpen(false)}
          onNavigate={handleUniversalSearchNavigate}
        />
      )}
      {showPrivacyPolicy && <PrivacyPolicy onClose={() => setShowPrivacyPolicy(false)} />}

      {token && userRole && (
        <BottomNav
          userRole={userRole}
          activeTab={activeTab}
          onNavigate={(tab) => {
            swipeOnlyNavRef.current = false;
            navigateToTab(tab);
          }}
          onScanPress={() => {
            swipeOnlyNavRef.current = false;
            handleBottomScan();
          }}
          onMorePress={() => {
            swipeOnlyNavRef.current = false;
            navigateToTab('control');
          }}
        />
      )}

      {/* About System renders as a dedicated Golden Gate page at #/about */}

      {/* Red Hazard Threat Lockdown HUD Overlay */}
      {lockdownActive && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(239, 68, 68, 0.07)',
          pointerEvents: 'none',
          zIndex: 9999,
          border: '4px solid #ef4444',
          boxShadow: 'inset 0 0 35px rgba(239, 68, 68, 0.4)',
          animation: 'lockdownPulseBorder 1.8s infinite ease-in-out',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '24px',
          boxSizing: 'border-box',
          fontFamily: 'monospace'
        }}>
          <style>{`
            @keyframes lockdownPulseBorder {
              0%, 100% { border-color: rgba(239, 68, 68, 0.85); box-shadow: inset 0 0 35px rgba(239, 68, 68, 0.4); }
              50% { border-color: rgba(239, 68, 68, 0.35); box-shadow: inset 0 0 15px rgba(239, 68, 68, 0.15); }
            }
          `}</style>
          
          {/* Top bracket warning overlay */}
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', color: '#ef4444', fontSize: '0.85rem', fontWeight: 'bold' }}>
            <div>[SECURITY STATUS: CLASSIFIED_LOCKDOWN]</div>
            <div>[THREAT LEVEL: CRITICAL]</div>
          </div>

          {/* Center warning banner */}
          <div style={{
            alignSelf: 'center',
            background: '#ef4444',
            color: '#fff',
            padding: '12px 28px',
            fontSize: '0.95rem',
            fontWeight: 'bold',
            borderRadius: '4px',
            boxShadow: '0 0 25px rgba(239, 68, 68, 0.65)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            letterSpacing: '2px'
          }}>
            <span style={{ animation: 'pulse 1s infinite' }}>⚠️</span>
            <span>WARNING: SECURITY LOCKDOWN ENGAGED</span>
            <span style={{ animation: 'pulse 1s infinite' }}>⚠️</span>
          </div>

          {/* Bottom bracket logs */}
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', color: '#ef4444', fontSize: '0.75rem', fontWeight: 'bold' }}>
            <div>[SYS_STATE: GATE_LOCKS_ACTIVE]</div>
            <div>[BEACONS: TRUNCATED_OFFLINE]</div>
          </div>
        </div>
      )}



      {/* Masked Password Prompt Modal */}
      {masterKeyPrompt.isOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(5, 8, 16, 0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 99999,
          padding: '20px',
          boxSizing: 'border-box'
        }}>
          <div className="glass-panel" style={{
            maxWidth: '420px',
            width: '100%',
            padding: '28px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            border: '1px solid var(--border-color)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
            animation: 'fadeInUp 0.3s ease'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ 
                background: 'rgba(239, 68, 68, 0.1)', 
                color: '#ef4444', 
                width: '40px', 
                height: '40px', 
                borderRadius: '10px', 
                display: 'flex', 
                justifyContent: 'center', 
                alignItems: 'center' 
              }}>
                <Lock size={20} />
              </div>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#25231f' }}>
                {masterKeyPrompt.title}
              </h3>
            </div>
            
            <p style={{ margin: 0, fontSize: '0.88rem', color: '#58534a', lineHeight: '1.5' }}>
              {masterKeyPrompt.message}
            </p>
            
            <input 
              type="password"
              className="form-input"
              placeholder="••••••••••••"
              autoFocus
              value={masterKeyPrompt.value}
              onChange={(e) => setMasterKeyPrompt(prev => ({ ...prev, value: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  masterKeyPrompt.onConfirm(masterKeyPrompt.value);
                  setMasterKeyPrompt({ isOpen: false, title: '', message: '', value: '', onConfirm: null, onCancel: null });
                }
              }}
              style={{
                width: '100%',
                background: '#ffffff',
                border: '1.5px solid #e4dfd5',
                color: '#25231f',
                padding: '12px 16px',
                boxSizing: 'border-box',
                fontSize: '0.95rem',
                borderRadius: '10px'
              }}
            />
            
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button 
                onClick={() => {
                  if (masterKeyPrompt.onCancel) masterKeyPrompt.onCancel();
                  setMasterKeyPrompt({ isOpen: false, title: '', message: '', value: '', onConfirm: null, onCancel: null });
                }}
                className="btn-secondary"
                style={{ padding: '10px 20px', borderRadius: '8px' }}
              >
                Cancel
              </button>
              <button 
                onClick={() => {
                  masterKeyPrompt.onConfirm(masterKeyPrompt.value);
                  setMasterKeyPrompt({ isOpen: false, title: '', message: '', value: '', onConfirm: null, onCancel: null });
                }}
                className="action-btn"
                style={{ padding: '10px 24px', borderRadius: '8px' }}
              >
                Verify
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen Notifications & Preferences render inline at #/notifications */}

      {/* Accessibility & Display Controls Modal */}
      <AccessibilitySettingsModal
        isOpen={showAccessibilityModal}
        onClose={() => setShowAccessibilityModal(false)}
        lang={appLang}
        onLanguageChange={(newLang) => setAppLang(newLang)}
      />

      {/* Privacy & Trust Center Transparency Sheet */}
      <PrivacyTrustCenter
        isOpen={showPrivacyCenterModal}
        onClose={() => setShowPrivacyCenterModal(false)}
        currentUser={currentUser}
        lang={appLang}
      />

      {/* Institution Broadcast Announcement Modal */}
      <InstitutionBroadcastModal
        isOpen={showBroadcastModal}
        onClose={() => setShowBroadcastModal(false)}
        token={token}
        onBroadcastSuccess={() => {
          triggerHaptic();
          if (playCyberSound) playCyberSound('success');
          fetchBroadcastsPrefetch(token);
        }}
      />

      {/* Quick Actions Dock for Staff & Admin */}
      {token && userRole !== 'student' && !['control', 'all-features', 'ai-assistant', 'notifications', 'about', 'manual-register'].includes(activeTab) && (
        <QuickActionsDock
          onScan={() => { setActiveTab('attendance'); playCyberSound('click'); }}
          onManual={() => { setIsManualAttendanceOpen(true); playCyberSound('click'); }}
          onReport={() => { navigateToTab('reports'); playCyberSound('click'); }}
          onNotify={() => {
            if (userRole === 'admin') {
              navigateToTab('broadcast');
            } else {
              navigateToTab('notifications');
            }
            playCyberSound('click');
          }}
        />
      )}

      {/* Edge border flash overlay */}
      {showVoicePulseFlash && <div className="voice-pulse-flash-overlay" />}
    </div>
  </div>
  );
}
