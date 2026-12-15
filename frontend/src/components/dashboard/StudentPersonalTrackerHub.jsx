import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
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
 * Matches the warm cream & bronze design language of the student dashboard.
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

  const loadSummary = useCallback(async (dateStr = selectedDate) => {
    setIsLoading(true);
    try {
      const data = await personalTrackerApi.fetchSummary(token, dateStr);
      setSummary(data);
      onSummaryChange(data);
    } finally {
      setIsLoading(false);
    }
  }, [token, selectedDate, onSummaryChange]);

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingBottom: '24px' }}>
      {/* Header Row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '2px 2px 0' }}>
        <button
          type="button"
          onClick={() => { playCyberSound('click'); onNavigateBack(); }}
          aria-label="Back to My Attendance"
          style={{
            width: '34px',
            height: '34px',
            borderRadius: '10px',
            border: '1px solid #e7dfd0',
            background: '#fffdf9',
            color: '#2d261b',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <ArrowLeft size={18} strokeWidth={2} />
        </button>
        <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 750, color: '#241f16', letterSpacing: '-0.02em' }}>
          My Personal Tracker
        </h2>
      </div>

      {/* Private Mode Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '10px 13px',
          borderRadius: '12px',
          background: '#f7ebd5',
          border: '1px solid #ecd6ad',
          color: '#7a5418',
          fontSize: '0.78rem',
          fontWeight: 600,
        }}
      >
        <Lock size={14} strokeWidth={2.2} style={{ flexShrink: 0 }} />
        <span>Private Mode • Does not affect official attendance</span>
      </div>

      {/* Toast Feedback */}
      {toastMsg && (
        <div
          style={{
            padding: '9px 12px',
            borderRadius: '10px',
            background: '#e6f7f0',
            border: '1px solid #b8e8d3',
            color: '#0f764a',
            fontSize: '0.78rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <CheckCircle2 size={14} />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Overall Summary Card */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          border: '1px solid #ece5d8',
          boxShadow: '0 4px 16px rgba(36, 31, 22, 0.05)',
          padding: '16px 18px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: overall.conducted === 0 ? '#6b4f1d' : isSafe ? '#0f8a5f' : '#dc2626', lineHeight: 1.05, letterSpacing: '-0.03em' }}>
              {overall.conducted > 0 ? `${overall.percentage.toFixed(1)}%` : '0.0%'}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#7a7060', fontWeight: 600, marginTop: '3px' }}>
              Personal Overall
            </div>
          </div>

          <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '1.22rem', fontWeight: 800, color: '#241f16', lineHeight: 1.1 }}>
                {overall.attended}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#7a7060', fontWeight: 600, marginTop: '2px' }}>
                Attended
              </div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '1.22rem', fontWeight: 800, color: '#241f16', lineHeight: 1.1 }}>
                {overall.conducted}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#7a7060', fontWeight: 600, marginTop: '2px' }}>
                Total
              </div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 10px',
              borderRadius: '999px',
              fontSize: '0.73rem',
              fontWeight: 700,
              background: overall.conducted === 0 ? '#f5efe4' : isSafe ? '#e6f7f0' : '#fdecec',
              color: overall.conducted === 0 ? '#785927' : isSafe ? '#0f8a5f' : '#dc2626',
            }}
          >
            {overall.conducted === 0
              ? 'Add subjects to start tracking'
              : isSafe
                ? `Safe (+${overall.bunk_allowance} class${overall.bunk_allowance === 1 ? '' : 'es'})`
                : `Need ${overall.classes_needed} more class${overall.classes_needed === 1 ? '' : 'es'}`}
          </span>

          {summary?.source === 'local' && (
            <span style={{ fontSize: '0.68rem', color: '#8f8472', fontWeight: 600 }}>
              Saved on device
            </span>
          )}
        </div>
      </div>

      {/* Date Control + Add Subject Button */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
            aria-label="Previous day"
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '8px',
              border: '1px solid #e4dccd',
              background: '#fff',
              color: '#5c5243',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <ChevronLeft size={14} />
          </button>
          <span style={{ fontSize: '0.88rem', fontWeight: 750, color: '#241f16' }}>
            {dateLabel}
          </span>
          <button
            type="button"
            onClick={() => setSelectedDate((d) => (d < todayIso ? shiftIsoDate(d, 1) : d))}
            disabled={selectedDate >= todayIso}
            aria-label="Next day"
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '8px',
              border: '1px solid #e4dccd',
              background: '#fff',
              color: selectedDate >= todayIso ? '#cbd5e1' : '#5c5243',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: selectedDate >= todayIso ? 'default' : 'pointer',
            }}
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => { setFormError(''); setShowAddModal(true); }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '7px 12px',
            borderRadius: '999px',
            border: '1.2px solid #8c6a32',
            background: '#fffdf8',
            color: '#6b4f1d',
            fontSize: '0.78rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Plus size={14} strokeWidth={2.5} />
          <span>Add Subject</span>
        </button>
      </div>

      {/* Subject Cards List */}
      {isLoading && subjects.length === 0 ? (
        <div style={{ padding: '24px', textAlign: 'center', color: '#7a7060', fontSize: '0.85rem' }}>
          Loading personal tracker...
        </div>
      ) : subjects.length === 0 ? (
        <div
          style={{
            background: '#fffdf9',
            border: '1.5px dashed #d8c8a9',
            borderRadius: '16px',
            padding: '22px 18px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.94rem', fontWeight: 750, color: '#2b2419' }}>
            Start your own attendance log
          </div>
          <p style={{ margin: '6px 0 14px', fontSize: '0.78rem', color: '#7a7060', lineHeight: 1.45 }}>
            Import your branch subjects in one tap or add custom classes to mark P / A / C privately.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {branchSubjects.length > 0 && (
              <button
                type="button"
                onClick={handleImportBranch}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: '999px',
                  border: 'none',
                  background: '#6b4f1d',
                  color: '#ffffff',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Download size={14} />
                <span>Import Branch Subjects</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => { setFormError(''); setShowAddModal(true); }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '999px',
                border: '1px solid #c9b58e',
                background: '#ffffff',
                color: '#6b4f1d',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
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
            const barColor = subj.conducted === 0 ? '#d8d0c1' : subjSafe ? '#10b981' : '#dc2626';
            const displayTitle = subj.code && !subj.name.includes(subj.code) ? `${subj.name} (${subj.code})` : subj.name;

            return (
              <div
                key={subj.id}
                style={{
                  background: '#ffffff',
                  borderRadius: '16px',
                  border: '1px solid #ece5d8',
                  boxShadow: '0 2px 10px rgba(36, 31, 22, 0.04)',
                  padding: '13px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span
                      style={{
                        fontSize: '0.92rem',
                        fontWeight: 750,
                        color: '#241f16',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {displayTitle}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(subj)}
                      aria-label={`Remove ${subj.name}`}
                      title="Remove subject"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#b5aa97',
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
                    <span style={{ fontSize: '0.73rem', color: '#7a7060', fontWeight: 600 }}>
                      {subj.attended} / {subj.conducted} ({subj.conducted > 0 ? `${pct.toFixed(1)}%` : '0%'})
                    </span>
                    {subj.conducted > 0 && !subjSafe && (
                      <span style={{ fontSize: '0.7rem', color: '#dc2626', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        Need {subj.classes_needed} more
                      </span>
                    )}
                  </div>

                  {/* Slim progress bar */}
                  <div
                    style={{
                      marginTop: '7px',
                      width: '100%',
                      height: '4.5px',
                      borderRadius: '999px',
                      background: '#efeae0',
                      overflow: 'hidden',
                    }}
                  >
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
                    { code: 'P', label: 'Present', activeBg: '#16a34a', activeBorder: '#16a34a', activeColor: '#ffffff' },
                    { code: 'A', label: 'Absent', activeBg: '#dc2626', activeBorder: '#dc2626', activeColor: '#ffffff' },
                    { code: 'C', label: 'Cancelled / Off', activeBg: '#d97706', activeBorder: '#d97706', activeColor: '#ffffff' },
                  ].map((btn) => {
                    const isSelected = subj.today_status === btn.code;
                    return (
                      <button
                        key={btn.code}
                        type="button"
                        onClick={() => handleMark(subj.id, btn.code)}
                        aria-label={`Mark ${btn.label} for ${subj.name}`}
                        title={isSelected ? `Clear ${btn.label}` : `Mark ${btn.label}`}
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '999px',
                          border: `1.2px solid ${isSelected ? btn.activeBorder : '#ded6c7'}`,
                          background: isSelected ? btn.activeBg : '#fffdf9',
                          color: isSelected ? btn.activeColor : '#4f4638',
                          fontSize: '0.78rem',
                          fontWeight: 750,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          transition: 'all 0.16s ease',
                        }}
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
        onClick={() => { playCyberSound('click'); setShowCompare((v) => !v); }}
        style={{
          marginTop: '4px',
          alignSelf: 'center',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          border: 'none',
          background: 'transparent',
          color: '#6b4f1d',
          fontSize: '0.8rem',
          fontWeight: 700,
          cursor: 'pointer',
          padding: '6px 10px',
        }}
      >
        <span>Compare with Official Attendance</span>
        <ArrowRight size={14} />
      </button>

      {showCompare && (
        <div
          style={{
            background: '#fffdf9',
            border: '1px solid #e7decb',
            borderRadius: '14px',
            padding: '13px 14px',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '10px',
          }}
        >
          <div style={{ padding: '10px', borderRadius: '10px', background: '#f7f3ea' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#7a7060', textTransform: 'uppercase' }}>
              Official (QR/Face)
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#241f16', marginTop: '2px' }}>
              {Number(officialRate || 0).toFixed(1)}%
            </div>
            <div style={{ fontSize: '0.72rem', color: '#7a7060', fontWeight: 600 }}>
              {officialAttended} / {officialTotal} classes
            </div>
          </div>

          <div style={{ padding: '10px', borderRadius: '10px', background: '#edf8f3' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#0f764a', textTransform: 'uppercase' }}>
              Personal Tracker
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f764a', marginTop: '2px' }}>
              {overall.conducted > 0 ? `${overall.percentage.toFixed(1)}%` : '0.0%'}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#0f764a', fontWeight: 600 }}>
              {overall.attended} / {overall.conducted} classes
            </div>
          </div>
        </div>
      )}

      {/* Add Subject Modal */}
      {showAddModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(20, 17, 12, 0.45)',
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={() => setShowAddModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '360px',
              background: '#fffdf9',
              borderRadius: '20px',
              border: '1px solid #e7dfd0',
              padding: '18px',
              boxShadow: '0 20px 44px rgba(0,0,0,0.2)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 750, color: '#241f16' }}>
                Add Personal Subject
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                style={{ border: 'none', background: 'transparent', color: '#7a7060', cursor: 'pointer', padding: '2px' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddSubject} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#5c5243', marginBottom: '4px' }}>
                  Subject Name *
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., MATH, DSA, Tuition"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #dfd6c5',
                    background: '#ffffff',
                    color: '#241f16',
                    fontSize: '0.88rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#5c5243', marginBottom: '4px' }}>
                  Code (Optional)
                </label>
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="e.g., 103, 201"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #dfd6c5',
                    background: '#ffffff',
                    color: '#241f16',
                    fontSize: '0.88rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {formError && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#dc2626', fontSize: '0.75rem', fontWeight: 600 }}>
                  <AlertCircle size={13} />
                  <span>{formError}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                {branchSubjects.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleImportBranch();
                      setShowAddModal(false);
                    }}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: '10px',
                      border: '1px solid #cbb791',
                      background: '#f8f2e6',
                      color: '#6b4f1d',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Import Branch
                  </button>
                )}
                <button
                  type="submit"
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '10px',
                    border: 'none',
                    background: '#6b4f1d',
                    color: '#ffffff',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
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
