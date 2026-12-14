import {
  WEEKDAYS_7,
  buildTimetableColumns,
  getCellSchedules,
} from '../utils/scheduleUtils';

export default function WeeklyTimetableGrid({
  schedules = [],
  subjects = [],
  teachers = [],
  editable = false,
  allowSundayAttendance = false,
  onSelectEmptyCell,
  onSelectScheduleCell,
}) {
  const columns = buildTimetableColumns(schedules);
  const todayDayName = WEEKDAYS_7[(new Date().getDay() + 6) % 7];

  return (
    <div className="monthly-register-card">
      <div className="monthly-register-table-wrap" data-no-swipe="true">
        <table className="monthly-register-table timetable-register-table">
          <thead>
            <tr>
              <th className="monthly-register-sticky col-day-sticky">DAY</th>
              {columns.map((col) => (
                <th key={col.key} className="col-tt-period">
                  <div>{col.label}</div>
                  <div className="tt-period-range">{col.rangeLabel}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS_7.map((day) => {
              const isToday = day === todayDayName;
              const isSundayClosed = day === 'Sunday' && !allowSundayAttendance;
              return (
                <tr key={day} className={isToday ? 'is-today-row' : ''}>
                  <td className={`monthly-register-sticky col-day-sticky ${isToday ? 'is-today-cell' : ''}`}>
                    <div className="tt-day-label">{day.slice(0, 3).toUpperCase()}</div>
                    {isSundayClosed && !editable && (
                      <div className="tt-holiday-tag">Holiday</div>
                    )}
                  </td>

                  {columns.map((col) => {
                    const slotSchedules = getCellSchedules(schedules, day, col);
                    const hasSlots = slotSchedules.length > 0;
                    const firstRecess = hasSlots && slotSchedules.every(
                      (sch) => (sch.slot_type || 'class') === 'recess' || !sch.subject_id
                    );

                    const cellContent = hasSlots ? (
                      <div className="tt-slot-stack">
                        {slotSchedules.map((sch) => {
                          const isRecess = (sch.slot_type || 'class') === 'recess' || !sch.subject_id;
                          const sub = !isRecess ? subjects.find((s) => s.id === sch.subject_id) : null;
                          const teacher = !isRecess ? teachers.find((t) => t.id === sub?.teacher_id) : null;
                          const codeText = isRecess ? 'RECESS' : (sch.subject_code || sub?.code || 'SUB');
                          const titleText = isRecess
                            ? (sch.title || sch.subject_name || 'Recess')
                            : (sch.subject_name || sub?.name || 'Class');
                          const subInfo = isRecess
                            ? 'Break'
                            : (sch.teacher_name || teacher?.name || sch.department || sub?.department || 'Unassigned');

                          return (
                            <div key={sch.id} className="tt-slot-entry">
                              <div className={`tt-slot-code ${isRecess ? 'is-recess' : ''}`}>{codeText}</div>
                              <div className="tt-slot-title" title={titleText}>{titleText}</div>
                              <div className="tt-slot-sub" title={subInfo}>{subInfo}</div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="tt-empty-mark">
                        {editable ? '+' : (isSundayClosed ? 'Holiday' : '—')}
                      </span>
                    );

                    return (
                      <td
                        key={`${day}-${col.key}`}
                        className={`col-tt-cell ${hasSlots ? (firstRecess ? 'is-recess-cell' : 'is-filled-cell') : ''}`}
                      >
                        {editable ? (
                          <button
                            type="button"
                            className="tt-cell-btn"
                            onClick={() => {
                              if (hasSlots) {
                                onSelectScheduleCell?.(slotSchedules[0]);
                              } else {
                                onSelectEmptyCell?.(day, col.start_time, col.end_time);
                              }
                            }}
                            title={hasSlots ? 'Edit timetable slot' : `Add class on ${day} (${col.label})`}
                          >
                            {cellContent}
                          </button>
                        ) : (
                          <div className="tt-cell-static">{cellContent}</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
