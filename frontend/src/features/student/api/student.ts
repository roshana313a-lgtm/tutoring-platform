import { http } from '../../../shared/api/http'

export type BookingStatus =
  | 'confirmed'
  | 'cancelled_by_student'
  | 'cancelled_by_instructor'
  | 'cancelled_by_admin'
  | 'no_show_student'
  | 'no_show_instructor'
  | 'rescheduled'
  | 'completed'

export type SessionStatus = 'scheduled' | 'ready' | 'in_progress' | 'completed' | 'cancelled'
export type AttendanceStatus = 'pending' | 'present' | 'late' | 'absent' | 'excused'
export type HomeworkStatus =
  | 'published'
  | 'submitted'
  | 'late_submitted'
  | 'graded'
  | 'returned_for_revision'
  | 'overdue'
export type SkillKey =
  | 'speaking'
  | 'listening'
  | 'reading'
  | 'writing'
  | 'grammar'
  | 'vocabulary'

export interface ClassMaterial {
  id: string
  title: string
  kind: 'pdf' | 'slides' | 'audio'
  summary: string
}

export interface SessionReview {
  id: string
  booking_id: string
  instructor_id: string
  student_id: string
  student_name: string
  rating: number
  comment: string
  created_at: string
}

export interface StudentBooking {
  id: string
  student_id: string
  instructor_id: string
  instructor_name: string
  instructor_avatar_url: string
  instructor_languages: string[]
  instructor_rate: number
  slot_id: string
  enrollment_id?: string | null
  package_title?: string | null
  start_at: string
  end_at: string
  is_trial: boolean
  note: string
  status: BookingStatus
  session_status: SessionStatus
  attendance: AttendanceStatus
  attendance_dispute_reason: string | null
  join_url: string
  recording_url: string | null
  materials: ClassMaterial[]
  review: SessionReview | null
  created_at: string
}

export interface StudentHomework {
  id: string
  student_id: string
  instructor_id: string
  instructor_name: string
  booking_id: string | null
  title: string
  instructions: string
  language: string
  due_at: string
  status: HomeworkStatus
  attachment_name: string | null
  submission_text: string
  submission_file_name: string | null
  submitted_at: string | null
  grade: number | null
  max_grade: number
  feedback: string
  created_at: string
}

export interface StudentEvaluation {
  id: string
  student_id: string
  instructor_id: string
  instructor_name: string
  booking_id: string | null
  title: string
  completed_topics: string[]
  score: number
  cefr_level: string
  skills: Record<SkillKey, number>
  summary: string
  created_at: string
}

export interface StudentWeakArea {
  id: string
  student_id: string
  instructor_id: string
  instructor_name: string
  title: string
  skill: SkillKey
  severity: 'high' | 'medium' | 'low'
  instructor_note: string
  recommended_practice: string
  completed: boolean
  created_at: string
}

export interface StudentProgress {
  current_level: string
  learning_goal: string
  cefr_level: string
  overall_score: number
  completed_sessions: number
  attendance_summary: {
    present: number
    late: number
    absent: number
    excused: number
  }
  skills: Record<SkillKey, number>
  evaluations: StudentEvaluation[]
  weak_areas: StudentWeakArea[]
}

export interface NotificationItem {
  id: string
  user_id: string
  title: string
  message: string
  type: 'booking' | 'homework' | 'grade' | 'support' | 'system'
  link: string
  is_read: boolean
  created_at: string
}

export interface StudentClassMessage {
  id: string
  instructor_id: string
  student_id: string
  sender_id: string
  sender_role: 'student' | 'instructor'
  body: string
  created_at: string
}

export function fetchStudentBookings(): Promise<StudentBooking[]> {
  return http.get<StudentBooking[]>('/api/v1/student/bookings')
}

export function createBooking(payload: {
  instructor_id: string
  slot_id: string
  is_trial?: boolean
  note?: string
}): Promise<StudentBooking> {
  return http.post<StudentBooking>('/api/v1/student/bookings', payload)
}

export function cancelBooking(bookingId: string): Promise<StudentBooking> {
  return http.patch<StudentBooking>(`/api/v1/student/bookings/${encodeURIComponent(bookingId)}/cancel`, {})
}

export function rescheduleBooking(
  bookingId: string,
  payload: { new_slot_id: string; reason?: string },
): Promise<StudentBooking> {
  return http.patch<StudentBooking>(
    `/api/v1/student/bookings/${encodeURIComponent(bookingId)}/reschedule`,
    payload,
  )
}

export function completeBookingSession(bookingId: string): Promise<StudentBooking> {
  return http.post<StudentBooking>(
    `/api/v1/student/bookings/${encodeURIComponent(bookingId)}/complete`,
    {},
  )
}

export function submitBookingReview(
  bookingId: string,
  payload: { rating: number; comment: string },
): Promise<SessionReview> {
  return http.post<SessionReview>(
    `/api/v1/student/bookings/${encodeURIComponent(bookingId)}/review`,
    payload,
  )
}

export function disputeAttendance(
  bookingId: string,
  reason: string,
): Promise<StudentBooking> {
  return http.post<StudentBooking>(
    `/api/v1/student/bookings/${encodeURIComponent(bookingId)}/attendance-dispute`,
    { reason },
  )
}

export function fetchStudentHomework(): Promise<StudentHomework[]> {
  return http.get<StudentHomework[]>('/api/v1/student/homework')
}

export function submitHomework(
  homeworkId: string,
  payload: { submission_text: string; file_name?: string | null },
): Promise<StudentHomework> {
  return http.post<StudentHomework>(
    `/api/v1/student/homework/${encodeURIComponent(homeworkId)}/submit`,
    payload,
  )
}

export function fetchStudentProgress(): Promise<StudentProgress> {
  return http.get<StudentProgress>('/api/v1/student/progress')
}

export function toggleWeakAreaPractice(areaId: string): Promise<StudentWeakArea> {
  return http.post<StudentWeakArea>(
    `/api/v1/student/weak-areas/${encodeURIComponent(areaId)}/practice-toggle`,
    {},
  )
}

export function toggleFavoriteInstructor(
  instructorId: string,
  favorite: boolean,
): Promise<{ instructor_id: string; is_favorite: boolean }> {
  const path = `/api/v1/student/favorites/${encodeURIComponent(instructorId)}`
  return favorite ? http.post(path, {}) : http.delete(path)
}

export function fetchNotifications(): Promise<NotificationItem[]> {
  return http.get<NotificationItem[]>('/api/v1/notifications')
}

export function markNotificationRead(id: string): Promise<NotificationItem> {
  return http.patch<NotificationItem>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {})
}

export function markAllNotificationsRead(): Promise<{ ok: boolean }> {
  return http.post<{ ok: boolean }>('/api/v1/notifications/read-all', {})
}

export function fetchStudentInstructorMessages(
  instructorId: string,
): Promise<StudentClassMessage[]> {
  return http.get<StudentClassMessage[]>(
    `/api/v1/student/instructors/${encodeURIComponent(instructorId)}/messages`,
  )
}

export function sendStudentInstructorMessage(
  instructorId: string,
  body: string,
): Promise<StudentClassMessage> {
  return http.post<StudentClassMessage>(
    `/api/v1/student/instructors/${encodeURIComponent(instructorId)}/messages`,
    { body },
  )
}
