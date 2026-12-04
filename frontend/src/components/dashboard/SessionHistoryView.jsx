import { useAuth } from '../../hooks/useAuth';
import useUI from '../../hooks/useUI';
import MonthlyAttendanceRegisterGrid from './MonthlyAttendanceRegisterGrid';

export default function SessionHistoryView({
  allLogs = [],
  students = [],
  departments = [],
  selectedSubjectId = '',
  logDeptFilter = '',
  setLogDeptFilter,
  logSearch = '',
  setLogSearch,
  onUpdateLogStatus,
  onSelectLog,
  subjects = [],
}) {
  const { userRole } = useAuth();
  const { playCyberSound } = useUI();

  return (
    <div
      key="sh-full-register"
      className="golden-os-page-bottom-safe"
      style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}
    >
      <MonthlyAttendanceRegisterGrid
        allLogs={allLogs}
        students={students}
        departments={departments}
        subjects={subjects}
        selectedSubjectId={selectedSubjectId}
        logDeptFilter={logDeptFilter}
        setLogDeptFilter={setLogDeptFilter}
        logSearch={logSearch}
        setLogSearch={setLogSearch}
        onSelectLog={onSelectLog}
        onUpdateLogStatus={onUpdateLogStatus}
        canEditAttendance={userRole === 'admin' || userRole === 'teacher'}
        playCyberSound={playCyberSound}
      />
    </div>
  );
}
