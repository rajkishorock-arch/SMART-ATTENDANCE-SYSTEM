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
  const gridTemplate = `78px repeat(${columns.length}, minmax(106px, 1fr))`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowX: 'auto', paddingBottom: '6px', width: '100%' }}>
      <div style={{ minWidth: `${78 + columns.length * 114}px`, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {/* Header Row: DAY + P1..Pn */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: gridTemplate,
            gap: '8px',
            textAlign: 'center',
            fontWeight: 800,
            fontSize: '0.72rem',
            color: '#6b5b3e',
            alignItems: 'center',
          }}
        >
          <div style={{ position: 'sticky', left: 0, zIndex: 2, background: '#fffdf8', padding: '4px 0' }}>
            DAY
          </div>
          {columns.map((col) => (
            <div key={col.key}>
              <div>{col.label}</div>
              <span style={{ fontWeight: 600, fontSize: '0.62rem', color: '#7a684a', whiteSpace: 'nowrap' }}>
                {col.rangeLabel}
              </span>
            </div>
          ))}
        </div>

        {/* 7 Day Rows: MON -> SUN */}
        {WEEKDAYS_7.map((day) => {
          const isToday = day === todayDayName;
          const isSundayClosed = day === 'Sunday' && !allowSundayAttendance;
          return (
            <div
              key={day}
              style={{
                display: 'grid',
                gridTemplateColumns: gridTemplate,
                gap: '8px',
                alignItems: 'stretch',
              }}
            >
              <div
                style={{
                  position: 'sticky',
                  left: 0,
                  zIndex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '2px',
                  background: isToday ? '#f1e4c6' : '#faf5ea',
                  border: `1px solid ${isToday ? '#c9ad73' : '#e4d8bd'}`,
                  borderRadius: '10px',
                  fontWeight: 800,
                  fontSize: '0.76rem',
                  color: '#2b2112',
                  padding: '6px 4px',
                }}
              >
                <span>{day.slice(0, 3).toUpperCase()}</span>
                {isSundayClosed && !editable && (
                  <span style={{ fontSize: '0.56rem', fontWeight: 700, color: '#b45309' }}>Holiday</span>
                )}
              </div>

              {columns.map((col) => {
                const slotSchedules = getCellSchedules(schedules, day, col);
                const hasSlots = slotSchedules.length > 0;
                const firstRecess = hasSlots && slotSchedules.every(
                  (sch) => (sch.slot_type || 'class') === 'recess' || !sch.subject_id
                );

                const cellStyle = {
                  minHeight: '72px',
                  background: hasSlots ? (firstRecess ? '#fff6de' : '#faf5ea') : '#ffffff',
                  border: hasSlots
                    ? (firstRecess ? '1px solid #e3be68' : '1px solid #d4bc89')
                    : '1px dashed #dcd0b8',
                  borderRadius: '10px',
                  padding: '7px 6px',
                  cursor: editable ? 'pointer' : 'default',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  textAlign: 'center',
                  fontSize: '0.72rem',
                  gap: '4px',
                  minWidth: 0,
                };

                const cellContent = hasSlots ? (
                  slotSchedules.map((sch) => {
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
                      <div key={sch.id} style={{ width: '100%', minWidth: 0 }}>
                        <div style={{ fontWeight: 800, color: isRecess ? '#92400e' : '#6e4e1c', fontSize: '0.7rem' }}>
                          {codeText}
                        </div>
                        <div style={{
                          fontSize: '0.67rem',
                          fontWeight: 700,
                          color: '#25231f',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}>
                          {titleText}
                        </div>
                        <div style={{
                          fontSize: '0.6rem',
                          color: '#6b5b3e',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}>
                          {subInfo}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <span style={{ color: '#9c8b6e', fontSize: '0.65rem', fontWeight: 600 }}>
                    {editable ? '+ Slot' : (isSundayClosed ? 'Holiday' : '—')}
                  </span>
                );

                if (editable) {
                  return (
                    <button
                      key={col.key}
                      type="button"
                      onClick={() => {
                        if (hasSlots) {
                          onSelectScheduleCell?.(slotSchedules[0]);
                        } else {
                          onSelectEmptyCell?.(day, col.start_time, col.end_time);
                        }
                      }}
                      title={hasSlots ? 'Tap to edit or delete slot' : `Add schedule on ${day} (${col.rangeLabel})`}
                      style={cellStyle}
                    >
                      {cellContent}
                    </button>
                  );
                }

                return (
                  <div key={col.key} style={cellStyle}>
                    {cellContent}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
