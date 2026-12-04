import { useEffect, useState, useMemo } from 'react';
import { BookOpen, Calendar, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import useUI from '../../hooks/useUI';
import { useDesktopSplit } from '../../hooks/useDesktopSplit';
import {
  normalizeToIsoDate,
  isoToDmyDate,
  extractPeriodNumber,
  shortPeriodBadge,
  compareSessionsNewestFirst,
  getInitials,
} from '../../utils/attendanceDateUtils';
import UserAvatar from '../common/UserAvatar';
import MonthlyAttendanceRegisterGrid from './MonthlyAttendanceRegisterGrid';

const PERIOD_OPTIONS = [
  { value: 'Period 1', label: 'Period 1 (09:00 - 10:00 AM)' },
  { value: 'Period 2', label: 'Period 2 (10:00 - 11:00 AM)' },
  { value: 'Period 3', label: 'Period 3 (11:00 - 12:00 PM)' },
  { value: 'Period 4', label: 'Period 4 (12:00 - 01:00 PM)' },
  { value: 'Period 5', label: 'Period 5 (01:00 - 02:00 PM)' },
  { value: 'Period 6', label: 'Period 6 (02:00 - 03:00 PM)' },
  { value: 'Period 7', label: 'Period 7 (03:00 - 04:00 PM)' },
  { value: 'Period 8', label: 'Period 8 (04:00 - 05:00 PM)' },
];

const buildSessionKey = (session) =>
  session?.subject_id != null
    ? `${session.date}|${session.period}|${session.subject_id}`
    : `${session?.date}|${session?.period}`;

export default function SessionHistoryView({
  allLogs = [],
  students = [],
  departments = [],
  selectedSubjectId = '',
  logDeptFilter = '',
  setLogDeptFilter,
  logSearch = '',
  setLogSearch,
  onUpdateLogStatus,
  onSelectLog,
  selectedHistoryDept,
  setSelectedHistoryDept,
  selectedHistorySubjectId,
  setSelectedHistorySubjectId,
  historyFilterDate,
  setHistoryFilterDate,
  historyFilterPeriod,
  setHistoryFilterPeriod,
  sessionHistory = [],
  subjects = [],
  toggleStudentSessionAttendance,
  shiftDate,
  getPeriodSlotLabel,
  routeSessionKey = null,
  setRouteSessionKey,
  onCloseSubView,
  onRefresh,
}) {
  const { userRole, currentUser } = useAuth();
  const { playCyberSound } = useUI();
  const isDesktopSplit = useDesktopSplit();
  const [historyViewMode, setHistoryViewMode] = useState('sessions'); // 'sessions' | 'register'

  useEffect(() => {
    if (!selectedSubjectId) return;
    const sub = (subjects || []).find(s => String(s.id) === String(selectedSubjectId));
    if (setSelectedHistorySubjectId) {
      setSelectedHistorySubjectId(String(selectedSubjectId));
    }
    if (sub?.department && setSelectedHistoryDept) {
      setSelectedHistoryDept(sub.department);
    }
  }, [selectedSubjectId, subjects, setSelectedHistorySubjectId, setSelectedHistoryDept]);

  const [localSessionKey, setLocalSessionKey] = useState(null);
  const activeSessionKey = setRouteSessionKey ? routeSessionKey : localSessionKey;
  const setActiveSessionKey = setRouteSessionKey || setLocalSessionKey;

  const [detailSearch, setDetailSearch] = useState('');
  const [detailStatusFilter, setDetailStatusFilter] = useState('all');
  const [detailMode, setDetailMode] = useState('list');
  const [expandedStudentId, setExpandedStudentId] = useState(null);

  const departmentsList = useMemo(
    () => [...new Set(subjects.map(s => s.department).filter(Boolean))],
    [subjects]
  );

  const filteredSubjectsForDept = useMemo(
    () => subjects.filter(s => !selectedHistoryDept || s.department === selectedHistoryDept),
    [subjects, selectedHistoryDept]
  );

  const activeTeacherSubject = useMemo(() => {
    const targetId = String(selectedHistorySubjectId || selectedSubjectId || '');
    return subjects.find(s => String(s.id) === targetId) || null;
  }, [subjects, selectedHistorySubjectId, selectedSubjectId]);

  const scopedSessionHistory = useMemo(() => {
    if (selectedHistorySubjectId === 'all' || !activeTeacherSubject || !Array.isArray(students) || students.length === 0) {
      return sessionHistory;
    }
    const normDept = (v) => String(v || '').trim().toLowerCase();
    const normSem = (v) => String(v || '').trim().toLowerCase().replace(/^sem(?:ester)?\s*/i, '').replace(/[^a-z0-9]/g, '');
    const subjDept = normDept(activeTeacherSubject.department);
    const subjSem = normSem(activeTeacherSubject.semester);

    const enrolled = students.filter((st) => {
      if (subjDept && normDept(st.dep) !== subjDept) return false;
      if (subjSem && normSem(st.semester) !== subjSem) return false;
      return true;
    });
    if (enrolled.length === 0) return sessionHistory;

    const enrolledIdSet = new Set(enrolled.map((st) => String(st.id)));
    return sessionHistory.map((sess) => {
      if (!Array.isArray(sess.students) || sess.students.length === 0) return sess;
      const scopedStudents = sess.students.filter((st) => enrolledIdSet.has(String(st.id)));
      const presentCount = scopedStudents.filter((st) => {
        const s = String(st.status || '').toLowerCase();
        return s === 'present' || s === 'late';
      }).length;
      return {
        ...sess,
        students: scopedStudents,
        present_count: presentCount,
        absent_count: scopedStudents.length - presentCount,
      };
    });
  }, [sessionHistory, students, activeTeacherSubject, selectedHistorySubjectId]);

  // Instant 0ms client-side filtering across dates and periods (newest date first, P1..P8 within date)
  const filteredSessions = useMemo(() => {
    const targetIso = normalizeToIsoDate(historyFilterDate);
    const targetPeriodNum = historyFilterPeriod ? extractPeriodNumber(historyFilterPeriod) : null;

    return [...scopedSessionHistory]
      .filter(sess => {
        const matchesDate = !targetIso || normalizeToIsoDate(sess.date) === targetIso;
        const matchesPeriod =
          !historyFilterPeriod ||
          sess.period === historyFilterPeriod ||
          (targetPeriodNum != null && targetPeriodNum < 99 && extractPeriodNumber(sess.period) === targetPeriodNum);
        return matchesDate && matchesPeriod;
      })
      .sort(compareSessionsNewestFirst);
  }, [scopedSessionHistory, historyFilterDate, historyFilterPeriod]);

  // Distinct periods recorded on the currently selected date (so quick period pills highlight active slots)
  const sessionsOnSelectedDate = useMemo(() => {
    const targetIso = normalizeToIsoDate(historyFilterDate);
    return scopedSessionHistory.filter(sess => !targetIso || normalizeToIsoDate(sess.date) === targetIso);
  }, [scopedSessionHistory, historyFilterDate]);

  const recordedPeriodSet = useMemo(
    () => new Set(sessionsOnSelectedDate.map(s => extractPeriodNumber(s.period)).filter(n => n < 99)),
    [sessionsOnSelectedDate]
  );

  const selectedSession = useMemo(() => {
    if (!activeSessionKey) return null;
    return (
      scopedSessionHistory.find(
        s => buildSessionKey(s) === activeSessionKey || `${s.date}|${s.period}` === activeSessionKey
      ) || null
    );
  }, [scopedSessionHistory, activeSessionKey]);

  const openSessionDetail = (session) => {
    if (playCyberSound) playCyberSound('click');
    setDetailSearch('');
    setDetailStatusFilter('all');
    setExpandedStudentId(null);
    setActiveSessionKey(buildSessionKey(session));
  };

  const closeDetail = () => {
    if (onCloseSubView) {
      onCloseSubView();
    } else {
      setActiveSessionKey(null);
    }
  };

  /* ===== DEDICATED SESSION DETAIL PAGE ===== */
  let detailViewContent = null;
  if (activeSessionKey) {
    if (!selectedSession) {
      detailViewContent = (
        <div key="sh-detail-empty" className="golden-os-page-bottom-safe" style={{ width: '100%' }}>
          <div className="golden-os-window" style={{ padding: '24px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
            <Calendar size={28} style={{ color: '#9c8b6e' }} />
            <span style={{ fontWeight: 700, color: '#2b2112' }}>No session details found for this slot.</span>
            <button type="button" onClick={closeDetail} className="golden-os-feedback-filter-btn" style={{ padding: '8px 16px', borderRadius: '10px' }}>
              Back to Sessions
            </button>
          </div>
        </div>
      );
    } else {

    const totalCount = (selectedSession.present_count || 0) + (selectedSession.absent_count || 0);
    const fillRate = totalCount > 0 ? Math.round((selectedSession.present_count / totalCount) * 100) : 0;
    const studentsList = Array.isArray(selectedSession.students) ? selectedSession.students : [];
    const q = detailSearch.trim().toLowerCase();
    const visibleStudents = studentsList.filter(st => {
      const matchQuery = !q ||
        String(st.name || '').toLowerCase().includes(q) ||
        String(st.roll || '').toLowerCase().includes(q);
      const matchStatus = detailStatusFilter === 'all' ||
        (detailStatusFilter === 'present' && st.status === 'Present') ||
        (detailStatusFilter === 'absent' && st.status === 'Absent');
      return matchQuery && matchStatus;
    });

    detailViewContent = (
      <div key="sh-detail-view" className="golden-os-page-bottom-safe" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* KPI Strip */}
          <div className="golden-os-kpi-strip">
            <div className="golden-os-kpi-tile">
              <span className="golden-os-kpi-value" style={{ color: '#047857' }}>{selectedSession.present_count || 0}</span>
              <span className="golden-os-kpi-label">Present</span>
            </div>
            <div className="golden-os-kpi-tile">
              <span className="golden-os-kpi-value" style={{ color: '#dc2626' }}>{selectedSession.absent_count || 0}</span>
              <span className="golden-os-kpi-label">Absent</span>
            </div>
            <div className="golden-os-kpi-tile">
              <span className="golden-os-kpi-value" style={{ color: '#6e4e1c' }}>{fillRate}%</span>
              <span className="golden-os-kpi-label">Presence</span>
            </div>
          </div>

          {/* Session Metadata Card */}
          <div className="golden-os-form-section" style={{ gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', gap: '10px' }}>
              <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Subject</span>
              <span style={{ color: '#25231f', fontWeight: 700, textAlign: 'right' }}>
                {selectedSession.subject_name || 'Class Session'}{selectedSession.subject_code ? ` (${selectedSession.subject_code})` : ''}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', gap: '10px' }}>
              <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Date &amp; Slot</span>
              <span style={{ color: '#25231f', fontWeight: 700, textAlign: 'right' }}>
                {selectedSession.date} · {selectedSession.period_label || (getPeriodSlotLabel ? getPeriodSlotLabel(selectedSession.period) : selectedSession.period)}
              </span>
            </div>
          </div>

          {/* Search & Mode Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ position: 'relative' }}>
              <input
                type="search"
                className="form-input"
                aria-label="Search student in session"
                placeholder="Search student name or roll..."
                value={detailSearch}
                onChange={e => setDetailSearch(e.target.value)}
                style={{ paddingLeft: '36px', background: '#ffffff', width: '100%', boxSizing: 'border-box' }}
              />
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#8c7a5b' }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { key: 'all', label: 'All' },
                  { key: 'present', label: 'Present' },
                  { key: 'absent', label: 'Absent' },
                ].map(st => {
                  const active = detailStatusFilter === st.key;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setDetailStatusFilter(st.key)}
                      style={{
                        padding: '5px 11px',
                        borderRadius: '999px',
                        fontSize: '0.73rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: active ? '1px solid #785927' : '1px solid #e4d8bd',
                        background: active ? '#785927' : '#ffffff',
                        color: active ? '#ffffff' : '#6b5b3e',
                      }}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: '4px', background: '#f2ead9', padding: '3px', borderRadius: '10px' }}>
                {[
                  { key: 'list', label: 'List' },
                  { key: 'map', label: 'Grid' },
                ].map(m => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setDetailMode(m.key)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '7px',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      border: 'none',
                      cursor: 'pointer',
                      background: detailMode === m.key ? '#785927' : 'transparent',
                      color: detailMode === m.key ? '#ffffff' : '#6b5b3e',
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Student List / Grid */}
          {visibleStudents.length === 0 ? (
            <div className="golden-os-inset-card" style={{ padding: '28px 16px', alignItems: 'center', textAlign: 'center' }}>
              <span style={{ fontSize: '0.86rem', color: '#6b5b3e', fontWeight: 600 }}>No matching students in this session.</span>
            </div>
          ) : detailMode === 'list' ? (
            <div className="golden-os-list-shell">
              {visibleStudents.map(st => {
                const isPresent = st.status === 'Present';
                const isOpen = expandedStudentId === st.id;
                return (
                  <div key={st.id} style={{ borderBottom: '1px solid #efe5d1' }}>
                    <div
                      className="golden-os-list-row"
                      style={{ borderBottom: 'none', cursor: 'pointer' }}
                      onClick={() => setExpandedStudentId(isOpen ? null : st.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                        <UserAvatar user={st} name={st.name} fallback="ST" />
                        <span style={{ fontSize: '0.92rem', fontWeight: 700, color: '#25231f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {st.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (playCyberSound) playCyberSound('click');
                          toggleStudentSessionAttendance(st.id, st.status, selectedSession.date, selectedSession.period, selectedSession.subject_id);
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          flexShrink: 0,
                          background: isPresent ? 'rgba(5, 150, 105, 0.1)' : '#fef2f2',
                          color: isPresent ? '#047857' : '#dc2626',
                          border: `1px solid ${isPresent ? 'rgba(5, 150, 105, 0.25)' : '#fecaca'}`,
                        }}
                        title="Tap to toggle attendance"
                      >
                        {st.status}
                      </button>
                    </div>
                    {isOpen && (
                      <div style={{ padding: '0 16px 12px 66px', fontSize: '0.78rem', color: '#6b5b3e', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                        <span>Roll: <strong style={{ color: '#25231f' }}>{st.roll || '—'}</strong></span>
                        <span>Dept: <strong style={{ color: '#25231f' }}>{st.dep || '—'}</strong></span>
                        {st.semester && <span>Sem: <strong style={{ color: '#25231f' }}>{st.semester}</strong></span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '8px' }}>
              {visibleStudents.map(st => {
                const isPresent = st.status === 'Present';
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      if (playCyberSound) playCyberSound('click');
                      toggleStudentSessionAttendance(st.id, st.status, selectedSession.date, selectedSession.period, selectedSession.subject_id);
                    }}
                    className="golden-os-inset-card"
                    style={{
                      padding: '12px 8px',
                      alignItems: 'center',
                      textAlign: 'center',
                      gap: '6px',
                      cursor: 'pointer',
                      borderColor: isPresent ? '#a7f3d0' : '#fecaca',
                      background: '#ffffff',
                    }}
                  >
                    <UserAvatar
                      user={st}
                      name={st.name}
                      fallback="ST"
                      size={32}
                      style={{
                        fontSize: '0.74rem',
                        background: isPresent ? '#ecfdf5' : '#fef2f2',
                        borderColor: isPresent ? '#a7f3d0' : '#fecaca',
                        color: isPresent ? '#047857' : '#dc2626',
                      }}
                    />
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#25231f', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {st.name}
                    </span>
                    <span style={{ fontSize: '0.68rem', color: '#6b5b3e', fontFamily: 'monospace' }}>{st.roll}</span>
                  </button>
                );
              })}
            </div>
          )}
      </div>
    );
    }
  }

  if (!isDesktopSplit && detailViewContent) {
    return detailViewContent;
  }

  /* ===== MAIN GOLDEN GATE SESSION HISTORY VIEW (Instant 0ms Filters + All Periods + Date Selector) ===== */
  const avgPresence = filteredSessions.length > 0
    ? Math.round(filteredSessions.reduce((acc, s) => acc + ((s.present_count / ((s.present_count + s.absent_count) || 1)) * 100), 0) / filteredSessions.length)
    : 0;
  let busiestSlot = '--';
  if (filteredSessions.length > 0) {
    const slotCounts = filteredSessions.reduce((acc, s) => {
      acc[s.period] = (acc[s.period] || 0) + (s.present_count || 0);
      return acc;
    }, {});
    const bestKey = Object.keys(slotCounts).reduce((a, b) => (slotCounts[a] > slotCounts[b] ? a : b));
    busiestSlot = shortPeriodBadge(bestKey);
  }

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const filterSection = (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {/* Organized Date & Class Filter Section */}
        <div className="golden-os-form-section" style={{ gap: '10px' }}>
          {/* Row 1: Date Picker Bar + All Dates Toggle + Refresh */}
          <div className="form-group" style={{ margin: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '5px', margin: 0 }}>
                <Calendar size={12} color="#785927" />
                <span>Date</span>
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (playCyberSound) playCyberSound('click');
                    setHistoryFilterDate(historyFilterDate ? '' : todayIso);
                  }}
                  style={{
                    padding: '3px 9px',
                    borderRadius: '999px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: !historyFilterDate ? '1px solid #785927' : '1px solid #e4d8bd',
                    background: !historyFilterDate ? '#785927' : '#ffffff',
                    color: !historyFilterDate ? '#ffffff' : '#6b5b3e',
                  }}
                >
                  {historyFilterDate ? 'All Dates' : 'Today'}
                </button>
                {onRefresh && (
                  <button
                    type="button"
                    aria-label="Refresh session history"
                    onClick={() => {
                      if (playCyberSound) playCyberSound('click');
                      onRefresh();
                    }}
                    className="golden-os-feedback-filter-btn"
                    style={{ width: '28px', height: '26px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' }}
                    title="Refresh sessions"
                  >
                    <RefreshCw size={13} />
                  </button>
                )}
              </div>
            </div>
            <div className="students-half-row">
              <div className="date-picker-row" style={{ display: 'flex', alignItems: 'center', gap: '4px', width: '100%', minWidth: 0 }}>
                <button
                  type="button"
                  aria-label="Previous day"
                  onClick={() => { if (playCyberSound) playCyberSound('click'); shiftDate(historyFilterDate, -1, setHistoryFilterDate); }}
                  className="golden-os-feedback-filter-btn"
                  style={{ width: '28px', minWidth: '28px', height: '36px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '9px' }}
                >
                  <ChevronLeft size={14} />
                </button>
                <input
                  type="date"
                  className="form-input flex-input"
                  aria-label="Session date"
                  value={historyFilterDate}
                  onChange={e => setHistoryFilterDate(e.target.value)}
                  style={{ flex: 1, minWidth: 0, background: '#ffffff', height: '36px', padding: '0 6px', fontSize: '0.76rem', margin: 0 }}
                />
                <button
                  type="button"
                  aria-label="Next day"
                  onClick={() => { if (playCyberSound) playCyberSound('click'); shiftDate(historyFilterDate, 1, setHistoryFilterDate); }}
                  className="golden-os-feedback-filter-btn"
                  style={{ width: '28px', minWidth: '28px', height: '36px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '9px' }}
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              {userRole === 'admin' ? (
                <select
                  className="form-input"
                  aria-label="Filter by branch"
                  value={selectedHistoryDept}
                  onChange={e => setSelectedHistoryDept(e.target.value)}
                  style={{ background: '#ffffff', height: '36px', fontSize: '0.78rem', padding: '0 8px', width: '100%', minWidth: 0 }}
                >
                  {departmentsList.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              ) : subjects.length > 1 ? (
                <select
                  className="form-input"
                  aria-label="Filter by subject"
                  value={selectedHistorySubjectId || String(selectedSubjectId || '')}
                  onChange={e => setSelectedHistorySubjectId(e.target.value)}
                  style={{
                    background: '#faf5ea',
                    border: '1px solid #e7dac0',
                    borderRadius: '10px',
                    color: '#6e4e1c',
                    height: '36px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    padding: '0 8px',
                    width: '100%',
                    minWidth: 0,
                  }}
                >
                  {subjects.map(s => (
                    <option key={s.id} value={s.id.toString()}>
                      {s.name}{s.code ? ` (${s.code})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div style={{
                  height: '36px',
                  padding: '0 10px',
                  background: '#faf5ea',
                  border: '1px solid #e7dac0',
                  borderRadius: '10px',
                  color: '#6e4e1c',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  minWidth: 0,
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                }}>
                  <BookOpen size={13} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {activeTeacherSubject
                      ? `${activeTeacherSubject.name}${activeTeacherSubject.code ? ` (${activeTeacherSubject.code})` : ''}`
                      : (currentUser?.details?.subject_name || 'Assigned Subject')}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Subject & Period (50-50) */}
          <div className={`students-half-row ${userRole === 'admin' ? '' : 'is-single'}`}>
            {userRole === 'admin' && (
              <select
                className="form-input"
                aria-label="Filter by subject"
                value={selectedHistorySubjectId}
                onChange={e => setSelectedHistorySubjectId(e.target.value)}
                style={{ background: '#ffffff', height: '36px', fontSize: '0.78rem', padding: '0 8px', width: '100%', minWidth: 0 }}
              >
                {filteredSubjectsForDept.map(s => (
                  <option key={s.id} value={s.id.toString()}>
                    {s.name} ({s.code})
                  </option>
                ))}
                {filteredSubjectsForDept.length > 1 && (
                  <option value="all">All Subjects</option>
                )}
              </select>
            )}

            <select
              className="form-input"
              aria-label="Filter by period"
              value={historyFilterPeriod}
              onChange={e => setHistoryFilterPeriod(e.target.value)}
              style={{ background: '#ffffff', height: '36px', fontSize: '0.78rem', padding: '0 8px', width: '100%', minWidth: 0 }}
            >
              <option value="">All Periods (Full Day)</option>
              {PERIOD_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Sessions List */}
    </div>
  );

  const sessionsListSection = (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {filteredSessions.length === 0 ? (
          <div className="golden-os-inset-card" style={{ padding: '28px 16px', alignItems: 'center', textAlign: 'center', gap: '8px' }}>
            <Calendar size={28} style={{ color: '#9c8b6e' }} />
            <span style={{ fontWeight: 700, color: '#2b2112', fontSize: '0.9rem' }}>
              {historyFilterPeriod
                ? `No sessions for ${getPeriodSlotLabel ? getPeriodSlotLabel(historyFilterPeriod) : historyFilterPeriod}`
                : (historyFilterDate
                  ? `No class sessions recorded on ${isoToDmyDate(historyFilterDate)}`
                  : 'No class sessions recorded yet')}
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '4px' }}>
              {historyFilterPeriod && (
                <button
                  type="button"
                  onClick={() => { if (playCyberSound) playCyberSound('click'); setHistoryFilterPeriod(''); }}
                  className="golden-os-feedback-filter-btn"
                  style={{ padding: '7px 14px', borderRadius: '10px', fontSize: '0.8rem' }}
                >
                  Show All Periods
                </button>
              )}
              {historyFilterDate && sessionHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => { if (playCyberSound) playCyberSound('click'); setHistoryFilterDate(''); }}
                  className="golden-os-feedback-filter-btn"
                  style={{ padding: '7px 14px', borderRadius: '10px', fontSize: '0.8rem' }}
                >
                  View All Dates ({sessionHistory.length})
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="monthly-register-card">
            <div className="monthly-register-meta-bar" style={{ padding: '7px 12px' }}>
              <span style={{ fontWeight: 800, fontSize: '0.8rem' }}>
                {historyFilterDate ? isoToDmyDate(historyFilterDate) : 'All Dates'} · {filteredSessions.length} {filteredSessions.length === 1 ? 'Session' : 'Sessions'}
              </span>
              <span className="monthly-register-swipe-hint">Swipe ↔</span>
            </div>
            <div className="monthly-register-table-wrap" data-no-swipe="true">
                <table className="monthly-register-table student-master-register-table">
                  <thead>
                    <tr>
                      <th className="monthly-register-sticky col-roll">Period</th>
                      <th className="monthly-register-sticky col-name">Subject / Slot</th>
                      <th>Date</th>
                      <th>P / A</th>
                      <th className="col-pct">%</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSessions.map(session => {
                      const sessionKey = buildSessionKey(session);
                      const totalSt = (session.present_count || 0) + (session.absent_count || 0) || 1;
                      const pct = Math.round(((session.present_count || 0) / totalSt) * 100);
                      const slotLabel = session.period_label || (getPeriodSlotLabel ? getPeriodSlotLabel(session.period) : session.period);
                      const subjectText = session.subject_name
                        ? `${session.subject_name}${session.subject_code ? ` (${session.subject_code})` : ''}`
                        : slotLabel;

                      return (
                        <tr
                          key={sessionKey}
                          className="student-reg-row"
                          onClick={() => openSessionDetail(session)}
                        >
                          <td className="monthly-register-sticky col-roll" style={{ fontFamily: 'monospace' }}>
                            {shortPeriodBadge(session.period)}
                          </td>
                          <td className="monthly-register-sticky col-name">
                            <button
                              type="button"
                              className="monthly-register-name-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSessionDetail(session);
                              }}
                              title={`${subjectText} · ${slotLabel}`}
                            >
                              {subjectText}
                            </button>
                          </td>
                          <td className="student-reg-cell-muted">{session.date || '—'}</td>
                          <td className="student-reg-cell-muted">
                            {session.present_count}P · {session.absent_count}A
                          </td>
                          <td className={`col-pct ${pct < 75 ? 'is-low' : 'is-safe'}`}>{pct}%</td>
                          <td>
                            <button
                              type="button"
                              className="student-reg-edit-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSessionDetail(session);
                              }}
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
        )}
    </div>
  );

  if (historyViewMode === 'register') {
    return (
      <div key="sh-full-register" className="golden-os-page-bottom-safe" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div className="golden-os-segmented" style={{ alignSelf: 'flex-start', padding: '3px', borderRadius: '12px' }}>
          <button
            type="button"
            className={`golden-os-segmented-btn ${historyViewMode === 'register' ? 'active' : ''}`}
            onClick={() => { if (playCyberSound) playCyberSound('click'); setHistoryViewMode('register'); }}
            style={{ padding: '7px 14px', borderRadius: '9px', fontSize: '0.78rem', fontWeight: 700 }}
          >
            Register
          </button>
          <button
            type="button"
            className={`golden-os-segmented-btn ${historyViewMode === 'sessions' ? 'active' : ''}`}
            onClick={() => { if (playCyberSound) playCyberSound('click'); setHistoryViewMode('sessions'); }}
            style={{ padding: '7px 14px', borderRadius: '9px', fontSize: '0.78rem', fontWeight: 700 }}
          >
            Sessions
          </button>
        </div>

        <MonthlyAttendanceRegisterGrid
          allLogs={allLogs}
          students={students}
          departments={departments}
          subjects={subjects}
          selectedSubjectId={selectedSubjectId}
          logDeptFilter={logDeptFilter}
          setLogDeptFilter={setLogDeptFilter}
          logSearch={logSearch}
          setLogSearch={setLogSearch}
          onSelectLog={onSelectLog}
          onUpdateLogStatus={onUpdateLogStatus}
          canEditAttendance={userRole === 'admin' || userRole === 'teacher'}
          playCyberSound={playCyberSound}
        />
      </div>
    );
  }

  const modeSwitcher = (
    <div className="golden-os-segmented" style={{ alignSelf: 'flex-start', padding: '3px', borderRadius: '12px' }}>
      <button
        type="button"
        className={`golden-os-segmented-btn ${historyViewMode === 'register' ? 'active' : ''}`}
        onClick={() => { if (playCyberSound) playCyberSound('click'); setHistoryViewMode('register'); }}
        style={{ padding: '7px 14px', borderRadius: '9px', fontSize: '0.78rem', fontWeight: 700 }}
      >
        Register
      </button>
      <button
        type="button"
        className={`golden-os-segmented-btn ${historyViewMode === 'sessions' ? 'active' : ''}`}
        onClick={() => { if (playCyberSound) playCyberSound('click'); setHistoryViewMode('sessions'); }}
        style={{ padding: '7px 14px', borderRadius: '9px', fontSize: '0.78rem', fontWeight: 700 }}
      >
        Sessions
      </button>
    </div>
  );

  if (isDesktopSplit) {
    return (
      <div key="sh-split-view" className="desktop-split-view golden-os-page-bottom-safe">
        <div className="desktop-split-left">
          {modeSwitcher}
          {filterSection}
        </div>
        <div className="desktop-split-right">
          {detailViewContent || sessionsListSection}
        </div>
      </div>
    );
  }

  return (
    <div key="sh-list-view" className="golden-os-page-bottom-safe" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {modeSwitcher}
      {filterSection}
      {sessionsListSection}
    </div>
  );
}
