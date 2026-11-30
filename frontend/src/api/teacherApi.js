/**
 * Teacher Domain API Module
 */
import { apiGet, apiPost, apiPut, apiDelete } from './client.js';

export const teacherApi = {
  /**
   * List all teachers/users (/users)
   */
  async listTeachers(token, role = null) {
    const path = role ? `/users?role=${encodeURIComponent(role)}` : '/users';
    return apiGet(path, { token });
  },

  /**
   * Add a new teacher (/users)
   */
  async createTeacher(token, teacherData) {
    return apiPost('/users', teacherData, { token });
  },

  /**
   * Update existing teacher (/users/{id})
   */
  async updateTeacher(token, id, teacherData) {
    return apiPut(`/users/${id}`, teacherData, { token });
  },

  /**
   * Approve a pending self-registered teacher (/users/{id}/approve)
   */
  async approveTeacher(token, id) {
    return apiPost(`/users/${id}/approve`, {}, { token });
  },

  /**
   * Assign one or more subjects to a teacher (/teachers/assign-subjects)
   */
  async assignSubjects(token, teacherId, subjectIds) {
    return apiPost('/teachers/assign-subjects', { teacher_id: teacherId, subject_ids: subjectIds }, { token });
  },

  /**
   * Unassign a subject from a teacher (/teachers/{teacherId}/assign-subjects/{subjectId})
   */
  async unassignSubject(token, teacherId, subjectId) {
    return apiDelete(`/teachers/${teacherId}/assign-subjects/${subjectId}`, { token });
  },

  /**
   * Delete teacher record (/users/{id})
   */
  async deleteTeacher(token, id) {
    return apiDelete(`/users/${id}`, { token });
  },

  /**
   * Update teacher self profile (/users/me)
   */
  async updateSelf(token, profileData) {
    return apiPut('/users/me', profileData, { token });
  },

  /**
   * Toggle admin privilege status (/users/{id})
   */
  async toggleAdminStatus(token, id, userData) {
    return apiPut(`/users/${id}`, userData, { token });
  }
};

export default teacherApi;
