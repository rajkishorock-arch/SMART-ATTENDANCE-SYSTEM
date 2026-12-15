/**
 * Personal Attendance Tracker API Module (Private / Self-Track)
 * Uses backend DB endpoints when available (properly checking res.ok & parsing JSON),
 * with automatic instant localStorage fallback when the remote route returns 404 or is offline.
 */
import { apiGet, apiPost, apiDelete } from './client.js';
import { getActiveTenantSlug } from '../utils/tenantConfig';

const REMOTE_DOWN_KEY = 'sg_pt_remote_404_v1';
let remoteTrackerUnavailable = (() => {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(REMOTE_DOWN_KEY) === '1';
  } catch {
    return false;
  }
})();

const markRemoteUnavailable = () => {
  remoteTrackerUnavailable = true;
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(REMOTE_DOWN_KEY, '1');
  } catch { /* ignore */ }
};

const getStorageKey = (token) => {
  const slug = getActiveTenantSlug() || 'default';
  const suffix = token ? String(token).slice(-14) : 'anon';
  return `sg_personal_tracker_v1_${slug}_${suffix}`;
};

export const computeTrackerStats = (attended, conducted, targetPct = 75) => {
  if (conducted <= 0) {
    return { percentage: 100.0, status: 'SAFE', classes_needed: 0, bunk_allowance: 0 };
  }
  const percentage = Math.round((attended / conducted) * 1000) / 10;
  const t = targetPct / 100;
  if (percentage < targetPct) {
    const classes_needed = t < 1 ? Math.ceil(Math.max(0, (t * conducted - attended) / (1 - t))) : 0;
    return {
      percentage,
      status: percentage < 70 ? 'CRITICAL' : 'WARNING',
      classes_needed,
      bunk_allowance: 0,
    };
  }
  const bunk_allowance = t > 0 ? Math.floor(Math.max(0, (attended - t * conducted) / t)) : 999;
  return { percentage, status: 'SAFE', classes_needed: 0, bunk_allowance };
};

const readLocalStore = (token) => {
  try {
    const raw = localStorage.getItem(getStorageKey(token));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
    }
  } catch { /* ignore */ }
  return { subjects: [], logs: [] };
};

const writeLocalStore = (token, data) => {
  try {
    localStorage.setItem(getStorageKey(token), JSON.stringify(data));
  } catch { /* ignore */ }
};

export const buildSummaryFromLocal = (token, targetDate) => {
  const store = readLocalStore(token);
  let totalAttended = 0;
  let totalConducted = 0;
  let totalCancelled = 0;

  const subjects = store.subjects.map((subj) => {
    const sLogs = store.logs.filter((l) => String(l.subject_id) === String(subj.id));
    const attended = sLogs.filter((l) => l.status === 'P').length;
    const absent = sLogs.filter((l) => l.status === 'A').length;
    const cancelled = sLogs.filter((l) => l.status === 'C').length;
    const conducted = attended + absent;
    const todayLog = sLogs.find((l) => l.date === targetDate);
    const stats = computeTrackerStats(attended, conducted, subj.target_pct || 75);

    totalAttended += attended;
    totalConducted += conducted;
    totalCancelled += cancelled;

    return {
      ...subj,
      attended,
      absent,
      cancelled,
      conducted,
      today_status: todayLog ? todayLog.status : null,
      ...stats,
    };
  });

  return {
    date: targetDate,
    source: 'local',
    overall: {
      attended: totalAttended,
      conducted: totalConducted,
      cancelled: totalCancelled,
      ...computeTrackerStats(totalAttended, totalConducted, 75),
    },
    subjects,
  };
};

async function parseJsonResponse(res) {
  if (!res) return null;
  if (typeof res.json === 'function') {
    if (res.status === 404) {
      markRemoteUnavailable();
      const err = new Error('NOT_FOUND');
      err.status = 404;
      throw err;
    }
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        detail = body?.detail || detail;
      } catch { /* ignore */ }
      const err = new Error(detail);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  }
  return res;
}

export const personalTrackerApi = {
  getCachedSummary(token, targetDate) {
    return buildSummaryFromLocal(token, targetDate);
  },

  async fetchSummary(token, targetDate) {
    if (remoteTrackerUnavailable) {
      return buildSummaryFromLocal(token, targetDate);
    }
    try {
      const res = await apiGet(`/personal-tracker/summary?date=${encodeURIComponent(targetDate)}`, { token });
      const data = await parseJsonResponse(res);
      if (data && Array.isArray(data.subjects) && data.overall) {
        return { ...data, source: 'cloud' };
      }
      return buildSummaryFromLocal(token, targetDate);
    } catch {
      return buildSummaryFromLocal(token, targetDate);
    }
  },

  async addSubject(token, { name, code = null, target_pct = 75 }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Subject name is required');
    if (!remoteTrackerUnavailable) {
      try {
        const res = await apiPost('/personal-tracker/subjects', { name: cleanName, code, target_pct }, { token });
        const data = await parseJsonResponse(res);
        if (data && data.id) return data;
      } catch (err) {
        if (err?.status === 409) throw err;
      }
    }
    const store = readLocalStore(token);
    if (store.subjects.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error('This subject is already in your personal tracker.');
    }
    const created = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      code: code ? String(code).trim() : null,
      target_pct,
    };
    store.subjects.push(created);
    writeLocalStore(token, store);
    return created;
  },

  async importBranchSubjects(token, fallbackSubjects = []) {
    if (!remoteTrackerUnavailable) {
      try {
        const res = await apiPost('/personal-tracker/subjects/import-branch', {}, { token });
        const data = await parseJsonResponse(res);
        if (data && typeof data.added === 'number') return data;
      } catch { /* fallback to local */ }
    }
    const store = readLocalStore(token);
    const existingNames = new Set(store.subjects.map((s) => s.name.toLowerCase()));
    let added = 0;
    fallbackSubjects.forEach((s) => {
      const label = String(s?.name || s?.subject_name || s?.subject || s?.code || s?.subject_code || '').trim();
      if (!label || existingNames.has(label.toLowerCase())) return;
      store.subjects.push({
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${added}`,
        name: label,
        code: String(s?.code || s?.subject_code || '').trim() || null,
        target_pct: 75,
      });
      existingNames.add(label.toLowerCase());
      added += 1;
    });
    writeLocalStore(token, store);
    return { added, total_matched: fallbackSubjects.length, source: 'local' };
  },

  async updateSubject(token, subjectId, { name, code = null, target_pct = 75 }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Subject name is required');
    const store = readLocalStore(token);
    const idx = store.subjects.findIndex((s) => String(s.id) === String(subjectId));
    if (idx >= 0) {
      store.subjects[idx] = {
        ...store.subjects[idx],
        name: cleanName,
        code: code ? String(code).trim() : null,
        target_pct: Number(target_pct) || 75,
      };
      writeLocalStore(token, store);
      return store.subjects[idx];
    }
    return null;
  },

  async deleteSubject(token, subjectId) {
    if (!remoteTrackerUnavailable && !String(subjectId).startsWith('local_')) {
      try {
        const res = await apiDelete(`/personal-tracker/subjects/${encodeURIComponent(subjectId)}`, { token });
        await parseJsonResponse(res);
      } catch { /* fallback to local removal */ }
    }
    const store = readLocalStore(token);
    store.subjects = store.subjects.filter((s) => String(s.id) !== String(subjectId));
    store.logs = store.logs.filter((l) => String(l.subject_id) !== String(subjectId));
    writeLocalStore(token, store);
    return { deleted: true };
  },

  getCachedLogs(token, subjectId) {
    const store = readLocalStore(token);
    return store.logs.filter((l) => String(l.subject_id) === String(subjectId));
  },

  async fetchSubjectLogs(token, subjectId) {
    if (!remoteTrackerUnavailable && !String(subjectId).startsWith('local_')) {
      try {
        const res = await apiGet(`/personal-tracker/logs?subject_id=${encodeURIComponent(subjectId)}&limit=500`, { token });
        const data = await parseJsonResponse(res);
        if (Array.isArray(data)) return data;
      } catch { /* fallback to local */ }
    }
    const store = readLocalStore(token);
    return store.logs.filter((l) => String(l.subject_id) === String(subjectId));
  },

  async markAttendance(token, { subject_id, date, status, note = null }) {
    const cleanStatus = String(status || '').toUpperCase();
    if (!remoteTrackerUnavailable && !String(subject_id).startsWith('local_')) {
      try {
        const res = await apiPost(
          '/personal-tracker/mark',
          { subject_id, date, status: cleanStatus, note },
          { token },
        );
        const data = await parseJsonResponse(res);
        if (data) return data;
      } catch { /* fallback to local upsert */ }
    }

    const store = readLocalStore(token);
    const idx = store.logs.findIndex(
      (l) => String(l.subject_id) === String(subject_id) && l.date === date,
    );
    if (cleanStatus === 'CLEAR') {
      if (idx >= 0) store.logs.splice(idx, 1);
      writeLocalStore(token, store);
      return { subject_id, date, status: null, note: null };
    }
    if (idx >= 0) {
      store.logs[idx] = { ...store.logs[idx], status: cleanStatus, note: note !== undefined ? note : store.logs[idx].note };
    } else {
      store.logs.push({ subject_id, date, status: cleanStatus, note: note || null });
    }
    writeLocalStore(token, store);
    return { subject_id, date, status: cleanStatus, note: note || null };
  },

  exportCsv(token) {
    const store = readLocalStore(token);
    const subjMap = {};
    store.subjects.forEach((s) => { subjMap[String(s.id)] = s; });
    const rows = [['Date', 'Subject', 'Code', 'Status', 'Note']];
    const sorted = [...store.logs].sort((a, b) => (a.date < b.date ? 1 : -1));
    sorted.forEach((l) => {
      const s = subjMap[String(l.subject_id)] || {};
      const label = l.status === 'P' ? 'Present' : l.status === 'A' ? 'Absent' : l.status === 'C' ? 'Cancelled' : l.status;
      rows.push([
        l.date || '',
        `"${String(s.name || '').replace(/"/g, '""')}"`,
        `"${String(s.code || '').replace(/"/g, '""')}"`,
        label,
        `"${String(l.note || '').replace(/"/g, '""')}"`,
      ]);
    });
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `personal_attendance_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
};

export default personalTrackerApi;
