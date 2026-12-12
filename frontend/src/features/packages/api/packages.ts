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
  day_of_week: DayOfWeek[]
  alternating_weeks: boolean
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
  day_of_week: DayOfWeek[]
  alternating_weeks: boolean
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
  day_of_week: DayOfWeek[]
  alternating_weeks: boolean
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

export function normalizePackageDays(days: DayOfWeek[] | string | undefined): DayOfWeek[] {
  if (Array.isArray(days)) return days
  if (typeof days === 'string' && days.trim()) {
    try {
      const parsed = JSON.parse(days)
      if (Array.isArray(parsed)) return parsed as DayOfWeek[]
    } catch {
      return [days.trim() as DayOfWeek]
    }
  }
  return []
}

export function formatPackageSchedule(
  daysInput: DayOfWeek[] | string | undefined,
  startTime: string,
  alternatingWeeks: boolean | undefined,
  t: (key: string, params?: Record<string, unknown>) => string,
  locale: string,
): string {
  const days = normalizePackageDays(daysInput)
  const separator = locale === 'fa' ? '، ' : ', '
  const dayLabel = days.map((day) => t(`student.packages.days.${day}`)).join(separator)
  if (alternatingWeeks) {
    return t('student.packages.biweeklySchedule', {
      days: dayLabel,
      time: startTime,
    })
  }
  return t('student.packages.weeklySchedule', {
    day: dayLabel,
    time: startTime,
  })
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

export function previewPackageSessionDates(params: {
  day_of_week: DayOfWeek[]
  start_time: string
  total_sessions: number
  alternating_weeks: boolean
  limit?: number
}): string[] {
  const days = normalizePackageDays(params.day_of_week)
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(params.start_time.trim())
  if (days.length === 0 || !match) return []

  const dayMap: Record<DayOfWeek, number> = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
  }
  const targetDows = new Set(days.map((d) => dayMap[d]))
  const hour = Number(match[1])
  const minute = Number(match[2])
  const limit = Math.min(Math.max(1, params.total_sessions || 1), params.limit ?? 4)
  const offsetMs = 210 * 60_000
  const localRef = new Date(Date.now() + offsetMs)
  const localRefMs = localRef.getTime()
  const out: string[] = []
  let firstMatchOffset: number | null = null

  for (let dayOffset = 0; dayOffset <= 120 && out.length < limit; dayOffset += 1) {
    const sessionLocalMs = Date.UTC(
      localRef.getUTCFullYear(),
      localRef.getUTCMonth(),
      localRef.getUTCDate() + dayOffset,
      hour,
      minute,
      0,
      0,
    )
    if (sessionLocalMs <= localRefMs) continue
    if (!targetDows.has(new Date(sessionLocalMs).getUTCDay())) continue
    if (firstMatchOffset === null) firstMatchOffset = dayOffset
    const cycleWeek = Math.floor((dayOffset - firstMatchOffset) / 7)
    if (params.alternating_weeks && cycleWeek % 2 === 1) continue
    out.push(new Date(sessionLocalMs - offsetMs).toISOString())
  }
  return out
}

export function fetchStudentEnrollments(): Promise<TermEnrollment[]> {
  return http.get<TermEnrollment[]>('/api/v1/student/enrollments')
}
