/**
 * Personal Attendance Tracker API Module (Private / Self-Track)
 * Uses backend DB endpoints when available, with automatic local cache + offline fallback.
 */
import { apiGet, apiPost, apiDelete } from './client.js';
import { getActiveTenantSlug } from '../utils/tenantConfig';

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

const isMissingEndpointError = (err) => {
  const status = err?.status || err?.response?.status || err?.statusCode;
  const msg = String(err?.message || err?.detail || '').toLowerCase();
  return status === 404 || msg.includes('404') || msg.includes('not found');
};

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
      return { ...res, source: 'cloud' };
    } catch (err) {
      if (isMissingEndpointError(err)) markRemoteUnavailable();
      return buildSummaryFromLocal(token, targetDate);
    }
  },

  async addSubject(token, { name, code = null, target_pct = 75 }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Subject name is required');
    if (!remoteTrackerUnavailable) {
      try {
        return await apiPost('/personal-tracker/subjects', { name: cleanName, code, target_pct }, { token });
      } catch (err) {
        const status = err?.status || err?.response?.status;
        if (status === 409) throw err;
        if (isMissingEndpointError(err)) markRemoteUnavailable();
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
        return await apiPost('/personal-tracker/subjects/import-branch', {}, { token });
      } catch (err) {
        if (isMissingEndpointError(err)) markRemoteUnavailable();
      }
    }
    const store = readLocalStore(token);
    const existingNames = new Set(store.subjects.map((s) => s.name.toLowerCase()));
    let added = 0;
    fallbackSubjects.forEach((s) => {
      const label = String(s.name || s.subject_name || s.code || s.subject_code || '').trim();
      if (!label || existingNames.has(label.toLowerCase())) return;
      store.subjects.push({
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${added}`,
        name: label,
        code: String(s.code || s.subject_code || '').trim() || null,
        target_pct: 75,
      });
      existingNames.add(label.toLowerCase());
      added += 1;
    });
    writeLocalStore(token, store);
    return { added, total_matched: fallbackSubjects.length, source: 'local' };
  },

  async deleteSubject(token, subjectId) {
    if (!remoteTrackerUnavailable && !String(subjectId).startsWith('local_')) {
      try {
        await apiDelete(`/personal-tracker/subjects/${encodeURIComponent(subjectId)}`, { token });
      } catch (err) {
        if (isMissingEndpointError(err)) markRemoteUnavailable();
      }
    }
    const store = readLocalStore(token);
    store.subjects = store.subjects.filter((s) => String(s.id) !== String(subjectId));
    store.logs = store.logs.filter((l) => String(l.subject_id) !== String(subjectId));
    writeLocalStore(token, store);
    return { deleted: true };
  },

  async markAttendance(token, { subject_id, date, status }) {
    const cleanStatus = String(status || '').toUpperCase();
    if (!remoteTrackerUnavailable && !String(subject_id).startsWith('local_')) {
      try {
        return await apiPost(
          '/personal-tracker/mark',
          { subject_id, date, status: cleanStatus },
          { token },
        );
      } catch (err) {
        if (isMissingEndpointError(err)) markRemoteUnavailable();
      }
    }

    const store = readLocalStore(token);
    const idx = store.logs.findIndex(
      (l) => String(l.subject_id) === String(subject_id) && l.date === date,
    );
    if (cleanStatus === 'CLEAR' || (idx >= 0 && store.logs[idx].status === cleanStatus)) {
      if (idx >= 0) store.logs.splice(idx, 1);
      writeLocalStore(token, store);
      return { subject_id, date, status: null };
    }
    if (idx >= 0) {
      store.logs[idx] = { ...store.logs[idx], status: cleanStatus };
    } else {
      store.logs.push({ subject_id, date, status: cleanStatus });
    }
    writeLocalStore(token, store);
    return { subject_id, date, status: cleanStatus };
  },
};

export default personalTrackerApi;
