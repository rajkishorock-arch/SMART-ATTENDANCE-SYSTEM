import { useState } from 'react';
import { Trash2, Plus, Search, ChevronRight, AlertCircle, CheckCircle2, BookOpen, Calendar, UserPlus } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import useUI from '../../hooks/useUI';
import { useDesktopSplit } from '../../hooks/useDesktopSplit';
import { WEEKDAYS_7 } from '../../utils/scheduleUtils';
import WeeklyTimetableGrid from '../WeeklyTimetableGrid';
import UserAvatar from '../common/UserAvatar';

const getInitials = (name, fallback = 'TR') => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export default function TeachersDirectoryView({
  editingTeacher,
  setEditingTeacher,
  teacherError,
  setTeacherError,
  teacherSuccess,
  setTeacherSuccess,
  newTeacher,
  setNewTeacher,
  handleUpdateTeacher,
  handleAddTeacher,
  handleApproveTeacher,
  handleAssignTeacherSubject,
  handleUnassignTeacherSubject,
  departments,
  teachers,
  subjects,
  schedules,
  handleCellClick,
  subjectError,
  subjectSuccess,
  handleAddSubject,
  handleDeleteSubject,
  newSubject,
  setNewSubject,
  scheduleError,
  setScheduleError,
  scheduleSuccess,
  setScheduleSuccess,
  handleAddSchedule,
  handleDeleteSchedule,
  newSchedule,
  setNewSchedule,
  handleDeleteTeacher,
  timetableSubTab: controlledSubTab,
  setTimetableSubTab: setControlledSubTab,
  teacherView: controlledTeacherView,
  setTeacherView: setControlledTeacherView,
  subjectView: controlledSubjectView,
  setSubjectView: setControlledSubjectView,
  selectedSubjectDetail: controlledSelectedSubject,
  setSelectedSubjectDetail: setControlledSelectedSubject,
  showScheduleForm: controlledShowScheduleForm,
  setShowScheduleForm: setControlledShowScheduleForm,
  onOpenScheduleFromSubject,
  onCloseSubView,
}) {
  const { userRole } = useAuth();
  const { playCyberSound } = useUI();

  const [localSubTab, setLocalSubTab] = useState('directory');
  const [search, setSearch] = useState('');
  const [deletingScheduleId, setDeletingScheduleId] = useState(null);

  // Sub-views stay strictly collapsed until user taps "+ Register ..." or opens a specific row
  const [localTeacherView, setLocalTeacherView] = useState('list'); // 'list' | 'register' | 'detail'
  const [localSubjectView, setLocalSubjectView] = useState('list'); // 'list' | 'register' | 'detail'
  const [localSelectedSubject, setLocalSelectedSubject] = useState(null);
  const [localShowScheduleForm, setLocalShowScheduleForm] = useState(false);

  const timetableSubTab = controlledSubTab !== undefined ? controlledSubTab : localSubTab;
  const setTimetableSubTab = setControlledSubTab || setLocalSubTab;
  const teacherView = controlledTeacherView !== undefined ? controlledTeacherView : localTeacherView;
  const setTeacherView = setControlledTeacherView || setLocalTeacherView;
  const subjectView = controlledSubjectView !== undefined ? controlledSubjectView : localSubjectView;
  const setSubjectView = setControlledSubjectView || setLocalSubjectView;
  const selectedSubjectDetail = controlledSelectedSubject !== undefined ? controlledSelectedSubject : localSelectedSubject;
  const setSelectedSubjectDetail = setControlledSelectedSubject || setLocalSelectedSubject;
  const showScheduleForm = controlledShowScheduleForm !== undefined ? controlledShowScheduleForm : localShowScheduleForm;
  const setShowScheduleForm = setControlledShowScheduleForm || setLocalShowScheduleForm;

  const [deletingTeacherId, setDeletingTeacherId] = useState(null);
  const [isSubmittingTeacher, setIsSubmittingTeacher] = useState(false);
  const [isSubmittingSubject, setIsSubmittingSubject] = useState(false);
  const [assignBranch, setAssignBranch] = useState('');
  const [assignSemester, setAssignSemester] = useState('');
  const [assignSubjectId, setAssignSubjectId] = useState('');
  const [subjectBranchFilter, setSubjectBranchFilter] = useState('');
  const [subjectSemesterFilter, setSubjectSemesterFilter] = useState('');
  const [ttBranchFilter, setTtBranchFilter] = useState('');
  const [ttSemesterFilter, setTtSemesterFilter] = useState('');
  const [teacherFormSemesterFilter, setTeacherFormSemesterFilter] = useState('');
  const [isSubmittingSchedule, setIsSubmittingSchedule] = useState(false);

  const query = search.trim().toLowerCase();
  const matches = (...fields) => fields.some(field => String(field ?? '').toLowerCase().includes(query));
  const visibleTeachers = teachers
    .filter(t => t.role === 'teacher' && matches(t.name, t.email))
    .sort((a, b) => Number(Boolean(a.is_active)) - Number(Boolean(b.is_active)));
  const normSemTok = (val) => {
    const m = String(val || '').match(/(\d+)/);
    return m ? m[1] : String(val || '').trim().toLowerCase();
  };
  const visibleSubjects = subjects.filter(s => {
    if (!matches(s.name, s.code, s.department, s.semester, s.teacher_name)) return false;
    if (subjectBranchFilter && String(s.department || '').trim().toLowerCase() !== subjectBranchFilter.trim().toLowerCase()) return false;
    if (subjectSemesterFilter && s.semester && normSemTok(s.semester) !== normSemTok(subjectSemesterFilter)) return false;
    if (subjectSemesterFilter && !s.semester) return false;
    return true;
  });

  const openTeacherRegister = () => {
    if (playCyberSound) playCyberSound('click');
    setEditingTeacher(null);
    setTeacherError('');
    setTeacherSuccess('');
    setTeacherView('register');
  };

  const openTeacherDetail = (teacherObj) => {
    if (playCyberSound) playCyberSound('click');
    setEditingTeacher({ ...teacherObj, password: '' });
    setTeacherError('');
    setTeacherSuccess('');
    setTeacherView('detail');
  };

  const backToTeacherDirectory = () => {
    if (onCloseSubView) {
      onCloseSubView();
      return;
    }
    if (playCyberSound) playCyberSound('click');
    setTeacherView('list');
    setEditingTeacher(null);
    setTeacherError('');
  };

  const openSubjectRegister = () => {
    if (playCyberSound) playCyberSound('click');
    setSelectedSubjectDetail(null);
    setSubjectView('register');
  };

  const openSubjectDetail = (subjectObj) => {
    if (playCyberSound) playCyberSound('click');
    setSelectedSubjectDetail(subjectObj);
    setSubjectView('detail');
    if (setTimetableSubTab) setTimetableSubTab('subjects');
  };

  const backToSubjectDirectory = () => {
    if (onCloseSubView) {
      onCloseSubView();
      return;
    }
    if (playCyberSound) playCyberSound('click');
    setSubjectView('list');
    setSelectedSubjectDetail(null);
  };

  const backToTimetable = () => {
    if (onCloseSubView) {
      onCloseSubView();
      return;
    }
    if (playCyberSound) playCyberSound('click');
    setShowScheduleForm(false);
  };

  const handleDeleteTeacherClick = async (id) => {
    try {
      setDeletingTeacherId(id);
      await handleDeleteTeacher(id);
      setTeacherView('list');
      setEditingTeacher(null);
    } finally {
      setDeletingTeacherId(null);
    }
  };

  const onSubmitTeacher = async (e) => {
    e.preventDefault();
    try {
      setIsSubmittingTeacher(true);
      if (teacherView === 'detail' && editingTeacher) {
        await handleUpdateTeacher(e);
      } else {
        await handleAddTeacher(e);
      }
    } finally {
      setIsSubmittingTeacher(false);
    }
  };

  const onSubmitSubject = async (e) => {
    e.preventDefault();
    try {
      setIsSubmittingSubject(true);
      await handleAddSubject(e);
    } finally {
      setIsSubmittingSubject(false);
    }
  };

  const onSubmitSchedule = async (e) => {
    e.preventDefault();
    try {
      setIsSubmittingSchedule(true);
      await handleAddSchedule(e);
    } finally {
      setIsSubmittingSchedule(false);
    }
  };

  const isDesktopSplit = useDesktopSplit();
  if (userRole !== 'admin') {
    return null;
  }

  const isDetailMode = teacherView === 'detail' && Boolean(editingTeacher);
  const showTeacherFormPage = teacherView === 'register' || isDetailMode;
  const isInDedicatedSubPage =
    !isDesktopSplit && (
      (timetableSubTab === 'directory' && showTeacherFormPage) ||
      (timetableSubTab === 'subjects' && subjectView !== 'list') ||
      (timetableSubTab === 'planner' && showScheduleForm)
    );

  return (
    <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
      {/* Clean Golden Gate Tab Switcher (hidden inside dedicated detail/register sub-pages) */}
      {!isInDedicatedSubPage && (
        <nav aria-label="Teacher and subject management" className="golden-os-segmented">
          {[
            ['directory', `Teachers (${visibleTeachers.length})`],
            ['subjects', `Subjects (${visibleSubjects.length})`],
            ['planner', 'Timetable'],
          ].map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={timetableSubTab === id}
              className={`golden-os-segmented-btn ${timetableSubTab === id ? 'active' : ''}`}
              onClick={() => {
                if (playCyberSound) playCyberSound('click');
                setTimetableSubTab(id);
                setSearch('');
                setTeacherView('list');
                setSubjectView('list');
                setShowScheduleForm(false);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      )}

      {/* ==================== 1. TEACHERS DIRECTORY / REGISTER / DETAIL ==================== */}
      {timetableSubTab === 'directory' && (() => {
        const teacherListPanel = (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', boxSizing: 'border-box' }}>
            <div className="students-half-row">
              <div style={{ position: 'relative', minWidth: 0, width: '100%' }}>
                <input
                  className="form-input"
                  type="search"
                  aria-label="Search teachers"
                  placeholder="Search teacher..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{ paddingLeft: '32px', background: '#ffffff', width: '100%', minWidth: 0, boxSizing: 'border-box', height: '38px', fontSize: '0.78rem' }}
                />
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#8c7a5b', pointerEvents: 'none' }} />
              </div>

              <button
                type="button"
                onClick={openTeacherRegister}
                className="golden-os-primary-action"
                style={{ width: '100%', minWidth: 0, padding: '9px 8px', borderRadius: '11px', fontSize: '0.78rem', gap: '4px', justifyContent: 'center', whiteSpace: 'nowrap' }}
              >
                <Plus size={14} style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Register Teacher</span>
              </button>
            </div>

            {teacherError && (
              <div className="feedback-banner is-error">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{teacherError}</span>
              </div>
            )}

            {teacherSuccess && (
              <div className="feedback-banner is-success">
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{teacherSuccess}</span>
              </div>
            )}

            {visibleTeachers.length === 0 ? (
              <div className="golden-os-inset-card" style={{ padding: '32px 16px', alignItems: 'center', textAlign: 'center', gap: '8px' }}>
                <UserPlus size={28} style={{ color: '#9c8b6e' }} />
                <span style={{ fontWeight: 700, color: '#2b2112', fontSize: '0.92rem' }}>
                  {query ? 'No matching teachers found' : 'No teachers registered yet'}
                </span>
                <span style={{ fontSize: '0.78rem', color: '#6b5b3e' }}>
                  Tap Register Teacher above to add faculty members.
                </span>
              </div>
            ) : (
              <div className="monthly-register-card">
                <div className="monthly-register-table-wrap" data-no-swipe="true">
                  <table className="monthly-register-table student-master-register-table">
                    <thead>
                      <tr>
                        <th className="monthly-register-sticky col-roll">No.</th>
                        <th className="monthly-register-sticky col-name">Teacher Name</th>
                        <th>Subjects</th>
                        <th>Email</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleTeachers.map((t, idx) => {
                        const tSubjects = subjects.filter(sub => sub.teacher_id === t.id);
                        const subjectSummary = tSubjects.length > 0
                          ? tSubjects.map(sub => `${sub.code}`).join(', ')
                          : (t.subject_code ? `${t.subject_code}` : '—');
                        const isSelected = isDesktopSplit && isDetailMode && String(editingTeacher?.id) === String(t.id);

                        return (
                          <tr
                            key={t.id}
                            className={`student-reg-row ${isSelected ? 'is-selected' : ''}`}
                            onClick={() => openTeacherDetail(t)}
                          >
                            <td className="monthly-register-sticky col-roll">{idx + 1}</td>
                            <td className="monthly-register-sticky col-name">
                              <button
                                type="button"
                                className="monthly-register-name-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openTeacherDetail(t);
                                }}
                                title={t.name}
                              >
                                {t.name}
                              </button>
                            </td>
                            <td className="student-reg-cell-muted">{subjectSummary}</td>
                            <td className="student-reg-cell-muted" style={{ maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {t.email || '—'}
                            </td>
                            <td>
                              <span className={`student-reg-face-pill ${t.is_active === false ? 'is-pending' : 'is-enrolled'}`} style={{ cursor: 'default' }}>
                                {t.is_active === false ? 'Pending' : 'Active'}
                              </span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="student-reg-edit-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openTeacherDetail(t);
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

        const teacherRightPanel = showTeacherFormPage ? (
          /* Dedicated Register or Edit Teacher Page */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', borderBottom: '1px solid #e7dac0', paddingBottom: '14px' }}>
                {teacherView === 'detail' && editingTeacher ? (
                  <UserAvatar user={editingTeacher} name={editingTeacher.name} fallback="TR" size={44} />
                ) : (
                  <div className="golden-os-avatar" style={{ width: '44px', height: '44px' }}>
                    <UserPlus size={18} />
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#2b2112', overflowWrap: 'anywhere' }}>
                    {teacherView === 'detail' && editingTeacher ? editingTeacher.name : 'Register New Teacher'}
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: '#6b5b3e' }}>
                    {teacherView === 'detail' && editingTeacher
                      ? `${editingTeacher.email} · ID #${editingTeacher.id}`
                      : 'Create a faculty account with assigned subject and branch'}
                  </span>
                </div>
              </div>

              {teacherView === 'detail' && editingTeacher && (() => {
                const mappedSubs = subjects.filter(s =>
                  s.teacher_id === editingTeacher.id ||
                  (Array.isArray(s.assigned_teachers) && s.assigned_teachers.some(a => a.teacher_id === editingTeacher.id))
                );
                const activeBranch = assignBranch || editingTeacher.department || departments[0] || '';
                const normSem = (val) => {
                  const m = String(val || '').match(/(\d+)/);
                  return m ? m[1] : String(val || '').trim().toLowerCase();
                };
                const filteredAssignSubjects = subjects.filter(s => {
                  const depMatch = !activeBranch || String(s.department || '').trim().toLowerCase() === String(activeBranch).trim().toLowerCase();
                  const semMatch = !assignSemester || !s.semester || normSem(s.semester) === normSem(assignSemester);
                  return depMatch && semMatch;
                });
                return (
                  <div className="golden-os-form-section" style={{ gap: '10px' }}>
                    <div className="golden-os-form-section-title">Assigned Subjects ({mappedSubs.length})</div>
                    {mappedSubs.length > 0 ? (
                      <div className="golden-os-list-shell">
                        {mappedSubs.map(sub => (
                          <div
                            key={sub.id}
                            className="golden-os-list-row"
                            role="button"
                            tabIndex={0}
                            onClick={() => openSubjectDetail(sub)}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') openSubjectDetail(sub); }}
                            style={{ cursor: 'pointer' }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                              <div className="golden-os-avatar" style={{ fontSize: '0.72rem', fontFamily: 'monospace' }}>
                                {String(sub.code || 'SUB').slice(0, 4).toUpperCase()}
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#25231f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {sub.name}
                                </div>
                                <div style={{ fontSize: '0.74rem', color: '#6b5b3e', fontWeight: 600, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {sub.code} · {sub.department}{sub.semester ? ` · Sem ${sub.semester}` : ''}
                                </div>
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                              <ChevronRight size={16} color="#8c734b" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.78rem', color: '#8c7a5b' }}>No subjects assigned yet. Use the cascading selector below to assign.</div>
                    )}
                    {handleAssignTeacherSubject && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px', alignItems: 'end', marginTop: '4px' }}>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" style={{ fontSize: '0.72rem' }}>1. Branch</label>
                          <select
                            className="form-input"
                            value={activeBranch}
                            onChange={e => { setAssignBranch(e.target.value); setAssignSubjectId(''); }}
                          >
                            {departments.map(d => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" style={{ fontSize: '0.72rem' }}>2. Semester</label>
                          <select
                            className="form-input"
                            value={assignSemester}
                            onChange={e => { setAssignSemester(e.target.value); setAssignSubjectId(''); }}
                          >
                            <option value="">All Semesters</option>
                            {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map(sem => (
                              <option key={sem} value={sem}>{sem}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" style={{ fontSize: '0.72rem' }}>3. Subject</label>
                          <select
                            className="form-input"
                            value={assignSubjectId}
                            onChange={e => setAssignSubjectId(e.target.value)}
                          >
                            <option value="">-- Select Subject ({filteredAssignSubjects.length}) --</option>
                            {filteredAssignSubjects.map(s => {
                              const assignedToOther =
                                (s.teacher_id && s.teacher_id !== editingTeacher.id) ||
                                (Array.isArray(s.assigned_teachers) && s.assigned_teachers.some(a => a.teacher_id !== editingTeacher.id));
                              const alreadyMine = mappedSubs.some(m => m.id === s.id);
                              const ownerLabel = s.teacher_name && s.teacher_name !== 'Not Assigned' ? ` (Assigned: ${s.teacher_name})` : '';
                              return (
                                <option key={s.id} value={String(s.id)} disabled={assignedToOther || alreadyMine}>
                                  {s.name} ({s.code}){s.semester ? ` · Sem ${s.semester}` : ''}{alreadyMine ? ' ✓' : assignedToOther ? ownerLabel : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={!assignSubjectId}
                          onClick={() => {
                            handleAssignTeacherSubject(editingTeacher.id, assignSubjectId);
                            setAssignSubjectId('');
                          }}
                          className="golden-os-primary-action"
                          style={{ width: 'auto', padding: '9px 14px', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 700, opacity: assignSubjectId ? 1 : 0.55 }}
                        >
                          <span>+ Assign</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {teacherView === 'detail' && editingTeacher && editingTeacher.is_active === false && (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}>
                  <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#92400e' }}>
                      Pending Admin Approval
                    </div>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#b45309', marginTop: '2px' }}>
                      This teacher signed up publicly and cannot log in until approved.
                    </div>
                  </div>
                  {handleApproveTeacher && (
                    <button
                      type="button"
                      onClick={() => handleApproveTeacher(editingTeacher.id)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '9px',
                        border: 'none',
                        background: '#059669',
                        color: '#ffffff',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <CheckCircle2 size={15} />
                      <span>Approve Teacher</span>
                    </button>
                  )}
                </div>
              )}

              {teacherError && (
                <div className="feedback-banner is-error">
                  <AlertCircle size={16} style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{teacherError}</span>
                </div>
              )}

              {teacherSuccess && (
                <div className="feedback-banner is-success">
                  <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{teacherSuccess}</span>
                </div>
              )}

              <form onSubmit={onSubmitTeacher} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="golden-os-form-section">
                  <div className="golden-os-form-section-title">Faculty Credentials</div>
                  <div className="golden-os-fields-2">
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Full Name *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Dr. John Doe"
                        value={teacherView === 'detail' && editingTeacher ? editingTeacher.name : newTeacher.name}
                        onChange={e => {
                          if (teacherView === 'detail' && editingTeacher) {
                            setEditingTeacher({ ...editingTeacher, name: e.target.value });
                          } else {
                            setNewTeacher({ ...newTeacher, name: e.target.value });
                          }
                        }}
                        required
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Email Address *</label>
                      <input
                        type="email"
                        className="form-input"
                        placeholder="e.g. teacher@university.com"
                        value={teacherView === 'detail' && editingTeacher ? editingTeacher.email : newTeacher.email}
                        onChange={e => {
                          if (teacherView === 'detail' && editingTeacher) {
                            setEditingTeacher({ ...editingTeacher, email: e.target.value });
                          } else {
                            setNewTeacher({ ...newTeacher, email: e.target.value });
                          }
                        }}
                        required
                      />
                    </div>
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">
                      {teacherView === 'detail' ? 'Update Password (Leave blank to keep same)' : 'Password *'}
                    </label>
                    <input
                      type="password"
                      className="form-input"
                      placeholder="••••••••"
                      autoComplete="new-password"
                      value={teacherView === 'detail' && editingTeacher ? (editingTeacher.password || '') : newTeacher.password}
                      onChange={e => {
                        if (teacherView === 'detail' && editingTeacher) {
                          setEditingTeacher({ ...editingTeacher, password: e.target.value });
                        } else {
                          setNewTeacher({ ...newTeacher, password: e.target.value });
                        }
                      }}
                      required={teacherView !== 'detail'}
                    />
                  </div>
                </div>

                <div className="golden-os-form-section">
                  <div className="golden-os-form-section-title">Primary Subject &amp; Branch Mapping</div>
                  {(() => {
                    const isDetail = teacherView === 'detail' && editingTeacher;
                    const activeDeptVal = isDetail
                      ? (editingTeacher.subject_department || (departments[0] || 'Computer Science'))
                      : (newTeacher.subject_department || (departments[0] || 'Computer Science'));
                    const activeSubName = isDetail ? (editingTeacher.subject_name || '') : (newTeacher.subject_name || '');
                    const activeSubCode = isDetail ? (editingTeacher.subject_code || '') : (newTeacher.subject_code || '');

                    const branchSubjects = subjects.filter(s => {
                      const depMatch = !activeDeptVal || String(s.department || '').trim().toLowerCase() === String(activeDeptVal).trim().toLowerCase();
                      const semMatch = !teacherFormSemesterFilter || !s.semester || normSemTok(s.semester) === normSemTok(teacherFormSemesterFilter);
                      return depMatch && semMatch;
                    });
                    const matchedCatalogSub = branchSubjects.find(
                      s => String(s.code || '').trim().toLowerCase() === String(activeSubCode || '').trim().toLowerCase()
                    );

                    const updateFields = (patch) => {
                      if (isDetail) {
                        setEditingTeacher({ ...editingTeacher, ...patch });
                      } else {
                        setNewTeacher({ ...newTeacher, ...patch });
                      }
                    };

                    return (
                      <>
                        <div style={{ display: 'flex', flexDirection: 'row', gap: '8px', width: '100%' }}>
                          <div className="form-group" style={{ margin: 0, flex: 1, minWidth: 0 }}>
                            <label className="form-label">1. Department / Branch</label>
                            <select
                              className="form-input"
                              value={activeDeptVal}
                              onChange={e => updateFields({ subject_department: e.target.value, subject_name: '', subject_code: '' })}
                            >
                              {activeDeptVal && !departments.includes(activeDeptVal) && (
                                <option value={activeDeptVal}>{activeDeptVal}</option>
                              )}
                              {departments.map(dept => (
                                <option key={dept} value={dept}>{dept}</option>
                              ))}
                            </select>
                          </div>
                          <div className="form-group" style={{ margin: 0, flex: 1, minWidth: 0 }}>
                            <label className="form-label">2. Semester Filter</label>
                            <select
                              className="form-input"
                              value={teacherFormSemesterFilter}
                              onChange={e => setTeacherFormSemesterFilter(e.target.value)}
                            >
                              <option value="">All Semesters</option>
                              {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map(sem => (
                                <option key={sem} value={sem}>Sem {sem}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">3. Select Subject ({branchSubjects.length} in {activeDeptVal})</label>
                          <select
                            className="form-input"
                            value={matchedCatalogSub ? String(matchedCatalogSub.id) : ''}
                            onChange={e => {
                              const picked = branchSubjects.find(s => String(s.id) === e.target.value);
                              if (picked) {
                                updateFields({
                                  subject_name: picked.name,
                                  subject_code: picked.code,
                                  subject_department: picked.department || activeDeptVal,
                                });
                              } else {
                                updateFields({ subject_name: '', subject_code: '' });
                              }
                            }}
                          >
                            <option value="">
                              {branchSubjects.length > 0
                                ? `-- Choose Subject (${branchSubjects.length} available) --`
                                : '-- No subjects in this branch (enter below) --'}
                            </option>
                            {branchSubjects.map(s => (
                              <option key={s.id} value={String(s.id)}>
                                {s.name} ({s.code}){s.semester ? ` · Sem ${s.semester}` : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="golden-os-fields-2">
                          <div className="form-group" style={{ margin: 0 }}>
                            <label className="form-label">Assigned Subject Name *</label>
                            <input
                              type="text"
                              className="form-input"
                              placeholder="Auto-filled or custom..."
                              value={activeSubName}
                              onChange={e => updateFields({ subject_name: e.target.value })}
                              required
                            />
                          </div>
                          <div className="form-group" style={{ margin: 0 }}>
                            <label className="form-label">Subject Code *</label>
                            <input
                              type="text"
                              className="form-input"
                              placeholder="Auto-filled or custom..."
                              value={activeSubCode}
                              onChange={e => updateFields({ subject_code: e.target.value })}
                              required
                            />
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', paddingTop: '4px' }}>
                  {teacherView === 'detail' && editingTeacher ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteTeacherClick(editingTeacher.id)}
                      disabled={deletingTeacherId === editingTeacher.id}
                      style={{
                        padding: '10px 14px',
                        borderRadius: '10px',
                        background: '#fef2f2',
                        color: '#b91c1c',
                        border: '1px solid #fecaca',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        cursor: deletingTeacherId === editingTeacher.id ? 'not-allowed' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Trash2 size={14} />
                      <span>{deletingTeacherId === editingTeacher.id ? 'Deleting...' : 'Delete Teacher'}</span>
                    </button>
                  ) : <span />}

                  <div className="golden-os-action-row">
                    <button
                      type="button"
                      onClick={backToTeacherDirectory}
                      className="golden-os-feedback-filter-btn"
                      style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingTeacher}
                      className="golden-os-primary-action"
                      style={{
                        padding: '10px 14px',
                        borderRadius: '10px',
                        fontSize: '0.85rem',
                        fontWeight: 700,
                        justifyContent: 'center',
                        cursor: isSubmittingTeacher ? 'not-allowed' : 'pointer',
                        opacity: isSubmittingTeacher ? 0.75 : 1,
                      }}
                    >
                      <span>
                        {isSubmittingTeacher
                          ? (teacherView === 'detail' ? 'Saving...' : 'Registering...')
                          : (teacherView === 'detail' ? 'Save Changes' : 'Register Teacher')}
                      </span>
                    </button>
                  </div>
                </div>
              </form>
          </div>
        ) : null;

        if (isDesktopSplit) {
          return (
            <div className="desktop-split-view">
              <div className="desktop-split-left">{teacherListPanel}</div>
              <div className="desktop-split-right">
                {teacherRightPanel || (
                  <div className="golden-os-window" style={{ padding: '36px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                    <UserPlus size={30} style={{ color: '#9c8b6e' }} />
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#2b2112' }}>Select a teacher or register new faculty</div>
                    <div style={{ fontSize: '0.82rem', color: '#6b5b3e', maxWidth: '300px' }}>
                      Click any faculty member on the left to edit profile, map subjects, or review credentials.
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        }

        return showTeacherFormPage ? teacherRightPanel : teacherListPanel;
      })()}

      {/* ==================== 2. SUBJECTS DIRECTORY / REGISTER / DETAIL ==================== */}
      {timetableSubTab === 'subjects' && (() => {
        const activeSubjectForDetail = selectedSubjectDetail || (isDesktopSplit && subjectView !== 'register' && visibleSubjects.length > 0 ? visibleSubjects[0] : null);
        const subjectListPanel = (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', boxSizing: 'border-box' }}>
            <div className="students-half-row">
              <div style={{ position: 'relative', minWidth: 0, width: '100%' }}>
                <input
                  type="search"
                  className="form-input"
                  aria-label="Search subjects"
                  placeholder="Search subject..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{ paddingLeft: '32px', background: '#ffffff', width: '100%', minWidth: 0, boxSizing: 'border-box', height: '38px', fontSize: '0.78rem' }}
                />
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#8c7a5b', pointerEvents: 'none' }} />
              </div>

              <button
                type="button"
                onClick={openSubjectRegister}
                className="golden-os-primary-action"
                style={{ width: '100%', minWidth: 0, padding: '9px 8px', borderRadius: '11px', fontSize: '0.78rem', gap: '4px', justifyContent: 'center', whiteSpace: 'nowrap' }}
              >
                <Plus size={14} style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Register Subject</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '8px', width: '100%' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <select
                  className="form-input"
                  aria-label="Filter subjects by branch"
                  value={subjectBranchFilter}
                  onChange={e => setSubjectBranchFilter(e.target.value)}
                  style={{ width: '100%', fontSize: '0.78rem', padding: '7px 10px' }}
                >
                  <option value="">All Branches</option>
                  {departments.map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <select
                  className="form-input"
                  aria-label="Filter subjects by semester"
                  value={subjectSemesterFilter}
                  onChange={e => setSubjectSemesterFilter(e.target.value)}
                  style={{ width: '100%', fontSize: '0.78rem', padding: '7px 10px' }}
                >
                  <option value="">All Semesters</option>
                  {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map(sem => (
                    <option key={sem} value={sem}>Sem {sem}</option>
                  ))}
                </select>
              </div>
            </div>

            {subjectError && (
              <div className="feedback-banner is-error">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{subjectError}</span>
              </div>
            )}

            {subjectSuccess && (
              <div className="feedback-banner is-success">
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{subjectSuccess}</span>
              </div>
            )}

            {visibleSubjects.length === 0 ? (
              <div className="golden-os-inset-card" style={{ padding: '32px 16px', alignItems: 'center', textAlign: 'center', gap: '8px' }}>
                <BookOpen size={28} style={{ color: '#9c8b6e' }} />
                <span style={{ fontWeight: 700, color: '#2b2112', fontSize: '0.92rem' }}>
                  {query ? 'No matching subjects' : 'No registered subjects yet'}
                </span>
                <span style={{ fontSize: '0.78rem', color: '#6b5b3e' }}>
                  Tap Register Subject to create a course and assign a teacher.
                </span>
              </div>
            ) : (
              <div className="monthly-register-card">
                <div className="monthly-register-table-wrap" data-no-swipe="true">
                  <table className="monthly-register-table student-master-register-table">
                    <thead>
                      <tr>
                        <th className="monthly-register-sticky col-roll">Code</th>
                        <th className="monthly-register-sticky col-name">Subject</th>
                        <th>Branch</th>
                        <th>Sem</th>
                        <th>Teacher</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...visibleSubjects]
                        .sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), undefined, { numeric: true, sensitivity: 'base' }))
                        .map(subject => {
                          const teacherName = subject.teacher_name || teachers.find(t => t.id === subject.teacher_id)?.name || 'Unassigned';
                          const isSelected = isDesktopSplit && subjectView !== 'register' && activeSubjectForDetail && String(activeSubjectForDetail.id) === String(subject.id);
                          return (
                            <tr
                              key={subject.id}
                              className={`student-reg-row ${isSelected ? 'is-selected' : ''}`}
                              onClick={() => openSubjectDetail(subject)}
                            >
                              <td className="monthly-register-sticky col-roll" style={{ fontFamily: 'monospace' }}>
                                {subject.code || '—'}
                              </td>
                              <td className="monthly-register-sticky col-name">
                                <button
                                  type="button"
                                  className="monthly-register-name-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openSubjectDetail(subject);
                                  }}
                                  title={subject.name}
                                >
                                  {subject.name}
                                </button>
                              </td>
                              <td className="student-reg-cell-muted">{subject.department || '—'}</td>
                              <td className="student-reg-cell-muted">{subject.semester || '—'}</td>
                              <td className="student-reg-cell-muted">{teacherName}</td>
                              <td>
                                <button
                                  type="button"
                                  className="student-reg-edit-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openSubjectDetail(subject);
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

        const subjectRightPanel = subjectView === 'register' ? (
          /* Dedicated Register Subject Page */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', borderBottom: '1px solid #e7dac0', paddingBottom: '14px' }}>
                <div className="golden-os-avatar">
                  <BookOpen size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#2b2112' }}>
                    Register New Subject
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: '#6b5b3e' }}>
                    Define subject details, department branch, and faculty assignment
                  </span>
                </div>
              </div>

              {subjectError && (
                <div className="feedback-banner is-error">
                  <AlertCircle size={16} style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{subjectError}</span>
                </div>
              )}

              {subjectSuccess && (
                <div className="feedback-banner is-success">
                  <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{subjectSuccess}</span>
                </div>
              )}

              <form onSubmit={onSubmitSubject} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="golden-os-form-section">
                  <div className="golden-os-form-section-title">Subject Details</div>
                  <div className="golden-os-fields-2">
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Subject Name *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Mathematics"
                        value={newSubject.name}
                        onChange={e => setNewSubject({ ...newSubject, name: e.target.value })}
                        required
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Subject Code *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. MATH-101"
                        value={newSubject.code}
                        onChange={e => setNewSubject({ ...newSubject, code: e.target.value })}
                        required
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Department</label>
                      <select
                        className="form-input"
                        value={newSubject.department || ''}
                        onChange={e => setNewSubject({ ...newSubject, department: e.target.value })}
                      >
                        {newSubject.department && !departments.includes(newSubject.department) && (
                          <option value={newSubject.department}>{newSubject.department}</option>
                        )}
                        {departments.map(dept => (
                          <option key={dept} value={dept}>{dept}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Semester</label>
                      <select
                        className="form-input"
                        value={newSubject.semester || ''}
                        onChange={e => setNewSubject({ ...newSubject, semester: e.target.value })}
                      >
                        <option value="">All Semesters</option>
                        {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map(sem => (
                          <option key={sem} value={sem}>{sem}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Assigned Teacher (Optional)</label>
                      <select
                        className="form-input"
                        value={newSubject.teacher_id}
                        onChange={e => setNewSubject({ ...newSubject, teacher_id: e.target.value })}
                      >
                        <option value="">-- Assign Later (Optional) --</option>
                        {teachers.filter(t => t.role === 'teacher').map(t => (
                          <option key={t.id} value={t.id.toString()}>{t.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="golden-os-action-row">
                  <button
                    type="button"
                    onClick={backToSubjectDirectory}
                    className="golden-os-feedback-filter-btn"
                    style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingSubject}
                    className="golden-os-primary-action"
                    style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem', fontWeight: 700, justifyContent: 'center' }}
                  >
                    <span>{isSubmittingSubject ? 'Registering...' : 'Register Subject'}</span>
                  </button>
                </div>
              </form>
          </div>
        ) : (
          /* Dedicated Subject Detail Page */
          activeSubjectForDetail && (() => {
            const subTeacher = teachers.find(t => t.id === activeSubjectForDetail.teacher_id);
            const subSchedules = schedules.filter(sch => sch.subject_id === activeSubjectForDetail.id);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
                  <div className="golden-os-inset-card" style={{ padding: '16px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <div className="golden-os-avatar" style={{ fontFamily: 'monospace' }}>
                        {String(activeSubjectForDetail.code || 'SUB').slice(0, 4).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#2b2112' }}>
                          {activeSubjectForDetail.name}
                        </h3>
                        <div style={{ fontSize: '0.78rem', color: '#6b5b3e', fontWeight: 600 }}>
                          Code {activeSubjectForDetail.code} · {activeSubjectForDetail.department}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setNewSchedule(prev => ({ ...prev, subject_id: activeSubjectForDetail.id.toString() }));
                          if (onOpenScheduleFromSubject) {
                            onOpenScheduleFromSubject();
                          } else {
                            setTimetableSubTab('planner');
                            setShowScheduleForm(true);
                          }
                        }}
                        className="golden-os-primary-action"
                        style={{ width: 'auto', padding: '9px 14px', borderRadius: '10px', fontSize: '0.8rem', gap: '6px' }}
                      >
                        <Calendar size={14} />
                        <span>Add Class Schedule</span>
                      </button>
                      {userRole === 'admin' && handleUnassignTeacherSubject && (activeSubjectForDetail.teacher_id || (Array.isArray(activeSubjectForDetail.assigned_teachers) && activeSubjectForDetail.assigned_teachers.length > 0)) && (
                        <button
                          type="button"
                          onClick={async () => {
                            const targetTid = activeSubjectForDetail.teacher_id || activeSubjectForDetail.assigned_teachers[0]?.teacher_id;
                            if (targetTid) {
                              await handleUnassignTeacherSubject(targetTid, activeSubjectForDetail.id);
                              setSelectedSubjectDetail(prev => prev ? { ...prev, teacher_id: null, teacher_name: 'Not Assigned', assigned_teachers: [] } : prev);
                            }
                          }}
                          style={{
                            padding: '9px 14px',
                            borderRadius: '10px',
                            border: '1px solid rgba(217, 119, 6, 0.35)',
                            background: 'rgba(217, 119, 6, 0.12)',
                            color: '#d97706',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <span>Unassign Teacher</span>
                        </button>
                      )}
                      {userRole === 'admin' && handleDeleteSubject && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSubject(activeSubjectForDetail.id)}
                          style={{
                            padding: '9px 14px',
                            borderRadius: '10px',
                            border: '1px solid rgba(220, 38, 38, 0.35)',
                            background: 'rgba(220, 38, 38, 0.12)',
                            color: '#ef4444',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <Trash2 size={14} />
                          <span>Delete Subject</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="golden-os-form-section">
                    <div className="golden-os-form-section-title">Subject Overview</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f2ead9', fontSize: '0.86rem' }}>
                      <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Subject Code</span>
                      <span style={{ color: '#25231f', fontWeight: 700, fontFamily: 'monospace' }}>{activeSubjectForDetail.code}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f2ead9', fontSize: '0.86rem' }}>
                      <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Branch / Department</span>
                      <span style={{ color: '#25231f', fontWeight: 700 }}>{activeSubjectForDetail.department}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f2ead9', fontSize: '0.86rem' }}>
                      <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Semester</span>
                      <span style={{ color: '#25231f', fontWeight: 700 }}>{activeSubjectForDetail.semester ? `Sem ${activeSubjectForDetail.semester}` : 'All Semesters'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: '0.86rem' }}>
                      <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Assigned Faculty</span>
                      <span style={{ color: '#25231f', fontWeight: 700 }}>{activeSubjectForDetail.teacher_name || subTeacher?.name || 'Not Assigned'}</span>
                    </div>
                  </div>

                  <div className="golden-os-form-section">
                    <div className="golden-os-form-section-title">Weekly Timetable Slots ({subSchedules.length})</div>
                    {subSchedules.length === 0 ? (
                      <span style={{ fontSize: '0.82rem', color: '#6b5b3e' }}>No weekly schedule slots assigned yet.</span>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {subSchedules.map(sch => (
                          <div key={sch.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 12px', borderRadius: '10px', background: '#faf5ea', border: '1px solid #e4d8bd', fontSize: '0.84rem' }}>
                            <span style={{ fontWeight: 700, color: '#2b2112' }}>{sch.day_of_week}</span>
                            <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#6e4e1c' }}>{sch.start_time} – {sch.end_time}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
              </div>
            );
          })()
        );

        if (isDesktopSplit) {
          return (
            <div className="desktop-split-view">
              <div className="desktop-split-left">{subjectListPanel}</div>
              <div className="desktop-split-right">
                {subjectRightPanel || (
                  <div className="golden-os-window" style={{ padding: '36px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                    <BookOpen size={30} style={{ color: '#9c8b6e' }} />
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#2b2112' }}>Select a subject</div>
                    <div style={{ fontSize: '0.82rem', color: '#6b5b3e', maxWidth: '300px' }}>
                      Click any course on the left to inspect its assigned faculty and weekly slots, or register a new subject.
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        }

        return subjectView === 'list' ? subjectListPanel : subjectRightPanel;
      })()}

      {/* ==================== 3. WEEKLY TIMETABLE & SCHEDULE PLANNER ==================== */}
      {timetableSubTab === 'planner' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
          {showScheduleForm ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', borderBottom: '1px solid #e7dac0', paddingBottom: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Calendar size={18} color="#8b6525" />
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#2b2112' }}>
                      {newSchedule?.id ? 'Edit Schedule Slot' : 'New Schedule Slot'}
                    </h3>
                  </div>
                  <div style={{ display: 'inline-flex', padding: '3px', borderRadius: '10px', background: '#f5f0e5', border: '1px solid #e4d8bd', gap: '4px' }}>
                    {[
                      { id: 'class', label: 'Class Period' },
                      { id: 'recess', label: 'Recess / Break' }
                    ].map(opt => {
                      const activeType = (newSchedule?.slot_type || 'class') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            playCyberSound('click');
                            setNewSchedule(prev => ({
                              ...prev,
                              slot_type: opt.id,
                              title: opt.id === 'recess' ? (prev.title || 'Lunch Recess') : '',
                              subject_id: opt.id === 'recess' ? '' : prev.subject_id
                            }));
                          }}
                          style={{
                            padding: '5px 12px',
                            borderRadius: '7px',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            border: 'none',
                            cursor: 'pointer',
                            background: activeType ? '#785927' : 'transparent',
                            color: activeType ? '#ffffff' : '#696358'
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {scheduleError && (
                  <div className="feedback-banner is-error">
                    <AlertCircle size={16} />
                    <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{scheduleError}</span>
                  </div>
                )}
                {scheduleSuccess && (
                  <div className="feedback-banner is-success">
                    <CheckCircle2 size={16} />
                    <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{scheduleSuccess}</span>
                  </div>
                )}

                <form onSubmit={onSubmitSchedule} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div className="golden-os-form-section">
                    <div className="golden-os-fields-2">
                      {(newSchedule?.slot_type || 'class') === 'recess' ? (
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">Recess / Break Title *</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. Lunch Recess or Short Break"
                            value={newSchedule.title || ''}
                            onChange={e => setNewSchedule({ ...newSchedule, title: e.target.value })}
                            required
                          />
                        </div>
                      ) : (() => {
                        const filteredSlotSubjects = (subjects || []).filter((s) => {
                          if (String(s.id) === String(newSchedule.subject_id || '')) return true;
                          if (ttBranchFilter && String(s.department || '').trim() !== ttBranchFilter) return false;
                          if (ttSemesterFilter) {
                            const semNum = String(s.semester || '').match(/(\d+)/)?.[1] || '';
                            const targetNum = String(ttSemesterFilter).match(/(\d+)/)?.[1] || '';
                            if (semNum && targetNum && semNum !== targetNum) return false;
                          }
                          return true;
                        });
                        const scopeTag = [ttBranchFilter, ttSemesterFilter ? `Sem ${ttSemesterFilter}` : ''].filter(Boolean).join(' · ');
                        return (
                          <div className="form-group" style={{ margin: 0 }}>
                            <label className="form-label">
                              Subject *{scopeTag ? ` (${scopeTag})` : ''}
                            </label>
                            <select
                              className="form-input"
                              value={newSchedule.subject_id || ''}
                              onChange={e => setNewSchedule({ ...newSchedule, subject_id: e.target.value })}
                              required
                            >
                              <option value="">
                                {filteredSlotSubjects.length > 0 ? '-- Choose Subject --' : 'No subjects for selected branch/sem'}
                              </option>
                              {filteredSlotSubjects.map(s => (
                                <option key={s.id} value={s.id.toString()}>{s.code} - {s.name}</option>
                              ))}
                            </select>
                          </div>
                        );
                      })()}
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Day of Week</label>
                        <select
                          className="form-input"
                          value={newSchedule.day_of_week || 'Monday'}
                          onChange={e => setNewSchedule({ ...newSchedule, day_of_week: e.target.value })}
                        >
                          {WEEKDAYS_7.map(d => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Start Time</label>
                        <input
                          type="time"
                          className="form-input"
                          value={newSchedule.start_time || ''}
                          onChange={e => setNewSchedule({ ...newSchedule, start_time: e.target.value })}
                          required
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">End Time</label>
                        <input
                          type="time"
                          className="form-input"
                          value={newSchedule.end_time || ''}
                          onChange={e => setNewSchedule({ ...newSchedule, end_time: e.target.value })}
                          required
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#6b5b3e', marginRight: '2px' }}>Quick Timing:</span>
                      {[
                        { label: '09:00 – 10:00 AM', start: '09:00', end: '10:00' },
                        { label: '10:00 AM – 05:00 PM', start: '10:00', end: '17:00' },
                        { label: '13:00 – 14:00 Break', start: '13:00', end: '14:00' }
                      ].map(preset => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            playCyberSound('click');
                            setNewSchedule(prev => ({ ...prev, start_time: preset.start, end_time: preset.end }));
                          }}
                          className="golden-os-feedback-filter-btn"
                          style={{ fontSize: '0.72rem', padding: '4px 10px', borderRadius: '999px' }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                    <div>
                      {newSchedule?.id && handleDeleteSchedule && (
                        <button
                          type="button"
                          disabled={Boolean(deletingScheduleId) || isSubmittingSchedule}
                          onClick={async () => {
                            playCyberSound('click');
                            setDeletingScheduleId(newSchedule.id);
                            try {
                              const ok = await handleDeleteSchedule(newSchedule.id);
                              if (ok) backToTimetable();
                            } finally {
                              setDeletingScheduleId(null);
                            }
                          }}
                          style={{
                            padding: '10px 14px',
                            borderRadius: '10px',
                            border: '1px solid #fecaca',
                            background: '#fef2f2',
                            color: '#dc2626',
                            fontSize: '0.84rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <Trash2 size={15} />
                          <span>{deletingScheduleId ? 'Deleting...' : 'Delete Slot'}</span>
                        </button>
                      )}
                    </div>
                    <div className="golden-os-action-row">
                      <button
                        type="button"
                        onClick={() => {
                          if (setScheduleError) setScheduleError('');
                          if (setScheduleSuccess) setScheduleSuccess('');
                          backToTimetable();
                        }}
                        className="golden-os-feedback-filter-btn"
                        style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmittingSchedule}
                        className="golden-os-primary-action"
                        style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem', fontWeight: 700, justifyContent: 'center' }}
                      >
                        <span>
                          {isSubmittingSchedule
                            ? 'Saving...'
                            : newSchedule?.id
                              ? 'Update Schedule'
                              : 'Save Schedule'}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ fontSize: '1.02rem', fontWeight: 800, color: '#2b2112', margin: 0 }}>
                  {ttBranchFilter ? `${ttBranchFilter}${ttSemesterFilter ? ` · Sem ${ttSemesterFilter}` : ''}` : 'Weekly Class Schedule'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    handleCellClick('Monday', '09:00', '10:00');
                    setShowScheduleForm(true);
                  }}
                  className="golden-os-primary-action"
                  style={{ width: 'auto', height: '34px', padding: '0 13px', borderRadius: '10px', fontSize: '0.78rem', gap: '5px' }}
                >
                  <Plus size={14} />
                  <span>New Slot</span>
                </button>
              </div>

              {/* Multi-Branch & Semester Sheet Selector */}
              <div className="students-half-row">
                <select
                  aria-label="Filter timetable by branch"
                  className="form-input"
                  style={{ height: '34px', fontSize: '0.76rem', margin: 0, width: '100%' }}
                  value={ttBranchFilter}
                  onChange={(e) => setTtBranchFilter(e.target.value)}
                >
                  <option value="">All Branches</option>
                  {Array.from(new Set((subjects || []).map(s => s.department).filter(Boolean))).sort().map(br => (
                    <option key={br} value={br}>{br}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter timetable by semester"
                  className="form-input"
                  style={{ height: '34px', fontSize: '0.76rem', margin: 0, width: '100%' }}
                  value={ttSemesterFilter}
                  onChange={(e) => setTtSemesterFilter(e.target.value)}
                >
                  <option value="">All Semesters</option>
                  {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map(sem => (
                    <option key={sem} value={sem}>Sem {sem}</option>
                  ))}
                </select>
              </div>

              {scheduleError && (
                <div className="feedback-banner is-error">
                  <AlertCircle size={16} />
                  <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{scheduleError}</span>
                </div>
              )}
              {scheduleSuccess && (
                <div className="feedback-banner is-success">
                  <CheckCircle2 size={16} />
                  <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{scheduleSuccess}</span>
                </div>
              )}

              <WeeklyTimetableGrid
                editable
                schedules={(schedules || []).filter((sch) => {
                  const isRecess = (sch.slot_type || 'class') === 'recess' || !sch.subject_id;
                  if (isRecess) return true; // shared break slots appear on every branch sheet
                  const sub = (subjects || []).find((s) => String(s.id) === String(sch.subject_id));
                  if (ttBranchFilter) {
                    const dep = String(sch.department || sub?.department || '').trim();
                    if (dep !== ttBranchFilter) return false;
                  }
                  if (ttSemesterFilter) {
                    const semRaw = String(sch.semester || sub?.semester || '').match(/(\d+)/)?.[1] || '';
                    const targetRaw = String(ttSemesterFilter).match(/(\d+)/)?.[1] || '';
                    if (semRaw && targetRaw && semRaw !== targetRaw) return false;
                  }
                  return true;
                })}
                subjects={subjects}
                teachers={teachers}
                onSelectEmptyCell={(day, st, et) => {
                  handleCellClick(day, st, et);
                  setShowScheduleForm(true);
                }}
                onSelectScheduleCell={(sch) => {
                  handleCellClick(sch.day_of_week, sch.start_time, sch.end_time, sch);
                  setShowScheduleForm(true);
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
