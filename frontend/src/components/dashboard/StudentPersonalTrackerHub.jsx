import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Download,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { personalTrackerApi } from '../../api/personalTrackerApi';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const getTodayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const formatFullDate = (isoDate) => {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return isoDate;
  }
};

const formatMonthTitle = (year, monthIdx) =>
  new Date(year, monthIdx, 1).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  });

const buildMonthGrid = (year, monthIdx) => {
  const firstDay = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, iso });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
};

function ProgressRing({ percent = 0, conducted = 0, size = 56, stroke = 5 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = conducted > 0 ? Math.min(100, Math.max(0, percent)) : 0;
  const offset = c - (clamped / 100) * c;
  const color = conducted === 0 ? 'rgba(148,163,184,0.35)' : percent >= 75 ? '#10b981' : '#ef4444';

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="pt-ring">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        className="pt-ring-track"
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 0.35s ease' }}
      />
    </svg>
  );
}

/**
 * Apple-clean Personal Attendance Tracker:
 * 1) Minimal grouped Subjects List
 * 2) Tap any subject → Dedicated Monthly Attendance Calendar for marking P / A / C
 */
export default function StudentPersonalTrackerHub({
  token,
  branchSubjects = [],
  officialRate = 0,
  officialAttended = 0,
  officialTotal = 0,
  onSummaryChange = () => {},
  playCyberSound = () => {},
}) {
  const todayIso = useMemo(() => getTodayIso(), []);
  const now = useMemo(() => new Date(), []);

  const [summary, setSummary] = useState(() => personalTrackerApi.getCachedSummary(token, todayIso));
  const [isLoading, setIsLoading] = useState(false);

  // Selected subject for Calendar View
  const [activeSubjectId, setActiveSubjectId] = useState(null);
  const [subjectLogs, setSubjectLogs] = useState([]);
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayIso);

  // UI toggles
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [formError, setFormError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const onSummaryChangeRef = useRef(onSummaryChange);
  useEffect(() => {
    onSummaryChangeRef.current = onSummaryChange;
  }, [onSummaryChange]);

  const showToast = (msg) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2200);
  };

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await personalTrackerApi.fetchSummary(token, todayIso);
      setSummary(data);
      if (typeof onSummaryChangeRef.current === 'function') {
        onSummaryChangeRef.current(data);
      }
    } finally {
      setIsLoading(false);
    }
  }, [token, todayIso]);

  const loadSubjectLogs = useCallback(async (subjId) => {
    if (!subjId) {
      setSubjectLogs([]);
      return;
    }
    setSubjectLogs(personalTrackerApi.getCachedLogs(token, subjId));
    const logs = await personalTrackerApi.fetchSubjectLogs(token, subjId);
    setSubjectLogs(Array.isArray(logs) ? logs : []);
  }, [token]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (activeSubjectId !== null) {
      loadSubjectLogs(activeSubjectId);
    }
  }, [activeSubjectId, loadSubjectLogs]);

  const subjects = Array.isArray(summary?.subjects) ? summary.subjects : [];
  const activeSubject = useMemo(
    () => subjects.find((s) => String(s.id) === String(activeSubjectId)) || null,
    [subjects, activeSubjectId],
  );

  const logsByDate = useMemo(() => {
    const map = {};
    subjectLogs.forEach((l) => {
      if (l?.date) map[l.date] = l.status;
    });
    return map;
  }, [subjectLogs]);

  const monthCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);

  const handleShiftMonth = (delta) => {
    playCyberSound('click');
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const handleOpenSubject = (subj) => {
    playCyberSound('click');
    setActiveSubjectId(subj.id);
    setSelectedDate(todayIso);
    const d = new Date();
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
  };

  const handleMarkSelectedDate = async (status) => {
    if (!activeSubject) return;
    playCyberSound('click');
    const res = await personalTrackerApi.markAttendance(token, {
      subject_id: activeSubject.id,
      date: selectedDate,
      status,
    });
    // Instant optimistic update for smooth Apple-like response
    setSubjectLogs((prev) => {
      const rest = prev.filter((l) => l.date !== selectedDate);
      if (res?.status) {
        return [...rest, { subject_id: activeSubject.id, date: selectedDate, status: res.status }];
      }
      return rest;
    });
    await loadSummary();
  };

  const handleAddSubject = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!newName.trim()) {
      setFormError('Please enter a subject name.');
      return;
    }
    try {
      const created = await personalTrackerApi.addSubject(token, {
        name: newName.trim(),
        code: newCode.trim() || null,
        target_pct: 75,
      });
      setNewName('');
      setNewCode('');
      setShowAddModal(false);
      await loadSummary();
      if (created?.id) {
        handleOpenSubject(created);
      }
    } catch (err) {
      setFormError(err?.message || 'Could not add subject.');
    }
  };

  const handleImportBranch = async () => {
    playCyberSound('click');
    const res = await personalTrackerApi.importBranchSubjects(token, branchSubjects);
    if (res?.added > 0) {
      showToast(`Imported ${res.added} subject${res.added > 1 ? 's' : ''}`);
    } else if (branchSubjects.length === 0) {
      showToast('No branch subjects found — add manually');
    } else {
      showToast('All branch subjects are already added');
    }
    await loadSummary();
  };

  const handleDeleteActiveSubject = async () => {
    if (!activeSubject) return;
    playCyberSound('click');
    await personalTrackerApi.deleteSubject(token, activeSubject.id);
    setActiveSubjectId(null);
    showToast(`Removed ${activeSubject.name}`);
    await loadSummary();
  };

  const overall = summary?.overall || {
    attended: 0,
    conducted: 0,
    cancelled: 0,
    percentage: 0,
    bunk_allowance: 0,
    classes_needed: 0,
  };
  const isSafe = overall.conducted === 0 || overall.percentage >= 75;
  const selectedStatus = logsByDate[selectedDate] || null;

  // ── VIEW 2: DEDICATED SUBJECT CALENDAR ─────────────────────────────────────
  if (activeSubject) {
    const sPct = activeSubject.conducted > 0 ? activeSubject.percentage : 0;
    const sSafe = activeSubject.conducted === 0 || activeSubject.percentage >= (activeSubject.target_pct || 75);
    const title = activeSubject.code && !activeSubject.name.includes(activeSubject.code)
      ? `${activeSubject.name} (${activeSubject.code})`
      : activeSubject.name;

    return (
      <div className="pt-hub">
        {/* Clean Subject Calendar Header */}
        <div className="pt-apple-topbar">
          <button
            type="button"
            className="pt-icon-circle"
            onClick={() => { playCyberSound('click'); setActiveSubjectId(null); }}
            aria-label="Back to subjects"
          >
            <ArrowLeft size={17} strokeWidth={2.2} />
          </button>
          <h2 className="pt-hub-title pt-ellipsis">{title}</h2>
          <button
            type="button"
            className="pt-icon-circle is-danger"
            onClick={handleDeleteActiveSubject}
            aria-label={`Delete ${activeSubject.name}`}
            title="Delete subject"
          >
            <Trash2 size={15} strokeWidth={2} />
          </button>
        </div>

        {/* Compact Single-Row Subject Stat Pills */}
        <div className="pt-stat-strip">
          <span className={`pt-mini-pill ${activeSubject.conducted === 0 ? 'is-neutral' : sSafe ? 'is-safe' : 'is-risk'}`}>
            {activeSubject.conducted > 0 ? `${sPct.toFixed(1)}%` : '0%'}
          </span>
          <span className="pt-mini-pill is-safe">{activeSubject.attended} P</span>
          <span className="pt-mini-pill is-risk">{activeSubject.absent} A</span>
          <span className="pt-mini-pill is-amber">{activeSubject.cancelled} C</span>
        </div>

        {/* Apple-Style Monthly Calendar Card */}
        <div className="pt-card pt-cal-card">
          <div className="pt-cal-header">
            <button
              type="button"
              className="pt-cal-nav-btn"
              onClick={() => handleShiftMonth(-1)}
              aria-label="Previous month"
            >
              <ChevronLeft size={17} />
            </button>
            <div className="pt-cal-month">{formatMonthTitle(calYear, calMonth)}</div>
            <button
              type="button"
              className="pt-cal-nav-btn"
              onClick={() => handleShiftMonth(1)}
              aria-label="Next month"
            >
              <ChevronRight size={17} />
            </button>
          </div>

          <div className="pt-cal-weekdays">
            {WEEKDAYS.map((w, idx) => (
              <span key={`${w}-${idx}`} className="pt-cal-weekday">{w}</span>
            ))}
          </div>

          <div className="pt-cal-grid">
            {monthCells.map((cell, idx) => {
              if (!cell) return <span key={`empty-${idx}`} className="pt-cal-cell is-empty" />;
              const st = logsByDate[cell.iso];
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === todayIso;
              const isFuture = cell.iso > todayIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => {
                    playCyberSound('click');
                    setSelectedDate(cell.iso);
                  }}
                  className={[
                    'pt-cal-day',
                    st ? `status-${st}` : '',
                    isSelected ? 'is-selected' : '',
                    isToday ? 'is-today' : '',
                    isFuture ? 'is-future' : '',
                  ].filter(Boolean).join(' ')}
                  aria-label={`${cell.iso}${st ? ` marked ${st}` : ''}`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sleek Selected Date Mark Card */}
        <div className="pt-card pt-action-card">
          <div className="pt-action-top">
            <span className="pt-action-date">{formatFullDate(selectedDate)}</span>
            {selectedStatus && (
              <button
                type="button"
                className="pt-clear-btn"
                onClick={() => handleMarkSelectedDate('CLEAR')}
              >
                Clear
              </button>
            )}
          </div>

          <div className="pt-action-grid">
            {[
              { code: 'P', label: 'Present' },
              { code: 'A', label: 'Absent' },
              { code: 'C', label: 'Cancelled' },
            ].map((btn) => {
              const active = selectedStatus === btn.code;
              return (
                <button
                  key={btn.code}
                  type="button"
                  onClick={() => handleMarkSelectedDate(btn.code)}
                  className={`pt-action-btn ${active ? `is-active is-${btn.code}` : ''}`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ── VIEW 1: APPLE-CLEAN SUBJECTS LIST ──────────────────────────────────────
  return (
    <div className="pt-hub">
      {/* Minimal Header */}
      <div className="pt-apple-topbar">
        <h2 className="pt-hub-title">Personal Tracker</h2>
        <button
          type="button"
          className="pt-icon-circle is-add"
          onClick={() => { setFormError(''); setShowAddModal(true); }}
          aria-label="Add subject"
          title="Add subject"
        >
          <Plus size={19} strokeWidth={2.4} />
        </button>
      </div>

      {toastMsg && (
        <div className="pt-toast">
          <CheckCircle2 size={14} />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Clean Hero Summary Card with Progress Ring */}
      <div className="pt-card pt-hero-card">
        <div className="pt-hero-left">
          <ProgressRing percent={overall.percentage} conducted={overall.conducted} size={58} stroke={5.5} />
          <div>
            <div className={`pt-overall-pct ${overall.conducted === 0 ? '' : isSafe ? 'is-safe' : 'is-risk'}`}>
              {overall.conducted > 0 ? `${overall.percentage.toFixed(1)}%` : '0.0%'}
            </div>
            <div className="pt-stat-lbl">
              {overall.conducted === 0
                ? 'Private self-track'
                : isSafe
                  ? `Safe • Can miss ${overall.bunk_allowance}`
                  : `Need ${overall.classes_needed} more`}
            </div>
          </div>
        </div>

        <div className="pt-hero-right">
          <div className="pt-stat-num">{overall.attended} / {overall.conducted}</div>
          <div className="pt-stat-lbl">Attended</div>
        </div>
      </div>

      {/* Subjects Section */}
      {isLoading && subjects.length === 0 ? (
        <div className="pt-source-note" style={{ padding: '24px', textAlign: 'center', fontSize: '0.84rem' }}>
          Loading...
        </div>
      ) : subjects.length === 0 ? (
        <div className="pt-empty-box">
          <div className="pt-empty-title">No subjects yet</div>
          <p className="pt-empty-sub">
            Add a subject, then tap it anytime to mark attendance on its calendar.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {branchSubjects.length > 0 && (
              <button type="button" className="pt-primary-btn" onClick={handleImportBranch}>
                <Download size={14} />
                <span>Import Branch</span>
              </button>
            )}
            <button
              type="button"
              className="pt-secondary-btn"
              onClick={() => { setFormError(''); setShowAddModal(true); }}
            >
              <Plus size={14} />
              <span>Add Subject</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="pt-list-section">
          <div className="pt-section-label">SUBJECTS</div>
          <div className="pt-grouped-card">
            {subjects.map((subj, idx) => {
              const pct = subj.conducted > 0 ? subj.percentage : 0;
              const subjSafe = subj.conducted === 0 || subj.percentage >= (subj.target_pct || 75);
              const displayTitle = subj.code && !subj.name.includes(subj.code)
                ? `${subj.name} (${subj.code})`
                : subj.name;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => handleOpenSubject(subj)}
                  className={`pt-list-row ${idx < subjects.length - 1 ? 'has-divider' : ''}`}
                >
                  <div className="pt-list-row-left">
                    <span className="pt-subject-name">{displayTitle}</span>
                    <span className="pt-subject-meta">
                      {subj.attended} / {subj.conducted} classes
                    </span>
                  </div>
                  <div className="pt-list-row-right">
                    <span className={`pt-row-pct ${subj.conducted === 0 ? 'is-neutral' : subjSafe ? 'is-safe' : 'is-risk'}`}>
                      {subj.conducted > 0 ? `${pct.toFixed(1)}%` : '—'}
                    </span>
                    <ChevronRight size={16} className="pt-chevron" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Minimal Compare Toggle */}
      <button
        type="button"
        className="pt-compare-link"
        onClick={() => { playCyberSound('click'); setShowCompare((v) => !v); }}
      >
        <span>Compare with Official</span>
        <ArrowRight size={14} />
      </button>

      {showCompare && (
        <div className="pt-compare-grid">
          <div className="pt-compare-box-official">
            <div className="pt-compare-lbl">Official</div>
            <div className="pt-compare-val">{Number(officialRate || 0).toFixed(1)}%</div>
            <div className="pt-compare-sub">{officialAttended} / {officialTotal}</div>
          </div>
          <div className="pt-compare-box-personal">
            <div className="pt-compare-lbl">Personal</div>
            <div className="pt-compare-val">
              {overall.conducted > 0 ? `${overall.percentage.toFixed(1)}%` : '0.0%'}
            </div>
            <div className="pt-compare-sub">{overall.attended} / {overall.conducted}</div>
          </div>
        </div>
      )}

      {/* Add Subject Modal */}
      {showAddModal && (
        <div className="pt-modal-backdrop" onClick={() => setShowAddModal(false)}>
          <div className="pt-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <h3 className="pt-hub-title" style={{ fontSize: '1rem' }}>New Subject</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                style={{ border: 'none', background: 'transparent', color: '#9ca3af', cursor: 'pointer', padding: '2px' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddSubject} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label className="pt-stat-lbl" style={{ display: 'block', marginBottom: '4px' }}>
                  Subject Name
                </label>
                <input
                  type="text"
                  className="pt-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., MATH, DSA, DBMS"
                />
              </div>

              <div>
                <label className="pt-stat-lbl" style={{ display: 'block', marginBottom: '4px' }}>
                  Code (Optional)
                </label>
                <input
                  type="text"
                  className="pt-input"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="e.g., 103"
                />
              </div>

              {formError && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#ef4444', fontSize: '0.75rem', fontWeight: 600 }}>
                  <AlertCircle size={13} />
                  <span>{formError}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                {branchSubjects.length > 0 && (
                  <button
                    type="button"
                    className="pt-secondary-btn"
                    style={{ flex: 1 }}
                    onClick={async () => {
                      await handleImportBranch();
                      setShowAddModal(false);
                    }}
                  >
                    Import Branch
                  </button>
                )}
                <button type="submit" className="pt-primary-btn" style={{ flex: 1 }}>
                  Add Subject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
