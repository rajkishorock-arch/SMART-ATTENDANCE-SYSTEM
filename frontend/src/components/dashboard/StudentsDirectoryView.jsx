import { useMemo, useState } from 'react';
import { Search, BookOpen, Trash2, Camera, Plus, ChevronRight, AlertCircle, CheckCircle2, ShieldCheck, UserPlus, Download, Printer } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useDesktopSplit } from '../../hooks/useDesktopSplit';
import UserAvatar from '../common/UserAvatar';

export function StudentsDirectoryHeaderAction({
  serverWarmingUp,
  subjects,
  setNewStudent,
  setShowAddModal,
}) {
  const { userRole, currentUser } = useAuth();

  return (
    <button
      type="button"
      onClick={() => {
        if (serverWarmingUp) return;
        if (userRole === 'teacher' && currentUser?.details) {
          const teacherSubject = subjects.find(s => s.teacher_id === currentUser.details.id);
          setNewStudent(prev => ({
            ...prev,
            teacher: currentUser.details.name || '',
            dep: teacherSubject?.department || prev.dep,
          }));
        }
        setShowAddModal(true);
      }}
      className="btn-primary"
      style={{
        padding: '9px 16px',
        borderRadius: '10px',
        display: 'flex',
        alignItems: 'center',
        gap: '7px',
        fontSize: '0.86rem',
        fontWeight: 700,
        background: 'linear-gradient(135deg, #6e4e1c 0%, #9b732f 100%)',
        border: 'none',
        color: '#ffffff',
        opacity: serverWarmingUp ? 0.6 : 1,
        cursor: serverWarmingUp ? 'not-allowed' : 'pointer'
      }}
      disabled={serverWarmingUp}
    >
      <Plus size={16} />
      {serverWarmingUp ? 'Connecting...' : 'Register Student'}
    </button>
  );
}

const getInitials = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export default function StudentsDirectoryView({
  studentSearch,
  setStudentSearch,
  studentDeptFilter,
  setStudentDeptFilter,
  departments,
  filteredStudents,
  handleDeleteStudent,
  setCaptureStudent,
  setShowWebcamModal,
  editingStudent,
  setEditingStudent,
  showEditStudentModal,
  setShowEditStudentModal,
  handleUpdateStudent,
  editStudentError,
  setEditStudentError,
  editStudentSuccess,
  setEditStudentSuccess,
  serverWarmingUp,
  subjects,
  newStudent,
  setNewStudent,
  showAddModal,
  setShowAddModal,
  handleAddStudent,
  formError,
  setFormError,
  studentError,
  setStudentError,
  isSubmittingStudent,
  onCloseSubView,
}) {
  const { userRole, currentUser } = useAuth();
  const isDesktopSplit = useDesktopSplit();
  const [deletingStudentId, setDeletingStudentId] = useState(null);
  const [openDetailSection, setOpenDetailSection] = useState(null); // 'identity' | 'contact' | null
  const [studentSemesterFilter, setStudentSemesterFilter] = useState('');
  const [studentViewMode, setStudentViewMode] = useState('register'); // 'register' | 'cards'

  const normSem = (val) => {
    const m = String(val || '').match(/(\d+)/);
    return m ? m[1] : String(val || '').trim().toLowerCase();
  };
  const visibleStudents = useMemo(() => {
    const filtered = (filteredStudents || []).filter((st) => {
      if (!studentSemesterFilter) return true;
      return st.semester && normSem(st.semester) === normSem(studentSemesterFilter);
    });
    return [...filtered].sort((a, b) =>
      String(a.roll ?? '').localeCompare(String(b.roll ?? ''), undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [filteredStudents, studentSemesterFilter]);

  const enrolledFaceCount = useMemo(
    () => visibleStudents.filter(st => Boolean(st.photo && st.photo !== 'no')).length,
    [visibleStudents]
  );

  const exportStudentsCSV = () => {
    const headers = ['Roll', 'Student Name', 'Department', 'Semester', 'Course', 'Year', 'Face Enrolled', 'Phone', 'Email', 'Student ID'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = visibleStudents.map(st => [
      st.roll || '',
      st.name || '',
      st.dep || '',
      st.semester || '',
      st.course || 'B.Tech',
      st.year || '',
      st.photo && st.photo !== 'no' ? 'Enrolled' : 'Pending',
      st.phone || '',
      st.email || '',
      st.id ?? '',
    ].map(esc).join(','));
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `student-master-register.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenRegisterPage = () => {
    if (serverWarmingUp) return;
    if (setFormError) setFormError('');
    if (setStudentError) setStudentError('');
    if (userRole === 'teacher' && currentUser?.details) {
      const teacherSubject = subjects?.find(s => s.teacher_id === currentUser.details.id);
      setNewStudent?.(prev => ({
        ...prev,
        teacher: currentUser.details.name || '',
        dep: teacherSubject?.department || prev.dep,
      }));
    }
    setShowEditStudentModal?.(false);
    setEditingStudent?.(null);
    setShowAddModal?.(true);
  };

  const handleOpenStudentDetail = (student) => {
    if (setEditStudentError) setEditStudentError('');
    if (setEditStudentSuccess) setEditStudentSuccess('');
    setOpenDetailSection(null);
    setShowAddModal?.(false);
    setEditingStudent?.({
      ...student,
      course: student.course || 'B.Tech',
      year: student.year || '2026',
      semester: student.semester || '1st',
      gender: student.gender || 'Male',
      dob: student.dob || '',
      phone: student.phone || '',
      address: student.address || '',
      teacher: student.teacher || '',
      password: '',
    });
    setShowEditStudentModal?.(true);
  };

  const handleCloseSubView = () => {
    setEditStudentError?.('');
    setEditStudentSuccess?.('');
    setFormError?.('');
    setStudentError?.('');
    if (onCloseSubView) {
      onCloseSubView();
      return;
    }
    setShowAddModal?.(false);
    setShowEditStudentModal?.(false);
    setEditingStudent?.(null);
  };

  const handleDeleteStudentClick = async (id) => {
    try {
      setDeletingStudentId(id);
      await handleDeleteStudent(id);
      handleCloseSubView();
    } finally {
      setDeletingStudentId(null);
    }
  };

  /* ===== DEDICATED REGISTER STUDENT PAGE (Golden Gate macOS) ===== */
  const registerFormContent = (showAddModal && newStudent) ? (
      <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
          <div className="register-header-inline" style={{ borderBottom: '1px solid #e7dac0', paddingBottom: '12px' }}>
            <div className="golden-os-avatar" style={{ flexShrink: 0 }}>
              <UserPlus size={18} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h3 style={{ margin: 0, fontSize: '1.04rem', fontWeight: 800, color: '#2b2112', lineHeight: 1.25 }}>
                Register New Student
              </h3>
              <span style={{ display: 'block', fontSize: '0.75rem', color: '#6b5b3e', lineHeight: 1.35, marginTop: '2px' }}>
                A private &ldquo;Set Your Password&rdquo; link will be emailed automatically
              </span>
            </div>
          </div>

          {(formError || studentError) && (
            <div className="feedback-banner is-error">
              <AlertCircle size={17} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{formError || studentError}</span>
            </div>
          )}

          <form onSubmit={handleAddStudent} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="golden-os-form-section">
              <div className="golden-os-form-section-title">Identity &amp; Enrollment</div>
              <div className="golden-os-fields-2">
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Student ID (Auto)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={newStudent.id}
                    onChange={e => setNewStudent({ ...newStudent, id: e.target.value })}
                    placeholder="Auto-generated if blank"
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Roll Number *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newStudent.roll}
                    onChange={e => setNewStudent({ ...newStudent, roll: e.target.value })}
                    placeholder="e.g. CS2026-001"
                    required
                  />
                </div>
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Full Name *</label>
                <input
                  type="text"
                  className="form-input"
                  value={newStudent.name}
                  onChange={e => setNewStudent({ ...newStudent, name: e.target.value })}
                  placeholder="e.g. Raj Kumar"
                  required
                />
              </div>
            </div>

            <div className="golden-os-form-section">
              <div className="golden-os-form-section-title">Academic Placement</div>
              <div className="golden-os-fields-2">
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Department</label>
                  <select
                    className="form-input"
                    value={newStudent.dep || ''}
                    onChange={e => setNewStudent({ ...newStudent, dep: e.target.value })}
                  >
                    {newStudent.dep && !departments.includes(newStudent.dep) && (
                      <option value={newStudent.dep}>{newStudent.dep}</option>
                    )}
                    {departments.map(dept => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Course</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newStudent.course}
                    onChange={e => setNewStudent({ ...newStudent, course: e.target.value })}
                    placeholder="e.g. B.Tech"
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Academic Year</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newStudent.year}
                    onChange={e => setNewStudent({ ...newStudent, year: e.target.value })}
                    placeholder="e.g. 2026"
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Semester</label>
                  <select
                    className="form-input"
                    value={newStudent.semester}
                    onChange={e => setNewStudent({ ...newStudent, semester: e.target.value })}
                  >
                    {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map(sem => (
                      <option key={sem} value={sem}>{sem}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="golden-os-form-section">
              <div className="golden-os-form-section-title">Personal &amp; Contact Information</div>
              <div className="golden-os-fields-2">
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Email Address *</label>
                  <input
                    type="email"
                    className="form-input"
                    value={newStudent.email}
                    onChange={e => setNewStudent({ ...newStudent, email: e.target.value })}
                    placeholder="e.g. student@gmail.com"
                    required
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Phone Number</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newStudent.phone}
                    onChange={e => setNewStudent({ ...newStudent, phone: e.target.value })}
                    placeholder="e.g. 9876543210"
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Gender</label>
                  <select
                    className="form-input"
                    value={newStudent.gender}
                    onChange={e => setNewStudent({ ...newStudent, gender: e.target.value })}
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Date of Birth</label>
                  <input
                    type="date"
                    className="form-input"
                    value={newStudent.dob}
                    onChange={e => setNewStudent({ ...newStudent, dob: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Assigned Mentor / Teacher</label>
                <input
                  type="text"
                  className="form-input"
                  value={newStudent.teacher}
                  onChange={e => setNewStudent({ ...newStudent, teacher: e.target.value })}
                  placeholder="e.g. Dr. A.K. Sharma"
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Residential Address</label>
                <textarea
                  className="form-input"
                  rows={2}
                  value={newStudent.address}
                  onChange={e => setNewStudent({ ...newStudent, address: e.target.value })}
                  placeholder="e.g. Hostel Block-A, Campus"
                  style={{ resize: 'vertical' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap', paddingTop: '4px' }}>
              <button
                type="button"
                onClick={handleCloseSubView}
                className="golden-os-feedback-filter-btn"
                style={{ padding: '11px 20px', fontSize: '0.86rem', borderRadius: '11px', flex: '1 1 120px' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingStudent}
                className="golden-os-primary-action"
                style={{
                  flex: '2 1 180px',
                  padding: '12px 22px',
                  borderRadius: '11px',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: isSubmittingStudent ? 'not-allowed' : 'pointer',
                  opacity: isSubmittingStudent ? 0.7 : 1,
                }}
              >
                <span>{isSubmittingStudent ? 'Registering Student...' : 'Register Student'}</span>
              </button>
            </div>
          </form>
      </div>
  ) : null;

  /* ===== DEDICATED STUDENT DETAIL & EDIT PAGE (Golden Gate macOS) ===== */
  const activeDetailStudent = editingStudent || (isDesktopSplit && !showAddModal && visibleStudents.length > 0 ? visibleStudents[0] : null);
  const detailContent = activeDetailStudent ? (() => {
    const hasFace = Boolean(activeDetailStudent.photo && activeDetailStudent.photo !== 'no');
    const isSyncedEditing = Boolean(editingStudent && editingStudent.id === activeDetailStudent.id);
    const targetStudent = isSyncedEditing ? editingStudent : {
      ...activeDetailStudent,
      course: activeDetailStudent.course || 'B.Tech',
      year: activeDetailStudent.year || '2026',
      semester: activeDetailStudent.semester || '1st',
      gender: activeDetailStudent.gender || 'Male',
      dob: activeDetailStudent.dob || '',
      phone: activeDetailStudent.phone || '',
      address: activeDetailStudent.address || '',
      teacher: activeDetailStudent.teacher || '',
      password: '',
    };
    const updateTargetStudent = (patch) => setEditingStudent?.({ ...targetStudent, ...patch });

    return (
      <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%' }}>
          {/* Hero Student Card */}
          <div className="golden-os-inset-card" style={{ padding: '14px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 200px' }}>
              <UserAvatar user={targetStudent} name={targetStudent.name} fallback="ST" size={48} style={{ fontSize: '1rem' }} />
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: '#2b2112', overflowWrap: 'anywhere' }}>
                  {targetStudent.name}
                </h3>
                <div style={{ fontSize: '0.78rem', color: '#6b5b3e', fontWeight: 600, marginTop: '2px' }}>
                  Roll {targetStudent.roll} · {targetStudent.dep} · ID #{targetStudent.id}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setCaptureStudent(targetStudent);
                  setShowWebcamModal(true);
                }}
                className="golden-os-primary-action"
                style={{ width: 'auto', padding: '9px 14px', borderRadius: '10px', fontSize: '0.8rem', gap: '6px' }}
              >
                <Camera size={15} />
                <span>{hasFace ? 'Rescan Face' : 'Capture Face'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteStudentClick(targetStudent.id)}
                disabled={deletingStudentId === targetStudent.id}
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  background: '#fef2f2',
                  color: '#b91c1c',
                  border: '1px solid #fecaca',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: deletingStudentId === targetStudent.id ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Trash2 size={14} />
                <span>{deletingStudentId === targetStudent.id ? 'Deleting...' : 'Delete'}</span>
              </button>
            </div>
          </div>

          {editStudentError && (
            <div className="feedback-banner is-error">
              <AlertCircle size={17} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{editStudentError}</span>
            </div>
          )}

          {editStudentSuccess && (
            <div className="feedback-banner is-success">
              <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{editStudentSuccess}</span>
            </div>
          )}

          <form onSubmit={handleUpdateStudent} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="golden-os-form-section">
              <button
                type="button"
                onClick={() => {
                  if (!isSyncedEditing) setEditingStudent?.(targetStudent);
                  setOpenDetailSection(prev => (prev === 'identity' ? null : 'identity'));
                }}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                  <div className="golden-os-avatar" style={{ width: '36px', height: '36px', borderRadius: '10px', flexShrink: 0 }}>
                    <BookOpen size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#25231f', letterSpacing: '-0.01em' }}>
                      Identity &amp; Academics
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#6b5b3e', fontWeight: 600, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      Roll {targetStudent.roll} · {targetStudent.dep} · {targetStudent.course || 'B.Tech'} · Sem {targetStudent.semester || '1st'}
                    </div>
                  </div>
                </div>
                <ChevronRight
                  size={17}
                  color="#8c734b"
                  style={{ flexShrink: 0, transform: openDetailSection === 'identity' ? 'rotate(90deg)' : 'none', transition: 'transform 0.18s ease' }}
                />
              </button>
              {openDetailSection === 'identity' && (
                <>
                <div className="golden-os-fields-2" style={{ marginTop: '10px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Student ID</label>
                  <input type="number" className="form-input" value={targetStudent.id} disabled />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Roll Number *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={targetStudent.roll}
                    onChange={e => updateTargetStudent({ roll: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Full Name *</label>
                <input
                  type="text"
                  className="form-input"
                  value={targetStudent.name}
                  onChange={e => updateTargetStudent({ name: e.target.value })}
                  required
                />
              </div>

              <div className="golden-os-fields-2">
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Department</label>
                  <select
                    className="form-input"
                    value={targetStudent.dep || ''}
                    onChange={e => updateTargetStudent({ dep: e.target.value })}
                  >
                    {targetStudent.dep && !departments.includes(targetStudent.dep) && (
                      <option value={targetStudent.dep}>{targetStudent.dep}</option>
                    )}
                    {departments.map(dept => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Course</label>
                  <input
                    type="text"
                    className="form-input"
                    value={targetStudent.course || ''}
                    onChange={e => updateTargetStudent({ course: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Year</label>
                  <input
                    type="text"
                    className="form-input"
                    value={targetStudent.year || ''}
                    onChange={e => updateTargetStudent({ year: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Semester</label>
                  <select
                    className="form-input"
                    value={targetStudent.semester || '1st'}
                    onChange={e => updateTargetStudent({ semester: e.target.value })}
                  >
                    {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map(sem => (
                      <option key={sem} value={sem}>{sem}</option>
                    ))}
                  </select>
                </div>
              </div>
              </>
              )}
            </div>

            <div className="golden-os-form-section">
              <button
                type="button"
                onClick={() => {
                  if (!isSyncedEditing) setEditingStudent?.(targetStudent);
                  setOpenDetailSection(prev => (prev === 'contact' ? null : 'contact'));
                }}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                  <div className="golden-os-avatar" style={{ width: '36px', height: '36px', borderRadius: '10px', flexShrink: 0 }}>
                    <UserPlus size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#25231f', letterSpacing: '-0.01em' }}>
                      Contact, Guidance &amp; Credentials
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#6b5b3e', fontWeight: 600, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {targetStudent.email || 'No email'} · {targetStudent.phone || 'No phone'}
                    </div>
                  </div>
                </div>
                <ChevronRight
                  size={17}
                  color="#8c734b"
                  style={{ flexShrink: 0, transform: openDetailSection === 'contact' ? 'rotate(90deg)' : 'none', transition: 'transform 0.18s ease' }}
                />
              </button>
              {openDetailSection === 'contact' && (
                <>
                <div className="golden-os-fields-2" style={{ marginTop: '10px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Email Address *</label>
                  <input
                    type="email"
                    className="form-input"
                    value={targetStudent.email}
                    onChange={e => updateTargetStudent({ email: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Phone Number</label>
                  <input
                    type="text"
                    className="form-input"
                    value={targetStudent.phone || ''}
                    onChange={e => updateTargetStudent({ phone: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Gender</label>
                  <select
                    className="form-input"
                    value={targetStudent.gender || 'Male'}
                    onChange={e => updateTargetStudent({ gender: e.target.value })}
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Date of Birth</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. 15/08/2005"
                    value={targetStudent.dob || ''}
                    onChange={e => updateTargetStudent({ dob: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Home Address</label>
                <input
                  type="text"
                  className="form-input"
                  value={targetStudent.address || ''}
                  onChange={e => updateTargetStudent({ address: e.target.value })}
                />
              </div>

              <div className="golden-os-fields-2">
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Assigned Teacher</label>
                  <input
                    type="text"
                    className="form-input"
                    value={targetStudent.teacher || ''}
                    onChange={e => updateTargetStudent({ teacher: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">New Password (Optional)</label>
                  <input
                    type="password"
                    className="form-input"
                    placeholder="Leave blank to keep current"
                    autoComplete="new-password"
                    value={targetStudent.password || ''}
                    onChange={e => updateTargetStudent({ password: e.target.value })}
                  />
                </div>
              </div>
              </>
              )}
            </div>

            {/* Biometric Security Card (Golden Gate macOS) */}
            <div className="golden-os-inset-card" style={{ padding: '14px 16px', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'nowrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '0.84rem', fontWeight: 800, color: '#2b2112', minWidth: 0, flex: 1 }}>
                  <ShieldCheck size={16} color="#785927" style={{ flexShrink: 0 }} />
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Biometric Face Recognition</span>
                </span>
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '3px 9px',
                  borderRadius: '999px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  background: hasFace ? 'rgba(5, 150, 105, 0.12)' : 'rgba(217, 119, 6, 0.12)',
                  color: hasFace ? '#047857' : '#b45309',
                  border: `1px solid ${hasFace ? 'rgba(5, 150, 105, 0.28)' : 'rgba(217, 119, 6, 0.28)'}`,
                }}>
                  {hasFace ? 'FACE ENROLLED' : 'NOT ENROLLED'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCaptureStudent(targetStudent);
                  setShowWebcamModal(true);
                }}
                className="active-haptic"
                style={{
                  padding: '11px 16px',
                  borderRadius: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  width: '100%',
                  background: 'linear-gradient(145deg, #2563eb 0%, #1d4ed8 100%)',
                  border: '1px solid rgba(147, 197, 253, 0.55)',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  boxShadow: '0 8px 22px rgba(37, 99, 235, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
                }}
              >
                <Camera size={16} color="#ffffff" />
                <span style={{ color: '#ffffff' }}>{hasFace ? 'Scan & Update Face Photo' : 'Scan & Enroll Face Photo'}</span>
              </button>
            </div>

            {/* Actions Footer (shown when an edit section is expanded) */}
            {openDetailSection !== null && (
              <div className="golden-os-action-row" style={{ paddingTop: '4px' }}>
                <button
                  type="button"
                  onClick={() => setOpenDetailSection(null)}
                  className="golden-os-feedback-filter-btn"
                  style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="golden-os-primary-action"
                  style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.86rem', fontWeight: 700, justifyContent: 'center' }}
                >
                  <span>Save Changes</span>
                </button>
              </div>
            )}
          </form>
      </div>
    );
  })() : null;

  if (!isDesktopSplit) {
    if (registerFormContent) return registerFormContent;
    if (showEditStudentModal && editingStudent && detailContent) return detailContent;
  }

  /* ===== MAIN GOLDEN GATE STUDENT DIRECTORY VIEW ===== */
  const listContent = (
    <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', boxSizing: 'border-box' }}>
      {/* Filters & Register Action (Half-Half 2-Row Grid) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
        <div className="students-half-row">
          <div style={{ position: 'relative', minWidth: 0, width: '100%' }}>
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '34px', background: '#ffffff', width: '100%', minWidth: 0, boxSizing: 'border-box' }}
              placeholder="Search student..."
              value={studentSearch}
              onChange={e => setStudentSearch(e.target.value)}
            />
            <Search size={14} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#8c7a5b', pointerEvents: 'none' }} />
          </div>

          <select
            className="form-input"
            aria-label="Filter students by semester"
            style={{ width: '100%', minWidth: 0, background: '#ffffff' }}
            value={studentSemesterFilter}
            onChange={e => setStudentSemesterFilter(e.target.value)}
          >
            <option value="">All Semesters</option>
            {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map(sem => (
              <option key={sem} value={sem}>Sem {sem}</option>
            ))}
          </select>
        </div>

        <div className={`students-half-row ${(userRole === 'admin' || userRole === 'teacher') && setShowAddModal ? '' : 'is-single'}`}>
          {userRole === 'admin' ? (
            <select
              className="form-input"
              style={{ width: '100%', minWidth: 0, background: '#ffffff' }}
              value={studentDeptFilter}
              onChange={e => setStudentDeptFilter(e.target.value)}
            >
              <option value="">All Departments</option>
              {departments.map(dept => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
          ) : userRole === 'teacher' ? (
            <span className="golden-os-badge-muted" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '7px 10px', fontSize: '0.76rem', width: '100%', minWidth: 0, boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <BookOpen size={14} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{currentUser?.details?.subject_name || 'My Subject'}</span>
            </span>
          ) : null}

          {(userRole === 'admin' || userRole === 'teacher') && setShowAddModal && (
            <button
              type="button"
              onClick={handleOpenRegisterPage}
              disabled={serverWarmingUp}
              className="golden-os-primary-action"
              style={{
                width: '100%',
                minWidth: 0,
                padding: '10px 10px',
                borderRadius: '11px',
                fontSize: '0.82rem',
                gap: '5px',
                justifyContent: 'center',
                whiteSpace: 'nowrap',
                opacity: serverWarmingUp ? 0.6 : 1,
                cursor: serverWarmingUp ? 'not-allowed' : 'pointer',
              }}
            >
              <Plus size={15} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{serverWarmingUp ? 'Connecting...' : 'Register Student'}</span>
            </button>
          )}
        </div>
      </div>

      {/* View Mode (Register | Cards) & Export / Print */}
      <div className="students-half-row">
        <div className="golden-os-segmented-control" style={{ display: 'flex', padding: '3px', gap: '3px', width: '100%', minWidth: 0 }}>
          <button
            type="button"
            className={`golden-os-segment-btn ${studentViewMode === 'register' ? 'is-active' : ''}`}
            onClick={() => setStudentViewMode('register')}
            style={{ flex: 1, padding: '6px 8px', fontSize: '0.78rem', fontWeight: 700 }}
          >
            Register
          </button>
          <button
            type="button"
            className={`golden-os-segment-btn ${studentViewMode === 'cards' ? 'is-active' : ''}`}
            onClick={() => setStudentViewMode('cards')}
            style={{ flex: 1, padding: '6px 8px', fontSize: '0.78rem', fontWeight: 700 }}
          >
            Cards
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, width: '100%' }}>
          <button
            type="button"
            onClick={exportStudentsCSV}
            className="golden-os-primary-action"
            style={{ flex: 1, minWidth: 0, padding: '7px 8px', borderRadius: '10px', fontSize: '0.76rem', gap: '4px', justifyContent: 'center', whiteSpace: 'nowrap' }}
          >
            <Download size={13} style={{ flexShrink: 0 }} />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="golden-os-feedback-filter-btn"
            style={{ flex: 1, minWidth: 0, padding: '7px 8px', borderRadius: '10px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px', whiteSpace: 'nowrap' }}
            title="Print Student Register"
          >
            <Printer size={13} style={{ flexShrink: 0 }} />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Student Master Register or Cards View */}
      {visibleStudents.length === 0 ? (
        <div className="golden-os-inset-card" style={{ padding: '36px 16px', alignItems: 'center', textAlign: 'center', gap: '10px' }}>
          <BookOpen size={30} style={{ color: '#9c8b6e' }} />
          <span style={{ fontWeight: 700, color: '#2b2112', fontSize: '0.92rem' }}>No registered students found</span>
          <span style={{ fontSize: '0.78rem', color: '#6b5b3e' }}>Tap Register Student to enroll a new student profile.</span>
        </div>
      ) : studentViewMode === 'register' ? (
        <div className="monthly-register-card">
          <div className="monthly-register-meta-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 800, fontSize: '0.84rem' }}>
                Student Register · {visibleStudents.length} Students
              </span>
              <span className="monthly-register-held-pill">
                {enrolledFaceCount}/{visibleStudents.length} Face Enrolled
              </span>
            </div>
            <span className="monthly-register-swipe-hint">Swipe ↔</span>
          </div>

          <div className="monthly-register-table-wrap">
            <table className="monthly-register-table student-master-register-table">
              <thead>
                <tr>
                  <th className="monthly-register-sticky col-roll">Roll</th>
                  <th className="monthly-register-sticky col-name">Student Name</th>
                  <th>Dept</th>
                  <th>Sem</th>
                  <th>Course / Batch</th>
                  <th>Face ID</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>ID</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleStudents.map(student => {
                  const isSelected = isDesktopSplit && !showAddModal && activeDetailStudent?.id === student.id;
                  const hasFace = Boolean(student.photo && student.photo !== 'no');
                  return (
                    <tr
                      key={student.id}
                      className={`student-reg-row ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => handleOpenStudentDetail(student)}
                    >
                      <td className="monthly-register-sticky col-roll">{student.roll || '—'}</td>
                      <td className="monthly-register-sticky col-name">
                        <div className="student-reg-name-cell">
                          <UserAvatar user={student} name={student.name} fallback="ST" size={24} style={{ fontSize: '0.62rem', flexShrink: 0 }} />
                          <button
                            type="button"
                            className="monthly-register-name-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenStudentDetail(student);
                            }}
                            title={student.name}
                          >
                            {student.name}
                          </button>
                        </div>
                      </td>
                      <td className="student-reg-cell-muted">{student.dep || '—'}</td>
                      <td className="student-reg-cell-muted">{student.semester || '—'}</td>
                      <td className="student-reg-cell-muted">
                        {student.course || 'B.Tech'}{student.year ? ` · ${student.year}` : ''}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`student-reg-face-pill ${hasFace ? 'is-enrolled' : 'is-pending'}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if ((userRole === 'admin' || userRole === 'teacher') && setCaptureStudent && setShowWebcamModal) {
                              setCaptureStudent(student);
                              setShowWebcamModal(true);
                            } else {
                              handleOpenStudentDetail(student);
                            }
                          }}
                          title={hasFace ? 'Face Enrolled (Click to update)' : 'Face Not Enrolled (Click to scan)'}
                        >
                          {hasFace ? 'Enrolled' : 'Pending'}
                        </button>
                      </td>
                      <td className="student-reg-cell-muted">{student.phone || '—'}</td>
                      <td className="student-reg-cell-muted" style={{ maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {student.email || '—'}
                      </td>
                      <td className="student-reg-cell-muted">#{student.id}</td>
                      <td>
                        <button
                          type="button"
                          className="student-reg-edit-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenStudentDetail(student);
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

          <div className="monthly-register-legend">
            <span><i className="student-reg-face-pill is-enrolled">Enrolled</i> Biometric Ready</span>
            <span><i className="student-reg-face-pill is-pending">Pending</i> Tap to Scan Face</span>
            <span style={{ marginLeft: 'auto', opacity: 0.85 }}>Tap any row to edit</span>
          </div>
        </div>
      ) : (
        <div className="golden-os-list-shell">
          {visibleStudents.map(student => {
            const isSelected = isDesktopSplit && !showAddModal && activeDetailStudent?.id === student.id;
            return (
              <button
                key={student.id}
                type="button"
                className={`golden-os-list-row ${isSelected ? 'is-selected' : ''}`}
                onClick={() => handleOpenStudentDetail(student)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                  <UserAvatar user={student} name={student.name} fallback="ST" />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#25231f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {student.name}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#6b5b3e', fontWeight: 600, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      Roll {student.roll} · {student.dep || 'Unassigned'}
                    </div>
                  </div>
                </div>

                <ChevronRight size={16} color="#8c734b" style={{ flexShrink: 0 }} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  if (isDesktopSplit) {
    return (
      <div className="desktop-split-view">
        <div className="desktop-split-left">{listContent}</div>
        <div className="desktop-split-right">
          {registerFormContent || detailContent || (
            <div className="golden-os-inset-card" style={{ padding: '40px 20px', alignItems: 'center', textAlign: 'center', gap: '8px' }}>
              <BookOpen size={28} style={{ color: '#9c8b6e' }} />
              <span style={{ fontWeight: 700, color: '#2b2112', fontSize: '0.92rem' }}>Select a student</span>
              <span style={{ fontSize: '0.78rem', color: '#6b5b3e' }}>Click any student on the left to view or edit details, or click Register Student.</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return listContent;
}
