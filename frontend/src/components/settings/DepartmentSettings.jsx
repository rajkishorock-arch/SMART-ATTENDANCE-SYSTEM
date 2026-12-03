import { useState } from 'react';
import { BookOpen, Plus, Search, ChevronRight, Trash2, AlertCircle, CheckCircle2, Users } from 'lucide-react';
import { getApiBaseUrl } from '../../utils/platform';
import { useDesktopSplit } from '../../hooks/useDesktopSplit';

const getBranchBadge = (name, code) => {
  const c = String(code || '').trim();
  if (c) return c.slice(0, 4).toUpperCase();
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BR';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
};

const normToken = (val) => String(val || '').trim().toLowerCase().replace(/[\s()_-]/g, '');

export default function DepartmentSettings({
  token,
  isDemoMode,
  playCyberSound,
  departments = [],
  departmentsList = [],
  students = [],
  subjects = [],
  fetchDepartments,
  requestMasterPassword,
  onRequestMasterPassword,
  routeView = null,
  setRouteView,
  onCloseSubView,
}) {
  const [localRouteView, setLocalRouteView] = useState(null);
  const activeRoute = setRouteView ? routeView : localRouteView;
  const setActiveRoute = setRouteView || setLocalRouteView;
  const isDesktopSplit = useDesktopSplit();

  const [search, setSearch] = useState('');
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [deptError, setDeptError] = useState('');
  const [deptSuccess, setDeptSuccess] = useState('');
  const [isSavingDept, setIsSavingDept] = useState(false);
  const [isDeletingDept, setIsDeletingDept] = useState(false);
  const [reassignTarget, setReassignTarget] = useState('');

  const getMasterPassword = requestMasterPassword || onRequestMasterPassword;

  const closeSubView = () => {
    setDeptError('');
    setDeptSuccess('');
    if (onCloseSubView) {
      onCloseSubView();
    } else {
      setActiveRoute(null);
    }
  };

  const openRegisterPage = () => {
    if (playCyberSound) playCyberSound('click');
    setDeptError('');
    setDeptSuccess('');
    setNewDeptName('');
    setNewDeptCode('');
    setActiveRoute({ sub: 'departments', mode: 'register' });
  };

  const openDetailPage = (deptObj) => {
    if (playCyberSound) playCyberSound('click');
    setDeptError('');
    setDeptSuccess('');
    setActiveRoute({ sub: 'departments', mode: 'detail', id: deptObj.id, item: deptObj });
  };

  const matchesDept = (rawVal, deptObj) => {
    const target = normToken(rawVal);
    if (!target || !deptObj) return false;
    return target === normToken(deptObj.name) || (deptObj.code && target === normToken(deptObj.code));
  };

  const handleAddDepartment = async (e) => {
    if (e) e.preventDefault();
    setDeptError('');
    setDeptSuccess('');
    if (!newDeptName.trim()) {
      setDeptError('Department Name is required.');
      return;
    }

    const masterPass = await getMasterPassword(
      'Master Key Verification Required',
      `Enter Master Password to add department "${newDeptName.trim()}":`
    );
    if (!masterPass) {
      setDeptError('Action cancelled. Master key verification is required.');
      return;
    }

    setIsSavingDept(true);

    if (isDemoMode) {
      setTimeout(() => {
        const name = newDeptName.trim();
        if (departments.map(d => d.toLowerCase()).includes(name.toLowerCase())) {
          setDeptError(`Department "${name}" already exists.`);
          setIsSavingDept(false);
          return;
        }
        setNewDeptName('');
        setNewDeptCode('');
        setDeptSuccess(`Department "${name}" added successfully.`);
        setIsSavingDept(false);
        if (playCyberSound) playCyberSound('success');
        if (fetchDepartments) fetchDepartments(token);
      }, 300);
      return;
    }

    try {
      const apiBaseUrl = getApiBaseUrl();
      const res = await fetch(`${apiBaseUrl}/departments/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Master-Password': masterPass
        },
        body: JSON.stringify({ name: newDeptName.trim(), code: newDeptCode.trim() })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to add department.');
      }
      if (playCyberSound) playCyberSound('success');
      setDeptSuccess(`Department "${data.name}" added successfully.`);
      setNewDeptName('');
      setNewDeptCode('');
      if (fetchDepartments) await fetchDepartments(token);
    } catch (err) {
      if (playCyberSound) playCyberSound('error');
      setDeptError(err.message || 'Failed to add department.');
    } finally {
      setIsSavingDept(false);
    }
  };

  const handleDeleteDepartment = async (dept, targetBranch = null) => {
    if (playCyberSound) playCyberSound('click');
    setDeptError('');
    setDeptSuccess('');
    const masterPass = await getMasterPassword(
      'Master Key Verification Required',
      `Enter Master Password to delete department "${dept.name}":`
    );
    if (!masterPass) return;

    setIsDeletingDept(true);

    if (isDemoMode) {
      if (playCyberSound) playCyberSound('success');
      if (fetchDepartments) await fetchDepartments(token);
      setIsDeletingDept(false);
      closeSubView();
      return;
    }

    try {
      const apiBaseUrl = getApiBaseUrl();
      let query = '';
      if (targetBranch === '__unassigned__') {
        query = '?force=true';
      } else if (targetBranch) {
        query = `?reassign_to=${encodeURIComponent(targetBranch)}`;
      }
      const res = await fetch(`${apiBaseUrl}/departments/${dept.id}${query}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-Master-Password': masterPass
        }
      });
      if (res.ok) {
        if (playCyberSound) playCyberSound('success');
        setReassignTarget('');
        if (fetchDepartments) await fetchDepartments(token);
        closeSubView();
      } else {
        const errData = await res.json().catch(() => ({}));
        setDeptError(errData.detail || 'Failed to delete department.');
      }
    } catch {
      setDeptError('Connection failed while deleting department.');
    } finally {
      setIsDeletingDept(false);
    }
  };

  const query = search.trim().toLowerCase();
  const visibleDepts = departmentsList.filter(d =>
    String(d.name || '').toLowerCase().includes(query) ||
    String(d.code || '').toLowerCase().includes(query)
  );

  /* ===== DEDICATED REGISTER DEPARTMENT PAGE ===== */
  let registerViewContent = null;
  if (activeRoute?.mode === 'register') {
    registerViewContent = (
      <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
          {deptError && (
            <div className="feedback-banner is-error">
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{deptError}</span>
            </div>
          )}
          {deptSuccess && (
            <div className="feedback-banner is-success">
              <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{deptSuccess}</span>
            </div>
          )}

          <form onSubmit={handleAddDepartment} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="golden-os-form-section">
              <div className="golden-os-form-section-title">Department Details</div>
              <div className="golden-os-fields-2">
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Department Name *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Computer Science & Engineering"
                    value={newDeptName}
                    onChange={e => setNewDeptName(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Department Code (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. CSE"
                    value={newDeptCode}
                    onChange={e => setNewDeptCode(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="golden-os-action-row">
              <button
                type="button"
                onClick={closeSubView}
                className="golden-os-feedback-filter-btn"
                style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingDept}
                className="golden-os-primary-action"
                style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.86rem', fontWeight: 700, justifyContent: 'center' }}
              >
                <span>{isSavingDept ? 'Saving...' : 'Save Department'}</span>
              </button>
            </div>
          </form>
      </div>
    );
  }

  /* ===== DEDICATED DEPARTMENT DETAIL PAGE ===== */
  const isExplicitDeptDetail = activeRoute?.mode === 'detail';
  const selectedDeptForDetail = isExplicitDeptDetail
    ? (departmentsList.find(d => String(d.id) === String(activeRoute.id)) || activeRoute.item)
    : (isDesktopSplit && !registerViewContent && visibleDepts.length > 0 ? visibleDepts[0] : null);

  let detailViewContent = null;
  if (isExplicitDeptDetail || selectedDeptForDetail) {
    const selectedDept = selectedDeptForDetail;

    if (!selectedDept) {
      detailViewContent = (
        <div className="golden-os-window golden-os-page-bottom-safe" style={{ padding: '24px', textAlign: 'center', color: '#6b5b3e' }}>
          Department record not found.
        </div>
      );
    } else {

    const branchStudents = students.filter(s => matchesDept(s.dep, selectedDept));
    const branchSubjects = subjects.filter(sub => matchesDept(sub.department, selectedDept));

    detailViewContent = (
      <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
          <div className="golden-os-inset-card" style={{ padding: '16px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              <div className="golden-os-avatar" style={{ width: '46px', height: '46px', fontFamily: 'monospace' }}>
                {getBranchBadge(selectedDept.name, selectedDept.code)}
              </div>
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#2b2112', overflowWrap: 'anywhere' }}>
                  {selectedDept.name}
                </h3>
                <div style={{ fontSize: '0.78rem', color: '#6b5b3e', fontWeight: 600, marginTop: '2px' }}>
                  {selectedDept.code ? `Code ${selectedDept.code}` : 'No code'} · ID #{selectedDept.id}
                </div>
              </div>
            </div>
          </div>

          {deptError && (
            <div className="feedback-banner is-error">
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{deptError}</span>
            </div>
          )}

          <div className="golden-os-form-section">
            <div className="golden-os-form-section-title">Branch Summary</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f2ead9', fontSize: '0.86rem' }}>
              <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Department Name</span>
              <span style={{ color: '#25231f', fontWeight: 700 }}>{selectedDept.name}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f2ead9', fontSize: '0.86rem' }}>
              <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Department Code</span>
              <span style={{ color: '#6e4e1c', fontWeight: 700, fontFamily: 'monospace' }}>{selectedDept.code || '—'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f2ead9', fontSize: '0.86rem' }}>
              <span style={{ color: '#6b5b3e', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Users size={14} /> Enrolled Students
              </span>
              <span style={{ color: '#25231f', fontWeight: 700 }}>{branchStudents.length}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: '0.86rem' }}>
              <span style={{ color: '#6b5b3e', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <BookOpen size={14} /> Mapped Subjects
              </span>
              <span style={{ color: '#25231f', fontWeight: 700 }}>{branchSubjects.length}</span>
            </div>
          </div>

          {branchSubjects.length > 0 && (
            <div className="golden-os-form-section">
              <div className="golden-os-form-section-title">Branch Subjects ({branchSubjects.length})</div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {branchSubjects.map(sub => (
                  <span key={sub.id} className="golden-os-badge-muted">
                    {sub.code} · {sub.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(branchStudents.length > 0 || branchSubjects.length > 0) && (() => {
            const otherBranches = departmentsList.filter(d => String(d.id) !== String(selectedDept.id));
            const effectiveTarget = reassignTarget || otherBranches[0]?.name || '__unassigned__';
            return (
              <div className="golden-os-form-section" style={{ gap: '8px' }}>
                <div className="golden-os-form-section-title">
                  Reassign Linked Students &amp; Subjects Before Delete
                </div>
                <select
                  className="form-input"
                  aria-label="Reassign students and subjects target branch"
                  value={effectiveTarget}
                  onChange={e => setReassignTarget(e.target.value)}
                  style={{ background: '#ffffff' }}
                >
                  {otherBranches.map(b => (
                    <option key={b.id} value={b.name}>
                      Move to {b.name}{b.code ? ` (${b.code})` : ''}
                    </option>
                  ))}
                  <option value="__unassigned__">Unassign branch (remove without moving)</option>
                </select>
              </div>
            );
          })()}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', paddingTop: '4px' }}>
            <button
              type="button"
              onClick={() => {
                const otherBranches = departmentsList.filter(d => String(d.id) !== String(selectedDept.id));
                const hasLinked = branchStudents.length > 0 || branchSubjects.length > 0;
                const target = hasLinked ? (reassignTarget || otherBranches[0]?.name || '__unassigned__') : null;
                handleDeleteDepartment(selectedDept, target);
              }}
              disabled={isDeletingDept}
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#dc2626',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: isDeletingDept ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Trash2 size={15} />
              <span>{isDeletingDept ? 'Deleting...' : 'Delete Department'}</span>
            </button>

            <button
              type="button"
              onClick={closeSubView}
              className="golden-os-feedback-filter-btn"
              style={{ padding: '10px 18px', borderRadius: '10px', fontSize: '0.85rem' }}
            >
              Done
            </button>
          </div>
      </div>
    );
    }
  }

  if (!isDesktopSplit && registerViewContent) {
    return registerViewContent;
  }
  if (!isDesktopSplit && detailViewContent) {
    return detailViewContent;
  }

  /* ===== MAIN GOLDEN GATE DEPARTMENTS DIRECTORY ===== */
  const listViewContent = (
    <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', boxSizing: 'border-box' }}>
      <div className="students-half-row">
        <div style={{ position: 'relative', minWidth: 0, width: '100%' }}>
          <input
            type="search"
            className="form-input"
            aria-label="Search departments"
            placeholder="Search branch..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ paddingLeft: '32px', background: '#ffffff', width: '100%', minWidth: 0, boxSizing: 'border-box', height: '38px', fontSize: '0.78rem' }}
          />
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#8c7a5b', pointerEvents: 'none' }} />
        </div>

        <button
          type="button"
          onClick={openRegisterPage}
          className="golden-os-primary-action"
          style={{ width: '100%', minWidth: 0, padding: '9px 8px', borderRadius: '11px', fontSize: '0.78rem', gap: '4px', justifyContent: 'center', whiteSpace: 'nowrap' }}
        >
          <Plus size={14} style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Register Department</span>
        </button>
      </div>

      {visibleDepts.length === 0 ? (
        departmentsList.length === 0 && departments.length > 0 && !query ? (
          <div className="golden-os-inset-card" style={{ padding: '20px 16px', alignItems: 'center', textAlign: 'center', gap: '10px' }}>
            <BookOpen size={26} style={{ color: '#9c8b6e' }} />
            <span style={{ fontWeight: 700, color: '#2b2112', fontSize: '0.9rem' }}>Using system fallback branches</span>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
              {departments.map(d => (
                <span key={d} className="golden-os-badge-muted">{d}</span>
              ))}
            </div>
          </div>
        ) : (
          <div className="golden-os-inset-card" style={{ padding: '32px 16px', alignItems: 'center', textAlign: 'center', gap: '8px' }}>
            <BookOpen size={28} style={{ color: '#9c8b6e' }} />
            <span style={{ fontWeight: 700, color: '#2b2112', fontSize: '0.92rem' }}>
              {query ? 'No matching departments' : 'No departments configured yet'}
            </span>
          </div>
        )
      ) : (
        <div className="monthly-register-card">
          <div className="monthly-register-table-wrap" data-no-swipe="true">
            <table className="monthly-register-table student-master-register-table">
              <thead>
                <tr>
                  <th className="monthly-register-sticky col-roll">Code</th>
                  <th className="monthly-register-sticky col-name">Branch Name</th>
                  <th>ID</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleDepts.map(dept => {
                  const isSelected = isDesktopSplit && !registerViewContent && selectedDeptForDetail && String(selectedDeptForDetail.id) === String(dept.id);
                  return (
                    <tr
                      key={dept.id}
                      className={`student-reg-row ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => openDetailPage(dept)}
                    >
                      <td className="monthly-register-sticky col-roll" style={{ fontFamily: 'monospace' }}>
                        {dept.code || `#${dept.id}`}
                      </td>
                      <td className="monthly-register-sticky col-name">
                        <button
                          type="button"
                          className="monthly-register-name-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetailPage(dept);
                          }}
                          title={dept.name}
                        >
                          {dept.name}
                        </button>
                      </td>
                      <td className="student-reg-cell-muted">#{dept.id}</td>
                      <td>
                        <button
                          type="button"
                          className="student-reg-edit-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetailPage(dept);
                          }}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  if (isDesktopSplit) {
    return (
      <div className="desktop-split-view">
        <div className="desktop-split-left">{listViewContent}</div>
        <div className="desktop-split-right">
          {registerViewContent || detailViewContent || (
            <div className="golden-os-window" style={{ padding: '36px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <BookOpen size={30} style={{ color: '#9c8b6e' }} />
              <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#2b2112' }}>Select a department</div>
              <div style={{ fontSize: '0.82rem', color: '#6b5b3e', maxWidth: '300px' }}>
                Click any branch on the left to view enrolled students, linked subjects, or add a new department.
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return listViewContent;
}
