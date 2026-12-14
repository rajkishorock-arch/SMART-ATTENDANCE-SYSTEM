import { useState, useMemo } from 'react';
import {
  CheckCircle2,
  TrendingUp,
  Calendar,
  Clock,
  FileText,
} from 'lucide-react';
import { t } from '../utils/i18n';
import { getInitials } from '../utils/attendanceDateUtils';

const formatStudentStatusLabel = (raw) => {
  const s = String(raw || 'Present').trim();
  if (s.toUpperCase() === 'CLASS_CANCELLED') return 'Cancelled (Exempt)';
  return s;
};

export default function StudentTodayView({
  studentLogs = [],
  onRequestDispute,
  allowSundayAttendance = false,
  lang = 'en',
  section = 'all',
}) {
  const [historyScope, setHistoryScope] = useState('all'); // 'all' | 'today'
  const isSundayHolidayToday = new Date().getDay() === 0 && !allowSundayAttendance;

  const isLogToday = (log) => {
    if (!log || !log.date) return false;
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    const slash = `${d}/${m}/${y}`;
    const slashNoPad = `${parseInt(d, 10)}/${parseInt(m, 10)}/${y}`;
    const dash = `${d}-${m}-${y}`;
    const str = String(log.date).trim();
    return str === iso || str === slash || str === slashNoPad || str === dash || str.startsWith(iso);
  };

  const sortedLogs = useMemo(() => {
    return [...studentLogs].sort((a, b) => {
      const dateA = a.date || '';
      const dateB = b.date || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      const timeA = a.time || '';
      const timeB = b.time || '';
      return timeB.localeCompare(timeA);
    });
  }, [studentLogs]);

  const todayCheckIn = useMemo(() => {
    return (
      sortedLogs.find(
        (l) => isLogToday(l) && ['Present', 'Late', 'Excused'].includes(l.attendance)
      ) || null
    );
  }, [sortedLogs]);

  const todayStudentLogs = useMemo(() => sortedLogs.filter(isLogToday), [sortedLogs]);

  const displayLogs = useMemo(
    () => (historyScope === 'today' ? todayStudentLogs : sortedLogs),
    [historyScope, todayStudentLogs, sortedLogs]
  );

  // Exclude cancelled classes so students are never penalized when faculty cancels class
  const conductedLogs = useMemo(
    () => studentLogs.filter((l) => String(l?.attendance || '').toUpperCase() !== 'CLASS_CANCELLED'),
    [studentLogs]
  );
  const totalClasses = conductedLogs.length;
  const attendedClasses = conductedLogs.filter((l) =>
    ['Present', 'Late', 'Excused'].includes(l.attendance)
  ).length;
  const rawRate = totalClasses > 0 ? (attendedClasses / totalClasses) * 100 : 100.0;
  const attendanceRate =
    totalClasses > 0
      ? Math.min(100.0, Math.max(0.0, parseFloat(rawRate.toFixed(1))))
      : (studentLogs.length > 0 ? 100.0 : 0);
  const isSafe = attendanceRate >= 75 || (studentLogs.length > 0 && totalClasses === 0);

  const statusAdvice = useMemo(() => {
    if (studentLogs.length === 0) return null;
    if (totalClasses === 0) {
      return {
        safe: true,
        text: lang === 'hi'
          ? 'रद्द की गई कक्षाएं आपकी उपस्थिति दर को प्रभावित नहीं करतीं'
          : 'Cancelled classes are exempt from attendance penalty',
      };
    }
    if (isSafe) {
      const skips = Math.floor((attendedClasses - 0.75 * totalClasses) / 0.75);
      return {
        safe: true,
        text:
          skips > 0
            ? lang === 'hi'
              ? `आप 75% से ऊपर हैं · अभी सुरक्षित रूप से ${skips} क्लास छोड़ सकते हैं`
              : `Above 75% · You can safely miss up to ${skips} more class(es)`
            : lang === 'hi'
              ? 'आप 75% सीमा पर हैं · नियमित उपस्थिति बनाए रखें'
              : 'At 75% threshold · Maintain regular attendance',
      };
    }
    const needed = Math.ceil((0.75 * totalClasses - attendedClasses) / 0.25);
    return {
      safe: false,
      text:
        lang === 'hi'
          ? `75% के लिए लगातार ${needed} क्लास अटेंड करनी होंगी`
          : `Attend next ${needed} consecutive class(es) to reach 75%`,
    };
  }, [studentLogs.length, totalClasses, attendedClasses, isSafe, lang]);

  const goldenCardStyle = {
    background: 'linear-gradient(160deg, rgba(255, 253, 248, 0.98) 0%, rgba(248, 242, 228, 0.95) 100%)',
    border: '1px solid #dfd0ae',
    borderRadius: '18px',
    padding: '16px',
    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 8px 24px rgba(89, 64, 25, 0.08)',
    boxSizing: 'border-box',
    width: '100%',
    minWidth: 0,
  };

  return (
    <div
      className="student-today-view"
      style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', minWidth: 0 }}
    >
      {/* ── Professional Compact Student Today & Attendance Summary Card ── */}
      {section !== 'history' && (
      <div className="student-home-today-wrap" style={{ width: '100%', minWidth: 0 }}>
        <div
          className="student-today-card"
          style={{
            ...goldenCardStyle,
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          {/* Top Status Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1 }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  background: todayCheckIn ? '#ecfdf5' : isSundayHolidayToday ? '#f3f4f6' : '#fffbeb',
                  border: `1px solid ${todayCheckIn ? '#a7f3d0' : isSundayHolidayToday ? '#e5e7eb' : '#fde68a'}`,
                  color: todayCheckIn ? '#047857' : isSundayHolidayToday ? '#6b7280' : '#b45309',
                }}
              >
                {todayCheckIn ? <CheckCircle2 size={17} /> : <Clock size={17} />}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#25231f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {todayCheckIn
                    ? (lang === 'hi' ? 'आज की उपस्थिति दर्ज है' : "Today's Attendance")
                    : isSundayHolidayToday
                      ? (lang === 'hi' ? 'रविवार अवकाश' : 'Sunday Holiday')
                      : (lang === 'hi' ? 'आज चेक-इन बाकी है' : 'Not Checked In Today')}
                </div>
                <div style={{ fontSize: '0.7rem', color: '#6b5b3e', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {todayCheckIn
                    ? `${todayCheckIn.time || 'Class Session'}${todayCheckIn.department ? ` · ${todayCheckIn.department}` : ''}`
                    : isSundayHolidayToday
                      ? (lang === 'hi' ? 'साप्ताहिक अवकाश' : 'Weekly holiday')
                      : (lang === 'hi' ? 'QR या फेस स्कैनर से चेक-इन करें' : 'Check in via QR or Face Scanner')}
                </div>
              </div>
            </div>

            <span
              style={{
                padding: '3px 9px',
                borderRadius: '999px',
                fontSize: '0.66rem',
                fontWeight: 800,
                background: todayCheckIn ? '#ecfdf5' : isSundayHolidayToday ? '#f3f4f6' : '#fffbeb',
                color: todayCheckIn ? '#047857' : isSundayHolidayToday ? '#6b7280' : '#b45309',
                border: `1px solid ${todayCheckIn ? '#a7f3d0' : isSundayHolidayToday ? '#e5e7eb' : '#fde68a'}`,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {todayCheckIn ? (lang === 'hi' ? 'उपस्थित' : 'Present') : isSundayHolidayToday ? 'Off' : (lang === 'hi' ? 'लंबित' : 'Pending')}
            </span>
          </div>

          {/* Compact 3-Column Attendance Standing Strip */}
          {totalClasses > 0 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '4px',
                textAlign: 'center',
                padding: '7px 6px',
                borderRadius: '11px',
                background: '#fffdf8',
                border: '1px solid #ebe0c9',
              }}
            >
              <div>
                <div style={{ fontSize: '1.02rem', fontWeight: 800, color: isSafe ? '#047857' : '#b91c1c', lineHeight: 1.2 }}>
                  {attendanceRate}%
                </div>
                <div style={{ fontSize: '0.64rem', color: '#6b5b3e', fontWeight: 700 }}>
                  {lang === 'hi' ? 'दर' : 'Overall'}
                </div>
              </div>
              <div style={{ borderLeft: '1px solid #eadfcb', borderRight: '1px solid #eadfcb' }}>
                <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#047857', lineHeight: 1.2 }}>
                  {attendedClasses}
                </div>
                <div style={{ fontSize: '0.64rem', color: '#6b5b3e', fontWeight: 700 }}>
                  {lang === 'hi' ? 'उपस्थित' : 'Attended'}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#684c20', lineHeight: 1.2 }}>
                  {totalClasses}
                </div>
                <div style={{ fontSize: '0.64rem', color: '#6b5b3e', fontWeight: 700 }}>
                  {lang === 'hi' ? 'कुल' : 'Total'}
                </div>
              </div>
            </div>
          )}

          {/* Subtle Advice or Request Correction Action */}
          {(statusAdvice || (!todayCheckIn && onRequestDispute)) && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              {statusAdvice && (
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: statusAdvice.safe ? '#047857' : '#b91c1c', minWidth: 0, flex: 1 }}>
                  {statusAdvice.text}
                </span>
              )}
              {!todayCheckIn && onRequestDispute && (
                <button
                  type="button"
                  className="student-correction-btn"
                  onClick={() => onRequestDispute({ attendance: 'Absent', date: new Date().toISOString().split('T')[0] })}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '5px 10px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    borderRadius: '8px',
                    border: '1px solid #d4be8e',
                    background: '#fffdf8',
                    color: '#5c4218',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <FileText size={12} />
                  <span>{lang === 'hi' ? 'सुधार अनुरोध' : 'Correction'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {/* ── Recent Check-in History (Compact Register Table Format) ── */}
      {section !== 'today' && (
      <div className="student-home-history-wrap golden-os-list-shell" style={{ width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
        <div className="golden-os-list-head" style={{ flexWrap: 'wrap', gap: '8px', padding: '10px 12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            <Calendar size={15} color="#785927" style={{ flexShrink: 0 }} />
            <span style={{ fontSize: '0.86rem', fontWeight: 800, color: '#25231f', whiteSpace: 'nowrap' }}>
              {lang === 'hi' ? 'हालिया उपस्थिति रिकॉर्ड' : 'Recent Check-in History'}
            </span>
          </div>

          <div className="golden-os-segmented">
            <button
              type="button"
              className={`golden-os-segmented-btn ${historyScope === 'all' ? 'active' : ''}`}
              onClick={() => setHistoryScope('all')}
              style={{ padding: '4px 9px', fontSize: '0.7rem' }}
            >
              All ({sortedLogs.length})
            </button>
            <button
              type="button"
              className={`golden-os-segmented-btn ${historyScope === 'today' ? 'active' : ''}`}
              onClick={() => setHistoryScope('today')}
              style={{ padding: '4px 9px', fontSize: '0.7rem' }}
            >
              Today ({todayStudentLogs.length})
            </button>
          </div>
        </div>

        {displayLogs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '20px 10px', fontSize: '0.8rem', color: '#6b5b3e' }}>
            {historyScope === 'today'
              ? lang === 'hi'
                ? 'आज का कोई उपस्थिति रिकॉर्ड उपलब्ध नहीं है।'
                : 'No attendance recorded for today yet.'
              : lang === 'hi'
                ? 'कोई उपस्थिति रिकॉर्ड उपलब्ध नहीं है।'
                : 'No attendance records logged yet.'}
          </div>
        ) : (
          <div className="monthly-register-table-wrap" data-no-swipe="true" style={{ maxHeight: '260px', overflowY: 'auto' }}>
            <table className="monthly-register-table">
              <thead>
                <tr>
                  <th className="monthly-register-sticky col-roll" style={{ minWidth: '82px', maxWidth: '96px' }}>Date</th>
                  <th style={{ textAlign: 'left', paddingLeft: '8px', paddingRight: '8px' }}>Subject</th>
                  <th>Period</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {displayLogs.slice(0, 12).map((log, idx) => {
                  const rawStatus = String(log.attendance || 'Present');
                  const statusLower = rawStatus.toLowerCase();
                  const isExempt = rawStatus.toUpperCase() === 'CLASS_CANCELLED';
                  const isPresent = statusLower === 'present' || statusLower === 'excused';
                  const isLate = statusLower === 'late';
                  const isToday = isLogToday(log);
                  const subjectLabel = log.subject_name || (log.subject_code ? `${log.subject_code}` : log.department || 'General');
                  const compactPeriod = log.period_label
                    ? String(log.period_label).replace(/\s*\([^)]*\)/, '').trim()
                    : (log.period || log.time || '—');
                  const badgeCode = isExempt ? 'C' : isLate ? 'L' : isPresent ? 'P' : 'A';
                  const badgeCls = isExempt ? 'is-sunday' : isLate ? 'is-late' : isPresent ? 'is-present' : 'is-absent';

                  return (
                    <tr key={log.record_id || log.id || `${log.date}-${log.time}-${idx}`}>
                      <td className="monthly-register-sticky col-roll" style={{ minWidth: '82px', maxWidth: '96px', fontSize: '0.72rem' }}>
                        {isToday ? 'Today' : (log.date || '—')}
                      </td>
                      <td className="monthly-register-col-meta" style={{ textAlign: 'left', maxWidth: '130px', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 700, color: '#25231f' }}>
                        {subjectLabel}
                      </td>
                      <td className="monthly-register-col-meta">{compactPeriod}</td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <span
                            className={`monthly-register-badge ${badgeCls}`}
                            title={formatStudentStatusLabel(rawStatus)}
                          >
                            {badgeCode}
                          </span>
                          {!isPresent && !isLate && !isExempt && onRequestDispute && (
                            <button
                              type="button"
                              onClick={() => onRequestDispute(log)}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: '#80602c',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                textDecoration: 'underline',
                                padding: 0,
                              }}
                            >
                              {t('dispute', lang)}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
