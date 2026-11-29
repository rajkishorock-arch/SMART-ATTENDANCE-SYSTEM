export const WEEKDAYS_7 = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const formatScheduleTime12h = (hhmm) => {
  if (!hhmm) return '--:--';
  const raw = String(hhmm).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return raw;
  const h24 = parseInt(match[1], 10);
  const mins = match[2];
  if (Number.isNaN(h24) || h24 < 0 || h24 > 23) return raw;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${suffix}`;
};

export const sortSchedulesChronological = (items = []) => {
  const dayRank = Object.fromEntries(WEEKDAYS_7.map((d, idx) => [d.toLowerCase(), idx]));
  return [...items].sort((a, b) => {
    const da = dayRank[String(a?.day_of_week || '').toLowerCase()] ?? 99;
    const db = dayRank[String(b?.day_of_week || '').toLowerCase()] ?? 99;
    if (da !== db) return da - db;
    const sa = String(a?.start_time || '');
    const sb = String(b?.start_time || '');
    if (sa !== sb) return sa.localeCompare(sb);
    return String(a?.end_time || '').localeCompare(String(b?.end_time || ''));
  });
};
