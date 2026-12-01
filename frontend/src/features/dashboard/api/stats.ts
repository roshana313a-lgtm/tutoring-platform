import { http } from '../../../shared/api/http'

export interface AdminStats {
  pending_instructors: number
  total_users: number
  active_classes: number
  open_complaints: number
}

export interface InstructorStats {
  today_classes: number
  pending_grading: number
  total_students: number
}

export interface StudentStats {
  upcoming_classes: number
  pending_homework: number
  average_grade: number
  completed_classes?: number
  weak_areas_count?: number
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
