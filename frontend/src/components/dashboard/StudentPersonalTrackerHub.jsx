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
  Pencil,
  Minus,
  Flame,
  Send,
} from 'lucide-react';
import { personalTrackerApi } from '../../api/personalTrackerApi';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const TARGET_PRESETS = [65, 70, 75, 80, 85, 90];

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

function computeStreak(logs = []) {
  const sorted = [...logs]
    .filter((l) => l.status === 'P' || l.status === 'A')
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  let streak = 0;
  for (const l of sorted) {
    if (l.status === 'P') streak += 1;
    else break;
  }
  return streak;
}

function ProgressRing({ percent = 0, conducted = 0, target = 75, size = 66, stroke = 6 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = conducted > 0 ? Math.min(100, Math.max(0, percent)) : 0;
  const offset = c - (clamped / 100) * c;
  const color = conducted === 0 ? 'rgba(148,163,184,0.35)' : percent >= target ? '#10b981' : percent >= target - 5 ? '#f59e0b' : '#ef4444';

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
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
          style={{ transition: 'stroke-dashoffset 0.38s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div
        className="pt-ring-label"
        style={{
          color: conducted === 0 ? undefined : color,
        }}
      >
        {conducted > 0 ? `${percent.toFixed(0)}%` : '0%'}
      </div>
    </div>
  );
}

/**
 * Pro Interactive Apple-Clean Personal Attendance Tracker:
 * - Subjects Home: Progress Ring, Streak, Target %, Smart Bunk/Need Bar per row, Export CSV
 * - Subject Calendar: Monthly Grid + Note Dot + Edit/Target % + Selected Day Note + What-If Simulator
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
  const [noteInput, setNoteInput] = useState('');

  // What-If simulator counters
  const [simAttend, setSimAttend] = useState(2);
  const [simMiss, setSimMiss] = useState(1);

  // Add / Edit Subject modal
  const [showModal, setShowModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState(null);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newTarget, setNewTarget] = useState(75);
  const [formError, setFormError] = useState('');

  // Other UI toggles
  const [showCompare, setShowCompare] = useState(false);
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
      if (l?.date) map[l.date] = l;
    });
    return map;
  }, [subjectLogs]);

  useEffect(() => {
    const existingNote = logsByDate[selectedDate]?.note || '';
    setNoteInput(existingNote);
  }, [selectedDate, logsByDate]);

  const monthCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);
  const subjectStreak = useMemo(() => computeStreak(subjectLogs), [subjectLogs]);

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
    setSimAttend(2);
    setSimMiss(1);
  };

  const openAddModal = () => {
    setEditingSubject(null);
    setNewName('');
    setNewCode('');
    setNewTarget(75);
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (subj) => {
    setEditingSubject(subj);
    setNewName(subj.name || '');
    setNewCode(subj.code || '');
    setNewTarget(Number(subj.target_pct) || 75);
    setFormError('');
    setShowModal(true);
  };

  const handleMarkSelectedDate = async (status, customNote = undefined) => {
    if (!activeSubject) return;
    playCyberSound('click');
    const finalNote = customNote !== undefined ? customNote : noteInput.trim() || null;
    const res = await personalTrackerApi.markAttendance(token, {
      subject_id: activeSubject.id,
      date: selectedDate,
      status,
      note: status === 'CLEAR' ? null : finalNote,
    });
    setSubjectLogs((prev) => {
      const rest = prev.filter((l) => l.date !== selectedDate);
      if (res?.status) {
        return [...rest, { subject_id: activeSubject.id, date: selectedDate, status: res.status, note: res.note || null }];
      }
      return rest;
    });
    if (status === 'CLEAR') setNoteInput('');
    await loadSummary();
  };

  const handleSaveNote = async (e) => {
    e.preventDefault();
    if (!activeSubject) return;
    const currentStatus = logsByDate[selectedDate]?.status || 'P';
    await handleMarkSelectedDate(currentStatus, noteInput.trim() || null);
    showToast('Note saved');
  };

  const handleSubmitSubject = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!newName.trim()) {
      setFormError('Please enter a subject name.');
      return;
    }
    try {
      if (editingSubject) {
        await personalTrackerApi.updateSubject(token, editingSubject.id, {
          name: newName.trim(),
          code: newCode.trim() || null,
          target_pct: Number(newTarget) || 75,
        });
        setShowModal(false);
        showToast('Subject updated');
        await loadSummary();
      } else {
        const created = await personalTrackerApi.addSubject(token, {
          name: newName.trim(),
          code: newCode.trim() || null,
          target_pct: Number(newTarget) || 75,
        });
        setShowModal(false);
        await loadSummary();
        if (created?.id) handleOpenSubject(created);
      }
    } catch (err) {
      setFormError(err?.message || 'Could not save subject.');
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

  const handleExportCsv = () => {
    playCyberSound('click');
    personalTrackerApi.exportCsv(token);
    showToast('Exported CSV');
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
  const selectedLog = logsByDate[selectedDate] || null;
  const selectedStatus = selectedLog?.status || null;

  // ── VIEW 2: DEDICATED INTERACTIVE SUBJECT CALENDAR ─────────────────────────
  if (activeSubject) {
    const sTarget = Number(activeSubject.target_pct) || 75;
    const sPct = activeSubject.conducted > 0 ? activeSubject.percentage : 0;
    const sSafe = activeSubject.conducted === 0 || activeSubject.percentage >= sTarget;
    const title = activeSubject.code && !activeSubject.name.includes(activeSubject.code)
      ? `${activeSubject.name} (${activeSubject.code})`
      : activeSubject.name;

    // Live What-If projections
    const projAttendPct = (activeSubject.conducted + simAttend) > 0
      ? (((activeSubject.attended + simAttend) / (activeSubject.conducted + simAttend)) * 100)
      : 0;
    const projMissPct = (activeSubject.conducted + simMiss) > 0
      ? ((activeSubject.attended / (activeSubject.conducted + simMiss)) * 100)
      : 0;

    return (
      <div className="pt-hub">
        {/* Header with Back, Title, Edit & Delete */}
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
          <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              className="pt-icon-circle"
              onClick={() => openEditModal(activeSubject)}
              aria-label="Edit subject"
              title="Edit subject & target %"
            >
              <Pencil size={14} strokeWidth={2.1} />
            </button>
            <button
              type="button"
              className="pt-icon-circle is-danger"
              onClick={handleDeleteActiveSubject}
              aria-label={`Delete ${activeSubject.name}`}
              title="Delete subject"
            >
              <Trash2 size={14} strokeWidth={2} />
            </button>
          </div>
        </div>

        {toastMsg && (
          <div className="pt-toast">
            <CheckCircle2 size={14} />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Compact Stat Pills Strip */}
        <div className="pt-stat-strip">
          <span className={`pt-mini-pill ${activeSubject.conducted === 0 ? 'is-neutral' : sSafe ? 'is-safe' : 'is-risk'}`}>
            {activeSubject.conducted > 0 ? `${sPct.toFixed(1)}%` : '0%'}
          </span>
          <span className="pt-mini-pill is-safe">{activeSubject.attended} P</span>
          <span className="pt-mini-pill is-risk">{activeSubject.absent} A</span>
          <span className="pt-mini-pill is-amber">{activeSubject.cancelled} C</span>
          <span className="pt-mini-pill is-neutral">Target {sTarget}%</span>
          {subjectStreak > 0 && (
            <span className="pt-mini-pill is-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
              <Flame size={11} /> {subjectStreak}
            </span>
          )}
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
              const entry = logsByDate[cell.iso];
              const st = entry?.status;
              const hasNote = Boolean(entry?.note);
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
                  <span>{cell.day}</span>
                  {hasNote && <span className="pt-note-dot" />}
                </button>
              );
            })}
          </div>

          {/* Subtle Legend */}
          <div className="pt-cal-legend">
            <span><i className="dot is-P" />Present</span>
            <span><i className="dot is-A" />Absent</span>
            <span><i className="dot is-C" />Cancelled</span>
          </div>
        </div>

        {/* Selected Date Mark + Note Card */}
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

          {/* Optional Note Input */}
          <form onSubmit={handleSaveNote} className="pt-note-row">
            <input
              type="text"
              className="pt-note-input"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Add note (e.g., extra class, medical)..."
              maxLength={120}
            />
            <button type="submit" className="pt-note-save" aria-label="Save note" title="Save note">
              <Send size={13} />
            </button>
          </form>
        </div>

        {/* Interactive What-If Simulator */}
        <div className="pt-card pt-sim-card">
          <div className="pt-section-label" style={{ paddingLeft: 0, marginBottom: '8px' }}>
            WHAT-IF SIMULATOR
          </div>

          <div className="pt-sim-row">
            <span className="pt-sim-label">Attend next</span>
            <div className="pt-stepper">
              <button type="button" onClick={() => setSimAttend((n) => Math.max(0, n - 1))} aria-label="Decrease attend">
                <Minus size={12} />
              </button>
              <span>{simAttend}</span>
              <button type="button" onClick={() => setSimAttend((n) => Math.min(30, n + 1))} aria-label="Increase attend">
                <Plus size={12} />
              </button>
            </div>
            <span className={`pt-sim-result ${projAttendPct >= sTarget ? 'is-safe' : 'is-risk'}`}>
              {projAttendPct.toFixed(1)}%
            </span>
          </div>

          <div className="pt-sim-row" style={{ marginTop: '8px' }}>
            <span className="pt-sim-label">Miss next</span>
            <div className="pt-stepper">
              <button type="button" onClick={() => setSimMiss((n) => Math.max(0, n - 1))} aria-label="Decrease miss">
                <Minus size={12} />
              </button>
              <span>{simMiss}</span>
              <button type="button" onClick={() => setSimMiss((n) => Math.min(30, n + 1))} aria-label="Increase miss">
                <Plus size={12} />
              </button>
            </div>
            <span className={`pt-sim-result ${projMissPct >= sTarget ? 'is-safe' : 'is-risk'}`}>
              {projMissPct.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Reuse Add/Edit Subject Modal */}
        {showModal && (
          <div className="pt-modal-backdrop" onClick={() => setShowModal(false)}>
            <div className="pt-modal" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                <h3 className="pt-hub-title" style={{ fontSize: '1rem' }}>Edit Subject</h3>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  aria-label="Close modal"
                  style={{ border: 'none', background: 'transparent', color: '#9ca3af', cursor: 'pointer', padding: '2px' }}
                >
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={handleSubmitSubject} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label className="pt-stat-lbl" style={{ display: 'block', marginBottom: '4px' }}>Subject Name</label>
                  <input type="text" className="pt-input" value={newName} onChange={(e) => setNewName(e.target.value)} />
                </div>
                <div>
                  <label className="pt-stat-lbl" style={{ display: 'block', marginBottom: '4px' }}>Code (Optional)</label>
                  <input type="text" className="pt-input" value={newCode} onChange={(e) => setNewCode(e.target.value)} />
                </div>
                <div>
                  <label className="pt-stat-lbl" style={{ display: 'block', marginBottom: '6px' }}>Target % ({newTarget}%)</label>
                  <div className="pt-target-pills">
                    {TARGET_PRESETS.map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setNewTarget(pct)}
                        className={`pt-target-pill ${Number(newTarget) === pct ? 'is-active' : ''}`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
                {formError && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#ef4444', fontSize: '0.75rem', fontWeight: 600 }}>
                    <AlertCircle size={13} />
                    <span>{formError}</span>
                  </div>
                )}
                <button type="submit" className="pt-primary-btn" style={{ marginTop: '4px', width: '100%' }}>
                  Save Changes
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── VIEW 1: INTERACTIVE APPLE-CLEAN SUBJECTS HOME ──────────────────────────
  return (
    <div className="pt-hub">
      {/* Minimal Header with Export & Add */}
      <div className="pt-apple-topbar">
        <h2 className="pt-hub-title">Personal Tracker</h2>
        <div style={{ display: 'flex', gap: '7px', flexShrink: 0 }}>
          {overall.conducted > 0 && (
            <button
              type="button"
              className="pt-icon-circle"
              onClick={handleExportCsv}
              aria-label="Export CSV"
              title="Export CSV"
            >
              <Download size={15} strokeWidth={2.1} />
            </button>
          )}
          <button
            type="button"
            className="pt-icon-circle is-add"
            onClick={openAddModal}
            aria-label="Add subject"
            title="Add subject"
          >
            <Plus size={19} strokeWidth={2.4} />
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="pt-toast">
          <CheckCircle2 size={14} />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Hero Card with Center-% Progress Ring & Smart Chips */}
      <div className="pt-card pt-hero-card">
        <div className="pt-hero-left">
          <ProgressRing percent={overall.percentage} conducted={overall.conducted} target={75} size={66} stroke={6} />
          <div style={{ minWidth: 0 }}>
            <div className="pt-stat-num" style={{ fontSize: '1.15rem' }}>
              {overall.attended} / {overall.conducted} <span className="pt-stat-lbl" style={{ fontWeight: 600 }}>Attended</span>
            </div>
            <div className="pt-hero-chips">
              <span className={`pt-mini-pill ${overall.conducted === 0 ? 'is-neutral' : isSafe ? 'is-safe' : 'is-risk'}`}>
                {overall.conducted === 0
                  ? 'Tap + to start'
                  : isSafe
                    ? `Safe: miss ${overall.bunk_allowance}`
                    : `Need next ${overall.classes_needed}`}
              </span>
              <span className="pt-mini-pill is-neutral">Target 75%</span>
            </div>
          </div>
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
            Add a subject, then tap it anytime to open its interactive calendar &amp; simulator.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {branchSubjects.length > 0 && (
              <button type="button" className="pt-primary-btn" onClick={handleImportBranch}>
                <Download size={14} />
                <span>Import Branch</span>
              </button>
            )}
            <button type="button" className="pt-secondary-btn" onClick={openAddModal}>
              <Plus size={14} />
              <span>Add Subject</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="pt-list-section">
          <div className="pt-section-label">SUBJECTS ({subjects.length})</div>
          <div className="pt-grouped-card">
            {subjects.map((subj, idx) => {
              const sTarget = Number(subj.target_pct) || 75;
              const pct = subj.conducted > 0 ? subj.percentage : 0;
              const subjSafe = subj.conducted === 0 || subj.percentage >= sTarget;
              const barColor = subj.conducted === 0 ? 'rgba(148,163,184,0.32)' : subjSafe ? '#10b981' : '#ef4444';
              const displayTitle = subj.code && !subj.name.includes(subj.code)
                ? `${subj.name} (${subj.code})`
                : subj.name;
              const insight = subj.conducted === 0
                ? 'Tap to open calendar'
                : subjSafe
                  ? `Safe: miss ${subj.bunk_allowance}`
                  : `Need next ${subj.classes_needed}`;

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
                      {subj.attended}/{subj.conducted} •{' '}
                      <span style={{ color: subj.conducted === 0 ? undefined : subjSafe ? '#0f8a5f' : '#dc2626', fontWeight: 700 }}>
                        {insight}
                      </span>
                    </span>
                    <div className="pt-track" style={{ marginTop: '6px' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(100, Math.max(0, pct))}%`,
                          borderRadius: '999px',
                          background: barColor,
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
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

      {/* Add Subject Modal with Target % Pills */}
      {showModal && (
        <div className="pt-modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="pt-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <h3 className="pt-hub-title" style={{ fontSize: '1rem' }}>
                {editingSubject ? 'Edit Subject' : 'New Subject'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close modal"
                style={{ border: 'none', background: 'transparent', color: '#9ca3af', cursor: 'pointer', padding: '2px' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitSubject} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label className="pt-stat-lbl" style={{ display: 'block', marginBottom: '4px' }}>Subject Name</label>
                <input
                  type="text"
                  className="pt-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., MATH, DSA, DBMS"
                />
              </div>

              <div>
                <label className="pt-stat-lbl" style={{ display: 'block', marginBottom: '4px' }}>Code (Optional)</label>
                <input
                  type="text"
                  className="pt-input"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="e.g., 103"
                />
              </div>

              <div>
                <label className="pt-stat-lbl" style={{ display: 'block', marginBottom: '6px' }}>Target % ({newTarget}%)</label>
                <div className="pt-target-pills">
                  {TARGET_PRESETS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setNewTarget(pct)}
                      className={`pt-target-pill ${Number(newTarget) === pct ? 'is-active' : ''}`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              {formError && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#ef4444', fontSize: '0.75rem', fontWeight: 600 }}>
                  <AlertCircle size={13} />
                  <span>{formError}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                {!editingSubject && branchSubjects.length > 0 && (
                  <button
                    type="button"
                    className="pt-secondary-btn"
                    style={{ flex: 1 }}
                    onClick={async () => {
                      await handleImportBranch();
                      setShowModal(false);
                    }}
                  >
                    Import Branch
                  </button>
                )}
                <button type="submit" className="pt-primary-btn" style={{ flex: 1 }}>
                  {editingSubject ? 'Save' : 'Add Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
