import { http } from '../../../shared/api/http'
import type { StudentBooking } from '../../student/api/student'

export type DayOfWeek =
  | 'Saturday'
  | 'Sunday'
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'

export interface GeneratedTermSessionPreview {
  session_number: number
  start_at: string
  end_at: string
}

export interface TermPackage {
  id: string
  instructor_id: string
  instructor_name?: string
  instructor_avatar_url?: string
  instructor_languages?: string[]
  title: string
  total_sessions: number
  price: number
  duration_minutes: number
  day_of_week: DayOfWeek
  start_time: string
  is_active: boolean
  enrolled_count?: number
  preview_dates?: GeneratedTermSessionPreview[]
  created_at: string
}

export interface TermEnrollment {
  id: string
  student_id: string
  package_id: string
  status: 'active' | 'completed' | 'cancelled'
  amount_paid: number
  payment_reference: string
  created_at: string
  package?: TermPackage | null
  instructor_name?: string
}

export interface InstructorPackageEnrollment {
  id: string
  student_id: string
  package_id: string
  status: 'active' | 'completed' | 'cancelled'
  amount_paid: number
  payment_reference: string
  created_at: string
  package_title: string
  total_sessions: number
  day_of_week: string
  start_time: string
  student_name: string
  student_email: string
}

export interface InstructorPackagesPayload {
  packages: TermPackage[]
  enrollments: InstructorPackageEnrollment[]
}

export interface CreatePackagePayload {
  title: string
  total_sessions: number
  price: number
  duration_minutes: number
  day_of_week: DayOfWeek
  start_time: string
}

export interface EnrollPackagePayload {
  payment_method?: 'online_gateway' | 'wallet_credit'
  note?: string
}

export interface EnrollPackageResponse {
  enrollment: TermEnrollment
  package: TermPackage
  classes: StudentBooking[]
  payment: {
    status: 'paid'
    method: string
    amount: number
    reference: string
  }
}

export function fetchPublicPackages(instructorId?: string): Promise<TermPackage[]> {
  const query = instructorId ? `?instructor_id=${encodeURIComponent(instructorId)}` : ''
  return http.get<TermPackage[]>(`/api/v1/packages${query}`)
}

export function fetchInstructorPackages(): Promise<InstructorPackagesPayload> {
  return http.get<InstructorPackagesPayload>('/api/v1/instructor/packages')
}

export function createInstructorPackage(payload: CreatePackagePayload): Promise<TermPackage> {
  return http.post<TermPackage>('/api/v1/packages', payload)
}

export function enrollInPackage(
  packageId: string,
  payload: EnrollPackagePayload = {},
): Promise<EnrollPackageResponse> {
  return http.post<EnrollPackageResponse>(
    `/api/v1/packages/${encodeURIComponent(packageId)}/enroll`,
    payload,
  )
}

export function fetchStudentEnrollments(): Promise<TermEnrollment[]> {
  return http.get<TermEnrollment[]>('/api/v1/student/enrollments')
}
