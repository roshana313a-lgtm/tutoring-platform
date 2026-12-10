import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { getDb } from '../backend/db.js'
import {
  findScheduleConflicts,
  generateTermClassDates,
  intervalsOverlap,
  normalizeDaysOfWeek,
  parseStartTime,
  type DayOfWeek,
  type ScheduleConflict,
  type ScheduleInterval,
} from '../shared/termSchedule.js'

export type CoreUserRole = 'student' | 'instructor' | 'admin'
export type UserRole = CoreUserRole | (string & {})
export type ComplaintStatus = 'open' | 'in_progress' | 'resolved'
export type BookingStatus =
  | 'confirmed'
  | 'cancelled_by_student'
  | 'cancelled_by_instructor'
  | 'cancelled_by_admin'
  | 'rescheduled'
  | 'completed'
  | 'no_show_student'
  | 'no_show_instructor'
export type SessionStatus = 'scheduled' | 'ready' | 'in_progress' | 'completed' | 'cancelled'
export type AttendanceStatus = 'pending' | 'present' | 'late' | 'absent' | 'excused'
export type ReviewModerationStatus = 'published' | 'hidden' | 'rejected'
export type TaxonomyKind = 'language' | 'level' | 'subject'
export type HomeworkStatus =
  | 'draft'
  | 'published'
  | 'submitted'
  | 'late_submitted'
  | 'graded'
  | 'returned_for_revision'
  | 'overdue'
export type NotificationType = 'booking' | 'homework' | 'grade' | 'support' | 'system'

export interface TeachingHistoryEntry {
  id: string
  title: string
  institution: string
  period: string
  description: string
  auto_generated?: boolean
}

export interface TimeOffBlock {
  id: string
  instructor_id: string
  start_at: string
  end_at: string
  reason: string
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

export interface ClassMessage {
  id: string
  instructor_id: string
  student_id: string
  sender_id: string
  sender_role: UserRole
  body: string
  created_at: string
}

export interface ReviewModerationRequest {
  id: string
  review_id: string
  instructor_id: string
  reason: string
  status: 'pending' | 'resolved'
  admin_note?: string
  resolved_at?: string | null
  created_at: string
}

export interface UserRecord {
  id: string
  email: string
  hashed_password: string
  role: UserRole
  roles: string[]
  permissions: string[]
  created_at: string
  full_name: string
  phone_number: string
  avatar_url: string
  timezone: string
  bio: string
  years_of_experience: number
  current_level: string
  date_of_birth: string | null
  education_level: string
  short_summary: string
  hourly_rate: number
  teaching_languages: string[]
  learning_goal: string
  resume_file_name: string
  certifications: string[]
  teaching_history: TeachingHistoryEntry[]
  rejection_reason: string | null
  is_approved: boolean
  is_active: boolean
}

export interface UserResponse {
  id: string
  email: string
  role: UserRole
  roles: string[]
  permissions: string[]
  created_at: string
  full_name: string
  phone_number: string
  avatar_url: string
  timezone: string
  bio: string
  years_of_experience: number
  current_level: string
  date_of_birth: string | null
  education_level: string
  short_summary: string
  hourly_rate: number
  teaching_languages: string[]
  learning_goal: string
  resume_file_name: string
  certifications: string[]
  teaching_history: TeachingHistoryEntry[]
  rejection_reason: string | null
  is_approved: boolean
  is_active: boolean
}

export interface RoleRecord {
  id: string
  code: string
  name_fa: string
  name_en: string
  description: string
  is_system: boolean
  permissions: string[]
  user_count: number
  created_at: string
}

export interface PermissionRecord {
  id: string
  code: string
  module: string
  label_fa: string
  label_en: string
}

export interface ComplaintRecord {
  id: string
  user_id: string
  subject: string
  description: string
  status: ComplaintStatus
  admin_reply: string
  internal_note: string
  assigned_to: string | null
  responded_at: string | null
  created_at: string
}

export interface AvailabilitySlot {
  id: string
  instructor_id: string
  start_at: string
  end_at: string
  is_booked: boolean
  booked_by_booking_id: string | null
}

export interface ClassMaterial {
  id: string
  title: string
  kind: 'pdf' | 'slides' | 'audio'
  summary: string
}

export interface ReviewRecord {
  id: string
  booking_id: string
  instructor_id: string
  student_id: string
  student_name: string
  rating: number
  comment: string
  moderation_status: ReviewModerationStatus
  moderation_reason: string | null
  moderated_at: string | null
  created_at: string
}

export interface AuditEventRecord {
  id: string
  actor_id: string
  actor_email: string
  actor_role: UserRole
  action: string
  entity_type: string
  entity_id: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string
  created_at: string
}

export interface BookingHistoryEntry {
  id: string
  booking_id: string
  action: string
  previous_value: string
  new_value: string
  actor_id: string
  actor_email: string
  reason: string
  created_at: string
}

export interface TaxonomyItem {
  id: string
  kind: TaxonomyKind
  code: string
  label_fa: string
  label_en: string
  active: boolean
  created_at: string
}

export interface SmtpSettingsInternal {
  host: string
  port: number
  username: string
  password: string
  sender_name: string
  sender_email: string
  use_tls: boolean
  last_test_at: string | null
  last_test_status: string | null
}

export interface PaymentSettingsInternal {
  provider: 'zarinpal' | 'idpay' | 'stripe' | 'manual'
  merchant_id: string
  secret_key: string
  webhook_secret: string
  currency: string
  enabled_methods: string[]
  sandbox_mode: boolean
}

export interface PolicyRetentionSettings {
  late_submission_policy: 'allow_marked_late' | 'block_after_deadline'
  refund_policy: 'full_within_window' | 'credit_only' | 'manual_review'
  booking_horizon_days: number
  retention_accounts_days: number
  retention_audit_days: number
  retention_recordings_days: number
}

export interface NotificationTemplate {
  key: string
  title_fa: string
  title_en: string
  channel_email: boolean
  channel_in_app: boolean
  subject_fa: string
  body_fa: string
}

export type EnrollmentStatus = 'active' | 'completed' | 'cancelled'

export interface PackageRecord {
  id: string
  instructor_id: string
  title: string
  total_sessions: number
  price: number
  duration_minutes: number
  day_of_week: DayOfWeek[]
  start_time: string
  alternating_weeks: boolean
  is_active: boolean
  created_at: string
}

export interface EnrollmentRecord {
  id: string
  student_id: string
  package_id: string
  status: EnrollmentStatus
  amount_paid: number
  payment_reference: string
  created_at: string
}

export interface BookingRecord {
  id: string
  student_id: string
  instructor_id: string
  slot_id: string
  enrollment_id?: string | null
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
  created_at: string
}

export interface HomeworkRecord {
  id: string
  student_id: string
  instructor_id: string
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

export interface EvaluationRecord {
  id: string
  student_id: string
  instructor_id: string
  booking_id: string | null
  title: string
  completed_topics: string[]
  score: number
  cefr_level: string
  skills: {
    speaking: number
    listening: number
    reading: number
    writing: number
    grammar: number
    vocabulary: number
  }
  summary: string
  created_at: string
}

export interface WeakAreaRecord {
  id: string
  student_id: string
  instructor_id: string
  title: string
  skill: 'speaking' | 'listening' | 'reading' | 'writing' | 'grammar' | 'vocabulary'
  severity: 'high' | 'medium' | 'low'
  instructor_note: string
  recommended_practice: string
  completed: boolean
  created_at: string
}

export interface NotificationRecord {
  id: string
  user_id: string
  title: string
  message: string
  type: NotificationType
  link: string
  is_read: boolean
  created_at: string
}

export interface PlatformSettings {
  institute_name: string
  support_email: string
  default_class_duration: number
  min_cancellation_hours: number
  default_hourly_rate: number
  currency: string
  commission_rate: number
  enable_email_notifications: boolean
  maintenance_mode: boolean
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  institute_name: 'مؤسسه آموزش آنلاین',
  support_email: 'support@institute.com',
  default_class_duration: 60,
  min_cancellation_hours: 24,
  default_hourly_rate: 250000,
  currency: 'تومان',
  commission_rate: 10,
  enable_email_notifications: true,
  maintenance_mode: false,
}

export const DEFAULT_SMTP_SETTINGS: SmtpSettingsInternal = {
  host: 'smtp.institute.local',
  port: 587,
  username: 'noreply@institute.com',
  password: '',
  sender_name: 'مؤسسه آموزش آنلاین',
  sender_email: 'noreply@institute.com',
  use_tls: true,
  last_test_at: null,
  last_test_status: null,
}

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettingsInternal = {
  provider: 'zarinpal',
  merchant_id: '00000000-0000-0000-0000-000000000000',
  secret_key: '',
  webhook_secret: '',
  currency: 'تومان',
  enabled_methods: ['online_gateway', 'wallet_credit'],
  sandbox_mode: true,
}

export const DEFAULT_POLICY_SETTINGS: PolicyRetentionSettings = {
  late_submission_policy: 'allow_marked_late',
  refund_policy: 'full_within_window',
  booking_horizon_days: 30,
  retention_accounts_days: 730,
  retention_audit_days: 1095,
  retention_recordings_days: 180,
}

export const DEFAULT_NOTIFICATION_TEMPLATES: NotificationTemplate[] = [
  {
    key: 'booking_confirmed',
    title_fa: 'تأیید رزرو جلسه',
    title_en: 'Booking confirmed',
    channel_email: true,
    channel_in_app: true,
    subject_fa: 'جلسه آموزشی شما با {{instructor}} تأیید شد',
    body_fa: 'زمان جلسه: {{date}} — ورود از بخش کلاس‌های من در دسترس است.',
  },
  {
    key: 'instructor_approval',
    title_fa: 'تغییر وضعیت تأیید مدرس',
    title_en: 'Instructor verification decision',
    channel_email: true,
    channel_in_app: true,
    subject_fa: 'نتیجه بررسی پروفایل مدرس در {{institute}}',
    body_fa: 'وضعیت بررسی مدارک شما به‌روزرسانی شد: {{status}}',
  },
  {
    key: 'homework_graded',
    title_fa: 'ثبت نمره تکلیف',
    title_en: 'Homework graded',
    channel_email: true,
    channel_in_app: true,
    subject_fa: 'نمره تکلیف «{{title}}» منتشر شد',
    body_fa: 'برای مشاهده نمره و بازخورد مدرس به بخش تکالیف من مراجعه کنید.',
  },
  {
    key: 'complaint_reply',
    title_fa: 'پاسخ مدیر به تیکت پشتیبانی',
    title_en: 'Admin reply to support ticket',
    channel_email: true,
    channel_in_app: true,
    subject_fa: 'پاسخ جدید برای تیکت «{{subject}}»',
    body_fa: 'مدیر مؤسسه به تیکت شما پاسخ داد. برای جزئیات به بخش پشتیبانی مراجعه کنید.',
  },
]

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function getUserRoles(userId: string): string[] {
  const db = getDb()
  const rows = db
    .prepare(
      `SELECT r.code
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ?
       ORDER BY CASE r.code WHEN 'admin' THEN 1 WHEN 'instructor' THEN 2 WHEN 'student' THEN 3 ELSE 4 END, r.code ASC`,
    )
    .all(userId) as Array<{ code: string }>
  return rows.map((r) => r.code)
}

export function getUserPermissions(userId: string): string[] {
  const db = getDb()
  const rows = db
    .prepare(
      `SELECT DISTINCT p.code
       FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = ?
       ORDER BY p.code ASC`,
    )
    .all(userId) as Array<{ code: string }>
  return rows.map((r) => r.code)
}

export function userHasRole(userId: string, roleCode: string): boolean {
  const roles = getUserRoles(userId)
  if (roles.includes(roleCode)) return true
  const user = getUserById(userId)
  return user?.role === roleCode
}

export function userHasPermission(userId: string, permissionCode: string): boolean {
  return getUserPermissions(userId).includes(permissionCode)
}

interface RawUserRow {
  id: string
  email: string
  hashed_password: string
  role: string
  created_at: string
  full_name: string
  phone_number: string
  avatar_url: string
  timezone: string
  bio: string
  years_of_experience: number
  current_level: string
  date_of_birth: string | null
  education_level: string
  short_summary: string
  hourly_rate: number
  teaching_languages: string
  learning_goal: string
  resume_file_name: string
  certifications: string
  teaching_history: string
  rejection_reason: string | null
  is_approved: number
  is_active: number
}

function hydrateUserRow(row: RawUserRow): UserRecord {
  const rolesFromJoin = getUserRoles(row.id)
  const roles = rolesFromJoin.length > 0 ? rolesFromJoin : [row.role]
  const permissions = getUserPermissions(row.id)
  return {
    id: row.id,
    email: row.email,
    hashed_password: row.hashed_password,
    role: row.role as UserRole,
    roles,
    permissions,
    created_at: row.created_at,
    full_name: row.full_name,
    phone_number: row.phone_number,
    avatar_url: row.avatar_url,
    timezone: row.timezone,
    bio: row.bio,
    years_of_experience: row.years_of_experience,
    current_level: row.current_level,
    date_of_birth: row.date_of_birth,
    education_level: row.education_level,
    short_summary: row.short_summary,
    hourly_rate: row.hourly_rate,
    teaching_languages: parseJson<string[]>(row.teaching_languages, []),
    learning_goal: row.learning_goal,
    resume_file_name: row.resume_file_name,
    certifications: parseJson<string[]>(row.certifications, []),
    teaching_history: parseJson<TeachingHistoryEntry[]>(row.teaching_history, []),
    rejection_reason: row.rejection_reason,
    is_approved: Boolean(row.is_approved),
    is_active: Boolean(row.is_active),
  }
}

export function toUserResponse(user: UserRecord): UserResponse {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    roles: [...user.roles],
    permissions: [...user.permissions],
    created_at: user.created_at,
    full_name: user.full_name,
    phone_number: user.phone_number,
    avatar_url: user.avatar_url,
    timezone: user.timezone,
    bio: user.bio,
    years_of_experience: user.years_of_experience,
    current_level: user.current_level,
    date_of_birth: user.date_of_birth,
    education_level: user.education_level,
    short_summary: user.short_summary,
    hourly_rate: user.hourly_rate,
    teaching_languages: [...user.teaching_languages],
    learning_goal: user.learning_goal,
    resume_file_name: user.resume_file_name,
    certifications: [...user.certifications],
    teaching_history: user.teaching_history.map((item) => ({ ...item })),
    rejection_reason: user.rejection_reason,
    is_approved: user.is_approved,
    is_active: user.is_active,
  }
}

export function getUserById(id: string): UserRecord | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as RawUserRow | undefined
  return row ? hydrateUserRow(row) : null
}

export function getUserByEmail(email: string): UserRecord | null {
  const row = getDb()
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?)')
    .get(email.trim()) as RawUserRow | undefined
  return row ? hydrateUserRow(row) : null
}

export function listUsers(): UserRecord[] {
  const rows = getDb().prepare('SELECT * FROM users ORDER BY created_at DESC').all() as RawUserRow[]
  return rows.map(hydrateUserRow)
}

export function createUser(params: {
  id?: string
  email: string
  password: string
  role: UserRole
  roles?: string[]
  created_at?: string
  full_name?: string
  phone_number?: string
  avatar_url?: string
  timezone?: string
  bio?: string
  years_of_experience?: number
  current_level?: string
  education_level?: string
  short_summary?: string
  hourly_rate?: number
  teaching_languages?: string[]
  learning_goal?: string
  resume_file_name?: string
  certifications?: string[]
  teaching_history?: TeachingHistoryEntry[]
  rejection_reason?: string | null
  is_approved?: boolean
  is_active?: boolean
}): UserRecord {
  const db = getDb()
  const id = params.id ?? crypto.randomUUID()
  const email = params.email.trim().toLowerCase()
  const createdAt = params.created_at ?? new Date().toISOString()
  const hashedPassword = bcrypt.hashSync(params.password, 10)
  const roleCodes = params.roles && params.roles.length > 0 ? params.roles : [params.role]

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO users (
        id, email, hashed_password, role, created_at, full_name, phone_number, avatar_url,
        timezone, bio, years_of_experience, current_level, date_of_birth, education_level,
        short_summary, hourly_rate, teaching_languages, learning_goal, resume_file_name,
        certifications, teaching_history, rejection_reason, is_approved, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      email,
      hashedPassword,
      params.role,
      createdAt,
      params.full_name ?? '',
      params.phone_number ?? '',
      params.avatar_url ?? '',
      params.timezone ?? 'Asia/Tehran',
      params.bio ?? '',
      params.years_of_experience ?? 0,
      params.current_level ?? '',
      null,
      params.education_level ?? '',
      params.short_summary ?? '',
      params.hourly_rate ?? 0,
      JSON.stringify(params.teaching_languages ?? []),
      params.learning_goal ?? '',
      params.resume_file_name ?? '',
      JSON.stringify(params.certifications ?? []),
      JSON.stringify(params.teaching_history ?? []),
      params.rejection_reason ?? null,
      params.is_approved ? 1 : 0,
      params.is_active === false ? 0 : 1,
    )

    const findRole = db.prepare('SELECT id FROM roles WHERE code = ?')
    const insertUserRole = db.prepare(
      'INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)',
    )
    for (const code of roleCodes) {
      const roleRow = findRole.get(code) as { id: string } | undefined
      if (roleRow) {
        insertUserRole.run(id, roleRow.id, createdAt)
      }
    }
  })

  tx()
  return getUserById(id)!
}

export function updateUser(
  userId: string,
  patch: Partial<{
    role: UserRole
    full_name: string
    phone_number: string
    avatar_url: string
    timezone: string
    bio: string
    years_of_experience: number
    current_level: string
    date_of_birth: string | null
    education_level: string
    short_summary: string
    hourly_rate: number
    teaching_languages: string[]
    learning_goal: string
    resume_file_name: string
    certifications: string[]
    teaching_history: TeachingHistoryEntry[]
    rejection_reason: string | null
    is_approved: boolean
    is_active: boolean
  }>,
): UserRecord | null {
  const existing = getUserById(userId)
  if (!existing) return null

  const next = {
    role: patch.role ?? existing.role,
    full_name: patch.full_name ?? existing.full_name,
    phone_number: patch.phone_number ?? existing.phone_number,
    avatar_url: patch.avatar_url ?? existing.avatar_url,
    timezone: patch.timezone ?? existing.timezone,
    bio: patch.bio ?? existing.bio,
    years_of_experience: patch.years_of_experience ?? existing.years_of_experience,
    current_level: patch.current_level ?? existing.current_level,
    date_of_birth: patch.date_of_birth !== undefined ? patch.date_of_birth : existing.date_of_birth,
    education_level: patch.education_level ?? existing.education_level,
    short_summary: patch.short_summary ?? existing.short_summary,
    hourly_rate: patch.hourly_rate ?? existing.hourly_rate,
    teaching_languages: patch.teaching_languages ?? existing.teaching_languages,
    learning_goal: patch.learning_goal ?? existing.learning_goal,
    resume_file_name: patch.resume_file_name ?? existing.resume_file_name,
    certifications: patch.certifications ?? existing.certifications,
    teaching_history: patch.teaching_history ?? existing.teaching_history,
    rejection_reason:
      patch.rejection_reason !== undefined ? patch.rejection_reason : existing.rejection_reason,
    is_approved: patch.is_approved !== undefined ? patch.is_approved : existing.is_approved,
    is_active: patch.is_active !== undefined ? patch.is_active : existing.is_active,
  }

  getDb()
    .prepare(
      `UPDATE users SET
        role = ?, full_name = ?, phone_number = ?, avatar_url = ?, timezone = ?,
        bio = ?, years_of_experience = ?, current_level = ?, date_of_birth = ?,
        education_level = ?, short_summary = ?, hourly_rate = ?, teaching_languages = ?,
        learning_goal = ?, resume_file_name = ?, certifications = ?, teaching_history = ?,
        rejection_reason = ?, is_approved = ?, is_active = ?
      WHERE id = ?`,
    )
    .run(
      next.role,
      next.full_name,
      next.phone_number,
      next.avatar_url,
      next.timezone,
      next.bio,
      next.years_of_experience,
      next.current_level,
      next.date_of_birth,
      next.education_level,
      next.short_summary,
      next.hourly_rate,
      JSON.stringify(next.teaching_languages),
      next.learning_goal,
      next.resume_file_name,
      JSON.stringify(next.certifications),
      JSON.stringify(next.teaching_history),
      next.rejection_reason,
      next.is_approved ? 1 : 0,
      next.is_active ? 1 : 0,
      userId,
    )

  return getUserById(userId)
}

export function deleteUser(userId: string): void {
  getDb().prepare('DELETE FROM users WHERE id = ?').run(userId)
}

export function countActiveAdminsExcluding(userId: string): number {
  const row = getDb()
    .prepare(
      `SELECT COUNT(DISTINCT u.id) AS cnt
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.code = 'admin' AND u.is_active = 1 AND u.id != ?`,
    )
    .get(userId) as { cnt: number }
  return row.cnt
}

export function listRoles(): RoleRecord[] {
  const db = getDb()
  const rows = db.prepare('SELECT * FROM roles ORDER BY is_system DESC, created_at ASC').all() as Array<{
    id: string
    code: string
    name_fa: string
    name_en: string
    description: string
    is_system: number
    created_at: string
  }>
  const permStmt = db.prepare(
    `SELECT p.code
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     WHERE rp.role_id = ?
     ORDER BY p.code ASC`,
  )
  const countStmt = db.prepare('SELECT COUNT(*) AS cnt FROM user_roles WHERE role_id = ?')
  return rows.map((r) => {
    const perms = (permStmt.all(r.id) as Array<{ code: string }>).map((p) => p.code)
    const cnt = (countStmt.get(r.id) as { cnt: number }).cnt
    return {
      id: r.id,
      code: r.code,
      name_fa: r.name_fa,
      name_en: r.name_en,
      description: r.description,
      is_system: Boolean(r.is_system),
      permissions: perms,
      user_count: cnt,
      created_at: r.created_at,
    }
  })
}

export function getRoleById(roleId: string): RoleRecord | null {
  return listRoles().find((r) => r.id === roleId) ?? null
}

export function getRoleByCode(code: string): RoleRecord | null {
  return listRoles().find((r) => r.code === code) ?? null
}

export function listPermissions(): PermissionRecord[] {
  return getDb()
    .prepare('SELECT id, code, module, label_fa, label_en FROM permissions ORDER BY module ASC, code ASC')
    .all() as PermissionRecord[]
}

export function createRole(params: {
  code: string
  name_fa: string
  name_en: string
  description: string
  permission_codes: string[]
}): RoleRecord {
  const db = getDb()
  const id = crypto.randomUUID()
  const code = params.code.trim().toLowerCase()
  const createdAt = new Date().toISOString()

  const tx = db.transaction(() => {
    db.prepare(
      'INSERT INTO roles (id, code, name_fa, name_en, description, is_system, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
    ).run(id, code, params.name_fa.trim(), params.name_en.trim(), params.description.trim(), createdAt)

    const findPerm = db.prepare('SELECT id FROM permissions WHERE code = ?')
    const insertRp = db.prepare(
      'INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
    )
    for (const pCode of params.permission_codes) {
      const p = findPerm.get(pCode) as { id: string } | undefined
      if (p) insertRp.run(id, p.id)
    }
  })

  tx()
  return getRoleById(id)!
}

export function updateRolePermissions(
  roleId: string,
  params: {
    name_fa?: string
    name_en?: string
    description?: string
    permission_codes: string[]
  },
): RoleRecord | null {
  const db = getDb()
  const existing = getRoleById(roleId)
  if (!existing) return null

  const tx = db.transaction(() => {
    db.prepare('UPDATE roles SET name_fa = ?, name_en = ?, description = ? WHERE id = ?').run(
      params.name_fa ?? existing.name_fa,
      params.name_en ?? existing.name_en,
      params.description ?? existing.description,
      roleId,
    )
    db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(roleId)
    const findPerm = db.prepare('SELECT id FROM permissions WHERE code = ?')
    const insertRp = db.prepare(
      'INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
    )
    for (const pCode of params.permission_codes) {
      const p = findPerm.get(pCode) as { id: string } | undefined
      if (p) insertRp.run(roleId, p.id)
    }
  })

  tx()
  return getRoleById(roleId)
}

export function setUserRoles(userId: string, roleCodes: string[]): UserRecord | null {
  const db = getDb()
  const existing = getUserById(userId)
  if (!existing) return null

  const uniqueCodes = Array.from(new Set(roleCodes.map((c) => c.trim().toLowerCase()).filter(Boolean)))
  const now = new Date().toISOString()

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(userId)
    const findRole = db.prepare('SELECT id, code FROM roles WHERE code = ?')
    const insertUr = db.prepare(
      'INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)',
    )
    for (const code of uniqueCodes) {
      const roleRow = findRole.get(code) as { id: string; code: string } | undefined
      if (roleRow) {
        insertUr.run(userId, roleRow.id, now)
      }
    }

    const primaryRole = uniqueCodes.includes(existing.role)
      ? existing.role
      : uniqueCodes.includes('admin')
        ? 'admin'
        : uniqueCodes.includes('instructor')
          ? 'instructor'
          : uniqueCodes[0] ?? existing.role

    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(primaryRole, userId)
  })

  tx()
  return getUserById(userId)
}

// ==================== Slots & Time-Off ====================

interface RawSlotRow {
  id: string
  instructor_id: string
  start_at: string
  end_at: string
  is_booked: number
  booked_by_booking_id: string | null
}

function hydrateSlot(row: RawSlotRow): AvailabilitySlot {
  return {
    id: row.id,
    instructor_id: row.instructor_id,
    start_at: row.start_at,
    end_at: row.end_at,
    is_booked: Boolean(row.is_booked),
    booked_by_booking_id: row.booked_by_booking_id,
  }
}

export function getInstructorSlots(instructorId: string): AvailabilitySlot[] {
  const rows = getDb()
    .prepare('SELECT * FROM availability_slots WHERE instructor_id = ? ORDER BY start_at ASC')
    .all(instructorId) as RawSlotRow[]
  return rows.map(hydrateSlot)
}

export function getSlotById(slotId: string): AvailabilitySlot | null {
  const row = getDb()
    .prepare('SELECT * FROM availability_slots WHERE id = ?')
    .get(slotId) as RawSlotRow | undefined
  return row ? hydrateSlot(row) : null
}

export function insertSlot(slot: AvailabilitySlot): void {
  getDb()
    .prepare(
      'INSERT INTO availability_slots (id, instructor_id, start_at, end_at, is_booked, booked_by_booking_id) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(
      slot.id,
      slot.instructor_id,
      slot.start_at,
      slot.end_at,
      slot.is_booked ? 1 : 0,
      slot.booked_by_booking_id,
    )
}

export function updateSlotBooking(slotId: string, isBooked: boolean, bookingId: string | null): void {
  getDb()
    .prepare('UPDATE availability_slots SET is_booked = ?, booked_by_booking_id = ? WHERE id = ?')
    .run(isBooked ? 1 : 0, bookingId, slotId)
}

export function deleteSlot(slotId: string): void {
  getDb().prepare('DELETE FROM availability_slots WHERE id = ?').run(slotId)
}

export function deleteUnbookedOverlappingSlots(
  instructorId: string,
  startMs: number,
  endMs: number,
): void {
  const slots = getInstructorSlots(instructorId)
  const delStmt = getDb().prepare('DELETE FROM availability_slots WHERE id = ?')
  for (const s of slots) {
    if (s.is_booked) continue
    const sStart = new Date(s.start_at).getTime()
    const sEnd = new Date(s.end_at).getTime()
    if (startMs < sEnd && endMs > sStart) {
      delStmt.run(s.id)
    }
  }
}

export function listInstructorTimeOff(instructorId: string): TimeOffBlock[] {
  return getDb()
    .prepare('SELECT * FROM time_off_blocks WHERE instructor_id = ? ORDER BY start_at ASC')
    .all(instructorId) as TimeOffBlock[]
}

export function getTimeOffById(blockId: string): TimeOffBlock | null {
  const row = getDb()
    .prepare('SELECT * FROM time_off_blocks WHERE id = ?')
    .get(blockId) as TimeOffBlock | undefined
  return row ?? null
}

export function insertTimeOff(block: TimeOffBlock): void {
  getDb()
    .prepare(
      'INSERT INTO time_off_blocks (id, instructor_id, start_at, end_at, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(block.id, block.instructor_id, block.start_at, block.end_at, block.reason, block.created_at)
}

export function deleteTimeOff(blockId: string): void {
  getDb().prepare('DELETE FROM time_off_blocks WHERE id = ?').run(blockId)
}

// ==================== Bookings & Classes ====================

interface RawBookingRow {
  id: string
  student_id: string
  instructor_id: string
  slot_id: string
  enrollment_id: string | null
  start_at: string
  end_at: string
  is_trial: number
  note: string
  status: BookingStatus
  session_status: SessionStatus
  attendance: AttendanceStatus
  attendance_dispute_reason: string | null
  join_url: string
  recording_url: string | null
  materials_json: string
  created_at: string
}

function hydrateBooking(row: RawBookingRow): BookingRecord {
  return {
    id: row.id,
    student_id: row.student_id,
    instructor_id: row.instructor_id,
    slot_id: row.slot_id,
    enrollment_id: row.enrollment_id ?? null,
    start_at: row.start_at,
    end_at: row.end_at,
    is_trial: Boolean(row.is_trial),
    note: row.note,
    status: row.status,
    session_status: row.session_status,
    attendance: row.attendance,
    attendance_dispute_reason: row.attendance_dispute_reason,
    join_url: row.join_url,
    recording_url: row.recording_url,
    materials: parseJson<ClassMaterial[]>(row.materials_json, []),
    created_at: row.created_at,
  }
}

export function listBookings(filter?: {
  studentId?: string
  instructorId?: string
}): BookingRecord[] {
  const db = getDb()
  let rows: RawBookingRow[]
  if (filter?.studentId) {
    rows = db
      .prepare('SELECT * FROM bookings WHERE student_id = ? ORDER BY start_at ASC')
      .all(filter.studentId) as RawBookingRow[]
  } else if (filter?.instructorId) {
    rows = db
      .prepare('SELECT * FROM bookings WHERE instructor_id = ? ORDER BY start_at ASC')
      .all(filter.instructorId) as RawBookingRow[]
  } else {
    rows = db.prepare('SELECT * FROM bookings ORDER BY start_at DESC').all() as RawBookingRow[]
  }
  return rows.map(hydrateBooking)
}

export function getBookingById(bookingId: string): BookingRecord | null {
  const row = getDb()
    .prepare('SELECT * FROM bookings WHERE id = ?')
    .get(bookingId) as RawBookingRow | undefined
  return row ? hydrateBooking(row) : null
}

export function hasStudentBookingConflict(
  studentId: string,
  startAt: string,
  endAt?: string,
  excludeBookingId?: string,
): boolean {
  const rows = getDb()
    .prepare(
      `SELECT id, start_at, end_at FROM bookings
       WHERE student_id = ? AND status IN ('confirmed', 'rescheduled')`,
    )
    .all(studentId) as Array<{ id: string; start_at: string; end_at: string }>

  const effectiveEndAt =
    endAt ??
    (() => {
      const startMs = Date.parse(startAt)
      return Number.isFinite(startMs) ? new Date(startMs + 3_600_000).toISOString() : startAt
    })()

  return rows.some((row) => {
    if (excludeBookingId && row.id === excludeBookingId) return false
    return intervalsOverlap(startAt, effectiveEndAt, row.start_at, row.end_at)
  })
}

export function hasInstructorTimeOffConflict(
  instructorId: string,
  startAt: string,
  endAt: string,
): boolean {
  const blocks = listInstructorTimeOff(instructorId)
  return blocks.some((block) => intervalsOverlap(startAt, endAt, block.start_at, block.end_at))
}

export type AtomicBookingResult =
  | { ok: true }
  | { ok: false; status: number; code: string; message: string }

export function bookSlotAtomic(params: {
  slotId: string
  studentId: string
  instructorId: string
  booking: BookingRecord
}): AtomicBookingResult {
  const db = getDb()
  const materialsJson = JSON.stringify(params.booking.materials)
  const enrollmentId = params.booking.enrollment_id ?? null

  const tx = db.transaction((): AtomicBookingResult => {
    if (hasInstructorTimeOffConflict(params.instructorId, params.booking.start_at, params.booking.end_at)) {
      return {
        ok: false,
        status: 409,
        code: 'TIME_OFF_CONFLICT',
        message: 'Instructor is unavailable during this time-off period',
      }
    }

    if (hasStudentBookingConflict(params.studentId, params.booking.start_at, params.booking.end_at)) {
      return {
        ok: false,
        status: 409,
        code: 'BOOKING_CONFLICT',
        message: 'You already have a class scheduled during this time',
      }
    }

    const claim = db
      .prepare(
        `UPDATE availability_slots
         SET is_booked = 1, booked_by_booking_id = ?
         WHERE id = ? AND instructor_id = ? AND is_booked = 0`,
      )
      .run(params.booking.id, params.slotId, params.instructorId)

    if (claim.changes === 0) {
      return {
        ok: false,
        status: 409,
        code: 'SLOT_UNAVAILABLE',
        message: 'This slot has already been booked',
      }
    }

    db.prepare(
      `INSERT INTO bookings (
        id, student_id, instructor_id, slot_id, enrollment_id, start_at, end_at, is_trial, note,
        status, session_status, attendance, attendance_dispute_reason, join_url,
        recording_url, materials_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      params.booking.id,
      params.booking.student_id,
      params.booking.instructor_id,
      params.booking.slot_id,
      enrollmentId,
      params.booking.start_at,
      params.booking.end_at,
      params.booking.is_trial ? 1 : 0,
      params.booking.note,
      params.booking.status,
      params.booking.session_status,
      params.booking.attendance,
      params.booking.attendance_dispute_reason,
      params.booking.join_url,
      params.booking.recording_url,
      materialsJson,
      params.booking.created_at,
    )

    db.prepare(
      `INSERT INTO classes (
        id, booking_id, student_id, instructor_id, enrollment_id, start_at, end_at, session_status,
        join_url, recording_url, materials_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      params.booking.id,
      params.booking.student_id,
      params.booking.instructor_id,
      enrollmentId,
      params.booking.start_at,
      params.booking.end_at,
      params.booking.session_status,
      params.booking.join_url,
      params.booking.recording_url,
      materialsJson,
      params.booking.created_at,
    )

    return { ok: true }
  })

  return tx()
}

export function rescheduleBookingAtomic(params: {
  booking: BookingRecord
  oldSlotId: string
  newSlot: AvailabilitySlot
}): AtomicBookingResult {
  const db = getDb()
  const materialsJson = JSON.stringify(params.booking.materials)

  const tx = db.transaction((): AtomicBookingResult => {
    if (
      hasInstructorTimeOffConflict(
        params.booking.instructor_id,
        params.newSlot.start_at,
        params.newSlot.end_at,
      )
    ) {
      return {
        ok: false,
        status: 409,
        code: 'TIME_OFF_CONFLICT',
        message: 'Instructor is unavailable during the selected time-off period',
      }
    }

    if (
      hasStudentBookingConflict(
        params.booking.student_id,
        params.newSlot.start_at,
        params.newSlot.end_at,
        params.booking.id,
      )
    ) {
      return {
        ok: false,
        status: 409,
        code: 'BOOKING_CONFLICT',
        message: 'You already have another class scheduled during this time',
      }
    }

    const claim = db
      .prepare(
        `UPDATE availability_slots
         SET is_booked = 1, booked_by_booking_id = ?
         WHERE id = ? AND instructor_id = ? AND is_booked = 0`,
      )
      .run(params.booking.id, params.newSlot.id, params.booking.instructor_id)

    if (claim.changes === 0) {
      return {
        ok: false,
        status: 409,
        code: 'SLOT_UNAVAILABLE',
        message: 'Selected slot is already booked',
      }
    }

    db.prepare(
      `UPDATE availability_slots
       SET is_booked = 0, booked_by_booking_id = NULL
       WHERE id = ? AND booked_by_booking_id = ?`,
    ).run(params.oldSlotId, params.booking.id)

    db.prepare(
      `UPDATE bookings SET
        slot_id = ?, start_at = ?, end_at = ?, status = ?, session_status = ?,
        attendance = ?, attendance_dispute_reason = ?, recording_url = ?, materials_json = ?
      WHERE id = ?`,
    ).run(
      params.newSlot.id,
      params.newSlot.start_at,
      params.newSlot.end_at,
      'rescheduled',
      params.booking.session_status,
      params.booking.attendance,
      params.booking.attendance_dispute_reason,
      params.booking.recording_url,
      materialsJson,
      params.booking.id,
    )

    db.prepare(
      `UPDATE classes SET
        start_at = ?, end_at = ?, session_status = ?, recording_url = ?, materials_json = ?
      WHERE booking_id = ?`,
    ).run(
      params.newSlot.start_at,
      params.newSlot.end_at,
      params.booking.session_status,
      params.booking.recording_url,
      materialsJson,
      params.booking.id,
    )

    return { ok: true }
  })

  return tx()
}

export function insertBooking(booking: BookingRecord): void {
  const db = getDb()
  const materialsJson = JSON.stringify(booking.materials)
  const enrollmentId = booking.enrollment_id ?? null
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO bookings (
        id, student_id, instructor_id, slot_id, enrollment_id, start_at, end_at, is_trial, note,
        status, session_status, attendance, attendance_dispute_reason, join_url,
        recording_url, materials_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      booking.id,
      booking.student_id,
      booking.instructor_id,
      booking.slot_id,
      enrollmentId,
      booking.start_at,
      booking.end_at,
      booking.is_trial ? 1 : 0,
      booking.note,
      booking.status,
      booking.session_status,
      booking.attendance,
      booking.attendance_dispute_reason,
      booking.join_url,
      booking.recording_url,
      materialsJson,
      booking.created_at,
    )

    db.prepare(
      `INSERT INTO classes (
        id, booking_id, student_id, instructor_id, enrollment_id, start_at, end_at, session_status,
        join_url, recording_url, materials_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      booking.id,
      booking.student_id,
      booking.instructor_id,
      enrollmentId,
      booking.start_at,
      booking.end_at,
      booking.session_status,
      booking.join_url,
      booking.recording_url,
      materialsJson,
      booking.created_at,
    )
  })
  tx()
}

export function updateBooking(booking: BookingRecord): void {
  const db = getDb()
  const materialsJson = JSON.stringify(booking.materials)
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE bookings SET
        slot_id = ?, start_at = ?, end_at = ?, status = ?, session_status = ?,
        attendance = ?, attendance_dispute_reason = ?, recording_url = ?, materials_json = ?
      WHERE id = ?`,
    ).run(
      booking.slot_id,
      booking.start_at,
      booking.end_at,
      booking.status,
      booking.session_status,
      booking.attendance,
      booking.attendance_dispute_reason,
      booking.recording_url,
      materialsJson,
      booking.id,
    )
    db.prepare(
      `UPDATE classes SET
        start_at = ?, end_at = ?, session_status = ?, recording_url = ?, materials_json = ?
      WHERE booking_id = ?`,
    ).run(
      booking.start_at,
      booking.end_at,
      booking.session_status,
      booking.recording_url,
      materialsJson,
      booking.id,
    )
  })
  tx()
}

export function recordBookingHistory(params: {
  booking_id: string
  action: string
  previous_value: string
  new_value: string
  actor: UserRecord
  reason?: string
}): BookingHistoryEntry {
  const entry: BookingHistoryEntry = {
    id: crypto.randomUUID(),
    booking_id: params.booking_id,
    action: params.action,
    previous_value: params.previous_value,
    new_value: params.new_value,
    actor_id: params.actor.id,
    actor_email: params.actor.email,
    reason: params.reason ?? '',
    created_at: new Date().toISOString(),
  }
  getDb()
    .prepare(
      `INSERT INTO booking_history (
        id, booking_id, action, previous_value, new_value, actor_id, actor_email, reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entry.id,
      entry.booking_id,
      entry.action,
      entry.previous_value,
      entry.new_value,
      entry.actor_id,
      entry.actor_email,
      entry.reason,
      entry.created_at,
    )
  return entry
}

export function getBookingHistory(bookingId: string): BookingHistoryEntry[] {
  return getDb()
    .prepare('SELECT * FROM booking_history WHERE booking_id = ? ORDER BY created_at DESC')
    .all(bookingId) as BookingHistoryEntry[]
}

export function isStudentAssignedToInstructor(instructorId: string, studentId: string): boolean {
  const db = getDb()
  const b = db
    .prepare('SELECT 1 FROM bookings WHERE instructor_id = ? AND student_id = ? LIMIT 1')
    .get(instructorId, studentId)
  if (b) return true
  const h = db
    .prepare('SELECT 1 FROM homework WHERE instructor_id = ? AND student_id = ? LIMIT 1')
    .get(instructorId, studentId)
  return Boolean(h)
}

export function listMessages(instructorId: string, studentId: string): ClassMessage[] {
  return getDb()
    .prepare(
      'SELECT * FROM class_messages WHERE instructor_id = ? AND student_id = ? ORDER BY created_at ASC',
    )
    .all(instructorId, studentId) as ClassMessage[]
}

export function insertMessage(msg: ClassMessage): void {
  getDb()
    .prepare(
      'INSERT INTO class_messages (id, instructor_id, student_id, sender_id, sender_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(msg.id, msg.instructor_id, msg.student_id, msg.sender_id, msg.sender_role, msg.body, msg.created_at)
}

// ==================== Homework & Templates ====================

export function listHomework(filter?: {
  studentId?: string
  instructorId?: string
}): HomeworkRecord[] {
  const db = getDb()
  if (filter?.studentId) {
    return db
      .prepare('SELECT * FROM homework WHERE student_id = ? ORDER BY created_at DESC')
      .all(filter.studentId) as HomeworkRecord[]
  }
  if (filter?.instructorId) {
    return db
      .prepare('SELECT * FROM homework WHERE instructor_id = ? ORDER BY created_at DESC')
      .all(filter.instructorId) as HomeworkRecord[]
  }
  return db.prepare('SELECT * FROM homework ORDER BY created_at DESC').all() as HomeworkRecord[]
}

export function getHomeworkById(id: string): HomeworkRecord | null {
  const row = getDb().prepare('SELECT * FROM homework WHERE id = ?').get(id) as
    | HomeworkRecord
    | undefined
  return row ?? null
}

export function insertHomework(hw: HomeworkRecord): void {
  getDb()
    .prepare(
      `INSERT INTO homework (
        id, student_id, instructor_id, booking_id, title, instructions, language, due_at,
        status, attachment_name, submission_text, submission_file_name, submitted_at,
        grade, max_grade, feedback, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      hw.id,
      hw.student_id,
      hw.instructor_id,
      hw.booking_id,
      hw.title,
      hw.instructions,
      hw.language,
      hw.due_at,
      hw.status,
      hw.attachment_name,
      hw.submission_text,
      hw.submission_file_name,
      hw.submitted_at,
      hw.grade,
      hw.max_grade,
      hw.feedback,
      hw.created_at,
    )
}

export function updateHomework(hw: HomeworkRecord): void {
  getDb()
    .prepare(
      `UPDATE homework SET
        status = ?, submission_text = ?, submission_file_name = ?, submitted_at = ?,
        grade = ?, feedback = ?
      WHERE id = ?`,
    )
    .run(
      hw.status,
      hw.submission_text,
      hw.submission_file_name,
      hw.submitted_at,
      hw.grade,
      hw.feedback,
      hw.id,
    )
}

export function listHomeworkTemplates(instructorId: string): HomeworkTemplate[] {
  return getDb()
    .prepare('SELECT * FROM homework_templates WHERE instructor_id = ? ORDER BY created_at DESC')
    .all(instructorId) as HomeworkTemplate[]
}

export function getHomeworkTemplateById(id: string): HomeworkTemplate | null {
  const row = getDb()
    .prepare('SELECT * FROM homework_templates WHERE id = ?')
    .get(id) as HomeworkTemplate | undefined
  return row ?? null
}

export function insertHomeworkTemplate(tpl: HomeworkTemplate): void {
  getDb()
    .prepare(
      'INSERT INTO homework_templates (id, instructor_id, title, instructions, language, max_grade, rubric_notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      tpl.id,
      tpl.instructor_id,
      tpl.title,
      tpl.instructions,
      tpl.language,
      tpl.max_grade,
      tpl.rubric_notes,
      tpl.created_at,
    )
}

export function deleteHomeworkTemplate(id: string): void {
  getDb().prepare('DELETE FROM homework_templates WHERE id = ?').run(id)
}

// ==================== Evaluations, Weak Areas, Reviews ====================

interface RawEvalRow {
  id: string
  student_id: string
  instructor_id: string
  booking_id: string | null
  title: string
  completed_topics: string
  score: number
  cefr_level: string
  skills_json: string
  summary: string
  created_at: string
}

function hydrateEval(row: RawEvalRow): EvaluationRecord {
  return {
    id: row.id,
    student_id: row.student_id,
    instructor_id: row.instructor_id,
    booking_id: row.booking_id,
    title: row.title,
    completed_topics: parseJson<string[]>(row.completed_topics, []),
    score: row.score,
    cefr_level: row.cefr_level,
    skills: parseJson<EvaluationRecord['skills']>(row.skills_json, {
      speaking: 0,
      listening: 0,
      reading: 0,
      writing: 0,
      grammar: 0,
      vocabulary: 0,
    }),
    summary: row.summary,
    created_at: row.created_at,
  }
}

export function listEvaluations(filter?: {
  studentId?: string
  instructorId?: string
}): EvaluationRecord[] {
  const db = getDb()
  let rows: RawEvalRow[]
  if (filter?.studentId && filter?.instructorId) {
    rows = db
      .prepare(
        'SELECT * FROM evaluations WHERE instructor_id = ? AND student_id = ? ORDER BY created_at DESC',
      )
      .all(filter.instructorId, filter.studentId) as RawEvalRow[]
  } else if (filter?.studentId) {
    rows = db
      .prepare('SELECT * FROM evaluations WHERE student_id = ? ORDER BY created_at DESC')
      .all(filter.studentId) as RawEvalRow[]
  } else if (filter?.instructorId) {
    rows = db
      .prepare('SELECT * FROM evaluations WHERE instructor_id = ? ORDER BY created_at DESC')
      .all(filter.instructorId) as RawEvalRow[]
  } else {
    rows = db.prepare('SELECT * FROM evaluations ORDER BY created_at DESC').all() as RawEvalRow[]
  }
  return rows.map(hydrateEval)
}

export function insertEvaluation(ev: EvaluationRecord): void {
  getDb()
    .prepare(
      `INSERT INTO evaluations (
        id, student_id, instructor_id, booking_id, title, completed_topics, score, cefr_level,
        skills_json, summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      ev.id,
      ev.student_id,
      ev.instructor_id,
      ev.booking_id,
      ev.title,
      JSON.stringify(ev.completed_topics),
      ev.score,
      ev.cefr_level,
      JSON.stringify(ev.skills),
      ev.summary,
      ev.created_at,
    )
}

interface RawWeakAreaRow {
  id: string
  student_id: string
  instructor_id: string
  title: string
  skill: WeakAreaRecord['skill']
  severity: WeakAreaRecord['severity']
  instructor_note: string
  recommended_practice: string
  completed: number
  created_at: string
}

function hydrateWeakArea(row: RawWeakAreaRow): WeakAreaRecord {
  return {
    ...row,
    completed: Boolean(row.completed),
  }
}

export function listWeakAreas(filter?: {
  studentId?: string
  instructorId?: string
}): WeakAreaRecord[] {
  const db = getDb()
  let rows: RawWeakAreaRow[]
  if (filter?.studentId && filter?.instructorId) {
    rows = db
      .prepare(
        'SELECT * FROM weak_areas WHERE instructor_id = ? AND student_id = ? ORDER BY completed ASC, created_at DESC',
      )
      .all(filter.instructorId, filter.studentId) as RawWeakAreaRow[]
  } else if (filter?.studentId) {
    rows = db
      .prepare('SELECT * FROM weak_areas WHERE student_id = ? ORDER BY completed ASC, created_at DESC')
      .all(filter.studentId) as RawWeakAreaRow[]
  } else if (filter?.instructorId) {
    rows = db
      .prepare('SELECT * FROM weak_areas WHERE instructor_id = ? ORDER BY created_at DESC')
      .all(filter.instructorId) as RawWeakAreaRow[]
  } else {
    rows = db.prepare('SELECT * FROM weak_areas ORDER BY created_at DESC').all() as RawWeakAreaRow[]
  }
  return rows.map(hydrateWeakArea)
}

export function getWeakAreaById(id: string): WeakAreaRecord | null {
  const row = getDb().prepare('SELECT * FROM weak_areas WHERE id = ?').get(id) as
    | RawWeakAreaRow
    | undefined
  return row ? hydrateWeakArea(row) : null
}

export function insertWeakArea(item: WeakAreaRecord): void {
  getDb()
    .prepare(
      `INSERT INTO weak_areas (
        id, student_id, instructor_id, title, skill, severity, instructor_note,
        recommended_practice, completed, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      item.id,
      item.student_id,
      item.instructor_id,
      item.title,
      item.skill,
      item.severity,
      item.instructor_note,
      item.recommended_practice,
      item.completed ? 1 : 0,
      item.created_at,
    )
}

export function updateWeakAreaCompleted(id: string, completed: boolean): void {
  getDb().prepare('UPDATE weak_areas SET completed = ? WHERE id = ?').run(completed ? 1 : 0, id)
}

export function deleteWeakArea(id: string): void {
  getDb().prepare('DELETE FROM weak_areas WHERE id = ?').run(id)
}

export function listReviews(filter?: {
  instructorId?: string
  moderationStatus?: ReviewModerationStatus
}): ReviewRecord[] {
  const db = getDb()
  if (filter?.instructorId && filter?.moderationStatus) {
    return db
      .prepare(
        'SELECT * FROM reviews WHERE instructor_id = ? AND moderation_status = ? ORDER BY created_at DESC',
      )
      .all(filter.instructorId, filter.moderationStatus) as ReviewRecord[]
  }
  if (filter?.instructorId) {
    return db
      .prepare('SELECT * FROM reviews WHERE instructor_id = ? ORDER BY created_at DESC')
      .all(filter.instructorId) as ReviewRecord[]
  }
  return db.prepare('SELECT * FROM reviews ORDER BY created_at DESC').all() as ReviewRecord[]
}

export function getReviewById(id: string): ReviewRecord | null {
  const row = getDb().prepare('SELECT * FROM reviews WHERE id = ?').get(id) as
    | ReviewRecord
    | undefined
  return row ?? null
}

export function getReviewByBookingId(bookingId: string): ReviewRecord | null {
  const row = getDb().prepare('SELECT * FROM reviews WHERE booking_id = ?').get(bookingId) as
    | ReviewRecord
    | undefined
  return row ?? null
}

export function insertReview(review: ReviewRecord): void {
  getDb()
    .prepare(
      `INSERT INTO reviews (
        id, booking_id, instructor_id, student_id, student_name, rating, comment,
        moderation_status, moderation_reason, moderated_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      review.id,
      review.booking_id,
      review.instructor_id,
      review.student_id,
      review.student_name,
      review.rating,
      review.comment,
      review.moderation_status,
      review.moderation_reason,
      review.moderated_at,
      review.created_at,
    )
}

export function updateReviewModeration(
  reviewId: string,
  status: ReviewModerationStatus,
  reason: string,
  moderatedAt: string,
): void {
  const db = getDb()
  const tx = db.transaction(() => {
    db.prepare(
      'UPDATE reviews SET moderation_status = ?, moderation_reason = ?, moderated_at = ? WHERE id = ?',
    ).run(status, reason, moderatedAt, reviewId)
    db.prepare(
      `UPDATE review_moderation_requests
       SET status = 'resolved', admin_note = ?, resolved_at = ?
       WHERE review_id = ? AND status = 'pending'`,
    ).run(reason, moderatedAt, reviewId)
  })
  tx()
}

export function getInstructorRatingStats(instructorId: string): {
  average_rating: number | null
  review_count: number
} {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS cnt, AVG(rating) AS avg_rating
       FROM reviews
       WHERE instructor_id = ? AND moderation_status = 'published'`,
    )
    .get(instructorId) as { cnt: number; avg_rating: number | null }
  if (!row || row.cnt === 0 || row.avg_rating === null) {
    return { average_rating: null, review_count: 0 }
  }
  return {
    average_rating: Number(row.avg_rating.toFixed(1)),
    review_count: row.cnt,
  }
}

export function listModerationRequests(): ReviewModerationRequest[] {
  return getDb()
    .prepare('SELECT * FROM review_moderation_requests ORDER BY created_at DESC')
    .all() as ReviewModerationRequest[]
}

export function insertModerationRequest(mod: ReviewModerationRequest): void {
  getDb()
    .prepare(
      `INSERT INTO review_moderation_requests (
        id, review_id, instructor_id, reason, status, admin_note, resolved_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      mod.id,
      mod.review_id,
      mod.instructor_id,
      mod.reason,
      mod.status,
      mod.admin_note ?? null,
      mod.resolved_at ?? null,
      mod.created_at,
    )
}

// ==================== Complaints, Notifications, Favorites, Notes ====================

export function listComplaints(userId?: string): ComplaintRecord[] {
  const db = getDb()
  if (userId) {
    return db
      .prepare('SELECT * FROM complaints WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as ComplaintRecord[]
  }
  return db.prepare('SELECT * FROM complaints ORDER BY created_at DESC').all() as ComplaintRecord[]
}

export function getComplaintById(id: string): ComplaintRecord | null {
  const row = getDb().prepare('SELECT * FROM complaints WHERE id = ?').get(id) as
    | ComplaintRecord
    | undefined
  return row ?? null
}

export function insertComplaint(complaint: ComplaintRecord): void {
  getDb()
    .prepare(
      `INSERT INTO complaints (
        id, user_id, subject, description, status, admin_reply, internal_note,
        assigned_to, responded_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      complaint.id,
      complaint.user_id,
      complaint.subject,
      complaint.description,
      complaint.status,
      complaint.admin_reply,
      complaint.internal_note,
      complaint.assigned_to,
      complaint.responded_at,
      complaint.created_at,
    )
}

export function updateComplaint(complaint: ComplaintRecord): void {
  getDb()
    .prepare(
      `UPDATE complaints SET
        status = ?, admin_reply = ?, internal_note = ?, assigned_to = ?, responded_at = ?
      WHERE id = ?`,
    )
    .run(
      complaint.status,
      complaint.admin_reply,
      complaint.internal_note,
      complaint.assigned_to,
      complaint.responded_at,
      complaint.id,
    )
}

interface RawNotificationRow {
  id: string
  user_id: string
  title: string
  message: string
  type: NotificationType
  link: string
  is_read: number
  created_at: string
}

function hydrateNotification(row: RawNotificationRow): NotificationRecord {
  return {
    ...row,
    is_read: Boolean(row.is_read),
  }
}

export function listNotifications(userId: string): NotificationRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId) as RawNotificationRow[]
  return rows.map(hydrateNotification)
}

export function getNotificationById(id: string): NotificationRecord | null {
  const row = getDb().prepare('SELECT * FROM notifications WHERE id = ?').get(id) as
    | RawNotificationRow
    | undefined
  return row ? hydrateNotification(row) : null
}

export function createNotification(params: {
  user_id: string
  title: string
  message: string
  type: NotificationType
  link: string
  is_read?: boolean
}): NotificationRecord {
  const notif: NotificationRecord = {
    id: crypto.randomUUID(),
    user_id: params.user_id,
    title: params.title,
    message: params.message,
    type: params.type,
    link: params.link,
    is_read: params.is_read ?? false,
    created_at: new Date().toISOString(),
  }
  getDb()
    .prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      notif.id,
      notif.user_id,
      notif.title,
      notif.message,
      notif.type,
      notif.link,
      notif.is_read ? 1 : 0,
      notif.created_at,
    )
  return notif
}

export function markNotificationRead(id: string): void {
  getDb().prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id)
}

export function markAllNotificationsRead(userId: string): void {
  getDb().prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId)
}

export function countUnreadNotifications(): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE is_read = 0')
    .get() as { cnt: number }
  return row.cnt
}

export function listFavoriteIds(studentId: string): string[] {
  const rows = getDb()
    .prepare('SELECT instructor_id FROM favorites WHERE student_id = ?')
    .all(studentId) as Array<{ instructor_id: string }>
  return rows.map((r) => r.instructor_id)
}

export function addFavorite(studentId: string, instructorId: string): void {
  getDb()
    .prepare('INSERT OR IGNORE INTO favorites (student_id, instructor_id, created_at) VALUES (?, ?, ?)')
    .run(studentId, instructorId, new Date().toISOString())
}

export function removeFavorite(studentId: string, instructorId: string): void {
  getDb()
    .prepare('DELETE FROM favorites WHERE student_id = ? AND instructor_id = ?')
    .run(studentId, instructorId)
}

export function getInstructorStudentNote(instructorId: string, studentId: string): string {
  const row = getDb()
    .prepare('SELECT note FROM instructor_student_notes WHERE instructor_id = ? AND student_id = ?')
    .get(instructorId, studentId) as { note: string } | undefined
  return row?.note ?? ''
}

export function setInstructorStudentNote(
  instructorId: string,
  studentId: string,
  note: string,
): void {
  getDb()
    .prepare(
      `INSERT INTO instructor_student_notes (instructor_id, student_id, note, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(instructor_id, student_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
    )
    .run(instructorId, studentId, note, new Date().toISOString())
}

// ==================== Taxonomy, Settings, Templates, Audit Logs ====================

interface RawTaxonomyRow {
  id: string
  kind: TaxonomyKind
  code: string
  label_fa: string
  label_en: string
  active: number
  created_at: string
}

function hydrateTaxonomy(row: RawTaxonomyRow): TaxonomyItem {
  return { ...row, active: Boolean(row.active) }
}

export function listTaxonomy(onlyActive = false): TaxonomyItem[] {
  const sql = onlyActive
    ? 'SELECT * FROM taxonomy_items WHERE active = 1 ORDER BY created_at ASC'
    : 'SELECT * FROM taxonomy_items ORDER BY created_at ASC'
  const rows = getDb().prepare(sql).all() as RawTaxonomyRow[]
  return rows.map(hydrateTaxonomy)
}

export function getTaxonomyById(id: string): TaxonomyItem | null {
  const row = getDb().prepare('SELECT * FROM taxonomy_items WHERE id = ?').get(id) as
    | RawTaxonomyRow
    | undefined
  return row ? hydrateTaxonomy(row) : null
}

export function hasTaxonomyDuplicate(kind: TaxonomyKind, code: string): boolean {
  const row = getDb()
    .prepare('SELECT 1 FROM taxonomy_items WHERE kind = ? AND lower(code) = lower(?) LIMIT 1')
    .get(kind, code)
  return Boolean(row)
}

export function insertTaxonomy(item: TaxonomyItem): void {
  getDb()
    .prepare(
      'INSERT INTO taxonomy_items (id, kind, code, label_fa, label_en, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(item.id, item.kind, item.code, item.label_fa, item.label_en, item.active ? 1 : 0, item.created_at)
}

export function updateTaxonomy(item: TaxonomyItem): void {
  getDb()
    .prepare('UPDATE taxonomy_items SET label_fa = ?, label_en = ?, active = ? WHERE id = ?')
    .run(item.label_fa, item.label_en, item.active ? 1 : 0, item.id)
}

export function deleteTaxonomy(id: string): void {
  getDb().prepare('DELETE FROM taxonomy_items WHERE id = ?').run(id)
}

function getSettingsKey<T>(key: string, fallback: T): T {
  const row = getDb().prepare('SELECT value_json FROM settings WHERE key = ?').get(key) as
    | { value_json: string }
    | undefined
  return row ? parseJson<T>(row.value_json, fallback) : { ...fallback }
}

function saveSettingsKey<T>(key: string, value: T): void {
  getDb()
    .prepare(
      `INSERT INTO settings (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    )
    .run(key, JSON.stringify(value), new Date().toISOString())
}

export function getPlatformSettings(): PlatformSettings {
  return getSettingsKey('platform', DEFAULT_PLATFORM_SETTINGS)
}

export function savePlatformSettings(next: PlatformSettings): void {
  saveSettingsKey('platform', next)
}

export function getSmtpSettings(): SmtpSettingsInternal {
  return getSettingsKey('smtp', DEFAULT_SMTP_SETTINGS)
}

export function saveSmtpSettings(next: SmtpSettingsInternal): void {
  saveSettingsKey('smtp', next)
}

export function getMaskedSmtpConfig() {
  const smtp = getSmtpSettings()
  return {
    host: smtp.host,
    port: smtp.port,
    username: smtp.username,
    has_password: Boolean(smtp.password),
    password_masked: smtp.password ? '••••••••' : '',
    sender_name: smtp.sender_name,
    sender_email: smtp.sender_email,
    use_tls: smtp.use_tls,
    last_test_at: smtp.last_test_at,
    last_test_status: smtp.last_test_status,
  }
}

export function getPaymentSettings(): PaymentSettingsInternal {
  return getSettingsKey('payment', DEFAULT_PAYMENT_SETTINGS)
}

export function savePaymentSettings(next: PaymentSettingsInternal): void {
  saveSettingsKey('payment', next)
}

export function getMaskedPaymentConfig() {
  const payment = getPaymentSettings()
  const maskTail = (val: string) => (val ? `••••${val.slice(-4)}` : '')
  return {
    provider: payment.provider,
    merchant_id: payment.merchant_id,
    has_secret_key: Boolean(payment.secret_key),
    secret_key_masked: maskTail(payment.secret_key),
    has_webhook_secret: Boolean(payment.webhook_secret),
    webhook_secret_masked: payment.webhook_secret ? '••••••••' : '',
    currency: payment.currency,
    enabled_methods: [...payment.enabled_methods],
    sandbox_mode: payment.sandbox_mode,
  }
}

export function getPolicyRetentionSettings(): PolicyRetentionSettings {
  return getSettingsKey('policies', DEFAULT_POLICY_SETTINGS)
}

export function savePolicyRetentionSettings(next: PolicyRetentionSettings): void {
  saveSettingsKey('policies', next)
}

interface RawTemplateRow {
  key: string
  title_fa: string
  title_en: string
  channel_email: number
  channel_in_app: number
  subject_fa: string
  body_fa: string
}

function hydrateTemplate(row: RawTemplateRow): NotificationTemplate {
  return {
    key: row.key,
    title_fa: row.title_fa,
    title_en: row.title_en,
    channel_email: Boolean(row.channel_email),
    channel_in_app: Boolean(row.channel_in_app),
    subject_fa: row.subject_fa,
    body_fa: row.body_fa,
  }
}

export function listNotificationTemplates(): NotificationTemplate[] {
  const rows = getDb()
    .prepare('SELECT * FROM notification_templates ORDER BY key ASC')
    .all() as RawTemplateRow[]
  return rows.map(hydrateTemplate)
}

export function getNotificationTemplate(key: string): NotificationTemplate | null {
  const row = getDb()
    .prepare('SELECT * FROM notification_templates WHERE key = ?')
    .get(key) as RawTemplateRow | undefined
  return row ? hydrateTemplate(row) : null
}

export function saveNotificationTemplate(tpl: NotificationTemplate): void {
  getDb()
    .prepare(
      `INSERT INTO notification_templates (key, title_fa, title_en, channel_email, channel_in_app, subject_fa, body_fa)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         title_fa = excluded.title_fa,
         title_en = excluded.title_en,
         channel_email = excluded.channel_email,
         channel_in_app = excluded.channel_in_app,
         subject_fa = excluded.subject_fa,
         body_fa = excluded.body_fa`,
    )
    .run(
      tpl.key,
      tpl.title_fa,
      tpl.title_en,
      tpl.channel_email ? 1 : 0,
      tpl.channel_in_app ? 1 : 0,
      tpl.subject_fa,
      tpl.body_fa,
    )
}

interface RawAuditRow {
  id: string
  actor_id: string
  actor_email: string
  actor_role: UserRole
  action: string
  entity_type: string
  entity_id: string
  before_json: string | null
  after_json: string | null
  reason: string
  created_at: string
}

function hydrateAudit(row: RawAuditRow): AuditEventRecord {
  return {
    id: row.id,
    actor_id: row.actor_id,
    actor_email: row.actor_email,
    actor_role: row.actor_role,
    action: row.action,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    before: row.before_json ? parseJson<Record<string, unknown>>(row.before_json, {}) : null,
    after: row.after_json ? parseJson<Record<string, unknown>>(row.after_json, {}) : null,
    reason: row.reason,
    created_at: row.created_at,
  }
}

export function recordAuditEvent(params: {
  actor: UserRecord
  action: string
  entity_type: string
  entity_id: string
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
  reason?: string
}): AuditEventRecord {
  const entry: AuditEventRecord = {
    id: crypto.randomUUID(),
    actor_id: params.actor.id,
    actor_email: params.actor.email,
    actor_role: params.actor.role,
    action: params.action,
    entity_type: params.entity_type,
    entity_id: params.entity_id,
    before: params.before ?? null,
    after: params.after ?? null,
    reason: params.reason ?? '',
    created_at: new Date().toISOString(),
  }
  getDb()
    .prepare(
      `INSERT INTO audit_logs (
        id, actor_id, actor_email, actor_role, action, entity_type, entity_id,
        before_json, after_json, reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entry.id,
      entry.actor_id,
      entry.actor_email,
      entry.actor_role,
      entry.action,
      entry.entity_type,
      entry.entity_id,
      entry.before ? JSON.stringify(entry.before) : null,
      entry.after ? JSON.stringify(entry.after) : null,
      entry.reason,
      entry.created_at,
    )
  return entry
}

export function listAuditEvents(): AuditEventRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 500')
    .all() as RawAuditRow[]
  return rows.map(hydrateAudit)
}

function isoHoursFromNow(hours: number, minute = 0): string {
  const now = new Date()
  const target = new Date(now.getTime() + hours * 3_600_000)
  target.setUTCMinutes(minute, 0, 0)
  return target.toISOString()
}

function isoDayHour(dayOffset: number, utcHour: number): string {
  const now = new Date()
  const base = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, utcHour, 0, 0, 0),
  )
  return base.toISOString()
}

export function seedWeeklySlotsForInstructor(instructorId: string, hoursList: number[]): void {
  for (let day = 1; day <= 6; day += 1) {
    for (const utcHour of hoursList) {
      const start = isoDayHour(day, utcHour)
      const end = isoDayHour(day, utcHour + 1)
      insertSlot({
        id: crypto.randomUUID(),
        instructor_id: instructorId,
        start_at: start,
        end_at: end,
        is_booked: false,
        booked_by_booking_id: null,
      })
    }
  }
}

export function seedStarterLearningDataForStudent(studentId: string): void {
  if (listHomework({ studentId }).length > 0) return

  const instructors = listUsers().filter(
    (u) => u.roles.includes('instructor') && u.is_approved && u.is_active,
  )
  const sara = instructors[0]
  const amir = instructors[1] ?? instructors[0]
  if (!sara) return

  createNotification({
    user_id: studentId,
    title: 'به پنل زبان‌آموز خوش آمدید',
    message: 'برای شروع مسیر یادگیری، از بخش جستجوی مدرس اولین جلسه آزمایشی خود را رزرو کنید.',
    type: 'system',
    link: '/dashboard/student/discover',
  })

  const pastStart = isoHoursFromNow(-48)
  const pastEnd = isoHoursFromNow(-47)
  const pastBookingId = crypto.randomUUID()
  insertBooking({
    id: pastBookingId,
    student_id: studentId,
    instructor_id: sara.id,
    slot_id: `seed-past-${studentId}`,
    start_at: pastStart,
    end_at: pastEnd,
    is_trial: true,
    note: 'تعیین سطح آیلتس و تمرکز روی Speaking Part 2',
    status: 'completed',
    session_status: 'completed',
    attendance: 'present',
    attendance_dispute_reason: null,
    join_url: `https://classroom.institute.local/room/${pastBookingId}`,
    recording_url: `/media/recordings/${pastBookingId}.mp4`,
    materials: [
      {
        id: crypto.randomUUID(),
        title: 'جزوه نکات کلیدی IELTS Speaking Part 2',
        kind: 'pdf',
        summary: 'ساختار پاسخ‌گویی دو دقیقه‌ای همراه با واژگان ربط‌دهنده',
      },
      {
        id: crypto.randomUUID(),
        title: 'فایل صوتی نمونه نمره ۸',
        kind: 'audio',
        summary: 'تحلیل لحن و تلفظ کلمات کلیدی',
      },
    ],
    created_at: isoHoursFromNow(-72),
  })

  insertHomework({
    id: crypto.randomUUID(),
    student_id: studentId,
    instructor_id: sara.id,
    booking_id: pastBookingId,
    title: 'نگارش پاراگراف معرفی هدف تحصیلی (Writing Task 1)',
    instructions:
      'لطفاً یک متن ۱۵۰ کلمه‌ای درباره هدف خود از یادگیری زبان انگلیسی و برنامه مطالعه هفتگی بنویسید. به کاربرد زمان‌های حال کامل و آینده دقت کنید.',
    language: 'انگلیسی',
    due_at: isoHoursFromNow(36),
    status: 'published',
    attachment_name: 'writing-rubric-b1.pdf',
    submission_text: '',
    submission_file_name: null,
    submitted_at: null,
    grade: null,
    max_grade: 20,
    feedback: '',
    created_at: isoHoursFromNow(-45),
  })

  insertHomework({
    id: crypto.randomUUID(),
    student_id: studentId,
    instructor_id: amir.id,
    booking_id: pastBookingId,
    title: 'تمرین تلفظ و جمله‌سازی روزمره',
    instructions: 'پنج جمله با اصطلاحات کاربردی جلسه اول بنویسید و ساختار آن‌ها را بررسی کنید.',
    language: 'انگلیسی',
    due_at: isoHoursFromNow(-24),
    status: 'graded',
    attachment_name: null,
    submission_text:
      'I have been practicing speaking English every morning for thirty minutes to improve my fluency and confidence.',
    submission_file_name: 'daily-sentences.pdf',
    submitted_at: isoHoursFromNow(-28),
    grade: 18,
    max_grade: 20,
    feedback: 'ساختار جملات بسیار دقیق بود. برای ارتقای بیشتر از قیدهای ربط طبیعی‌تر استفاده کنید.',
    created_at: isoHoursFromNow(-60),
  })

  insertEvaluation({
    id: crypto.randomUUID(),
    student_id: studentId,
    instructor_id: sara.id,
    booking_id: pastBookingId,
    title: 'ارزیابی جلسه تعیین سطح و مکالمه اول',
    completed_topics: ['Present Perfect vs Past Simple', 'Fluency Connectors', 'Self Introduction'],
    score: 17.5,
    cefr_level: 'B1',
    skills: {
      speaking: 72,
      listening: 78,
      reading: 82,
      writing: 68,
      grammar: 74,
      vocabulary: 76,
    },
    summary:
      'پایه لغت و درک مطلب بسیار خوب است؛ تمرکز اصلی هفته‌های آینده روی روانی مکالمه و زمان‌های کامل خواهد بود.',
    created_at: isoHoursFromNow(-46),
  })

  insertWeakArea({
    id: crypto.randomUUID(),
    student_id: studentId,
    instructor_id: sara.id,
    title: 'تفاوت کاربرد حروف اضافه زمانی (in / on / at)',
    skill: 'grammar',
    severity: 'high',
    instructor_note: 'در مکالمه آزاد گاهی پیش از روزهای هفته از in استفاده می‌شود.',
    recommended_practice: 'مرور جدول حروف اضافه زمانی + نوشتن ۱۰ جمله کاربردی با روزها و ساعت‌ها',
    completed: false,
    created_at: isoHoursFromNow(-46),
  })

  insertWeakArea({
    id: crypto.randomUUID(),
    student_id: studentId,
    instructor_id: sara.id,
    title: 'مکث میانی در IELTS Speaking Part 2',
    skill: 'speaking',
    severity: 'medium',
    instructor_note:
      'هنگام فکر کردن برای ایده بعدی، از عبارات پرکننده طبیعی مثل "Actually, what stands out to me is..." استفاده کنید.',
    recommended_practice:
      'ضبط صدای ۹۰ ثانیه‌ای روی موضوع «یک سفر به‌یادماندنی» بدون توقف بیش از ۲ ثانیه',
    completed: false,
    created_at: isoHoursFromNow(-46),
  })
}

// ==================== Term Packages & Enrollments ====================

interface RawPackageRow {
  id: string
  instructor_id: string
  title: string
  total_sessions: number
  price: number
  duration_minutes: number
  day_of_week: string
  start_time: string
  alternating_weeks: number
  is_active: number
  created_at: string
}

function hydratePackage(row: RawPackageRow): PackageRecord {
  return {
    id: row.id,
    instructor_id: row.instructor_id,
    title: row.title,
    total_sessions: row.total_sessions,
    price: row.price,
    duration_minutes: row.duration_minutes,
    day_of_week: normalizeDaysOfWeek(row.day_of_week),
    start_time: row.start_time,
    alternating_weeks: Boolean(row.alternating_weeks),
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
  }
}

export function createPackage(params: {
  id?: string
  instructor_id: string
  title: string
  total_sessions: number
  price: number
  duration_minutes: number
  day_of_week: string | readonly string[]
  start_time: string
  alternating_weeks?: boolean
  is_active?: boolean
  created_at?: string
}): PackageRecord {
  const normalizedDays = normalizeDaysOfWeek(params.day_of_week)
  parseStartTime(params.start_time)

  const pkg: PackageRecord = {
    id: params.id ?? crypto.randomUUID(),
    instructor_id: params.instructor_id,
    title: params.title.trim(),
    total_sessions: Math.trunc(params.total_sessions),
    price: Math.trunc(params.price),
    duration_minutes: Math.trunc(params.duration_minutes),
    day_of_week: normalizedDays,
    start_time: params.start_time.trim(),
    alternating_weeks: Boolean(params.alternating_weeks),
    is_active: params.is_active ?? true,
    created_at: params.created_at ?? new Date().toISOString(),
  }

  getDb()
    .prepare(
      `INSERT INTO packages (
        id, instructor_id, title, total_sessions, price, duration_minutes,
        day_of_week, start_time, alternating_weeks, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      pkg.id,
      pkg.instructor_id,
      pkg.title,
      pkg.total_sessions,
      pkg.price,
      pkg.duration_minutes,
      JSON.stringify(pkg.day_of_week),
      pkg.start_time,
      pkg.alternating_weeks ? 1 : 0,
      pkg.is_active ? 1 : 0,
      pkg.created_at,
    )

  return pkg
}

export function listPackages(filter?: {
  instructorId?: string
  onlyActive?: boolean
}): PackageRecord[] {
  const db = getDb()
  const clauses: string[] = []
  const args: Array<string | number> = []
  if (filter?.instructorId) {
    clauses.push('instructor_id = ?')
    args.push(filter.instructorId)
  }
  if (filter?.onlyActive) {
    clauses.push('is_active = 1')
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = db
    .prepare(`SELECT * FROM packages ${whereSql} ORDER BY created_at DESC`)
    .all(...args) as RawPackageRow[]
  return rows.map(hydratePackage)
}

export function getPackageById(packageId: string): PackageRecord | null {
  const row = getDb()
    .prepare('SELECT * FROM packages WHERE id = ?')
    .get(packageId) as RawPackageRow | undefined
  return row ? hydratePackage(row) : null
}

export function listEnrollments(filter?: {
  studentId?: string
  instructorId?: string
  packageId?: string
}): EnrollmentRecord[] {
  const db = getDb()
  if (filter?.instructorId) {
    return db
      .prepare(
        `SELECT e.*
         FROM enrollments e
         JOIN packages p ON p.id = e.package_id
         WHERE p.instructor_id = ?
         ORDER BY e.created_at DESC`,
      )
      .all(filter.instructorId) as EnrollmentRecord[]
  }
  if (filter?.studentId && filter?.packageId) {
    return db
      .prepare('SELECT * FROM enrollments WHERE student_id = ? AND package_id = ? ORDER BY created_at DESC')
      .all(filter.studentId, filter.packageId) as EnrollmentRecord[]
  }
  if (filter?.studentId) {
    return db
      .prepare('SELECT * FROM enrollments WHERE student_id = ? ORDER BY created_at DESC')
      .all(filter.studentId) as EnrollmentRecord[]
  }
  if (filter?.packageId) {
    return db
      .prepare('SELECT * FROM enrollments WHERE package_id = ? ORDER BY created_at DESC')
      .all(filter.packageId) as EnrollmentRecord[]
  }
  return db.prepare('SELECT * FROM enrollments ORDER BY created_at DESC').all() as EnrollmentRecord[]
}

export function getEnrollmentById(enrollmentId: string): EnrollmentRecord | null {
  const row = getDb()
    .prepare('SELECT * FROM enrollments WHERE id = ?')
    .get(enrollmentId) as EnrollmentRecord | undefined
  return row ?? null
}

export function getStudentActiveEnrollmentForPackage(
  studentId: string,
  packageId: string,
): EnrollmentRecord | null {
  const row = getDb()
    .prepare("SELECT * FROM enrollments WHERE student_id = ? AND package_id = ? AND status = 'active' LIMIT 1")
    .get(studentId, packageId) as EnrollmentRecord | undefined
  return row ?? null
}

export function listInstructorScheduleIntervals(instructorId: string): ScheduleInterval[] {
  const db = getDb()
  const bookingIntervals = db
    .prepare('SELECT id, start_at, end_at, status, session_status FROM bookings WHERE instructor_id = ?')
    .all(instructorId) as ScheduleInterval[]
  const timeOffIntervals = db
    .prepare('SELECT id, start_at, end_at FROM time_off_blocks WHERE instructor_id = ?')
    .all(instructorId) as ScheduleInterval[]
  return [...bookingIntervals, ...timeOffIntervals]
}

export function listStudentScheduleIntervals(studentId: string): ScheduleInterval[] {
  return getDb()
    .prepare('SELECT id, start_at, end_at, status, session_status FROM bookings WHERE student_id = ?')
    .all(studentId) as ScheduleInterval[]
}

export type EnrollPackageAtomicResult =
  | {
      ok: true
      enrollment: EnrollmentRecord
      bookings: BookingRecord[]
    }
  | {
      ok: false
      status: number
      code: string
      message: string
      conflicts?: ScheduleConflict[]
    }

export function enrollStudentInPackageAtomic(params: {
  student: UserRecord
  pkg: PackageRecord
  instructor: UserRecord
  paymentMethod?: string
  note?: string
}): EnrollPackageAtomicResult {
  const db = getDb()

  const result = db.transaction((): EnrollPackageAtomicResult => {
    const existingActive = getStudentActiveEnrollmentForPackage(params.student.id, params.pkg.id)
    if (existingActive) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_ENROLLED',
        message: 'You are already enrolled in this term package',
      }
    }

    const candidateSessions = generateTermClassDates({
      day_of_week: params.pkg.day_of_week,
      start_time: params.pkg.start_time,
      total_sessions: params.pkg.total_sessions,
      duration_minutes: params.pkg.duration_minutes,
      alternating_weeks: params.pkg.alternating_weeks,
    })

    const instructorConflicts = findScheduleConflicts(
      candidateSessions,
      listInstructorScheduleIntervals(params.instructor.id),
    )
    if (instructorConflicts.length > 0) {
      return {
        ok: false,
        status: 409,
        code: 'SCHEDULE_CONFLICT',
        message: 'Instructor has a conflicting session or time-off block during one of the term dates',
        conflicts: instructorConflicts,
      }
    }

    const studentConflicts = findScheduleConflicts(
      candidateSessions,
      listStudentScheduleIntervals(params.student.id),
    )
    if (studentConflicts.length > 0) {
      return {
        ok: false,
        status: 409,
        code: 'STUDENT_SCHEDULE_CONFLICT',
        message: 'You already have another class scheduled during one of the term dates',
        conflicts: studentConflicts,
      }
    }

    const now = new Date().toISOString()
    const enrollmentId = crypto.randomUUID()
    const paymentRef = `PAY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
    const enrollment: EnrollmentRecord = {
      id: enrollmentId,
      student_id: params.student.id,
      package_id: params.pkg.id,
      status: 'active',
      amount_paid: params.pkg.price,
      payment_reference: paymentRef,
      created_at: now,
    }

    db.prepare(
      `INSERT INTO enrollments (id, student_id, package_id, status, amount_paid, payment_reference, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      enrollment.id,
      enrollment.student_id,
      enrollment.package_id,
      enrollment.status,
      enrollment.amount_paid,
      enrollment.payment_reference,
      enrollment.created_at,
    )

    const primaryLanguage = params.instructor.teaching_languages[0] ?? 'زبان'
    const createdBookings: BookingRecord[] = []
    const insertBookingStmt = db.prepare(
      `INSERT INTO bookings (
        id, student_id, instructor_id, slot_id, enrollment_id, start_at, end_at, is_trial, note,
        status, session_status, attendance, attendance_dispute_reason, join_url,
        recording_url, materials_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    const insertClassStmt = db.prepare(
      `INSERT INTO classes (
        id, booking_id, student_id, instructor_id, enrollment_id, start_at, end_at, session_status,
        join_url, recording_url, materials_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )

    for (const session of candidateSessions) {
      const bookingId = crypto.randomUUID()
      const slotId = `term-${enrollment.id}-${session.session_number}`
      const materials: ClassMaterial[] = [
        {
          id: crypto.randomUUID(),
          title: `محتوای جلسه ${session.session_number} — ${params.pkg.title}`,
          kind: 'slides',
          summary: `سرفصل جلسه ${session.session_number} از ${params.pkg.total_sessions} (${primaryLanguage})`,
        },
      ]
      const materialsJson = JSON.stringify(materials)
      const sessionNote =
        params.note && params.note.trim()
          ? `${params.pkg.title} (جلسه ${session.session_number} از ${params.pkg.total_sessions}) — ${params.note.trim()}`
          : `${params.pkg.title} — جلسه ${session.session_number} از ${params.pkg.total_sessions}`
      const joinUrl = `https://classroom.institute.local/room/${bookingId}`

      deleteUnbookedOverlappingSlots(
        params.instructor.id,
        Date.parse(session.start_at),
        Date.parse(session.end_at),
      )

      insertBookingStmt.run(
        bookingId,
        params.student.id,
        params.instructor.id,
        slotId,
        enrollment.id,
        session.start_at,
        session.end_at,
        0,
        sessionNote,
        'confirmed',
        'ready',
        'pending',
        null,
        joinUrl,
        null,
        materialsJson,
        now,
      )

      insertClassStmt.run(
        crypto.randomUUID(),
        bookingId,
        params.student.id,
        params.instructor.id,
        enrollment.id,
        session.start_at,
        session.end_at,
        'ready',
        joinUrl,
        null,
        materialsJson,
        now,
      )

      createdBookings.push({
        id: bookingId,
        student_id: params.student.id,
        instructor_id: params.instructor.id,
        slot_id: slotId,
        enrollment_id: enrollment.id,
        start_at: session.start_at,
        end_at: session.end_at,
        is_trial: false,
        note: sessionNote,
        status: 'confirmed',
        session_status: 'ready',
        attendance: 'pending',
        attendance_dispute_reason: null,
        join_url: joinUrl,
        recording_url: null,
        materials,
        created_at: now,
      })
    }

    return {
      ok: true,
      enrollment,
      bookings: createdBookings,
    }
  })

  return result()
}

