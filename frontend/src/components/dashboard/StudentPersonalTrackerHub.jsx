import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Lock,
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

const formatDisplayDate = (isoDate) => {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return isoDate;
  }
};

const shiftIsoDate = (isoDate, deltaDays) => {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

const getTodayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/**
 * Student Personal Attendance Tracker (Private / Self-Track)
 * Full Light & Dark mode support with 10px balanced side padding.
 */
export default function StudentPersonalTrackerHub({
  token,
  branchSubjects = [],
  officialRate = 0,
  officialAttended = 0,
  officialTotal = 0,
  onNavigateBack = () => {},
  onSummaryChange = () => {},
  playCyberSound = () => {},
}) {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [summary, setSummary] = useState(() => personalTrackerApi.getCachedSummary(token, todayIso));
  const [isLoading, setIsLoading] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [formError, setFormError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2600);
  };

  const onSummaryChangeRef = useRef(onSummaryChange);
  useEffect(() => {
    onSummaryChangeRef.current = onSummaryChange;
  }, [onSummaryChange]);

  const loadSummary = useCallback(async (dateStr = selectedDate) => {
    setIsLoading(true);
    try {
      const data = await personalTrackerApi.fetchSummary(token, dateStr);
      setSummary(data);
      if (typeof onSummaryChangeRef.current === 'function') {
        onSummaryChangeRef.current(data);
      }
    } finally {
      setIsLoading(false);
    }
  }, [token, selectedDate]);

  useEffect(() => {
    loadSummary(selectedDate);
  }, [selectedDate, loadSummary]);

  const handleMark = async (subjectId, status) => {
    playCyberSound('click');
    await personalTrackerApi.markAttendance(token, {
      subject_id: subjectId,
      date: selectedDate,
      status,
    });
    await loadSummary(selectedDate);
  };

  const handleAddSubject = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!newName.trim()) {
      setFormError('Please enter a subject name.');
      return;
    }
    try {
      await personalTrackerApi.addSubject(token, {
        name: newName.trim(),
        code: newCode.trim() || null,
        target_pct: 75,
      });
      setNewName('');
      setNewCode('');
      setShowAddModal(false);
      showToast('Subject added to personal tracker');
      await loadSummary(selectedDate);
    } catch (err) {
      setFormError(err?.message || 'Could not add subject.');
    }
  };

  const handleImportBranch = async () => {
    playCyberSound('click');
    const res = await personalTrackerApi.importBranchSubjects(token, branchSubjects);
    if (res?.added > 0) {
      showToast(`Imported ${res.added} branch subject${res.added > 1 ? 's' : ''}`);
    } else {
      showToast('All branch subjects are already added');
    }
    await loadSummary(selectedDate);
  };

  const handleDelete = async (subj) => {
    playCyberSound('click');
    await personalTrackerApi.deleteSubject(token, subj.id);
    showToast(`Removed ${subj.name}`);
    await loadSummary(selectedDate);
  };

  const overall = summary?.overall || {
    attended: 0,
    conducted: 0,
    cancelled: 0,
    percentage: 100.0,
    status: 'SAFE',
    bunk_allowance: 0,
    classes_needed: 0,
  };
  const subjects = Array.isArray(summary?.subjects) ? summary.subjects : [];
  const isSafe = overall.percentage >= 75;
  const dateLabel = selectedDate === todayIso ? `Today • ${formatDisplayDate(selectedDate)}` : formatDisplayDate(selectedDate);
  const pillClass = overall.conducted === 0 ? 'is-empty' : isSafe ? 'is-safe' : 'is-risk';

  return (
    <div className="pt-hub">
      {/* Header Row (no duplicate back arrow; app topbar handles Back navigation) */}
      <div className="pt-hub-header" style={{ justifyContent: 'space-between' }}>
        <h2 className="pt-hub-title">My Personal Tracker</h2>
        <span className="pt-self-badge">SELF TRACK</span>
      </div>

      {/* Private Mode Banner */}
      <div className="pt-private-banner">
        <Lock size={14} strokeWidth={2.2} style={{ flexShrink: 0 }} />
        <span>Private Mode • Does not affect official attendance</span>
      </div>

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="pt-toast">
          <CheckCircle2 size={14} />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Overall Summary Card */}
      <div className="pt-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div>
            <div className={`pt-overall-pct ${overall.conducted === 0 ? '' : isSafe ? 'is-safe' : 'is-risk'}`}>
              {overall.conducted > 0 ? `${overall.percentage.toFixed(1)}%` : '0.0%'}
            </div>
            <div className="pt-stat-lbl" style={{ marginTop: '3px' }}>Personal Overall</div>
          </div>

          <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
            <div style={{ textAlign: 'center' }}>
              <div className="pt-stat-num">{overall.attended}</div>
              <div className="pt-stat-lbl">Attended</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div className="pt-stat-num">{overall.conducted}</div>
              <div className="pt-stat-lbl">Total</div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <span className={`pt-entry-pill ${pillClass}`}>
            {overall.conducted === 0
              ? 'Add subjects to start tracking'
              : isSafe
                ? `Safe (+${overall.bunk_allowance} class${overall.bunk_allowance === 1 ? '' : 'es'})`
                : `Need ${overall.classes_needed} more class${overall.classes_needed === 1 ? '' : 'es'}`}
          </span>

          {summary?.source === 'local' && (
            <span className="pt-source-note">Saved on device</span>
          )}
        </div>
      </div>

      {/* Date Control + Add Subject Button */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            className="pt-date-btn"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
            aria-label="Previous day"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="pt-date-label">{dateLabel}</span>
          <button
            type="button"
            className="pt-date-btn"
            onClick={() => setSelectedDate((d) => (d < todayIso ? shiftIsoDate(d, 1) : d))}
            disabled={selectedDate >= todayIso}
            aria-label="Next day"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <button
          type="button"
          className="pt-add-btn"
          onClick={() => { setFormError(''); setShowAddModal(true); }}
        >
          <Plus size={14} strokeWidth={2.5} />
          <span>Add Subject</span>
        </button>
      </div>

      {/* Subject Cards List */}
      {isLoading && subjects.length === 0 ? (
        <div className="pt-source-note" style={{ padding: '24px', textAlign: 'center', fontSize: '0.85rem' }}>
          Loading personal tracker...
        </div>
      ) : subjects.length === 0 ? (
        <div className="pt-empty-box">
          <div className="pt-empty-title">Start your own attendance log</div>
          <p className="pt-empty-sub">
            Import your branch subjects in one tap or add custom classes to mark P / A / C privately.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {branchSubjects.length > 0 && (
              <button type="button" className="pt-primary-btn" onClick={handleImportBranch}>
                <Download size={14} />
                <span>Import Branch Subjects</span>
              </button>
            )}
            <button
              type="button"
              className="pt-secondary-btn"
              onClick={() => { setFormError(''); setShowAddModal(true); }}
            >
              <Plus size={14} />
              <span>Add Manually</span>
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {subjects.map((subj) => {
            const pct = subj.conducted > 0 ? subj.percentage : 0;
            const subjSafe = subj.conducted === 0 || subj.percentage >= (subj.target_pct || 75);
            const barColor = subj.conducted === 0 ? 'rgba(148,163,184,0.35)' : subjSafe ? '#10b981' : '#ef4444';
            const displayTitle = subj.code && !subj.name.includes(subj.code) ? `${subj.name} (${subj.code})` : subj.name;

            return (
              <div key={subj.id} className="pt-subject-card">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span className="pt-subject-name">{displayTitle}</span>
                    <button
                      type="button"
                      onClick={() => handleDelete(subj)}
                      aria-label={`Remove ${subj.name}`}
                      title="Remove subject"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#9ca3af',
                        padding: '2px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginTop: '2px' }}>
                    <span className="pt-subject-meta">
                      {subj.attended} / {subj.conducted} ({subj.conducted > 0 ? `${pct.toFixed(1)}%` : '0%'})
                    </span>
                    {subj.conducted > 0 && !subjSafe && (
                      <span style={{ fontSize: '0.7rem', color: '#ef4444', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        Need {subj.classes_needed} more
                      </span>
                    )}
                  </div>

                  <div className="pt-track">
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

                {/* One-Tap P / A / C buttons */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {[
                    { code: 'P', label: 'Present' },
                    { code: 'A', label: 'Absent' },
                    { code: 'C', label: 'Cancelled / Off' },
                  ].map((btn) => {
                    const isSelected = subj.today_status === btn.code;
                    return (
                      <button
                        key={btn.code}
                        type="button"
                        onClick={() => handleMark(subj.id, btn.code)}
                        aria-label={`Mark ${btn.label} for ${subj.name}`}
                        title={isSelected ? `Clear ${btn.label}` : `Mark ${btn.label}`}
                        className={`pt-mark-btn ${isSelected ? `is-${btn.code}` : ''}`}
                      >
                        {btn.code}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Compare with Official Attendance Link */}
      <button
        type="button"
        className="pt-compare-link"
        onClick={() => { playCyberSound('click'); setShowCompare((v) => !v); }}
      >
        <span>Compare with Official Attendance</span>
        <ArrowRight size={14} />
      </button>

      {showCompare && (
        <div className="pt-compare-grid">
          <div className="pt-compare-box-official">
            <div style={{ fontSize: '0.68rem', fontWeight: 700, opacity: 0.72, textTransform: 'uppercase' }}>
              Official (QR/Face)
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '2px' }}>
              {Number(officialRate || 0).toFixed(1)}%
            </div>
            <div style={{ fontSize: '0.72rem', opacity: 0.75, fontWeight: 600 }}>
              {officialAttended} / {officialTotal} classes
            </div>
          </div>

          <div className="pt-compare-box-personal">
            <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase' }}>
              Personal Tracker
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '2px' }}>
              {overall.conducted > 0 ? `${overall.percentage.toFixed(1)}%` : '0.0%'}
            </div>
            <div style={{ fontSize: '0.72rem', fontWeight: 600 }}>
              {overall.attended} / {overall.conducted} classes
            </div>
          </div>
        </div>
      )}

      {/* Add Subject Modal */}
      {showAddModal && (
        <div className="pt-modal-backdrop" onClick={() => setShowAddModal(false)}>
          <div className="pt-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <h3 className="pt-hub-title" style={{ fontSize: '1rem' }}>Add Personal Subject</h3>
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
                  Subject Name *
                </label>
                <input
                  type="text"
                  className="pt-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., MATH, DSA, Tuition"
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
                  placeholder="e.g., 103, 201"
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
                  Save Subject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
