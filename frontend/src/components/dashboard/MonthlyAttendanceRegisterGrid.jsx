import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search, Calendar, Printer, SlidersHorizontal, X } from 'lucide-react';
import { normalizeToIsoDate } from '../../utils/attendanceDateUtils';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const SEMESTER_OPTIONS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

const pad2 = (n) => String(n).padStart(2, '0');

const parseRollSortValue = (roll) => {
  const s = String(roll ?? '').trim();
  const num = parseInt(s.replace(/\D+/g, ''), 10);
  return Number.isNaN(num) ? Number.MAX_SAFE_INTEGER : num;
};

const normSem = (val) => {
  const m = String(val || '').match(/(\d+)/);
  return m ? m[1] : String(val || '').trim().toLowerCase();
};

const getBadgeMeta = (status, isSunday, isClassHeldDay) => {
  const s = String(status || '').toLowerCase();
  if (s === 'present' || s === 'late') {
    return { code: 'P', label: 'Present', cls: 'is-present' };
  }
  if (s === 'absent') {
    return { code: 'A', label: 'Absent', cls: 'is-absent' };
  }
  if (isSunday && !isClassHeldDay) {
    return { code: 'S', label: 'Sunday', cls: 'is-sunday' };
  }
  if (isClassHeldDay) {
    return { code: 'A', label: 'Absent (Unmarked)', cls: 'is-absent' };
  }
  return { code: '—', label: 'No class', cls: 'is-empty' };
};

export default function MonthlyAttendanceRegisterGrid({
  allLogs = [],
  students = [],
  departments = [],
  subjects = [],
  selectedSubjectId = '',
  logDeptFilter = '',
  setLogDeptFilter,
  logSearch = '',
  setLogSearch,
  onSelectLog,
  onUpdateLogStatus,
  canEditAttendance = false,
  playCyberSound = () => {},
}) {
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  });
  const [semesterFilter, setSemesterFilter] = useState(() => {
    if (!selectedSubjectId) return '';
    const sub = (subjects || []).find((s) => String(s.id) === String(selectedSubjectId));
    if (!sub?.semester) return '';
    const n = parseInt(normSem(sub.semester), 10);
    return Number.isNaN(n) ? '' : SEMESTER_OPTIONS[n - 1] || '';
  });
  const [subjectFilter, setSubjectFilter] = useState(() => (selectedSubjectId ? String(selectedSubjectId) : ''));

  useEffect(() => {
    if (!selectedSubjectId) return;
    const sub = (subjects || []).find((s) => String(s.id) === String(selectedSubjectId));
    setSubjectFilter(String(selectedSubjectId));
    if (sub?.department && setLogDeptFilter) {
      setLogDeptFilter(sub.department);
    }
    if (sub?.semester) {
      const n = parseInt(normSem(sub.semester), 10);
      if (!Number.isNaN(n) && SEMESTER_OPTIONS[n - 1]) {
        setSemesterFilter(SEMESTER_OPTIONS[n - 1]);
      }
    }
  }, [selectedSubjectId, subjects, setLogDeptFilter]);
  const [selectedStudentSummary, setSelectedStudentSummary] = useState(null);
  const [selectedCell, setSelectedCell] = useState(null);
  const [updatingCellStatus, setUpdatingCellStatus] = useState(false);
  const [cellStatusError, setCellStatusError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const tableScrollRef = useRef(null);
  const activeFilterCount = (logDeptFilter ? 1 : 0) + (semesterFilter ? 1 : 0) + (subjectFilter ? 1 : 0);

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }, []);

  const [yearNum, monthNum] = useMemo(() => {
    const [y, m] = String(selectedMonth || '').split('-').map(Number);
    if (!y || !m) {
      const d = new Date();
      return [d.getFullYear(), d.getMonth() + 1];
    }
    return [y, m];
  }, [selectedMonth]);

  const daysInMonth = useMemo(() => new Date(yearNum, monthNum, 0).getDate(), [yearNum, monthNum]);

  const shiftMonth = (delta) => {
    if (playCyberSound) playCyberSound('click');
    const d = new Date(yearNum, monthNum - 1 + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`);
  };

  const scrollDatesBy = (px) => {
    if (playCyberSound) playCyberSound('click');
    if (tableScrollRef.current) {
      tableScrollRef.current.scrollBy({ left: px, behavior: 'smooth' });
    }
  };

  const filteredSubjects = useMemo(() => {
    return (subjects || []).filter((sub) => {
      if (logDeptFilter && sub.department && String(sub.department).trim() !== String(logDeptFilter).trim()) {
        return false;
      }
      if (semesterFilter && sub.semester && normSem(sub.semester) !== normSem(semesterFilter)) {
        return false;
      }
      return true;
    });
  }, [subjects, logDeptFilter, semesterFilter]);

  // Filter logs for selected month + department + semester + subject
  const monthLogs = useMemo(() => {
    const prefix = `${yearNum}-${pad2(monthNum)}-`;
    return (allLogs || []).filter((log) => {
      const iso = normalizeToIsoDate(log?.date);
      if (!iso || !iso.startsWith(prefix)) return false;
      if (logDeptFilter && String(log.dep || log.department || '').trim() !== String(logDeptFilter).trim()) {
        return false;
      }
      if (semesterFilter) {
        const logSem = log.semester || subjects.find((s) => String(s.id) === String(log.subject_id))?.semester;
        if (logSem && normSem(logSem) !== normSem(semesterFilter)) return false;
      }
      if (subjectFilter) {
        const matchId = log.subject_id != null && String(log.subject_id) === String(subjectFilter);
        const subObj = subjects.find((s) => String(s.id) === String(subjectFilter));
        const matchName = subObj && log.subject_name && String(log.subject_name).trim() === String(subObj.name).trim();
        if (!matchId && !matchName) return false;
      }
      return true;
    });
  }, [allLogs, yearNum, monthNum, logDeptFilter, semesterFilter, subjectFilter, subjects]);

  // Dates on which at least 1 class attendance record exists + representative subject/time
  const { classHeldDatesSet, dateMetaMap } = useMemo(() => {
    const set = new Set();
    const meta = new Map();
    monthLogs.forEach((log) => {
      const iso = normalizeToIsoDate(log?.date);
      if (iso) {
        set.add(iso);
        if (!meta.has(iso)) {
          meta.set(iso, {
            subject_id: log.subject_id ?? null,
            subject_name: log.subject_name ?? '',
            time: log.time || '09:00',
          });
        }
      }
    });
    return { classHeldDatesSet: set, dateMetaMap: meta };
  }, [monthLogs]);

  const handleCellClick = (row, cell) => {
    if (!cell.primaryLog && !(canEditAttendance && cell.isClassHeld)) return;
    if (playCyberSound) playCyberSound('click');
    if (canEditAttendance && onUpdateLogStatus) {
      const dateMeta = dateMetaMap.get(cell.iso);
      const chosenSubjectId = subjectFilter
        ? Number(subjectFilter)
        : (cell.primaryLog?.subject_id ?? dateMeta?.subject_id ?? filteredSubjects[0]?.id ?? null);
      const syntheticLog = cell.primaryLog || {
        record_id: null,
        id: row.studentId,
        name: row.name,
        roll: row.roll,
        dep: row.dep,
        date: cell.iso,
        time: dateMeta?.time || '09:00',
        subject_id: chosenSubjectId,
        subject_name: dateMeta?.subject_name || '',
        attendance: cell.badge.code === 'P' ? 'Present' : cell.badge.code === 'L' ? 'Late' : 'Absent',
      };
      setCellStatusError('');
      setSelectedCell({ row, cell, log: syntheticLog });
      return;
    }
    if (cell.primaryLog) {
      onSelectLog?.(cell.primaryLog);
    }
  };

  const handleQuickStatusChange = async (nextStatus) => {
    if (!selectedCell || !onUpdateLogStatus || updatingCellStatus) return;
    setUpdatingCellStatus(true);
    setCellStatusError('');
    const result = await onUpdateLogStatus(selectedCell.log, nextStatus);
    setUpdatingCellStatus(false);
    if (result?.ok) {
      setSelectedCell(null);
    } else {
      setCellStatusError(result?.error || 'Could not update attendance.');
    }
  };

  const monthDays = useMemo(() => {
    const arr = [];
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${yearNum}-${pad2(monthNum)}-${pad2(d)}`;
      const dt = new Date(yearNum, monthNum - 1, d);
      const isSun = dt.getDay() === 0;
      arr.push({
        day: d,
        dayStr: pad2(d),
        iso,
        isSun,
        isToday: iso === todayIso,
        isClassHeld: classHeldDatesSet.has(iso),
      });
    }
    return arr;
  }, [yearNum, monthNum, daysInMonth, todayIso, classHeldDatesSet]);

  // Build unified roll-sorted student rows (from students directory + logs)
  const registerRows = useMemo(() => {
    const q = String(logSearch || '').trim().toLowerCase();
    const byKey = new Map();

    const addOrMergeStudent = (item, fromLog = false) => {
      const sid = item.student_id ?? item.id;
      const roll = String(item.roll ?? '').trim();
      const name = String(item.name || 'Student').trim();
      const dep = String(item.dep || item.department || '').trim();
      const sem = String(item.semester || '').trim();
      const key = sid != null ? `id:${sid}` : roll ? `roll:${roll}:${dep}` : `name:${name.toLowerCase()}`;

      if (!byKey.has(key)) {
        byKey.set(key, {
          key,
          studentId: sid,
          roll,
          name,
          dep,
          sem,
          logsByDate: new Map(),
        });
      } else if (!fromLog) {
        const existing = byKey.get(key);
        if (!existing.roll && roll) existing.roll = roll;
        if (!existing.dep && dep) existing.dep = dep;
        if (!existing.sem && sem) existing.sem = sem;
      }
      return byKey.get(key);
    };

    (students || []).forEach((st) => {
      if (logDeptFilter && String(st.dep || '').trim() !== String(logDeptFilter).trim()) return;
      if (semesterFilter && st.semester && normSem(st.semester) !== normSem(semesterFilter)) return;
      addOrMergeStudent(st, false);
    });

    monthLogs.forEach((log) => {
      const row = addOrMergeStudent(log, true);
      const iso = normalizeToIsoDate(log?.date);
      if (!iso) return;
      if (!row.logsByDate.has(iso)) {
        row.logsByDate.set(iso, []);
      }
      row.logsByDate.get(iso).push(log);
    });

    const list = Array.from(byKey.values()).filter((row) => {
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.roll.toLowerCase().includes(q) ||
        row.dep.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      const ra = parseRollSortValue(a.roll);
      const rb = parseRollSortValue(b.roll);
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name);
    });

    return list.map((row) => {
      let presentCount = 0;
      let totalClasses = 0;
      const cells = monthDays.map((dayObj) => {
        const dayLogs = row.logsByDate.get(dayObj.iso) || [];
        if (dayLogs.length === 0) {
          if (dayObj.isClassHeld) {
            totalClasses += 1;
          }
          return {
            ...dayObj,
            logs: [],
            badge: getBadgeMeta('', dayObj.isSun, dayObj.isClassHeld),
          };
        }
        const prio = (l) => {
          const st = String(l.attendance || '').toLowerCase();
          if (st === 'present') return 3;
          if (st === 'late') return 2;
          if (st === 'absent') return 1;
          return 0;
        };
        const primaryLog = [...dayLogs].sort((a, b) => prio(b) - prio(a))[0];
        const stLower = String(primaryLog.attendance || '').toLowerCase();
        if (stLower === 'present' || stLower === 'late' || stLower === 'absent') {
          totalClasses += 1;
          if (stLower === 'present' || stLower === 'late') presentCount += 1;
        }
        return {
          ...dayObj,
          logs: dayLogs,
          primaryLog,
          badge: getBadgeMeta(primaryLog.attendance, dayObj.isSun, dayObj.isClassHeld),
        };
      });
      const percentage = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : null;
      return { ...row, cells, presentCount, totalClasses, percentage };
    });
  }, [students, monthLogs, monthDays, logDeptFilter, semesterFilter, logSearch]);

  const exportRegisterCSV = () => {
    if (playCyberSound) playCyberSound('click');
    const headers = [
      'Roll No',
      'Student Name',
      'Department',
      ...monthDays.map((d) => `${d.dayStr}/${pad2(monthNum)}`),
      'Present',
      'Total',
      'Percentage',
    ];
    const rows = registerRows.map((row) => [
      row.roll || '',
      `"${row.name.replace(/"/g, '""')}"`,
      `"${row.dep.replace(/"/g, '""')}"`,
      ...row.cells.map((c) => c.badge.code),
      row.presentCount,
      row.totalClasses,
      row.percentage != null ? `${row.percentage}%` : '—',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Attendance_Register_${MONTH_NAMES[monthNum - 1]}_${yearNum}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="monthly-register-root" style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', minWidth: 0 }}>
      {/* Compact Single-Row Toolbar (matches Teacher Directory layout) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', minWidth: 0 }}>
        <div style={{ position: 'relative', flex: '1 1 auto', minWidth: 0 }}>
          <input
            type="search"
            className="form-input"
            placeholder="Search roll or name..."
            value={logSearch}
            onChange={(e) => setLogSearch?.(e.target.value)}
            style={{ height: '36px', paddingLeft: '30px', paddingRight: '8px', fontSize: '0.78rem', margin: 0, width: '100%', background: '#ffffff' }}
          />
          <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#8c7a5b', pointerEvents: 'none' }} />
        </div>

        <button
          type="button"
          onClick={() => {
            if (playCyberSound) playCyberSound('click');
            setFiltersOpen((prev) => !prev);
          }}
          aria-expanded={filtersOpen}
          aria-label="Toggle filters"
          title="Filters"
          className="golden-os-feedback-filter-btn"
          style={{
            position: 'relative',
            height: '36px',
            padding: '0 10px',
            borderRadius: '10px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
            fontSize: '0.76rem',
            flexShrink: 0,
            background: filtersOpen ? '#785927' : undefined,
            color: filtersOpen ? '#ffffff' : undefined,
            borderColor: filtersOpen ? '#785927' : undefined,
          }}
        >
          {filtersOpen ? <X size={14} /> : <SlidersHorizontal size={14} />}
          {activeFilterCount > 0 && !filtersOpen && (
            <span
              style={{
                minWidth: '16px',
                height: '16px',
                padding: '0 4px',
                borderRadius: '999px',
                background: '#785927',
                color: '#ffffff',
                fontSize: '0.64rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {activeFilterCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={exportRegisterCSV}
          className="golden-os-primary-action"
          style={{ width: 'auto', height: '36px', padding: '0 11px', borderRadius: '10px', fontSize: '0.76rem', gap: '4px', justifyContent: 'center', whiteSpace: 'nowrap', flexShrink: 0 }}
          aria-label="Export CSV"
        >
          <Download size={14} style={{ flexShrink: 0 }} />
          <span>Export</span>
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="golden-os-feedback-filter-btn"
          style={{ width: '36px', height: '36px', padding: 0, borderRadius: '10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          title="Print Register"
          aria-label="Print Register"
        >
          <Printer size={14} />
        </button>
      </div>

      {/* Collapsible Compact Filter Drawer */}
      {filtersOpen && (
        <div className="golden-os-form-section" style={{ gap: '8px', padding: '10px' }}>
          <div className="students-half-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0, width: '100%' }}>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="golden-os-feedback-filter-btn"
                style={{ width: '28px', height: '34px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '9px', flexShrink: 0 }}
                aria-label="Previous month"
              >
                <ChevronLeft size={14} />
              </button>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="form-input"
                aria-label="Select month"
                style={{ flex: 1, minWidth: 0, height: '34px', padding: '0 4px', fontSize: '0.74rem', fontWeight: 700, margin: 0 }}
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="golden-os-feedback-filter-btn"
                style={{ width: '28px', height: '34px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '9px', flexShrink: 0 }}
                aria-label="Next month"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <select
              className="form-input"
              aria-label="Filter register by department"
              value={logDeptFilter}
              onChange={(e) => {
                setLogDeptFilter?.(e.target.value);
                setSubjectFilter('');
              }}
              style={{ height: '34px', fontSize: '0.76rem', margin: 0, width: '100%' }}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div className="students-half-row">
            <select
              className="form-input"
              aria-label="Filter register by semester"
              value={semesterFilter}
              onChange={(e) => {
                setSemesterFilter(e.target.value);
                setSubjectFilter('');
              }}
              style={{ height: '34px', fontSize: '0.76rem', margin: 0, width: '100%' }}
            >
              <option value="">All Semesters</option>
              {SEMESTER_OPTIONS.map((sem) => (
                <option key={sem} value={sem}>Sem {sem}</option>
              ))}
            </select>

            <select
              className="form-input"
              aria-label="Filter register by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              style={{ height: '34px', fontSize: '0.76rem', margin: 0, width: '100%' }}
            >
              <option value="">All Subjects</option>
              {filteredSubjects.map((sub) => (
                <option key={sub.id} value={String(sub.id)}>
                  {sub.name}{sub.code ? ` (${sub.code})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Selected Student Quick Summary Strip */}
      {selectedStudentSummary && (
        <div className="golden-os-inset-card" style={{ padding: '10px 14px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#2b2112' }}>
            Roll {selectedStudentSummary.roll || '—'} · {selectedStudentSummary.name} ({selectedStudentSummary.presentCount}/{selectedStudentSummary.totalClasses} · {selectedStudentSummary.percentage != null ? `${selectedStudentSummary.percentage}%` : '—'})
          </div>
          <button
            type="button"
            onClick={() => setSelectedStudentSummary(null)}
            className="golden-os-feedback-filter-btn"
            style={{ padding: '4px 10px', fontSize: '0.72rem', borderRadius: '8px' }}
          >
            Close
          </button>
        </div>
      )}

      {/* Real Monthly Ledger Table */}
      <div className="monthly-register-card">
        <div className="monthly-register-meta-bar" style={{ padding: '7px 12px' }}>
          <span style={{ fontWeight: 800, fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {MONTH_NAMES[monthNum - 1]} {yearNum} · {registerRows.length} Students
          </span>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => scrollDatesBy(-160)}
              className="golden-os-feedback-filter-btn"
              style={{ width: '26px', height: '24px', padding: 0, borderRadius: '7px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
              aria-label="Scroll dates left"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="monthly-register-swipe-hint">Dates</span>
            <button
              type="button"
              onClick={() => scrollDatesBy(160)}
              className="golden-os-feedback-filter-btn"
              style={{ width: '26px', height: '24px', padding: 0, borderRadius: '7px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
              aria-label="Scroll dates right"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Quick Cell Status Editor (Present / Late / Absent) */}
        {selectedCell && (
          <div className="monthly-register-quick-bar">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, flex: '1 1 150px' }}>
              <span style={{ fontWeight: 800, fontSize: '0.78rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Roll {selectedCell.row.roll || '—'} · {selectedCell.row.name}
              </span>
              <span style={{ fontSize: '0.7rem', opacity: 0.8 }}>
                {selectedCell.cell.iso} · Current: {selectedCell.cell.badge.label}
              </span>
              {cellStatusError && (
                <span style={{ fontSize: '0.7rem', color: '#dc2626', fontWeight: 700 }}>{cellStatusError}</span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
              {['Present', 'Absent'].map((statusOpt) => {
                const isCurrent = selectedCell.log.attendance === statusOpt || (statusOpt === 'Present' && selectedCell.log.attendance === 'Late');
                return (
                  <button
                    key={statusOpt}
                    type="button"
                    disabled={updatingCellStatus}
                    onClick={() => handleQuickStatusChange(statusOpt)}
                    className={`monthly-register-quick-btn is-${statusOpt.toLowerCase()} ${isCurrent ? 'is-current' : ''}`}
                  >
                    {statusOpt}
                  </button>
                );
              })}
              {selectedCell.cell.primaryLog && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedCell.cell.primaryLog;
                    setSelectedCell(null);
                    onSelectLog?.(target);
                  }}
                  className="golden-os-feedback-filter-btn"
                  style={{ padding: '4px 8px', fontSize: '0.7rem', borderRadius: '7px' }}
                >
                  Details
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                className="golden-os-feedback-filter-btn"
                style={{ padding: '4px 8px', fontSize: '0.7rem', borderRadius: '7px' }}
                aria-label="Close status editor"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {registerRows.length === 0 ? (
          <div style={{ padding: '32px 16px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
            <Calendar size={28} style={{ color: '#9c8b6e' }} />
            <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#2b2112' }}>No students found for this filter</span>
          </div>
        ) : (
          <div ref={tableScrollRef} className="monthly-register-table-wrap" data-no-swipe="true">
            <table className="monthly-register-table">
              <thead>
                <tr>
                  <th className="monthly-register-sticky col-roll">Roll</th>
                  <th className="monthly-register-sticky col-name">Student Name</th>
                  {monthDays.map((d) => (
                    <th
                      key={d.iso}
                      className={`col-day ${d.isSun ? 'is-sun' : ''} ${d.isToday ? 'is-today' : ''} ${d.isClassHeld ? 'is-held' : ''}`}
                      title={d.isClassHeld ? `${d.iso} · Class Held` : d.isSun ? `${d.iso} · Sunday` : `${d.iso} · No Class`}
                    >
                      <div>{d.dayStr}</div>
                      {d.isClassHeld ? (
                        <div className="held-dot" aria-label="Class held" />
                      ) : d.isSun ? (
                        <div className="sun-tag">Sun</div>
                      ) : null}
                    </th>
                  ))}
                  <th className="col-sum">P/T</th>
                  <th className="col-pct">%</th>
                </tr>
              </thead>
              <tbody>
                {registerRows.map((row) => {
                  const isLow = row.percentage != null && row.percentage < 75;
                  return (
                    <tr key={row.key}>
                      <td className="monthly-register-sticky col-roll">{row.roll || '—'}</td>
                      <td className="monthly-register-sticky col-name">
                        <button
                          type="button"
                          className="monthly-register-name-btn"
                          onClick={() => {
                            if (playCyberSound) playCyberSound('click');
                            setSelectedStudentSummary(row);
                          }}
                          title={`${row.name}${row.dep ? ` (${row.dep})` : ''}`}
                        >
                          {row.name}
                        </button>
                      </td>
                      {row.cells.map((cell) => {
                        const isClickable = Boolean(cell.primaryLog || (canEditAttendance && cell.isClassHeld));
                        return (
                          <td
                            key={cell.iso}
                            className={`col-day ${cell.isSun ? 'is-sun' : ''} ${cell.isToday ? 'is-today' : ''} ${cell.isClassHeld ? 'is-held' : ''}`}
                          >
                            {isClickable ? (
                              <button
                                type="button"
                                className={`monthly-register-badge ${cell.badge.cls}`}
                                onClick={() => handleCellClick(row, cell)}
                                title={`${row.name} · ${cell.iso} · ${cell.badge.label}${cell.logs.length > 1 ? ` (${cell.logs.length} periods)` : ''}`}
                              >
                                {cell.badge.code}
                              </button>
                            ) : (
                              <span
                                className={`monthly-register-badge ${cell.badge.cls}`}
                                title={`${row.name} · ${cell.iso} · ${cell.badge.label}`}
                              >
                                {cell.badge.code}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="col-sum">{row.presentCount}/{row.totalClasses}</td>
                      <td className={`col-pct ${row.percentage == null ? '' : isLow ? 'is-low' : 'is-safe'}`}>
                        {row.percentage != null ? `${row.percentage}%` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
