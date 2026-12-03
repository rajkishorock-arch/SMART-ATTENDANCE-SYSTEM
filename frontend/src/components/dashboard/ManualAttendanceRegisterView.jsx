import { useMemo, useState } from 'react';
import {
  Search,
  QrCode,
  CheckCircle2,
  AlertCircle,
  CalendarOff,
  MessageSquare,
  Check,
  Users
} from 'lucide-react';
import { useDesktopSplit } from '../../hooks/useDesktopSplit';
import { normalizeToIsoDate } from '../../utils/attendanceDateUtils';

const isDateSunday = (dateStr) => {
  if (!dateStr) return new Date().getDay() === 0;
  const parsed = new Date(`${dateStr}T12:00:00`);
  return !Number.isNaN(parsed.getTime()) && parsed.getDay() === 0;
};

const parseRollSort = (roll) => {
  const s = String(roll ?? '').trim();
  const num = parseInt(s.replace(/\D+/g, ''), 10);
  return Number.isNaN(num) ? Number.MAX_SAFE_INTEGER : num;
};

const cycleStatus = (current) => {
  if (current === 'Present') return 'Late';
  if (current === 'Late') return 'Absent';
  return 'Present';
};

const statusBadgeMeta = (status) => {
  const s = String(status || 'Present').toLowerCase();
  if (s === 'late') return { code: 'L', cls: 'is-late', label: 'Late' };
  if (s === 'absent') return { code: 'A', cls: 'is-absent', label: 'Absent' };
  return { code: 'P', cls: 'is-present', label: 'Present' };
};

export default function ManualAttendanceRegisterView({
  subjects = [],
  students = [],
  allLogs = [],
  manualSubjectId,
  setManualSubjectId,
  setSelectedSubjectId,
  manualDate,
  setManualDate,
  setSessionDate,
  manualPeriod,
  setManualPeriod,
  setSessionPeriod,
  manualAttendanceData,
  setManualAttendanceData,
  manualSearchQuery,
  setManualSearchQuery,
  manualFeedback,
  setManualFeedback,
  isSubmittingManual,
  onSubmitRegister,
  onCancel,
  onOpenQrScanner,
  departmentsMatch,
  getLocalDateString,
  allowSundayAttendance = false,
  onToggleSundayAttendance,
  userRole = 'teacher',
  savingPolicy = false,
  playCyberSound = () => {},
}) {
  const [activeNoteStudentId, setActiveNoteStudentId] = useState(null);

  const saveState = (() => {
    const msg = (manualFeedback || '').trim();
    if (!msg) return 'draft';
    const m = msg.match(/^Saved\s+(\d+)\s+of\s+(\d+)\s+attendance\s+records/i);
    if (m) {
      const savedCount = parseInt(m[1], 10);
      const totalCount = parseInt(m[2], 10);
      if (savedCount === 0) return 'failed';
      if (savedCount < totalCount) return 'partial';
      return 'saved';
    }
    return 'failed';
  })();

  const activeManualSubId = manualSubjectId || (userRole === 'teacher' && subjects.length === 1 ? String(subjects[0].id) : '');
  const selectedSubject = subjects.find(sub => String(sub.id) === String(activeManualSubId));
  const subjectDept = selectedSubject ? selectedSubject.department : '';
  const subjectSem = selectedSubject ? (selectedSubject.semester || '') : '';
  const normSemTok = (val) => {
    const m = String(val || '').match(/(\d+)/);
    return m ? m[1] : String(val || '').trim().toLowerCase();
  };

  const deptStudents = useMemo(() => {
    const list = (students || []).filter(s => {
      const depOk = !subjectDept || departmentsMatch(s.dep || s.department, subjectDept);
      const semOk = !subjectSem || !s.semester || normSemTok(s.semester) === normSemTok(subjectSem);
      return depOk && semOk;
    });
    return [...list].sort((a, b) => {
      const ra = parseRollSort(a.roll);
      const rb = parseRollSort(b.roll);
      if (ra !== rb) return ra - rb;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [students, subjectDept, subjectSem, departmentsMatch]);

  const classStudents = useMemo(() => {
    if (!manualSearchQuery) return deptStudents;
    const q = manualSearchQuery.toLowerCase();
    return deptStudents.filter(
      s => String(s.name || '').toLowerCase().includes(q) || String(s.roll || '').toLowerCase().includes(q)
    );
  }, [deptStudents, manualSearchQuery]);

  const tallies = deptStudents.reduce(
    (acc, s) => {
      const st = manualAttendanceData[s.id]?.status || 'Present';
      if (st === 'Late') acc.late += 1;
      else if (st === 'Absent') acc.absent += 1;
      else acc.present += 1;
      return acc;
    },
    { present: 0, late: 0, absent: 0 }
  );

  const todayStr = getLocalDateString();
  const activeDate = manualDate || todayStr;
  const isSundayDate = isDateSunday(activeDate);
  const sundayBlocked = isSundayDate && !allowSundayAttendance;
  const isDesktopSplit = useDesktopSplit();

  const activeMonthPrefix = String(activeDate).slice(0, 7); // YYYY-MM
  const activeDayStr = String(activeDate).slice(8, 10) || '01';

  // Recent class-held dates in the active month (excluding activeDate) for authentic ledger context
  const { pastDates, logStatusLookup } = useMemo(() => {
    const monthLogs = (allLogs || []).filter((l) => {
      const iso = normalizeToIsoDate(l?.date);
      if (!iso || !iso.startsWith(activeMonthPrefix) || iso >= activeDate) return false;
      if (activeManualSubId && l.subject_id != null && String(l.subject_id) !== String(activeManualSubId)) {
        return false;
      }
      if (subjectDept && l.dep && !departmentsMatch(l.dep, subjectDept)) {
        return false;
      }
      return true;
    });

    const dateSet = new Set();
    const map = new Map(); // `${sid}:${iso}` -> 'Present' | 'Late' | 'Absent'
    monthLogs.forEach((l) => {
      const iso = normalizeToIsoDate(l?.date);
      if (!iso) return;
      dateSet.add(iso);
      const sid = l.student_id ?? l.id;
      const key = `${sid}:${iso}`;
      const st = String(l.attendance || 'Present');
      const prev = map.get(key);
      if (!prev || st === 'Present' || (st === 'Late' && prev === 'Absent')) {
        map.set(key, st);
      }
    });

    const sortedDates = Array.from(dateSet).sort().slice(-4); // Last 4 class-held dates
    return { pastDates: sortedDates, logStatusLookup: map };
  }, [allLogs, activeMonthPrefix, activeDate, activeManualSubId, subjectDept, departmentsMatch]);

  const handleMarkAll = (targetStatus) => {
    playCyberSound('click');
    setManualAttendanceData(prev => {
      const next = { ...prev };
      deptStudents.forEach(s => {
        next[s.id] = { status: targetStatus, remarks: prev[s.id]?.remarks || '' };
      });
      return next;
    });
  };

  const activeNoteStudent = activeNoteStudentId != null
    ? deptStudents.find(s => s.id === activeNoteStudentId) || null
    : null;

  const controlsSection = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
      {isSundayDate && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            borderRadius: '12px',
            background: sundayBlocked ? '#fef2f2' : '#fffbeb',
            border: `1px solid ${sundayBlocked ? '#fecaca' : '#fde68a'}`,
            padding: '9px 12px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 200px', minWidth: 0 }}>
            <CalendarOff size={15} color={sundayBlocked ? '#dc2626' : '#b45309'} style={{ flexShrink: 0 }} />
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: sundayBlocked ? '#991b1b' : '#92400e', textAlign: 'left' }}>
              {sundayBlocked
                ? 'Sunday Holiday: Enable Emergency Sunday Mode to mark attendance.'
                : 'Emergency Sunday Attendance Active'}
            </div>
          </div>
          {userRole === 'admin' && onToggleSundayAttendance && (
            <button
              type="button"
              disabled={savingPolicy}
              onClick={() => {
                playCyberSound('click');
                onToggleSundayAttendance(!allowSundayAttendance);
              }}
              className="golden-os-feedback-filter-btn"
              style={{ fontSize: '0.72rem', padding: '4px 10px', whiteSpace: 'nowrap' }}
            >
              {savingPolicy ? 'Updating...' : sundayBlocked ? 'Enable Sunday' : 'Lock Sunday'}
            </button>
          )}
        </div>
      )}

      {manualFeedback && (
        <div role="status" className={`feedback-banner ${saveState === 'saved' ? 'success' : 'error'}`}>
          {saveState === 'saved' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span>{manualFeedback}</span>
        </div>
      )}

      {selectedSubject && !selectedSubject.teacher_id && (!Array.isArray(selectedSubject.assigned_teachers) || selectedSubject.assigned_teachers.length === 0) && (
        <div role="status" className="feedback-banner is-error">
          <AlertCircle size={15} />
          <span>&ldquo;{selectedSubject.name}&rdquo; has no teacher assigned yet.</span>
        </div>
      )}

      {/* Compact 50-50 Setup Box */}
      <div className="golden-os-form-section" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div className="students-half-row">
          <select
            aria-label="Manual register subject"
            className="golden-os-input"
            style={{ height: '36px', fontSize: '0.78rem', padding: '0 8px' }}
            value={activeManualSubId}
            onChange={e => {
              setManualSubjectId(e.target.value);
              setSelectedSubjectId(e.target.value);
              setManualFeedback('');
            }}
          >
            {subjects.length > 0 ? (
              <>
                {!(userRole === 'teacher' && subjects.length === 1) && (
                  <option value="">Select Subject</option>
                )}
                {subjects.map(s => (
                  <option key={s.id} value={String(s.id)}>{s.name} ({s.code || s.id})</option>
                ))}
              </>
            ) : (
              <option value="">No subjects</option>
            )}
          </select>

          <select
            aria-label="Manual register period"
            className="golden-os-input"
            style={{ height: '36px', fontSize: '0.78rem', padding: '0 8px' }}
            value={manualPeriod}
            onChange={e => {
              setManualPeriod(e.target.value);
              setSessionPeriod(e.target.value);
              setManualFeedback('');
            }}
          >
            <option value="Period 1">Period 1 (09:00)</option>
            <option value="Period 2">Period 2 (10:00)</option>
            <option value="Period 3">Period 3 (11:15)</option>
            <option value="Period 4">Period 4 (12:15)</option>
            <option value="Period 5">Period 5 (02:00)</option>
            <option value="Period 6">Period 6 (03:00)</option>
            <option value="Period 7">Period 7 (04:00)</option>
            <option value="Period 8">Period 8 (05:00)</option>
          </select>
        </div>

        <div className="students-half-row">
          <input
            type="date"
            aria-label="Manual register date"
            max={todayStr}
            className="golden-os-input"
            style={{ height: '36px', fontSize: '0.78rem', padding: '0 8px' }}
            value={manualDate}
            onChange={e => {
              const nextDate = e.target.value;
              if (nextDate && nextDate > todayStr) {
                setManualDate(todayStr);
                setSessionDate(todayStr);
                setManualFeedback('Future date cannot be selected.');
                playCyberSound('error');
                return;
              }
              setManualDate(nextDate);
              setSessionDate(nextDate);
              setManualFeedback('');
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0, width: '100%' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <Search
                size={13}
                color="#8a6c35"
                style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              />
              <input
                type="text"
                className="golden-os-input"
                placeholder="Roll / name"
                value={manualSearchQuery}
                onChange={e => setManualSearchQuery(e.target.value)}
                style={{ height: '36px', paddingLeft: '27px', paddingRight: '6px', fontSize: '0.76rem' }}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                playCyberSound('click');
                onOpenQrScanner();
              }}
              className="golden-os-feedback-filter-btn"
              style={{ height: '36px', padding: '0 9px', borderRadius: '10px', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem' }}
              title="Scan Student QR ID"
            >
              <QrCode size={14} />
              <span>ID</span>
            </button>
          </div>
        </div>

        {/* Tally + Mark All P / A */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap', paddingTop: '2px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', fontSize: '0.72rem', fontWeight: 800 }}>
            <span className="manual-tally-pill is-p">{tallies.present}P</span>
            <span className="manual-tally-pill is-l">{tallies.late}L</span>
            <span className="manual-tally-pill is-a">{tallies.absent}A</span>
            <span className={`manual-tally-pill ${saveState === 'saved' ? 'is-p' : saveState === 'failed' ? 'is-a' : 'is-l'}`}>
              {saveState === 'saved' ? 'Saved' : saveState === 'failed' ? 'Error' : 'Draft'}
            </span>
          </div>

          {deptStudents.length > 0 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <button
                type="button"
                onClick={() => handleMarkAll('Present')}
                className="manual-quick-all-btn is-p"
              >
                Mark All P
              </button>
              <button
                type="button"
                onClick={() => handleMarkAll('Absent')}
                className="manual-quick-all-btn is-a"
              >
                Mark All A
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const registerListSection = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
      {activeNoteStudent && (
        <div className="monthly-register-quick-bar" style={{ borderRadius: '12px', border: '1px solid #e4d8bd' }}>
          <span style={{ fontWeight: 700, fontSize: '0.76rem' }}>
            Note · Roll {activeNoteStudent.roll} · {activeNoteStudent.name}
          </span>
          <div style={{ display: 'flex', gap: '6px', flex: '1 1 180px', alignItems: 'center' }}>
            <input
              type="text"
              className="golden-os-input"
              placeholder="Add optional remark..."
              value={manualAttendanceData[activeNoteStudent.id]?.remarks || ''}
              onChange={e => {
                const cur = manualAttendanceData[activeNoteStudent.id] || { status: 'Present', remarks: '' };
                setManualAttendanceData(prev => ({
                  ...prev,
                  [activeNoteStudent.id]: { ...cur, remarks: e.target.value }
                }));
              }}
              style={{ height: '32px', fontSize: '0.76rem', padding: '0 8px', flex: 1 }}
            />
            <button
              type="button"
              onClick={() => setActiveNoteStudentId(null)}
              className="golden-os-feedback-filter-btn"
              style={{ padding: '4px 9px', fontSize: '0.72rem', borderRadius: '8px' }}
            >
              Done
            </button>
          </div>
        </div>
      )}

      <div className="monthly-register-card">
        {classStudents.length === 0 ? (
          <div style={{ padding: '32px 16px', textAlign: 'center', color: '#696358' }}>
            <Users size={30} style={{ opacity: 0.35, marginBottom: '8px' }} />
            <div style={{ fontSize: '0.9rem', fontWeight: 700 }}>
              No students found {subjectDept ? `in ${subjectDept}` : ''}
            </div>
          </div>
        ) : (
          <div className="monthly-register-table-wrap" data-no-swipe="true">
            <table className="monthly-register-table manual-ledger-table">
              <thead>
                <tr>
                  <th className="monthly-register-sticky col-roll">Roll</th>
                  <th className="monthly-register-sticky col-name">Student Name</th>
                  {pastDates.map((iso) => (
                    <th key={iso} className="col-day manual-ledger-past-th" title={`${iso} · Past Class`}>
                      <div>{iso.slice(8, 10)}</div>
                    </th>
                  ))}
                  <th className="col-day manual-ledger-active-th" title={`${activeDate} · Active Marking Column (Tap P/L/A)`}>
                    <div>{activeDayStr} ★</div>
                    <div className="manual-ledger-tap-hint">Tap</div>
                  </th>
                  <th style={{ minWidth: '40px' }}>Note</th>
                  <th className="col-pct">%</th>
                </tr>
              </thead>
              <tbody>
                {classStudents.map((student) => {
                  const stateData = manualAttendanceData[student.id] || { status: 'Present', remarks: '' };
                  const activeMeta = statusBadgeMeta(stateData.status);
                  const hasNote = Boolean(stateData.remarks && stateData.remarks.trim());

                  // Live monthly % combining pastDates + current draft status
                  let pCount = stateData.status === 'Present' || stateData.status === 'Late' ? 1 : 0;
                  const tCount = pastDates.length + 1;
                  pastDates.forEach((iso) => {
                    const pst = logStatusLookup.get(`${student.id}:${iso}`);
                    if (pst === 'Present' || pst === 'Late') pCount += 1;
                  });
                  const pct = Math.round((pCount / tCount) * 100);

                  return (
                    <tr key={student.id}>
                      <td className="monthly-register-sticky col-roll">{student.roll || '—'}</td>
                      <td className="monthly-register-sticky col-name">
                        <span className="monthly-register-name-btn" style={{ cursor: 'default', textDecoration: 'none' }} title={student.name}>
                          {student.name}
                        </span>
                      </td>
                      {pastDates.map((iso) => {
                        const pst = logStatusLookup.get(`${student.id}:${iso}`) || 'Absent';
                        const pMeta = statusBadgeMeta(pst);
                        return (
                          <td key={iso} className="col-day manual-ledger-past-td">
                            <span className={`monthly-register-badge ${pMeta.cls} is-muted-past`}>
                              {pMeta.code}
                            </span>
                          </td>
                        );
                      })}
                      <td className="col-day manual-ledger-active-td">
                        <button
                          type="button"
                          className={`monthly-register-badge ${activeMeta.cls} is-active-mark`}
                          onClick={() => {
                            playCyberSound('click');
                            const nextStatus = cycleStatus(stateData.status);
                            setManualAttendanceData(prev => ({
                              ...prev,
                              [student.id]: { ...stateData, status: nextStatus }
                            }));
                          }}
                          title={`${student.name} · ${activeMeta.label} (Tap to switch P → L → A)`}
                        >
                          {activeMeta.code}
                        </button>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            playCyberSound('click');
                            setActiveNoteStudentId(prev => (prev === student.id ? null : student.id));
                          }}
                          className={`manual-ledger-note-btn ${hasNote ? 'has-note' : ''}`}
                          aria-label={`Add note for ${student.name}`}
                          title={hasNote ? stateData.remarks : 'Add note'}
                        >
                          <MessageSquare size={13} />
                        </button>
                      </td>
                      <td className={`col-pct ${pct < 75 ? 'is-low' : 'is-safe'}`}>{pct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Sticky Footer Bar */}
        <div className="manual-ledger-footer">
          <button
            type="button"
            onClick={() => { playCyberSound('click'); onCancel(); }}
            className="golden-os-feedback-filter-btn"
            style={{ padding: '8px 14px', fontSize: '0.78rem', borderRadius: '10px' }}
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={isSubmittingManual || !activeManualSubId || deptStudents.length === 0 || sundayBlocked}
            onClick={onSubmitRegister}
            className="golden-os-primary-action"
            style={{
              padding: '9px 16px',
              fontSize: '0.8rem',
              borderRadius: '10px',
              gap: '6px',
              opacity: sundayBlocked || !activeManualSubId ? 0.55 : 1,
              cursor: sundayBlocked || !activeManualSubId ? 'not-allowed' : 'pointer',
            }}
          >
            <Check size={15} />
            <span>{isSubmittingManual ? 'Saving...' : `Save Register (${tallies.present}P·${tallies.late}L·${tallies.absent}A)`}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (isDesktopSplit) {
    return (
      <div className="desktop-split-view golden-os-page-bottom-safe">
        <div className="desktop-split-left">{controlsSection}</div>
        <div className="desktop-split-right">{registerListSection}</div>
      </div>
    );
  }

  return (
    <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
      {controlsSection}
      {registerListSection}
    </div>
  );
}
