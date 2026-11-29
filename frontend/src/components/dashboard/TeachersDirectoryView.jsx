import { useState } from 'react';
import { Trash2, Plus, Search, ChevronRight, AlertCircle, CheckCircle2, BookOpen, Calendar, UserPlus, Pencil, Clock, Coffee } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import useUI from '../../hooks/useUI';
import { WEEKDAYS_7, formatScheduleTime12h, sortSchedulesChronological } from '../../utils/scheduleUtils';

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
  departments,
  teachers,
  subjects,
  schedules,
  handleCellClick,
  subjectError,
  subjectSuccess,
  handleAddSubject,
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
  const [selectedScheduleDay, setSelectedScheduleDay] = useState('All');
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
  const [isSubmittingSchedule, setIsSubmittingSchedule] = useState(false);

  const query = search.trim().toLowerCase();
  const matches = (...fields) => fields.some(field => String(field ?? '').toLowerCase().includes(query));
  const visibleTeachers = teachers.filter(t => t.role === 'teacher' && matches(t.name, t.email));
  const visibleSubjects = subjects.filter(s => matches(s.name, s.code, s.department, s.teacher_name));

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

  if (userRole !== 'admin') {
    return null;
  }

  const isDetailMode = teacherView === 'detail' && Boolean(editingTeacher);
  const showTeacherFormPage = teacherView === 'register' || isDetailMode;
  const isInDedicatedSubPage =
    (timetableSubTab === 'directory' && showTeacherFormPage) ||
    (timetableSubTab === 'subjects' && subjectView !== 'list') ||
    (timetableSubTab === 'planner' && showScheduleForm);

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
      {timetableSubTab === 'directory' && (
        !showTeacherFormPage ? (
          <div className="golden-os-window" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', width: '100%', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '160px' }}>
                <input
                  className="form-input"
                  type="search"
                  aria-label="Search teachers"
                  placeholder="Search teacher by name or email..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{ paddingLeft: '38px', background: '#ffffff', width: '100%', boxSizing: 'border-box' }}
                />
                <Search size={15} style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: '#8c7a5b' }} />
              </div>

              <button
                type="button"
                onClick={openTeacherRegister}
                className="golden-os-primary-action"
                style={{ width: 'auto', padding: '10px 16px', borderRadius: '11px', fontSize: '0.84rem', gap: '6px', flexShrink: 0 }}
              >
                <Plus size={16} />
                <span>Register Teacher</span>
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
              <div className="golden-os-list-shell">
                {visibleTeachers.map(t => {
                  const tSubjects = subjects.filter(sub => sub.teacher_id === t.id);
                  const subjectSummary = tSubjects.length > 0
                    ? tSubjects.map(sub => `${sub.code}`).join(', ')
                    : (t.subject_code ? `${t.subject_code}` : 'No subject mapped');

                  return (
                    <button
                      key={t.id}
                      type="button"
                      className="golden-os-list-row"
                      onClick={() => openTeacherDetail(t)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                        <div className="golden-os-avatar">{getInitials(t.name, 'TR')}</div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#25231f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {t.name}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#6b5b3e', fontWeight: 600, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {t.email} · {subjectSummary}
                          </div>
                        </div>
                      </div>
                      <ChevronRight size={16} color="#8c734b" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* Dedicated Register or Edit Teacher Page */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
            <div className="golden-os-window" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', borderBottom: '1px solid #e7dac0', paddingBottom: '14px' }}>
                <div className="golden-os-avatar" style={{ width: '44px', height: '44px' }}>
                  {teacherView === 'detail' && editingTeacher ? getInitials(editingTeacher.name, 'TR') : <UserPlus size={18} />}
                </div>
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
                const mappedSubs = subjects.filter(s => s.teacher_id === editingTeacher.id);
                if (mappedSubs.length === 0) return null;
                return (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {mappedSubs.map(sub => (
                      <span key={sub.id} className="golden-os-badge-muted">
                        {sub.code} · {sub.name}
                      </span>
                    ))}
                  </div>
                );
              })()}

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
                  <div className="golden-os-fields-2">
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Assigned Subject Name *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Mathematics"
                        value={teacherView === 'detail' && editingTeacher ? (editingTeacher.subject_name || '') : newTeacher.subject_name}
                        onChange={e => {
                          if (teacherView === 'detail' && editingTeacher) {
                            setEditingTeacher({ ...editingTeacher, subject_name: e.target.value });
                          } else {
                            setNewTeacher({ ...newTeacher, subject_name: e.target.value });
                          }
                        }}
                        required
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Subject Code *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. MATH-101"
                        value={teacherView === 'detail' && editingTeacher ? (editingTeacher.subject_code || '') : newTeacher.subject_code}
                        onChange={e => {
                          if (teacherView === 'detail' && editingTeacher) {
                            setEditingTeacher({ ...editingTeacher, subject_code: e.target.value });
                          } else {
                            setNewTeacher({ ...newTeacher, subject_code: e.target.value });
                          }
                        }}
                        required
                      />
                    </div>
                  </div>
                  {(() => {
                    const activeDeptVal = teacherView === 'detail' && editingTeacher
                      ? (editingTeacher.subject_department || (departments[0] || 'Computer Science'))
                      : (newTeacher.subject_department || (departments[0] || 'Computer Science'));
                    return (
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Department / Branch</label>
                        <select
                          className="form-input"
                          value={activeDeptVal}
                          onChange={e => {
                            if (teacherView === 'detail' && editingTeacher) {
                              setEditingTeacher({ ...editingTeacher, subject_department: e.target.value });
                            } else {
                              setNewTeacher({ ...newTeacher, subject_department: e.target.value });
                            }
                          }}
                        >
                          {activeDeptVal && !departments.includes(activeDeptVal) && (
                            <option value={activeDeptVal}>{activeDeptVal}</option>
                          )}
                          {departments.map(dept => (
                            <option key={dept} value={dept}>{dept}</option>
                          ))}
                        </select>
                      </div>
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

                  <div style={{ display: 'flex', gap: '10px', flex: '1 1 200px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={backToTeacherDirectory}
                      className="golden-os-feedback-filter-btn"
                      style={{ padding: '10px 18px', borderRadius: '10px', fontSize: '0.85rem' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingTeacher}
                      className="golden-os-primary-action"
                      style={{
                        width: 'auto',
                        padding: '11px 20px',
                        borderRadius: '10px',
                        fontSize: '0.88rem',
                        fontWeight: 700,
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
          </div>
        )
      )}

      {/* ==================== 2. SUBJECTS DIRECTORY / REGISTER / DETAIL ==================== */}
      {timetableSubTab === 'subjects' && (
        subjectView === 'list' ? (
          <div className="golden-os-window" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', width: '100%', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '160px' }}>
                <input
                  type="search"
                  className="form-input"
                  aria-label="Search subjects"
                  placeholder="Search subject, code, branch or teacher..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{ paddingLeft: '38px', background: '#ffffff', width: '100%', boxSizing: 'border-box' }}
                />
                <Search size={15} style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: '#8c7a5b' }} />
              </div>

              <button
                type="button"
                onClick={openSubjectRegister}
                className="golden-os-primary-action"
                style={{ width: 'auto', padding: '10px 16px', borderRadius: '11px', fontSize: '0.84rem', gap: '6px', flexShrink: 0 }}
              >
                <Plus size={16} />
                <span>Register Subject</span>
              </button>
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
              <div className="golden-os-list-shell">
                {visibleSubjects.map(subject => {
                  const teacherName = subject.teacher_name || teachers.find(t => t.id === subject.teacher_id)?.name || 'Unassigned';
                  return (
                    <button
                      key={subject.id}
                      type="button"
                      className="golden-os-list-row"
                      onClick={() => openSubjectDetail(subject)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                        <div className="golden-os-avatar" style={{ fontSize: '0.72rem', fontFamily: 'monospace' }}>
                          {String(subject.code || 'SUB').slice(0, 4).toUpperCase()}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#25231f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {subject.name}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#6b5b3e', fontWeight: 600, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {subject.code} · {subject.department} · {teacherName}
                          </div>
                        </div>
                      </div>
                      <ChevronRight size={16} color="#8c734b" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : subjectView === 'register' ? (
          /* Dedicated Register Subject Page */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
            <div className="golden-os-window" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
                      <label className="form-label">Assigned Teacher</label>
                      <select
                        className="form-input"
                        value={newSubject.teacher_id}
                        onChange={e => setNewSubject({ ...newSubject, teacher_id: e.target.value })}
                      >
                        <option value="">-- Select Teacher --</option>
                        {teachers.filter(t => t.role === 'teacher').map(t => (
                          <option key={t.id} value={t.id.toString()}>{t.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={backToSubjectDirectory}
                    className="golden-os-feedback-filter-btn"
                    style={{ padding: '10px 18px', borderRadius: '10px', fontSize: '0.85rem' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingSubject}
                    className="golden-os-primary-action"
                    style={{ width: 'auto', padding: '11px 22px', borderRadius: '10px', fontSize: '0.88rem', fontWeight: 700 }}
                  >
                    <span>{isSubmittingSubject ? 'Registering...' : 'Register Subject'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : (
          /* Dedicated Subject Detail Page */
          selectedSubjectDetail && (() => {
            const subTeacher = teachers.find(t => t.id === selectedSubjectDetail.teacher_id);
            const subSchedules = schedules.filter(sch => sch.subject_id === selectedSubjectDetail.id);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
                <div className="golden-os-window" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div className="golden-os-inset-card" style={{ padding: '16px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <div className="golden-os-avatar" style={{ fontFamily: 'monospace' }}>
                        {String(selectedSubjectDetail.code || 'SUB').slice(0, 4).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#2b2112' }}>
                          {selectedSubjectDetail.name}
                        </h3>
                        <div style={{ fontSize: '0.78rem', color: '#6b5b3e', fontWeight: 600 }}>
                          Code {selectedSubjectDetail.code} · {selectedSubjectDetail.department}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setNewSchedule(prev => ({ ...prev, subject_id: selectedSubjectDetail.id.toString() }));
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
                  </div>

                  <div className="golden-os-form-section">
                    <div className="golden-os-form-section-title">Subject Overview</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f2ead9', fontSize: '0.86rem' }}>
                      <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Assigned Faculty</span>
                      <span style={{ color: '#25231f', fontWeight: 700 }}>{selectedSubjectDetail.teacher_name || subTeacher?.name || 'Not assigned'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f2ead9', fontSize: '0.86rem' }}>
                      <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Department</span>
                      <span style={{ color: '#25231f', fontWeight: 700 }}>{selectedSubjectDetail.department}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: '0.86rem' }}>
                      <span style={{ color: '#6b5b3e', fontWeight: 600 }}>Subject ID</span>
                      <span style={{ color: '#6e4e1c', fontWeight: 700, fontFamily: 'monospace' }}>#{selectedSubjectDetail.id}</span>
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
              </div>
            );
          })()
        )
      )}

      {/* ==================== 3. WEEKLY TIMETABLE & SCHEDULE PLANNER ==================== */}
      {timetableSubTab === 'planner' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
          {showScheduleForm ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="golden-os-window" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
                      ) : (
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">Subject *</label>
                          <select
                            className="form-input"
                            value={newSchedule.subject_id || ''}
                            onChange={e => setNewSchedule({ ...newSchedule, subject_id: e.target.value })}
                            required
                          >
                            <option value="">-- Choose Subject --</option>
                            {subjects.map(s => (
                              <option key={s.id} value={s.id.toString()}>{s.code} - {s.name}</option>
                            ))}
                          </select>
                        </div>
                      )}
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

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (setScheduleError) setScheduleError('');
                        if (setScheduleSuccess) setScheduleSuccess('');
                        backToTimetable();
                      }}
                      className="golden-os-feedback-filter-btn"
                      style={{ padding: '10px 18px', borderRadius: '10px', fontSize: '0.85rem' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingSchedule}
                      className="golden-os-primary-action"
                      style={{ width: 'auto', padding: '10px 20px', borderRadius: '10px', fontSize: '0.86rem', fontWeight: 700 }}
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
                </form>
              </div>
            </div>
          ) : (() => {
            const orderedSchedules = sortSchedulesChronological(schedules);
            const visibleDays = selectedScheduleDay === 'All' ? WEEKDAYS_7 : [selectedScheduleDay];

            return (
              <div className="golden-os-window" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', width: '100%', boxSizing: 'border-box' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h3 style={{ fontSize: '1.08rem', fontWeight: 800, color: '#2b2112', margin: 0 }}>
                    Weekly Class Schedule
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      handleCellClick(
                        selectedScheduleDay === 'All' ? 'Monday' : selectedScheduleDay,
                        '10:00',
                        '11:00'
                      );
                      setShowScheduleForm(true);
                    }}
                    className="golden-os-primary-action"
                    style={{ width: 'auto', padding: '9px 15px', borderRadius: '10px', fontSize: '0.82rem', gap: '6px' }}
                  >
                    <Plus size={15} />
                    <span>New Schedule</span>
                  </button>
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

                {/* 7-Day Filter Strip (Mon - Sun + All) */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', paddingBottom: '2px' }}>
                  {['All', ...WEEKDAYS_7].map(dayKey => {
                    const isSelected = selectedScheduleDay === dayKey;
                    const count = dayKey === 'All'
                      ? orderedSchedules.length
                      : orderedSchedules.filter(s => String(s.day_of_week || '').toLowerCase() === dayKey.toLowerCase()).length;
                    return (
                      <button
                        key={dayKey}
                        type="button"
                        onClick={() => {
                          playCyberSound('click');
                          setSelectedScheduleDay(dayKey);
                        }}
                        style={{
                          padding: '6px 11px',
                          borderRadius: '999px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          border: isSelected ? '1px solid #6e4e1c' : '1px solid #dfd1b1',
                          background: isSelected ? 'linear-gradient(135deg, #8b6930 0%, #6d5021 100%)' : '#faf5ea',
                          color: isSelected ? '#ffffff' : '#5a431b',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          flexShrink: 0
                        }}
                      >
                        <span>{dayKey === 'All' ? 'All Days' : dayKey.slice(0, 3).toUpperCase()}</span>
                        {count > 0 && (
                          <span style={{
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            padding: '1px 6px',
                            borderRadius: '999px',
                            background: isSelected ? 'rgba(255,255,255,0.22)' : '#eadbc0',
                            color: isSelected ? '#ffffff' : '#6e4e1c'
                          }}>
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Organized 7-Day Golden Gate List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {visibleDays.map(day => {
                    const daySlots = orderedSchedules.filter(
                      sch => String(sch.day_of_week || '').toLowerCase() === day.toLowerCase()
                    );
                    return (
                      <div
                        key={day}
                        style={{
                          border: '1px solid #e5dac1',
                          borderRadius: '14px',
                          background: '#fffdf8',
                          overflow: 'hidden'
                        }}
                      >
                        <div style={{
                          padding: '10px 14px',
                          background: day === 'Sunday' ? '#faf5ea' : '#f8f2e4',
                          borderBottom: daySlots.length > 0 ? '1px solid #e7dac0' : 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                            <span style={{ fontWeight: 800, fontSize: '0.86rem', color: '#2b2112' }}>{day}</span>
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: daySlots.length > 0 ? '#ecfdf5' : '#f4f0e8',
                              color: daySlots.length > 0 ? '#047857' : '#6b5b3e',
                              border: `1px solid ${daySlots.length > 0 ? '#a7f3d0' : '#dfd4be'}`
                            }}>
                              {daySlots.length > 0 ? `${daySlots.length} slot${daySlots.length > 1 ? 's' : ''}` : (day === 'Sunday' ? 'Weekly Holiday' : 'No slots')}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              handleCellClick(day, '10:00', '11:00');
                              setShowScheduleForm(true);
                            }}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: '#785927',
                              fontSize: '0.75rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 6px'
                            }}
                          >
                            <Plus size={13} />
                            <span>Add</span>
                          </button>
                        </div>

                        {daySlots.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            {daySlots.map((sch, idx) => {
                              const isRecess = (sch.slot_type || 'class') === 'recess' || !sch.subject_id;
                              const sub = !isRecess ? subjects.find(s => s.id === sch.subject_id) : null;
                              const teacher = !isRecess ? teachers.find(t => t.id === sub?.teacher_id) : null;
                              const primaryTitle = isRecess
                                ? (sch.title || sch.subject_name || 'Recess / Break')
                                : (sch.subject_name || sub?.name || 'Class Session');
                              const subCode = isRecess ? 'RECESS' : (sch.subject_code || sub?.code || 'SUB');
                              const facultyName = sch.teacher_name || teacher?.name;

                              return (
                                <div
                                  key={sch.id}
                                  style={{
                                    padding: '12px 14px',
                                    borderBottom: idx < daySlots.length - 1 ? '1px solid #f0e7d5' : 'none',
                                    background: isRecess ? '#fffaf0' : '#ffffff',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '7px'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', minWidth: 0 }}>
                                      <span style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '4px 9px',
                                        borderRadius: '8px',
                                        background: isRecess ? '#fef3c7' : '#faf5ea',
                                        border: `1px solid ${isRecess ? '#fde68a' : '#dfd1b1'}`,
                                        color: isRecess ? '#92400e' : '#6e4e1c',
                                        fontSize: '0.73rem',
                                        fontWeight: 800,
                                        whiteSpace: 'nowrap'
                                      }}>
                                        {isRecess ? <Coffee size={13} /> : <Clock size={13} />}
                                        <span>{formatScheduleTime12h(sch.start_time)} – {formatScheduleTime12h(sch.end_time)}</span>
                                      </span>
                                      <span style={{
                                        fontSize: '0.68rem',
                                        fontWeight: 800,
                                        padding: '2px 7px',
                                        borderRadius: '6px',
                                        background: isRecess ? '#fde68a' : '#f1e6cf',
                                        color: isRecess ? '#78350f' : '#6e4e1c',
                                        whiteSpace: 'nowrap'
                                      }}>
                                        {subCode}
                                      </span>
                                    </div>

                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                                      <button
                                        type="button"
                                        aria-label={`Edit ${primaryTitle}`}
                                        onClick={() => {
                                          handleCellClick(sch.day_of_week, sch.start_time, sch.end_time, sch);
                                          setShowScheduleForm(true);
                                        }}
                                        style={{
                                          padding: '5px 10px',
                                          borderRadius: '8px',
                                          border: '1px solid #dfd1b1',
                                          background: '#faf5ea',
                                          color: '#6e4e1c',
                                          fontSize: '0.72rem',
                                          fontWeight: 700,
                                          cursor: 'pointer',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '4px'
                                        }}
                                      >
                                        <Pencil size={12} />
                                        <span>Edit</span>
                                      </button>
                                      {handleDeleteSchedule && (
                                        <button
                                          type="button"
                                          aria-label={`Delete ${primaryTitle}`}
                                          disabled={deletingScheduleId === sch.id}
                                          onClick={async () => {
                                            playCyberSound('click');
                                            setDeletingScheduleId(sch.id);
                                            try {
                                              await handleDeleteSchedule(sch.id);
                                            } finally {
                                              setDeletingScheduleId(null);
                                            }
                                          }}
                                          style={{
                                            padding: '5px 8px',
                                            borderRadius: '8px',
                                            border: '1px solid #fecaca',
                                            background: '#fef2f2',
                                            color: '#dc2626',
                                            cursor: 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center'
                                          }}
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#25231f', lineHeight: 1.3 }}>
                                      {primaryTitle}
                                    </div>
                                    {!isRecess && (facultyName || sch.department || sub?.department) && (
                                      <div style={{ fontSize: '0.75rem', color: '#6b5b3e', marginTop: '2px' }}>
                                        {[facultyName, sch.department || sub?.department].filter(Boolean).join(' · ')}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
