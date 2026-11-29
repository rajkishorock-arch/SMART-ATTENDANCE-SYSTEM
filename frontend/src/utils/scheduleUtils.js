export const WEEKDAYS_7 = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const DEFAULT_TIMETABLE_PERIODS = [
  { start_time: '09:00', end_time: '10:00' },
  { start_time: '10:00', end_time: '11:00' },
  { start_time: '11:00', end_time: '12:00' },
  { start_time: '12:00', end_time: '13:00' },
  { start_time: '13:00', end_time: '14:00' },
  { start_time: '14:00', end_time: '15:00' },
  { start_time: '15:00', end_time: '16:00' },
  { start_time: '16:00', end_time: '17:00' },
];

export const normalizeHHMM = (rawTime) => {
  if (!rawTime) return '';
  const raw = String(rawTime).trim();
  const m24 = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    return `${String(parseInt(m24[1], 10)).padStart(2, '0')}:${m24[2]}`;
  }
  const m12 = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const ap = m12[3].toUpperCase();
    if (ap === 'PM' && h !== 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m12[2]}`;
  }
  return raw;
};

export const formatScheduleTime12h = (hhmm) => {
  const norm = normalizeHHMM(hhmm);
  if (!norm) return '--:--';
  const match = norm.match(/^(\d{2}):(\d{2})$/);
  if (!match) return norm;
  const h24 = parseInt(match[1], 10);
  const mins = match[2];
  if (Number.isNaN(h24) || h24 < 0 || h24 > 23) return norm;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${suffix}`;
};

export const formatPeriodHeaderRange = (startHHMM, endHHMM) => {
  const s = formatScheduleTime12h(startHHMM);
  const e = formatScheduleTime12h(endHHMM);
  const sMatch = s.match(/^(.+)\s(AM|PM)$/);
  const eMatch = e.match(/^(.+)\s(AM|PM)$/);
  if (sMatch && eMatch) {
    const cleanS = sMatch[1].replace(':00', '');
    const cleanE = eMatch[1].replace(':00', '');
    if (sMatch[2] === eMatch[2]) {
      return `${cleanS}–${cleanE} ${eMatch[2]}`;
    }
    return `${cleanS}${sMatch[2] === 'AM' ? 'a' : 'p'}–${cleanE} ${eMatch[2]}`;
  }
  return `${s}–${e}`;
};

export const sortSchedulesChronological = (items = []) => {
  const dayRank = Object.fromEntries(WEEKDAYS_7.map((d, idx) => [d.toLowerCase(), idx]));
  return [...items].sort((a, b) => {
    const da = dayRank[String(a?.day_of_week || '').toLowerCase()] ?? 99;
    const db = dayRank[String(b?.day_of_week || '').toLowerCase()] ?? 99;
    if (da !== db) return da - db;
    const sa = normalizeHHMM(a?.start_time);
    const sb = normalizeHHMM(b?.start_time);
    if (sa !== sb) return sa.localeCompare(sb);
    return normalizeHHMM(a?.end_time).localeCompare(normalizeHHMM(b?.end_time));
  });
};

export const buildTimetableColumns = (schedules = []) => {
  const map = new Map();
  for (const base of DEFAULT_TIMETABLE_PERIODS) {
    const key = `${base.start_time}|${base.end_time}`;
    map.set(key, { ...base, key });
  }
  for (const sch of schedules) {
    const st = normalizeHHMM(sch?.start_time);
    const et = normalizeHHMM(sch?.end_time);
    if (!st || !et) continue;
    const key = `${st}|${et}`;
    if (!map.has(key)) {
      map.set(key, { start_time: st, end_time: et, key });
    }
  }
  const ordered = Array.from(map.values()).sort((a, b) => {
    const cmp = a.start_time.localeCompare(b.start_time);
    return cmp !== 0 ? cmp : a.end_time.localeCompare(b.end_time);
  });
  return ordered.map((col, idx) => ({
    ...col,
    label: `P${idx + 1}`,
    rangeLabel: formatPeriodHeaderRange(col.start_time, col.end_time),
  }));
};

export const getCellSchedules = (schedules = [], day, col) => {
  const targetDay = String(day || '').toLowerCase();
  return schedules.filter((sch) => {
    if (String(sch?.day_of_week || '').toLowerCase() !== targetDay) return false;
    return normalizeHHMM(sch?.start_time) === col.start_time && normalizeHHMM(sch?.end_time) === col.end_time;
  });
};
