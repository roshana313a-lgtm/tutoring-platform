import { http } from '../../../shared/api/http'

export interface AdminStats {
  pending_instructors: number
  total_users: number
  active_classes: number
  open_complaints: number
  uptime_seconds?: number
  uptime_percent?: number
  active_users_count?: number
  total_revenue?: number
  currency?: string
}

export interface InstructorStats {
  today_classes: number
  pending_grading: number
  total_students: number
  upcoming_bookings?: Array<{
    id: string
    student_id: string
    student_name: string
    student_level: string
    student_goal: string
    start_at: string
    end_at: string
    is_trial: boolean
    note: string
    status: string
    session_status: string
    attendance: string
    join_url: string
  }>
  pending_homework_list?: Array<{
    id: string
    title: string
    student_name: string
    submitted_at: string | null
    status: string
    max_grade: number
  }>
  average_rating?: number | null
  review_count?: number
  completed_classes?: number
  hours_taught?: number
  gross_earnings?: number
  monthly_earnings?: number
  commission_rate?: number
  net_earnings?: number
  currency?: string
  open_slots_count?: number
  daily_classes_7d?: Array<{
    date: string
    count: number
  }>
  recent_reviews?: Array<{
    id: string
    student_name: string
    rating: number
    comment: string
    created_at: string
  }>
  rejection_reason?: string | null
  approval_checklist?: {
    has_profile_info: boolean
    has_resume: boolean
    has_rate_and_languages: boolean
    has_open_slots: boolean
  }
}

export interface StudentStats {
  upcoming_classes: number
  pending_homework: number
  average_grade: number
  completed_classes?: number
  weak_areas_count?: number
  course_progress_percent?: number
  weekly_study_hours?: Array<{
    date: string
    hours: number
  }>
  next_class?: {
    id: string
    instructor_id: string
    instructor_name: string
    instructor_avatar_url: string
    instructor_languages: string[]
    start_at: string
    end_at: string
    is_trial: boolean
    session_status: string
    join_url: string
  } | null
  recent_homework?: Array<{
    id: string
    title: string
    instructor_name: string
    due_at: string
    status: string
  }>
}

export function fetchAdminStats(): Promise<AdminStats> {
  return http.get<AdminStats>('/api/v1/dashboard/admin/stats')
}

export function fetchInstructorStats(): Promise<InstructorStats> {
  return http.get<InstructorStats>('/api/v1/dashboard/instructor/stats')
}

export function fetchStudentStats(): Promise<StudentStats> {
  return http.get<StudentStats>('/api/v1/dashboard/student/stats')
}
