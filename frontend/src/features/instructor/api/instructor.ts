import { getStoredToken, http } from '../../../shared/api/http'
import type { AvailabilitySlot } from '../../instructors/api/instructors'
import type {
  AttendanceStatus,
  BookingStatus,
  ClassMaterial,
  HomeworkStatus,
  SessionStatus,
  SkillKey,
  StudentEvaluation as EvaluationRecord,
  StudentWeakArea as WeakAreaRecord,
} from '../../student/api/student'

export interface InstructorBooking {
  id: string
  student_id: string
  instructor_id: string
  slot_id: string
  enrollment_id?: string | null
  package_title?: string | null
  start_at: string
  end_at: string
  is_trial: boolean
  note: string
  status: BookingStatus | 'cancelled_by_instructor' | 'no_show_student' | 'no_show_instructor'
  session_status: SessionStatus
  attendance: AttendanceStatus
  attendance_dispute_reason: string | null
  join_url: string
  recording_url: string | null
  materials: ClassMaterial[]
  student_name: string
  student_email: string
  student_avatar_url: string
  student_level: string
  student_goal: string
  created_at: string
}

export interface TimeOffBlock {
  id: string
  instructor_id: string
  start_at: string
  end_at: string
  reason: string
  created_at: string
}

export interface InstructorStudentRosterItem {
  id: string
  full_name: string
  email: string
  avatar_url: string
  current_level: string
  cefr_level: string
  learning_goal: string
  completed_classes: number
  upcoming_classes: number
  homework_count: number
  average_score: number | null
  active_weak_areas: number
  private_note: string
  evaluations: EvaluationRecord[]
  weak_areas: WeakAreaRecord[]
}

export interface ClassMessage {
  id: string
  instructor_id: string
  student_id: string
  sender_id: string
  sender_role: 'student' | 'instructor' | 'admin'
  body: string
  created_at: string
}

export interface InstructorHomeworkItem {
  id: string
  student_id: string
  instructor_id: string
  booking_id: string | null
  title: string
  instructions: string
  language: string
  due_at: string
  status: HomeworkStatus | 'draft' | 'returned_for_revision'
  attachment_name: string | null
  submission_text: string
  submission_file_name: string | null
  submitted_at: string | null
  grade: number | null
  max_grade: number
  feedback: string
  student_name: string
  created_at: string
}

export interface HomeworkTemplate {
  id: string
  instructor_id: string
  title: string
  instructions: string
  language: string
  max_grade: number
  rubric_notes: string
  created_at: string
}

export interface InstructorEvaluationItem extends EvaluationRecord {
  student_name: string
}

export interface InstructorWeakAreaItem extends WeakAreaRecord {
  student_name: string
}

export interface InstructorReviewItem {
  id: string
  booking_id: string
  instructor_id: string
  student_id: string
  student_name: string
  rating: number
  comment: string
  created_at: string
  moderation_request: {
    id: string
    review_id: string
    reason: string
    status: 'pending' | 'resolved'
    created_at: string
  } | null
}

export interface InstructorReviewsPayload {
  average_rating: number | null
  review_count: number
  reviews: InstructorReviewItem[]
  earnings: {
    completed_sessions: number
    hourly_rate: number
    gross_amount: number
    commission_rate: number
    commission_amount: number
    net_amount: number
    currency: string
  }
}

export function fetchInstructorSlots(): Promise<AvailabilitySlot[]> {
  return http.get<AvailabilitySlot[]>('/api/v1/instructor/slots')
}

export function createInstructorSlot(payload: {
  start_at: string
  end_at: string
  repeat_weeks?: number
}): Promise<AvailabilitySlot[]> {
  return http.post<AvailabilitySlot[]>('/api/v1/instructor/slots', payload)
}

export function deleteInstructorSlot(slotId: string): Promise<{ ok: boolean; id: string }> {
  return http.delete<{ ok: boolean; id: string }>(`/api/v1/instructor/slots/${slotId}`)
}

export function fetchInstructorTimeOff(): Promise<TimeOffBlock[]> {
  return http.get<TimeOffBlock[]>('/api/v1/instructor/time-off')
}

export function createInstructorTimeOff(payload: {
  start_at: string
  end_at: string
  reason: string
  resolve_conflicts?: boolean
}): Promise<{ block: TimeOffBlock; notified_conflicts: number }> {
  return http.post<{ block: TimeOffBlock; notified_conflicts: number }>(
    '/api/v1/instructor/time-off',
    payload,
  )
}

export function deleteInstructorTimeOff(blockId: string): Promise<{ ok: boolean; id: string }> {
  return http.delete<{ ok: boolean; id: string }>(`/api/v1/instructor/time-off/${blockId}`)
}

export function fetchInstructorBookings(): Promise<InstructorBooking[]> {
  return http.get<InstructorBooking[]>('/api/v1/instructor/bookings')
}

export function updateBookingAttendance(
  bookingId: string,
  payload: { attendance: 'present' | 'late' | 'absent' | 'excused'; resolve_dispute?: boolean },
): Promise<InstructorBooking> {
  return http.patch<InstructorBooking>(`/api/v1/instructor/bookings/${bookingId}/attendance`, payload)
}

export function completeInstructorSession(
  bookingId: string,
  attendance?: 'present' | 'late' | 'absent' | 'excused',
): Promise<InstructorBooking> {
  return http.post<InstructorBooking>(`/api/v1/instructor/bookings/${bookingId}/complete`, {
    attendance,
  })
}

export function cancelInstructorBooking(bookingId: string): Promise<InstructorBooking> {
  return http.patch<InstructorBooking>(`/api/v1/instructor/bookings/${bookingId}/cancel`, {})
}

export function publishBookingMaterial(
  bookingId: string,
  payload: { title: string; kind: 'pdf' | 'slides' | 'audio'; summary?: string; recording_url?: string | null },
): Promise<InstructorBooking> {
  return http.post<InstructorBooking>(`/api/v1/instructor/bookings/${bookingId}/materials`, payload)
}

export function fetchInstructorStudents(): Promise<InstructorStudentRosterItem[]> {
  return http.get<InstructorStudentRosterItem[]>('/api/v1/instructor/students')
}

export function saveStudentPrivateNote(
  studentId: string,
  note: string,
): Promise<{ student_id: string; private_note: string }> {
  return http.put<{ student_id: string; private_note: string }>(
    `/api/v1/instructor/students/${studentId}/note`,
    { note },
  )
}

export function fetchStudentMessages(studentId: string): Promise<ClassMessage[]> {
  return http.get<ClassMessage[]>(`/api/v1/instructor/students/${studentId}/messages`)
}

export function sendStudentMessage(studentId: string, body: string): Promise<ClassMessage> {
  return http.post<ClassMessage>(`/api/v1/instructor/students/${studentId}/messages`, { body })
}

export function fetchInstructorHomework(): Promise<InstructorHomeworkItem[]> {
  return http.get<InstructorHomeworkItem[]>('/api/v1/instructor/homework')
}

export function createInstructorHomework(payload: {
  student_id: string
  booking_id?: string | null
  title: string
  instructions: string
  language: string
  due_at: string
  max_grade?: number
  status?: 'draft' | 'published'
  attachment_name?: string | null
}): Promise<InstructorHomeworkItem> {
  return http.post<InstructorHomeworkItem>('/api/v1/instructor/homework', payload)
}

export function publishDraftHomework(homeworkId: string): Promise<InstructorHomeworkItem> {
  return http.patch<InstructorHomeworkItem>(`/api/v1/instructor/homework/${homeworkId}/publish`, {})
}

export function gradeInstructorHomework(
  homeworkId: string,
  payload: { grade: number; feedback: string; action?: 'grade' | 'return_for_revision' },
): Promise<InstructorHomeworkItem> {
  return http.post<InstructorHomeworkItem>(`/api/v1/instructor/homework/${homeworkId}/grade`, payload)
}

export function fetchHomeworkTemplates(): Promise<HomeworkTemplate[]> {
  return http.get<HomeworkTemplate[]>('/api/v1/instructor/homework-templates')
}

export function createHomeworkTemplate(payload: {
  title: string
  instructions: string
  language: string
  max_grade?: number
  rubric_notes?: string
}): Promise<HomeworkTemplate> {
  return http.post<HomeworkTemplate>('/api/v1/instructor/homework-templates', payload)
}

export function deleteHomeworkTemplate(templateId: string): Promise<{ ok: boolean; id: string }> {
  return http.delete<{ ok: boolean; id: string }>(`/api/v1/instructor/homework-templates/${templateId}`)
}

export function fetchInstructorEvaluations(): Promise<InstructorEvaluationItem[]> {
  return http.get<InstructorEvaluationItem[]>('/api/v1/instructor/evaluations')
}

export function createInstructorEvaluation(payload: {
  student_id: string
  booking_id?: string | null
  title: string
  cefr_level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'
  score: number
  completed_topics: string[]
  skills: Record<SkillKey, number>
  summary: string
}): Promise<InstructorEvaluationItem> {
  return http.post<InstructorEvaluationItem>('/api/v1/instructor/evaluations', payload)
}

export function fetchInstructorWeakAreas(): Promise<InstructorWeakAreaItem[]> {
  return http.get<InstructorWeakAreaItem[]>('/api/v1/instructor/weak-areas')
}

export function createInstructorWeakArea(payload: {
  student_id: string
  title: string
  skill: SkillKey
  severity: 'high' | 'medium' | 'low'
  instructor_note: string
  recommended_practice: string
}): Promise<InstructorWeakAreaItem> {
  return http.post<InstructorWeakAreaItem>('/api/v1/instructor/weak-areas', payload)
}

export function deleteInstructorWeakArea(areaId: string): Promise<{ ok: boolean; id: string }> {
  return http.delete<{ ok: boolean; id: string }>(`/api/v1/instructor/weak-areas/${areaId}`)
}

export function fetchInstructorReviews(): Promise<InstructorReviewsPayload> {
  return http.get<InstructorReviewsPayload>('/api/v1/instructor/reviews')
}

export function submitReviewModerationRequest(
  reviewId: string,
  reason: string,
): Promise<{ id: string; review_id: string; reason: string; status: string }> {
  return http.post<{ id: string; review_id: string; reason: string; status: string }>(
    `/api/v1/instructor/reviews/${reviewId}/moderation-request`,
    { reason },
  )
}

export async function uploadInstructorResume(
  file: File,
): Promise<{ resume_file_name: string; url: string }> {
  const formData = new FormData()
  formData.append('file', file)
  return http.post<{ resume_file_name: string; url: string }>('/api/v1/uploads/resume', formData)
}

export async function downloadInstructorRecordsCsv(): Promise<void> {
  const token = getStoredToken()
  const res = await fetch('/api/v1/instructor/export/records', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) {
    throw new Error('Failed to export records')
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'instructor-academic-records.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
