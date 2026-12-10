import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import bcrypt from 'bcryptjs'
import express, { type NextFunction, type Request, type Response } from 'express'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import { z } from 'zod'

import { seedDatabase } from './backend/seed.js'
import {
  addFavorite,
  bookSlotAtomic,
  countActiveAdminsExcluding,
  countUnreadNotifications,
  createNotification,
  createPackage,
  createRole,
  createUser,
  deleteHomeworkTemplate,
  deleteSlot,
  deleteTaxonomy,
  deleteTimeOff,
  deleteUnbookedOverlappingSlots,
  deleteWeakArea,
  enrollStudentInPackageAtomic,
  getBookingById,
  getBookingHistory,
  getComplaintById,
  getEnrollmentById,
  getHomeworkById,
  getHomeworkTemplateById,
  getInstructorRatingStats,
  getInstructorSlots,
  getInstructorStudentNote,
  getMaskedPaymentConfig,
  getMaskedSmtpConfig,
  getNotificationById,
  getNotificationTemplate,
  getPackageById,
  getPaymentSettings,
  getPlatformSettings,
  getPolicyRetentionSettings,
  getReviewByBookingId,
  getReviewById,
  getRoleByCode,
  getRoleById,
  getSlotById,
  getSmtpSettings,
  getTaxonomyById,
  getTimeOffById,
  getUserByEmail,
  getUserById,
  getWeakAreaById,
  hasTaxonomyDuplicate,
  insertComplaint,
  insertEvaluation,
  insertHomework,
  insertHomeworkTemplate,
  insertMessage,
  insertModerationRequest,
  insertReview,
  insertSlot,
  insertTaxonomy,
  insertTimeOff,
  insertWeakArea,
  isStudentAssignedToInstructor,
  listAuditEvents,
  listBookings,
  listComplaints,
  listEnrollments,
  listEvaluations,
  listFavoriteIds,
  listHomework,
  listHomeworkTemplates,
  listInstructorScheduleIntervals,
  listInstructorTimeOff,
  listMessages,
  listModerationRequests,
  listNotifications,
  listNotificationTemplates,
  listPackages,
  listPermissions,
  listReviews,
  listRoles,
  listTaxonomy,
  listUsers,
  listWeakAreas,
  markAllNotificationsRead,
  markNotificationRead,
  recordAuditEvent,
  recordBookingHistory,
  removeFavorite,
  rescheduleBookingAtomic,
  saveNotificationTemplate,
  savePaymentSettings,
  savePlatformSettings,
  savePolicyRetentionSettings,
  saveSmtpSettings,
  seedWeeklySlotsForInstructor,
  setInstructorStudentNote,
  setUserRoles,
  toUserResponse,
  updateBooking,
  updateComplaint,
  updateHomework,
  updateReviewModeration,
  updateRolePermissions,
  updateSlotBooking,
  updateTaxonomy,
  updateUser,
  updateWeakAreaCompleted,
  type AvailabilitySlot,
  type BookingRecord,
  type ClassMessage,
  type ComplaintRecord,
  type EvaluationRecord,
  type HomeworkRecord,
  type HomeworkTemplate,
  type PackageRecord,
  type ReviewModerationRequest,
  type ReviewRecord,
  type TaxonomyItem,
  type TimeOffBlock,
  type UserRecord,
  type UserRole,
  type WeakAreaRecord,
} from './server/store.js'
import {
  findScheduleConflicts,
  generateTermClassDates,
  normalizeDaysOfWeek,
} from './shared/termSchedule.js'

seedDatabase()

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3000)
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex')
const JWT_EXPIRE_MINUTES = Number(process.env.JWT_EXPIRE_MINUTES || 60)
const MEDIA_DIR = process.env.MEDIA_DIR || path.resolve(SERVER_DIR, 'media')
const AVATARS_DIR = path.join(MEDIA_DIR, 'avatars')
const RESUMES_DIR = path.join(MEDIA_DIR, 'resumes')

fs.mkdirSync(AVATARS_DIR, { recursive: true })
fs.mkdirSync(RESUMES_DIR, { recursive: true })

const MAINTENANCE_MESSAGE = 'سامانه موقتاً در حال به‌روزرسانی است. لطفاً بعداً مراجعه کنید.'
const REGISTRATION_WINDOW_DAYS = 7
const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const MAX_RESUME_BYTES = 5 * 1024 * 1024
const ALLOWED_AVATAR_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
}
const ALLOWED_RESUME_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
}

const INSTRUCTOR_ONLY_FIELDS = new Set([
  'bio',
  'years_of_experience',
  'short_summary',
  'hourly_rate',
  'teaching_languages',
  'resume_file_name',
  'certifications',
  'teaching_history',
])
const STUDENT_ONLY_FIELDS = new Set(['current_level', 'learning_goal'])

interface AuthedRequest extends Request {
  currentUser?: UserRecord
}

interface TokenPayload {
  sub: string
  role: UserRole
  roles: string[]
}

function csvCell(val: unknown): string {
  let str = String(val ?? '')
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`
  }
  return `"${str.replace(/"/g, '""')}"`
}

function isSafeUrlOrPath(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  if (trimmed.startsWith('/media/')) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details: unknown = {},
): Response {
  return res.status(status).json({
    error: {
      code,
      message,
      details,
    },
  })
}

function signAccessToken(user: UserRecord): string {
  const roles = user.roles.length > 0 ? user.roles : [user.role]
  return jwt.sign({ sub: user.id, role: user.role, roles }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${JWT_EXPIRE_MINUTES}m`,
  })
}

function decodeTokenFromHeader(header: string | undefined): TokenPayload | null {
  if (!header || !header.toLowerCase().startsWith('bearer ')) {
    return null
  }
  const token = header.slice(7).trim()
  if (!token) return null
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] })
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      typeof decoded.sub === 'string' &&
      typeof (decoded as { role?: unknown }).role === 'string'
    ) {
      const rawRole = (decoded as { role: UserRole }).role
      const rawRoles = (decoded as { roles?: unknown }).roles
      const roles = Array.isArray(rawRoles)
        ? rawRoles.filter((r): r is string => typeof r === 'string')
        : [rawRole]
      return {
        sub: decoded.sub,
        role: rawRole,
        roles: roles.length > 0 ? roles : [rawRole],
      }
    }
    return null
  } catch {
    return null
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const payload = decodeTokenFromHeader(req.headers.authorization)
  if (!payload) {
    sendError(res, 401, 'INVALID_TOKEN', 'Invalid or expired token')
    return
  }
  const user = getUserById(payload.sub)
  if (!user) {
    sendError(res, 401, 'INVALID_TOKEN', 'Invalid or expired token')
    return
  }
  if (!user.is_active) {
    sendError(res, 403, 'ACCOUNT_SUSPENDED', 'This account has been suspended')
    return
  }
  req.currentUser = user
  next()
}

function checkPermission(permissionName: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      const currentUser = req.currentUser
      if (!currentUser || !currentUser.permissions.includes(permissionName)) {
        sendError(res, 403, 'FORBIDDEN', `Missing required permission: ${permissionName}`)
        return
      }
      next()
    })
  }
}

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['student', 'instructor']),
})

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
})

const forgotPasswordSchema = z.object({
  email: z.string().email(),
})

const teachingHistoryEntrySchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(160),
  institution: z.string().trim().max(160).optional().default(''),
  period: z.string().trim().max(80).optional().default(''),
  description: z.string().trim().max(600).optional().default(''),
  auto_generated: z.boolean().optional(),
})

const profileUpdateSchema = z
  .object({
    full_name: z.string().max(255).optional(),
    phone_number: z.string().max(50).optional(),
    avatar_url: z
      .string()
      .max(1024)
      .refine((v) => isSafeUrlOrPath(v), { message: 'Unsafe avatar URL' })
      .optional(),
    timezone: z.string().max(64).optional(),
    date_of_birth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    education_level: z.string().max(64).optional(),
    bio: z.string().max(5000).optional(),
    years_of_experience: z.number().int().min(0).optional(),
    short_summary: z.string().max(200).optional(),
    hourly_rate: z.number().int().min(0).optional(),
    teaching_languages: z.array(z.string().min(1).max(64)).max(20).optional(),
    resume_file_name: z.string().max(255).optional(),
    certifications: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    teaching_history: z.array(teachingHistoryEntrySchema).max(30).optional(),
    current_level: z.string().max(64).optional(),
    learning_goal: z.string().max(1000).optional(),
  })
  .strict()

const platformSettingsUpdateSchema = z
  .object({
    institute_name: z.string().trim().min(1).max(120).optional(),
    support_email: z.string().trim().email().optional(),
    default_class_duration: z.number().int().min(1).max(1440).optional(),
    min_cancellation_hours: z.number().int().min(0).max(720).optional(),
    default_hourly_rate: z.number().int().min(0).max(1_000_000_000).optional(),
    currency: z.string().trim().min(1).max(16).optional(),
    commission_rate: z.number().int().min(0).max(100).optional(),
    enable_email_notifications: z.boolean().optional(),
    maintenance_mode: z.boolean().optional(),
  })
  .strict()

const complaintCreateSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(2000),
})

const complaintStatusUpdateSchema = z.object({
  status: z.enum(['in_progress', 'resolved']),
})

const adminComplaintUpdateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved']).optional(),
  admin_reply: z.string().max(2000).optional(),
  internal_note: z.string().max(2000).optional(),
  assigned_to: z.string().max(120).nullable().optional(),
})

const adminUserUpdateSchema = z
  .object({
    full_name: z.string().trim().min(1).max(255).optional(),
    phone_number: z.string().trim().max(50).optional(),
    timezone: z.string().trim().max(64).optional(),
    current_level: z.string().trim().max(64).optional(),
    hourly_rate: z.number().int().min(0).max(1_000_000_000).optional(),
    education_level: z.string().trim().max(64).optional(),
  })
  .strict()

const createAdminSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  full_name: z.string().trim().min(1).max(255),
  phone_number: z.string().trim().max(50).optional().default(''),
})

const roleCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z][a-z0-9_]*$/, 'Role code must be lowercase alphanumeric with underscores'),
  name_fa: z.string().trim().min(1).max(100),
  name_en: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).optional().default(''),
  permissions: z.array(z.string().min(1)).max(100),
})

const roleUpdateSchema = z.object({
  name_fa: z.string().trim().min(1).max(100).optional(),
  name_en: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  permissions: z.array(z.string().min(1)).max(100),
})

const userRolesUpdateSchema = z.object({
  roles: z.array(z.string().trim().min(1)).min(1).max(10),
})

const instructorRejectSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
})

const taxonomyCreateSchema = z.object({
  kind: z.enum(['language', 'level', 'subject']),
  code: z.string().trim().min(1).max(40),
  label_fa: z.string().trim().min(1).max(100),
  label_en: z.string().trim().min(1).max(100),
  active: z.boolean().optional().default(true),
})

const taxonomyUpdateSchema = z.object({
  label_fa: z.string().trim().min(1).max(100).optional(),
  label_en: z.string().trim().min(1).max(100).optional(),
  active: z.boolean().optional(),
})

const adminAttendanceCorrectionSchema = z.object({
  attendance: z.enum(['present', 'late', 'absent', 'excused']),
  reason: z.string().trim().min(3).max(500),
})

const adminBookingCancelSchema = z.object({
  reason: z.string().trim().min(3).max(500),
})

const adminReviewModerateSchema = z.object({
  moderation_status: z.enum(['published', 'hidden', 'rejected']),
  reason: z.string().trim().min(2).max(500),
})

const smtpUpdateSchema = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.number().int().min(1).max(65535),
  username: z.string().trim().max(255),
  password: z.string().max(500).optional(),
  sender_name: z.string().trim().min(1).max(120),
  sender_email: z.string().trim().email(),
  use_tls: z.boolean(),
})

const smtpTestSchema = z.object({
  recipient_email: z.string().trim().email(),
})

const paymentUpdateSchema = z.object({
  provider: z.enum(['zarinpal', 'idpay', 'stripe', 'manual']),
  merchant_id: z.string().trim().max(120),
  secret_key: z.string().max(500).optional(),
  webhook_secret: z.string().max(500).optional(),
  currency: z.string().trim().min(1).max(16),
  enabled_methods: z.array(z.string().trim().min(1).max(40)).max(10),
  sandbox_mode: z.boolean(),
})

const policyRetentionUpdateSchema = z.object({
  late_submission_policy: z.enum(['allow_marked_late', 'block_after_deadline']),
  refund_policy: z.enum(['full_within_window', 'credit_only', 'manual_review']),
  booking_horizon_days: z.number().int().min(1).max(365),
  retention_accounts_days: z.number().int().min(30).max(3650),
  retention_audit_days: z.number().int().min(30).max(3650),
  retention_recordings_days: z.number().int().min(7).max(3650),
})

const notificationTemplateUpdateSchema = z.object({
  channel_email: z.boolean(),
  channel_in_app: z.boolean(),
  subject_fa: z.string().trim().min(1).max(200),
  body_fa: z.string().trim().min(1).max(1000),
})

const bookingCreateSchema = z.object({
  instructor_id: z.string().min(1),
  slot_id: z.string().min(1),
  is_trial: z.boolean().optional().default(false),
  note: z.string().max(500).optional().default(''),
})

const bookingRescheduleSchema = z.object({
  new_slot_id: z.string().min(1),
  reason: z.string().max(300).optional().default(''),
})

const bookingReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(2).max(1000),
})

const attendanceDisputeSchema = z.object({
  reason: z.string().trim().min(3).max(500),
})

const homeworkSubmitSchema = z.object({
  submission_text: z.string().trim().min(1).max(5000),
  file_name: z.string().max(255).nullable().optional(),
})

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_BYTES + 1 },
})

function enrichPackage(pkg: PackageRecord) {
  const instructor = getUserById(pkg.instructor_id)
  const enrollments = listEnrollments({ packageId: pkg.id }).filter((e) => e.status === 'active')
  return {
    ...pkg,
    instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
    instructor_avatar_url: instructor?.avatar_url ?? '',
    instructor_languages: instructor?.teaching_languages ?? [],
    enrolled_count: enrollments.length,
  }
}

function enrichBooking(booking: BookingRecord) {
  const instructor = getUserById(booking.instructor_id)
  const student = getUserById(booking.student_id)
  const review = getReviewByBookingId(booking.id)
  let packageTitle: string | null = null
  if (booking.enrollment_id) {
    const enrollment = getEnrollmentById(booking.enrollment_id)
    if (enrollment) {
      packageTitle = getPackageById(enrollment.package_id)?.title ?? null
    }
  }
  return {
    ...booking,
    enrollment_id: booking.enrollment_id ?? null,
    package_title: packageTitle,
    instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
    instructor_avatar_url: instructor?.avatar_url ?? '',
    instructor_languages: instructor?.teaching_languages ?? [],
    instructor_rate: instructor?.hourly_rate ?? 0,
    student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
    student_email: student?.email ?? '',
    student_avatar_url: student?.avatar_url ?? '',
    student_level: student?.current_level ?? 'beginner',
    student_goal: student?.learning_goal ?? '',
    review,
  }
}

function enrichHomework(hw: HomeworkRecord) {
  const instructor = getUserById(hw.instructor_id)
  const student = getUserById(hw.student_id)
  const nowMs = Date.now()
  const dueMs = new Date(hw.due_at).getTime()
  const effectiveStatus =
    hw.status === 'published' && Number.isFinite(dueMs) && dueMs < nowMs ? 'overdue' : hw.status
  return {
    ...hw,
    status: effectiveStatus,
    instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
    student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
  }
}

function calculateBookingGrossAmount(
  booking: BookingRecord,
  settings: { default_hourly_rate: number },
): number {
  if (booking.status !== 'completed' || booking.is_trial) return 0
  if (booking.enrollment_id) {
    const enrollment = getEnrollmentById(booking.enrollment_id)
    if (enrollment) {
      const pkg = getPackageById(enrollment.package_id)
      if (pkg && pkg.total_sessions > 0) {
        return Math.round((enrollment.amount_paid || pkg.price) / pkg.total_sessions)
      }
    }
  }
  const instructor = getUserById(booking.instructor_id)
  const rate = instructor?.hourly_rate || settings.default_hourly_rate || 0
  const durationHours = Math.max(
    0.5,
    (Date.parse(booking.end_at) - Date.parse(booking.start_at)) / 3_600_000 || 1,
  )
  return Math.round(rate * durationHours)
}

function hasValidResumeSignature(ext: string, buffer: Buffer): boolean {
  if (ext === '.pdf') {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  }
  if (ext === '.doc') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1
    )
  }
  if (ext === '.docx') {
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
      (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08)
    )
  }
  return false
}

function isBookingActiveStatus(status: BookingRecord['status']): boolean {
  return status === 'confirmed' || status === 'rescheduled'
}

function checkStudentCancellationWindow(
  startAtIso: string,
  minHours: number,
): { ok: true } | { ok: false; code: string; message: string } {
  const startMs = Date.parse(startAtIso)
  if (!Number.isFinite(startMs)) return { ok: true }
  const hoursRemaining = (startMs - Date.now()) / 3_600_000
  if (hoursRemaining <= 0) {
    return {
      ok: false,
      code: 'SESSION_ALREADY_STARTED',
      message: 'Cannot modify a session that has already started',
    }
  }
  if (minHours > 0 && hoursRemaining < minHours) {
    return {
      ok: false,
      code: 'CANCELLATION_WINDOW_PASSED',
      message: `Modifications must be requested at least ${minHours} hours before session start`,
    }
  }
  return { ok: true }
}

const app = express()
app.use(express.json())

// Maintenance mode middleware
const ALWAYS_ALLOWED_PATHS = new Set(['/health', '/api/v1/auth/login', '/api/v1/auth/forgot-password'])
app.use((req: Request, res: Response, next: NextFunction) => {
  if (
    !req.path.startsWith('/api/') ||
    ALWAYS_ALLOWED_PATHS.has(req.path) ||
    req.method === 'OPTIONS'
  ) {
    next()
    return
  }
  const token = decodeTokenFromHeader(req.headers.authorization)
  if (token && (token.role === 'admin' || token.roles.includes('admin'))) {
    next()
    return
  }
  if (getPlatformSettings().maintenance_mode) {
    sendError(res, 503, 'MAINTENANCE_MODE', MAINTENANCE_MESSAGE)
    return
  }
  next()
})

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', database: 'sqlite' })
})

// Auth routes
app.post('/api/v1/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const email = parsed.data.email.toLowerCase()
  if (getUserByEmail(email)) {
    sendError(res, 409, 'EMAIL_EXISTS', 'Email already registered')
    return
  }
  const user = createUser({
    email,
    password: parsed.data.password,
    role: parsed.data.role,
    roles: [parsed.data.role],
  })
  if (user.roles.includes('student')) {
    createNotification({
      user_id: user.id,
      title: 'خوش آمدید به مؤسسه آموزش آنلاین',
      message: 'پروفایل خود را تکمیل کنید و اولین جلسه آموزشی را با مدرس دلخواهتان رزرو کنید.',
      type: 'system',
      link: '/dashboard/student/discover',
    })
  }
  res.status(201).json({
    user: toUserResponse(user),
    access_token: signAccessToken(user),
    token_type: 'bearer',
  })
})

app.post('/api/v1/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const email = parsed.data.email.toLowerCase()
  const user = getUserByEmail(email)
  if (!user || !bcrypt.compareSync(parsed.data.password, user.hashed_password)) {
    sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password')
    return
  }
  if (!user.is_active) {
    sendError(res, 403, 'ACCOUNT_SUSPENDED', 'This account has been suspended')
    return
  }
  res.json({
    user: toUserResponse(user),
    access_token: signAccessToken(user),
    token_type: 'bearer',
  })
})

app.post('/api/v1/auth/forgot-password', (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const normalizedEmail = parsed.data.email.toLowerCase()
  const matched = getUserByEmail(normalizedEmail)
  if (matched) {
    recordAuditEvent({
      actor: matched,
      action: 'auth.password_reset_requested',
      entity_type: 'user',
      entity_id: matched.id,
      before: null,
      after: { email: matched.email },
    })
  }
  res.json({
    ok: true,
    message: 'If this email is registered, password reset instructions have been sent.',
  })
})

app.get('/api/v1/auth/me', checkPermission('profile:read'), (req: AuthedRequest, res) => {
  res.json(toUserResponse(req.currentUser!))
})

app.put('/api/v1/auth/profile', checkPermission('profile:update'), (req: AuthedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const currentUser = req.currentUser!
  const dataRecord = parsed.data as Record<string, unknown>
  const suppliedKeys = Object.keys(dataRecord)
  const forbidden: string[] = []
  const isInstructor = currentUser.roles.includes('instructor')
  const isStudent = currentUser.roles.includes('student')

  for (const key of suppliedKeys) {
    if (dataRecord[key] === undefined) continue
    if (!isInstructor && INSTRUCTOR_ONLY_FIELDS.has(key)) {
      forbidden.push(key)
    }
    if (!isStudent && STUDENT_ONLY_FIELDS.has(key)) {
      forbidden.push(key)
    }
  }
  if (forbidden.length > 0) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Fields not allowed for this role', {
      fields: forbidden.sort(),
    })
    return
  }

  const updated = updateUser(currentUser.id, parsed.data)
  res.json(toUserResponse(updated ?? currentUser))
})

// Uploads
app.post(
  '/api/v1/uploads/avatar',
  checkPermission('profile:update'),
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        sendError(res, 422, 'VALIDATION_ERROR', 'Avatar must be 2 MB or smaller')
        return
      }
      next()
    })
  },
  (req: AuthedRequest, res) => {
    const file = req.file
    if (!file) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Uploaded file is empty')
      return
    }
    const suffix = ALLOWED_AVATAR_TYPES[(file.mimetype || '').toLowerCase()]
    if (!suffix) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Only JPEG, PNG, WebP or GIF images are allowed')
      return
    }
    if (file.size === 0) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Uploaded file is empty')
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Avatar must be 2 MB or smaller')
      return
    }
    fs.mkdirSync(AVATARS_DIR, { recursive: true })
    const filename = `${crypto.randomUUID().replace(/-/g, '')}${suffix}`
    fs.writeFileSync(path.join(AVATARS_DIR, filename), file.buffer)
    res.status(201).json({ avatar_url: `/media/avatars/${filename}` })
  },
)

app.post(
  '/api/v1/uploads/resume',
  checkPermission('instructor:resume'),
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        sendError(res, 422, 'VALIDATION_ERROR', 'Resume must be 5 MB or smaller')
        return
      }
      next()
    })
  },
  (req: AuthedRequest, res) => {
    const file = req.file
    if (!file || file.size === 0) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Uploaded resume file is empty')
      return
    }
    if (file.size > MAX_RESUME_BYTES) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Resume must be 5 MB or smaller')
      return
    }
    const mime = (file.mimetype || '').toLowerCase()
    const extByMime = ALLOWED_RESUME_TYPES[mime]
    const extByName = path.extname(file.originalname || '').toLowerCase()
    const allowedExts = new Set(['.pdf', '.doc', '.docx'])
    const finalExt =
      extByMime || (mime === 'application/octet-stream' && allowedExts.has(extByName) ? extByName : '')
    if (!finalExt || !hasValidResumeSignature(finalExt, file.buffer)) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Only valid PDF, DOC, or DOCX resume files are allowed')
      return
    }
    fs.mkdirSync(RESUMES_DIR, { recursive: true })
    const storedName = `${crypto.randomUUID().replace(/-/g, '')}${finalExt}`
    fs.writeFileSync(path.join(RESUMES_DIR, storedName), file.buffer)
    const cleanName = path.basename(file.originalname || storedName).slice(0, 200)
    updateUser(req.currentUser!.id, { resume_file_name: cleanName })
    res.status(201).json({
      resume_file_name: cleanName,
      url: `/media/resumes/${storedName}`,
    })
  },
)

app.use('/media', express.static(MEDIA_DIR))

// Complaints
function sanitizeComplaintForUser(complaint: ComplaintRecord) {
  return {
    id: complaint.id,
    user_id: complaint.user_id,
    subject: complaint.subject,
    description: complaint.description,
    status: complaint.status,
    admin_reply: complaint.admin_reply,
    responded_at: complaint.responded_at,
    created_at: complaint.created_at,
  }
}

app.get('/api/v1/complaints/mine', checkPermission('support:submit'), (req: AuthedRequest, res) => {
  const mine = listComplaints(req.currentUser!.id).map(sanitizeComplaintForUser)
  res.json(mine)
})

app.post('/api/v1/complaints', checkPermission('support:submit'), (req: AuthedRequest, res) => {
  const parsed = complaintCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const complaint: ComplaintRecord = {
    id: crypto.randomUUID(),
    user_id: req.currentUser!.id,
    subject: parsed.data.subject,
    description: parsed.data.description,
    status: 'open',
    admin_reply: '',
    internal_note: '',
    assigned_to: null,
    responded_at: null,
    created_at: new Date().toISOString(),
  }
  insertComplaint(complaint)
  createNotification({
    user_id: req.currentUser!.id,
    title: 'تیکت پشتیبانی ثبت شد',
    message: `تیکت «${complaint.subject}» برای مدیر مؤسسه ارسال شد و در صف بررسی است.`,
    type: 'support',
    link: '/dashboard/support',
  })
  res.status(201).json(sanitizeComplaintForUser(complaint))
})

// Public-authed Taxonomy endpoint
app.get('/api/v1/taxonomy', checkPermission('taxonomy:view'), (_req, res) => {
  res.json(listTaxonomy(true))
})

// Notifications
app.get('/api/v1/notifications', checkPermission('notifications:manage'), (req: AuthedRequest, res) => {
  res.json(listNotifications(req.currentUser!.id))
})

app.patch(
  '/api/v1/notifications/:notificationId/read',
  checkPermission('notifications:manage'),
  (req: AuthedRequest, res) => {
    const item = getNotificationById(String(req.params.notificationId))
    if (!item || item.user_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Notification not found')
      return
    }
    markNotificationRead(item.id)
    item.is_read = true
    res.json(item)
  },
)

app.post(
  '/api/v1/notifications/read-all',
  checkPermission('notifications:manage'),
  (req: AuthedRequest, res) => {
    markAllNotificationsRead(req.currentUser!.id)
    res.json({ ok: true })
  },
)

// Dashboard stats
app.get('/api/v1/dashboard/admin/stats', checkPermission('admin:dashboard'), (_req, res) => {
  const users = listUsers()
  const pendingInstructors = users.filter(
    (u) => u.roles.includes('instructor') && !u.is_approved,
  ).length
  const openComplaints = listComplaints().filter((c) => c.status === 'open').length
  const allBookings = listBookings()
  const activeClasses = allBookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'rescheduled',
  ).length
  const completedBookings = allBookings.filter((b) => b.status === 'completed')
  const settings = getPlatformSettings()
  const totalRevenue = completedBookings.reduce(
    (sum, booking) => sum + calculateBookingGrossAmount(booking, settings),
    0,
  )
  const activeUsersCount = users.filter((u) => u.is_active).length

  res.json({
    pending_instructors: pendingInstructors,
    total_users: users.length,
    active_classes: activeClasses,
    open_complaints: openComplaints,
    uptime_seconds: Math.max(1, Math.round(process.uptime())),
    uptime_percent: 99.9,
    active_users_count: activeUsersCount,
    total_revenue: totalRevenue,
    currency: settings.currency,
  })
})

app.get(
  '/api/v1/dashboard/instructor/stats',
  checkPermission('instructor:dashboard'),
  (req: AuthedRequest, res) => {
    const instructor = req.currentUser!
    const instructorId = instructor.id
    const myBookings = listBookings({ instructorId })
    const todayStr = new Date().toISOString().slice(0, 10)
    const upcomingBookings = myBookings
      .filter((b) => b.status === 'confirmed' || b.status === 'rescheduled')
      .sort((a, b) => a.start_at.localeCompare(b.start_at))
      .map(enrichBooking)

    const todayClasses = upcomingBookings.filter((b) => b.start_at.slice(0, 10) === todayStr).length
    const completedBookings = myBookings.filter((b) => b.status === 'completed')

    const pendingHomeworkItems = listHomework({ instructorId })
      .filter((h) => h.status === 'submitted' || h.status === 'late_submitted')
      .sort((a, b) => (b.submitted_at ?? b.created_at).localeCompare(a.submitted_at ?? a.created_at))
      .map(enrichHomework)

    const uniqueStudents = new Set(myBookings.map((b) => b.student_id)).size
    const ratingStats = getInstructorRatingStats(instructorId)
    const openSlotsCount = getInstructorSlots(instructorId).filter(
      (s) => !s.is_booked && new Date(s.start_at).getTime() > Date.now(),
    ).length

    const settings = getPlatformSettings()
    const commissionRate = settings.commission_rate
    const grossEarnings = completedBookings.reduce(
      (sum, booking) => sum + calculateBookingGrossAmount(booking, settings),
      0,
    )
    const netEarnings = Math.round(grossEarnings * (1 - commissionRate / 100))

    const currentMonthPrefix = new Date().toISOString().slice(0, 7)
    const monthlyGross = completedBookings
      .filter((b) => b.start_at.slice(0, 7) === currentMonthPrefix)
      .reduce((sum, booking) => sum + calculateBookingGrossAmount(booking, settings), 0)
    const monthlyEarnings = Math.round(monthlyGross * (1 - commissionRate / 100))

    const hoursTaught = Number(
      completedBookings
        .reduce((sum, b) => {
          const diff = (Date.parse(b.end_at) - Date.parse(b.start_at)) / 3600000
          return sum + (Number.isFinite(diff) && diff > 0 ? diff : 1)
        }, 0)
        .toFixed(1),
    )

    const dailyClasses7d: Array<{ date: string; count: number }> = []
    for (let offset = 6; offset >= 0; offset -= 1) {
      const dayDate = new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10)
      const count = myBookings.filter(
        (b) =>
          b.start_at.slice(0, 10) === dayDate &&
          b.status !== 'cancelled_by_student' &&
          b.status !== 'cancelled_by_instructor',
      ).length
      dailyClasses7d.push({ date: dayDate, count })
    }

    const recentReviews = listReviews({ instructorId }).slice(0, 3)

    res.json({
      today_classes: todayClasses,
      pending_grading: pendingHomeworkItems.length,
      total_students: uniqueStudents,
      upcoming_bookings: upcomingBookings,
      pending_homework_list: pendingHomeworkItems.slice(0, 4),
      average_rating: ratingStats.average_rating,
      review_count: ratingStats.review_count,
      completed_classes: completedBookings.length,
      hours_taught: hoursTaught,
      gross_earnings: grossEarnings,
      monthly_earnings: monthlyEarnings,
      commission_rate: commissionRate,
      net_earnings: netEarnings,
      currency: settings.currency,
      open_slots_count: openSlotsCount,
      daily_classes_7d: dailyClasses7d,
      recent_reviews: recentReviews,
      rejection_reason: instructor.rejection_reason,
      approval_checklist: {
        has_profile_info: Boolean(instructor.full_name.trim() && instructor.bio.trim()),
        has_resume: Boolean(instructor.resume_file_name.trim() || instructor.short_summary.trim()),
        has_rate_and_languages:
          instructor.hourly_rate > 0 && instructor.teaching_languages.length > 0,
        has_open_slots: openSlotsCount > 0,
      },
    })
  },
)

app.get(
  '/api/v1/dashboard/student/stats',
  checkPermission('student:dashboard'),
  (req: AuthedRequest, res) => {
    const studentId = req.currentUser!.id
    const myBookings = listBookings({ studentId })
    const upcomingList = myBookings
      .filter((b) => b.status === 'confirmed' || b.status === 'rescheduled')
      .sort((a, b) => a.start_at.localeCompare(b.start_at))

    const completedBookings = myBookings.filter((b) => b.status === 'completed')
    const completedClasses = completedBookings.length

    const myHomework = listHomework({ studentId }).map(enrichHomework)
    const pendingHomeworkList = myHomework.filter(
      (h) => h.status === 'published' || h.status === 'overdue' || h.status === 'returned_for_revision',
    )
    const submittedOrGradedCount = myHomework.filter(
      (h) => h.status === 'submitted' || h.status === 'late_submitted' || h.status === 'graded',
    ).length

    const gradedScores = myHomework.filter((h) => h.grade !== null).map((h) => h.grade as number)
    const evalScores = listEvaluations({ studentId }).map((e) => e.score)
    const allScores = [...gradedScores, ...evalScores]
    const averageGrade =
      allScores.length > 0
        ? Number((allScores.reduce((acc, s) => acc + s, 0) / allScores.length).toFixed(1))
        : 0.0

    const weakAreasCount = listWeakAreas({ studentId }).filter((w) => !w.completed).length

    const courseProgressPercent = Math.min(
      100,
      Math.round(((completedClasses * 2 + submittedOrGradedCount) / 16) * 100),
    )

    const weeklyStudyHours: Array<{ date: string; hours: number }> = []
    for (let offset = 6; offset >= 0; offset -= 1) {
      const dayDate = new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10)
      const classHours = myBookings
        .filter((b) => b.status === 'completed' && b.start_at.slice(0, 10) === dayDate)
        .reduce((sum, b) => {
          const diff = (Date.parse(b.end_at) - Date.parse(b.start_at)) / 3600000
          return sum + (Number.isFinite(diff) && diff > 0 ? diff : 1)
        }, 0)
      const hwHours =
        myHomework.filter((h) => h.submitted_at && h.submitted_at.slice(0, 10) === dayDate).length *
        0.5
      weeklyStudyHours.push({
        date: dayDate,
        hours: Number((classHours + hwHours).toFixed(1)),
      })
    }

    res.json({
      upcoming_classes: upcomingList.length,
      pending_homework: pendingHomeworkList.length,
      average_grade: averageGrade,
      completed_classes: completedClasses,
      weak_areas_count: weakAreasCount,
      course_progress_percent: courseProgressPercent,
      weekly_study_hours: weeklyStudyHours,
      next_class: upcomingList[0] ? enrichBooking(upcomingList[0]) : null,
      recent_homework: pendingHomeworkList.slice(0, 3),
    })
  },
)

// Instructors discovery
app.get('/api/v1/instructors', checkPermission('instructors:discover'), (req: AuthedRequest, res) => {
  const rawSearch = typeof req.query.search === 'string' ? req.query.search.slice(0, 100) : ''
  const rawLanguage = typeof req.query.language === 'string' ? req.query.language.trim() : ''
  const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'default'
  const rawMinRating = req.query.min_rating
  const rawMaxPrice = req.query.max_price

  let maxPrice: number | null = null
  if (rawMaxPrice !== undefined && rawMaxPrice !== '') {
    const parsedPrice = Number(rawMaxPrice)
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed')
      return
    }
    maxPrice = parsedPrice
  }

  let minRating: number | null = null
  if (rawMinRating !== undefined && rawMinRating !== '') {
    const parsedRating = Number(rawMinRating)
    if (Number.isFinite(parsedRating) && parsedRating >= 0) {
      minRating = parsedRating
    }
  }

  let instructors = listUsers().filter(
    (u) => u.roles.includes('instructor') && u.is_approved && u.is_active,
  )

  if (maxPrice !== null) {
    instructors = instructors.filter((u) => u.hourly_rate <= maxPrice)
  }

  if (rawLanguage) {
    instructors = instructors.filter((u) =>
      u.teaching_languages.some((lang) => lang.toLowerCase() === rawLanguage.toLowerCase()),
    )
  }

  const term = rawSearch.trim().toLowerCase()
  if (term) {
    instructors = instructors.filter(
      (u) =>
        u.full_name.toLowerCase().includes(term) ||
        u.short_summary.toLowerCase().includes(term) ||
        u.teaching_languages.some((lang) => lang.toLowerCase().includes(term)),
    )
  }

  const studentFavs = new Set(listFavoriteIds(req.currentUser!.id))

  let enriched = instructors.map((u) => {
    const stats = getInstructorRatingStats(u.id)
    const nextSlot = getInstructorSlots(u.id).find(
      (s) => !s.is_booked && new Date(s.start_at).getTime() > Date.now(),
    )
    return {
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      short_summary: u.short_summary,
      bio: u.bio,
      teaching_languages: [...u.teaching_languages],
      hourly_rate: u.hourly_rate,
      education_level: u.education_level,
      years_of_experience: u.years_of_experience,
      avatar_url: u.avatar_url,
      average_rating: stats.average_rating,
      review_count: stats.review_count,
      is_favorite: studentFavs.has(u.id),
      next_available_slot: nextSlot ? nextSlot.start_at : null,
    }
  })

  if (minRating !== null) {
    enriched = enriched.filter((u) => (u.average_rating ?? 0) >= minRating)
  }

  if (rawSort === 'price_asc') {
    enriched.sort((a, b) => a.hourly_rate - b.hourly_rate)
  } else if (rawSort === 'price_desc') {
    enriched.sort((a, b) => b.hourly_rate - a.hourly_rate)
  } else if (rawSort === 'rating') {
    enriched.sort((a, b) => (b.average_rating ?? 0) - (a.average_rating ?? 0))
  } else if (rawSort === 'experience') {
    enriched.sort((a, b) => b.years_of_experience - a.years_of_experience)
  } else {
    enriched.sort((a, b) => {
      const byName = a.full_name.localeCompare(b.full_name)
      return byName !== 0 ? byName : a.email.localeCompare(b.email)
    })
  }

  res.json(enriched)
})

app.get(
  '/api/v1/instructors/:instructorId',
  checkPermission('instructors:discover'),
  (req: AuthedRequest, res) => {
    const instructor = getUserById(String(req.params.instructorId))
    if (
      !instructor ||
      !instructor.roles.includes('instructor') ||
      !instructor.is_approved ||
      !instructor.is_active
    ) {
      sendError(res, 404, 'NOT_FOUND', 'Instructor not found')
      return
    }
    const stats = getInstructorRatingStats(instructor.id)
    const studentFavs = new Set(listFavoriteIds(req.currentUser!.id))
    const slots = getInstructorSlots(instructor.id)
    const reviews = listReviews({ instructorId: instructor.id, moderationStatus: 'published' })
    const packages = listPackages({ instructorId: instructor.id, onlyActive: true }).map(enrichPackage)

    res.json({
      id: instructor.id,
      full_name: instructor.full_name,
      avatar_url: instructor.avatar_url,
      short_summary: instructor.short_summary,
      bio: instructor.bio,
      teaching_languages: [...instructor.teaching_languages],
      hourly_rate: instructor.hourly_rate,
      average_rating: stats.average_rating,
      review_count: stats.review_count,
      years_of_experience: instructor.years_of_experience,
      education_level: instructor.education_level,
      is_favorite: studentFavs.has(instructor.id),
      availability_slots: slots,
      packages,
      reviews,
    })
  },
)

// ==================== Term Packages & Enrollments ====================

const packageCreateSchema = z.object({
  title: z.string().trim().min(3).max(160),
  total_sessions: z.number().int().min(1).max(52),
  price: z.number().int().min(0).max(500_000_000),
  duration_minutes: z.number().int().min(15).max(240),
  day_of_week: z
    .union([z.array(z.string().trim().min(1)).min(1).max(7), z.string().trim().min(1)])
    .transform((v, ctx) => {
      try {
        return normalizeDaysOfWeek(v)
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid day_of_week' })
        return z.NEVER
      }
    }),
  alternating_weeks: z.boolean().optional().default(false),
  start_time: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Expected HH:MM time'),
})

const packageEnrollSchema = z.object({
  payment_method: z.enum(['online_gateway', 'wallet_credit']).optional().default('online_gateway'),
  note: z.string().trim().max(400).optional().default(''),
})

app.get('/api/v1/packages', (req, res) => {
  const instructorId =
    typeof req.query.instructor_id === 'string' && req.query.instructor_id.trim()
      ? req.query.instructor_id.trim()
      : undefined
  const packages = listPackages({ instructorId, onlyActive: true })
    .filter((pkg) => {
      const instructor = getUserById(pkg.instructor_id)
      return Boolean(
        instructor && instructor.roles.includes('instructor') && instructor.is_approved && instructor.is_active,
      )
    })
    .map((pkg) => ({
      ...enrichPackage(pkg),
      preview_dates: generateTermClassDates({
        day_of_week: pkg.day_of_week,
        start_time: pkg.start_time,
        total_sessions: pkg.total_sessions,
        duration_minutes: pkg.duration_minutes,
        alternating_weeks: pkg.alternating_weeks,
      }),
    }))
  res.json(packages)
})

app.post('/api/v1/packages', checkPermission('instructor:packages'), (req: AuthedRequest, res) => {
  const currentUser = req.currentUser!
  if (!currentUser.roles.includes('instructor')) {
    sendError(res, 403, 'FORBIDDEN', 'Only instructors can create term packages')
    return
  }
  const parsed = packageCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }

  const candidateSessions = generateTermClassDates({
    day_of_week: parsed.data.day_of_week,
    start_time: parsed.data.start_time,
    total_sessions: parsed.data.total_sessions,
    duration_minutes: parsed.data.duration_minutes,
    alternating_weeks: parsed.data.alternating_weeks,
  })
  const conflicts = findScheduleConflicts(
    candidateSessions,
    listInstructorScheduleIntervals(currentUser.id),
  )
  if (conflicts.length > 0) {
    sendError(
      res,
      409,
      'SCHEDULE_CONFLICT',
      'Selected term schedule conflicts with your existing bookings or time-off blocks',
      { conflicts },
    )
    return
  }

  const pkg = createPackage({
    instructor_id: currentUser.id,
    title: parsed.data.title,
    total_sessions: parsed.data.total_sessions,
    price: parsed.data.price,
    duration_minutes: parsed.data.duration_minutes,
    day_of_week: parsed.data.day_of_week,
    start_time: parsed.data.start_time,
    alternating_weeks: parsed.data.alternating_weeks,
  })

  recordAuditEvent({
    actor: currentUser,
    action: 'package.created',
    entity_type: 'package',
    entity_id: pkg.id,
    after: {
      title: pkg.title,
      total_sessions: pkg.total_sessions,
      price: pkg.price,
      day_of_week: pkg.day_of_week,
      alternating_weeks: pkg.alternating_weeks,
      start_time: pkg.start_time,
    },
  })

  res.status(201).json(enrichPackage(pkg))
})

app.get('/api/v1/instructor/packages', checkPermission('instructor:packages'), (req: AuthedRequest, res) => {
  const currentUser = req.currentUser!
  if (!currentUser.roles.includes('instructor')) {
    sendError(res, 403, 'FORBIDDEN', 'Only instructors can view their term packages')
    return
  }
  const packages = listPackages({ instructorId: currentUser.id }).map(enrichPackage)
  const enrollments = listEnrollments({ instructorId: currentUser.id }).map((e) => {
    const student = getUserById(e.student_id)
    const pkg = getPackageById(e.package_id)
    return {
      ...e,
      package_title: pkg?.title ?? '',
      total_sessions: pkg?.total_sessions ?? 0,
      day_of_week: pkg?.day_of_week ?? [],
      alternating_weeks: pkg?.alternating_weeks ?? false,
      start_time: pkg?.start_time ?? '',
      student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
      student_email: student?.email ?? '',
    }
  })
  res.json({ packages, enrollments })
})

app.post(
  '/api/v1/packages/:id/enroll',
  checkPermission('student:enrollments'),
  (req: AuthedRequest, res) => {
    const student = req.currentUser!
    if (!student.roles.includes('student')) {
      sendError(res, 403, 'FORBIDDEN', 'Only students can enroll in term packages')
      return
    }
    const parsed = packageEnrollSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }

    const pkg = getPackageById(String(req.params.id))
    if (!pkg || !pkg.is_active) {
      sendError(res, 404, 'PACKAGE_NOT_FOUND', 'Term package not found')
      return
    }

    const instructor = getUserById(pkg.instructor_id)
    if (
      !instructor ||
      !instructor.roles.includes('instructor') ||
      !instructor.is_approved ||
      !instructor.is_active
    ) {
      sendError(res, 404, 'NOT_FOUND', 'Instructor not found or unavailable')
      return
    }

    const outcome = enrollStudentInPackageAtomic({
      student,
      pkg,
      instructor,
      paymentMethod: parsed.data.payment_method,
      note: parsed.data.note,
    })

    if (!outcome.ok) {
      const failed = outcome as Extract<typeof outcome, { ok: false }>
      sendError(res, failed.status, failed.code, failed.message, {
        conflicts: failed.conflicts ?? [],
      })
      return
    }

    createNotification({
      user_id: student.id,
      title: 'ثبت‌نام در ترم با موفقیت انجام شد',
      message: `${pkg.total_sessions} جلسه هفتگی برای «${pkg.title}» در تقویم کلاس‌های شما ثبت شد.`,
      type: 'booking',
      link: '/dashboard/classes',
    })

    createNotification({
      user_id: instructor.id,
      title: 'ثبت‌نام زبان‌آموز جدید در ترم',
      message: `${student.full_name || student.email.split('@')[0]} در بسته ترمی «${pkg.title}» ثبت‌نام کرد.`,
      type: 'booking',
      link: '/dashboard/instructor/packages',
    })

    recordAuditEvent({
      actor: student,
      action: 'package.enrolled',
      entity_type: 'enrollment',
      entity_id: outcome.enrollment.id,
      after: {
        package_id: pkg.id,
        total_sessions: pkg.total_sessions,
        amount_paid: outcome.enrollment.amount_paid,
        payment_reference: outcome.enrollment.payment_reference,
      },
    })

    res.status(201).json({
      enrollment: outcome.enrollment,
      package: enrichPackage(pkg),
      classes: outcome.bookings.map(enrichBooking),
      payment: {
        status: 'paid',
        method: parsed.data.payment_method,
        amount: outcome.enrollment.amount_paid,
        reference: outcome.enrollment.payment_reference,
      },
    })
  },
)

app.get('/api/v1/student/enrollments', checkPermission('student:enrollments'), (req: AuthedRequest, res) => {
  const student = req.currentUser!
  const enrollments = listEnrollments({ studentId: student.id }).map((e) => {
    const pkg = getPackageById(e.package_id)
    const instructor = pkg ? getUserById(pkg.instructor_id) : null
    return {
      ...e,
      package: pkg ? enrichPackage(pkg) : null,
      instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
    }
  })
  res.json(enrollments)
})

// Student Favorites
app.get('/api/v1/student/favorites', checkPermission('student:favorites'), (req: AuthedRequest, res) => {
  res.json(listFavoriteIds(req.currentUser!.id))
})

app.post(
  '/api/v1/student/favorites/:instructorId',
  checkPermission('student:favorites'),
  (req: AuthedRequest, res) => {
    const instructorId = String(req.params.instructorId)
    const instructor = getUserById(instructorId)
    if (!instructor || !instructor.roles.includes('instructor') || !instructor.is_approved) {
      sendError(res, 404, 'NOT_FOUND', 'Instructor not found')
      return
    }
    addFavorite(req.currentUser!.id, instructorId)
    res.json({ instructor_id: instructorId, is_favorite: true })
  },
)

app.delete(
  '/api/v1/student/favorites/:instructorId',
  checkPermission('student:favorites'),
  (req: AuthedRequest, res) => {
    const instructorId = String(req.params.instructorId)
    removeFavorite(req.currentUser!.id, instructorId)
    res.json({ instructor_id: instructorId, is_favorite: false })
  },
)

// Student Bookings & Sessions
app.get('/api/v1/student/bookings', checkPermission('student:bookings'), (req: AuthedRequest, res) => {
  const items = listBookings({ studentId: req.currentUser!.id }).map(enrichBooking)
  res.json(items)
})

app.post('/api/v1/student/bookings', checkPermission('student:bookings'), (req: AuthedRequest, res) => {
  const parsed = bookingCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const student = req.currentUser!
  const instructor = getUserById(parsed.data.instructor_id)
  if (
    !instructor ||
    !instructor.roles.includes('instructor') ||
    !instructor.is_approved ||
    !instructor.is_active
  ) {
    sendError(res, 404, 'NOT_FOUND', 'Instructor not found')
    return
  }
  const slot = getSlotById(parsed.data.slot_id)
  if (!slot || slot.instructor_id !== instructor.id) {
    sendError(res, 404, 'SLOT_NOT_FOUND', 'Availability slot not found')
    return
  }
  if (slot.is_booked) {
    sendError(res, 409, 'SLOT_UNAVAILABLE', 'This slot has already been booked')
    return
  }
  const slotStartMs = Date.parse(slot.start_at)
  if (Number.isFinite(slotStartMs) && slotStartMs <= Date.now()) {
    sendError(res, 409, 'SLOT_EXPIRED', 'Cannot book a slot in the past')
    return
  }
  const policy = getPolicyRetentionSettings()
  if (
    Number.isFinite(slotStartMs) &&
    slotStartMs > Date.now() + policy.booking_horizon_days * 86_400_000
  ) {
    sendError(
      res,
      409,
      'BOOKING_HORIZON_EXCEEDED',
      `Bookings are allowed up to ${policy.booking_horizon_days} days in advance`,
    )
    return
  }

  const bookingId = crypto.randomUUID()
  const primaryLanguage = instructor.teaching_languages[0] ?? 'زبان'
  const booking: BookingRecord = {
    id: bookingId,
    student_id: student.id,
    instructor_id: instructor.id,
    slot_id: slot.id,
    start_at: slot.start_at,
    end_at: slot.end_at,
    is_trial: parsed.data.is_trial,
    note: parsed.data.note,
    status: 'confirmed',
    session_status: 'ready',
    attendance: 'pending',
    attendance_dispute_reason: null,
    join_url: `https://classroom.institute.local/room/${bookingId}`,
    recording_url: null,
    materials: [
      {
        id: crypto.randomUUID(),
        title: `برنامه جلسه ${primaryLanguage} با ${instructor.full_name || 'مدرس'}`,
        kind: 'slides',
        summary: 'فایل آمادگی پیش از شروع جلسه و واژگان کلیدی',
      },
    ],
    created_at: new Date().toISOString(),
  }

  const booked = bookSlotAtomic({
    slotId: slot.id,
    studentId: student.id,
    instructorId: instructor.id,
    booking,
  })
  if (!booked.ok) {
    const failed = booked as Extract<typeof booked, { ok: false }>
    sendError(res, failed.status, failed.code, failed.message)
    return
  }

  const hasActiveHwForInstructor = listHomework({ studentId: student.id }).some(
    (h) => h.instructor_id === instructor.id && h.status === 'published',
  )
  if (!hasActiveHwForInstructor) {
    insertHomework({
      id: crypto.randomUUID(),
      student_id: student.id,
      instructor_id: instructor.id,
      booking_id: booking.id,
      title: `تمرین آمادگی پیش از جلسه (${primaryLanguage})`,
      instructions:
        'لطفاً پیش از شروع کلاس، سه هدف اصلی خود از این جلسه را بنویسید و یک پاراگراف کوتاه درباره موضوع دلخواهتان ارسال کنید.',
      language: primaryLanguage,
      due_at: slot.start_at,
      status: 'published',
      attachment_name: 'session-prep-guide.pdf',
      submission_text: '',
      submission_file_name: null,
      submitted_at: null,
      grade: null,
      max_grade: 20,
      feedback: '',
      created_at: new Date().toISOString(),
    })
  }

  createNotification({
    user_id: student.id,
    title: 'رزرو کلاس با موفقیت ثبت شد',
    message: `جلسه شما با ${instructor.full_name || instructor.email} تأیید شد.`,
    type: 'booking',
    link: '/dashboard/classes',
  })

  res.status(201).json(enrichBooking(booking))
})

app.patch(
  '/api/v1/student/bookings/:bookingId/cancel',
  checkPermission('student:bookings'),
  (req: AuthedRequest, res) => {
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    if (!isBookingActiveStatus(booking.status)) {
      sendError(res, 409, 'INVALID_TRANSITION', 'Booking cannot be cancelled in its current state')
      return
    }
    const settings = getPlatformSettings()
    const windowCheck = checkStudentCancellationWindow(booking.start_at, settings.min_cancellation_hours)
    if (!windowCheck.ok) {
      const failed = windowCheck as Extract<typeof windowCheck, { ok: false }>
      sendError(res, 409, failed.code, failed.message)
      return
    }

    const prevStatus = booking.status
    booking.status = 'cancelled_by_student'
    booking.session_status = 'cancelled'
    updateBooking(booking)
    updateSlotBooking(booking.slot_id, false, null)

    recordBookingHistory({
      booking_id: booking.id,
      action: 'student_cancel',
      previous_value: prevStatus,
      new_value: 'cancelled_by_student',
      actor: req.currentUser!,
    })

    createNotification({
      user_id: req.currentUser!.id,
      title: 'لغو جلسه ثبت شد',
      message: 'زمان رزروشده آزاد شد و می‌توانید در زمان دیگری کلاس را رزرو کنید.',
      type: 'booking',
      link: '/dashboard/classes',
    })

    res.json(enrichBooking(booking))
  },
)

app.patch(
  '/api/v1/student/bookings/:bookingId/reschedule',
  checkPermission('student:bookings'),
  (req: AuthedRequest, res) => {
    const parsed = bookingRescheduleSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    if (!isBookingActiveStatus(booking.status)) {
      sendError(res, 409, 'INVALID_TRANSITION', 'Booking cannot be rescheduled')
      return
    }
    const settings = getPlatformSettings()
    const windowCheck = checkStudentCancellationWindow(booking.start_at, settings.min_cancellation_hours)
    if (!windowCheck.ok) {
      const failed = windowCheck as Extract<typeof windowCheck, { ok: false }>
      sendError(res, 409, failed.code, failed.message)
      return
    }

    const newSlot = getSlotById(parsed.data.new_slot_id)
    if (!newSlot || newSlot.instructor_id !== booking.instructor_id) {
      sendError(res, 404, 'SLOT_NOT_FOUND', 'New slot not found')
      return
    }
    if (newSlot.id === booking.slot_id) {
      sendError(res, 409, 'SAME_SLOT', 'Selected slot is already assigned to this booking')
      return
    }
    if (newSlot.is_booked) {
      sendError(res, 409, 'SLOT_UNAVAILABLE', 'Selected slot is already booked')
      return
    }
    const newSlotStartMs = Date.parse(newSlot.start_at)
    if (Number.isFinite(newSlotStartMs) && newSlotStartMs <= Date.now()) {
      sendError(res, 409, 'SLOT_EXPIRED', 'Cannot reschedule to a slot in the past')
      return
    }
    const policy = getPolicyRetentionSettings()
    if (
      Number.isFinite(newSlotStartMs) &&
      newSlotStartMs > Date.now() + policy.booking_horizon_days * 86_400_000
    ) {
      sendError(
        res,
        409,
        'BOOKING_HORIZON_EXCEEDED',
        `Bookings are allowed up to ${policy.booking_horizon_days} days in advance`,
      )
      return
    }

    const previousStartAt = booking.start_at
    const oldSlotId = booking.slot_id
    const rescheduled = rescheduleBookingAtomic({
      booking,
      oldSlotId,
      newSlot,
    })
    if (!rescheduled.ok) {
      const failed = rescheduled as Extract<typeof rescheduled, { ok: false }>
      sendError(res, failed.status, failed.code, failed.message)
      return
    }

    booking.slot_id = newSlot.id
    booking.start_at = newSlot.start_at
    booking.end_at = newSlot.end_at
    booking.status = 'rescheduled'

    recordBookingHistory({
      booking_id: booking.id,
      action: 'student_reschedule',
      previous_value: previousStartAt,
      new_value: newSlot.start_at,
      actor: req.currentUser!,
    })

    createNotification({
      user_id: req.currentUser!.id,
      title: 'زمان کلاس تغییر یافت',
      message: 'زمان جدید جلسه شما با موفقیت به‌روزرسانی شد.',
      type: 'booking',
      link: '/dashboard/classes',
    })

    res.json(enrichBooking(booking))
  },
)

app.post(
  '/api/v1/student/bookings/:bookingId/complete',
  checkPermission('student:bookings'),
  (req: AuthedRequest, res) => {
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    if (!isBookingActiveStatus(booking.status)) {
      sendError(res, 409, 'INVALID_TRANSITION', 'Booking cannot be completed in its current state')
      return
    }
    booking.status = 'completed'
    booking.session_status = 'completed'
    booking.attendance = 'present'
    updateBooking(booking)

    createNotification({
      user_id: req.currentUser!.id,
      title: 'جلسه آموزشی تکمیل شد',
      message: 'اکنون می‌توانید به مدرس خود امتیاز دهید و منابع جلسه را مرور کنید.',
      type: 'booking',
      link: '/dashboard/classes',
    })

    res.json(enrichBooking(booking))
  },
)

app.post(
  '/api/v1/student/bookings/:bookingId/review',
  checkPermission('student:bookings'),
  (req: AuthedRequest, res) => {
    const parsed = bookingReviewSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    if (booking.status !== 'completed') {
      sendError(res, 409, 'INVALID_TRANSITION', 'Only completed sessions can be reviewed')
      return
    }
    if (getReviewByBookingId(booking.id)) {
      sendError(res, 409, 'REVIEW_EXISTS', 'You have already reviewed this session')
      return
    }
    const student = req.currentUser!
    const review: ReviewRecord = {
      id: crypto.randomUUID(),
      booking_id: booking.id,
      instructor_id: booking.instructor_id,
      student_id: student.id,
      student_name: student.full_name.trim() || student.email.split('@')[0],
      rating: parsed.data.rating,
      comment: parsed.data.comment,
      moderation_status: 'published',
      moderation_reason: null,
      moderated_at: null,
      created_at: new Date().toISOString(),
    }
    insertReview(review)
    res.status(201).json(review)
  },
)

app.post(
  '/api/v1/student/bookings/:bookingId/attendance-dispute',
  checkPermission('student:bookings'),
  (req: AuthedRequest, res) => {
    const parsed = attendanceDisputeSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    booking.attendance_dispute_reason = parsed.data.reason
    updateBooking(booking)
    createNotification({
      user_id: req.currentUser!.id,
      title: 'درخواست بررسی حضور و غیاب ثبت شد',
      message: 'درخواست اصلاح وضعیت حضور شما برای بررسی مدرس و مدیر ثبت گردید.',
      type: 'support',
      link: '/dashboard/classes',
    })
    res.json(enrichBooking(booking))
  },
)

// Student Homework
app.get('/api/v1/student/homework', checkPermission('student:homework'), (req: AuthedRequest, res) => {
  const items = listHomework({ studentId: req.currentUser!.id }).map(enrichHomework)
  res.json(items)
})

app.post(
  '/api/v1/student/homework/:homeworkId/submit',
  checkPermission('student:homework'),
  (req: AuthedRequest, res) => {
    const parsed = homeworkSubmitSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const hw = getHomeworkById(String(req.params.homeworkId))
    if (!hw || hw.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Homework not found')
      return
    }
    if (hw.status === 'graded') {
      sendError(res, 409, 'ALREADY_GRADED', 'Graded homework cannot be modified')
      return
    }
    const dueMs = new Date(hw.due_at).getTime()
    const isLate = Number.isFinite(dueMs) && Date.now() > dueMs
    const policy = getPolicyRetentionSettings()
    if (isLate && policy.late_submission_policy === 'block_after_deadline') {
      sendError(
        res,
        409,
        'DEADLINE_PASSED',
        'Homework deadline has passed and late submissions are blocked by policy',
      )
      return
    }

    hw.submission_text = parsed.data.submission_text
    hw.submission_file_name = parsed.data.file_name ?? null
    hw.submitted_at = new Date().toISOString()
    hw.status = isLate ? 'late_submitted' : 'submitted'
    updateHomework(hw)

    createNotification({
      user_id: req.currentUser!.id,
      title: 'تکلیف ارسال شد',
      message: `تکلیف «${hw.title}» با موفقیت تحویل داده شد.`,
      type: 'homework',
      link: '/dashboard/homework',
    })

    res.json(enrichHomework(hw))
  },
)

app.get(
  '/api/v1/student/instructors/:instructorId/messages',
  checkPermission('student:messages'),
  (req: AuthedRequest, res) => {
    const instructorId = String(req.params.instructorId)
    const studentId = req.currentUser!.id
    if (!isStudentAssignedToInstructor(instructorId, studentId)) {
      sendError(res, 403, 'FORBIDDEN', 'Messaging is allowed only with your assigned instructors')
      return
    }
    res.json(listMessages(instructorId, studentId))
  },
)

app.post(
  '/api/v1/student/instructors/:instructorId/messages',
  checkPermission('student:messages'),
  (req: AuthedRequest, res) => {
    const parsed = messageCreateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const instructorId = String(req.params.instructorId)
    const student = req.currentUser!
    if (!isStudentAssignedToInstructor(instructorId, student.id)) {
      sendError(res, 403, 'FORBIDDEN', 'Messaging is allowed only with your assigned instructors')
      return
    }
    const message: ClassMessage = {
      id: crypto.randomUUID(),
      instructor_id: instructorId,
      student_id: student.id,
      sender_id: student.id,
      sender_role: 'student',
      body: parsed.data.body,
      created_at: new Date().toISOString(),
    }
    insertMessage(message)
    createNotification({
      user_id: instructorId,
      title: 'پیام جدید از زبان‌آموز',
      message: `${student.full_name || student.email.split('@')[0]} برای شما پیامی ارسال کرد.`,
      type: 'system',
      link: '/dashboard/students',
    })
    res.status(201).json(message)
  },
)

// Student Progress & Weak Areas
app.get('/api/v1/student/progress', checkPermission('student:progress'), (req: AuthedRequest, res) => {
  const student = req.currentUser!
  const myEvaluations = listEvaluations({ studentId: student.id }).map((e) => {
    const instructor = getUserById(e.instructor_id)
    return {
      ...e,
      instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
    }
  })

  const myWeakAreas = listWeakAreas({ studentId: student.id }).map((w) => {
    const instructor = getUserById(w.instructor_id)
    return {
      ...w,
      instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
    }
  })

  const myBookings = listBookings({ studentId: student.id })
  const completedSessions = myBookings.filter((b) => b.status === 'completed').length
  const attendanceSummary = {
    present: myBookings.filter((b) => b.attendance === 'present').length,
    late: myBookings.filter((b) => b.attendance === 'late').length,
    absent: myBookings.filter((b) => b.attendance === 'absent').length,
    excused: myBookings.filter((b) => b.attendance === 'excused').length,
  }

  const latestEval = myEvaluations[0]
  const skills = latestEval
    ? latestEval.skills
    : {
        speaking: 0,
        listening: 0,
        reading: 0,
        writing: 0,
        grammar: 0,
        vocabulary: 0,
      }

  const overallScore =
    myEvaluations.length > 0
      ? Number(
          (myEvaluations.reduce((acc, e) => acc + e.score, 0) / myEvaluations.length).toFixed(1),
        )
      : 0

  res.json({
    current_level: student.current_level || 'beginner',
    learning_goal: student.learning_goal || '',
    cefr_level: latestEval?.cefr_level ?? 'A2',
    overall_score: overallScore,
    completed_sessions: completedSessions,
    attendance_summary: attendanceSummary,
    skills,
    evaluations: myEvaluations,
    weak_areas: myWeakAreas,
  })
})

app.post(
  '/api/v1/student/weak-areas/:areaId/practice-toggle',
  checkPermission('student:progress'),
  (req: AuthedRequest, res) => {
    const area = getWeakAreaById(String(req.params.areaId))
    if (!area || area.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Weak area not found')
      return
    }
    area.completed = !area.completed
    updateWeakAreaCompleted(area.id, area.completed)
    res.json(area)
  },
)

// ==================== Instructor Routes ====================

const slotCreateSchema = z.object({
  start_at: z.string().min(10),
  end_at: z.string().min(10),
  repeat_weeks: z.number().int().min(1).max(4).optional().default(1),
})

const timeOffCreateSchema = z.object({
  start_at: z.string().min(10),
  end_at: z.string().min(10),
  reason: z.string().trim().min(2).max(200),
  resolve_conflicts: z.boolean().optional().default(false),
})

const attendanceUpdateSchema = z.object({
  attendance: z.enum(['present', 'late', 'absent', 'excused']),
  resolve_dispute: z.boolean().optional().default(false),
})

const materialCreateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  kind: z.enum(['pdf', 'slides', 'audio']),
  summary: z.string().trim().max(500).optional().default(''),
  recording_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => isSafeUrlOrPath(v), { message: 'Unsafe recording URL' })
    .nullable()
    .optional(),
})

const homeworkCreateSchema = z.object({
  student_id: z.string().min(1),
  booking_id: z.string().nullable().optional().default(null),
  title: z.string().trim().min(2).max(200),
  instructions: z.string().trim().min(5).max(5000),
  language: z.string().trim().min(1).max(64),
  due_at: z.string().min(10),
  max_grade: z.number().int().min(1).max(100).optional().default(20),
  status: z.enum(['draft', 'published']).optional().default('published'),
  attachment_name: z.string().trim().max(255).nullable().optional().default(null),
})

const homeworkGradeSchema = z.object({
  grade: z.number().min(0).max(100),
  feedback: z.string().trim().min(2).max(2000),
  action: z.enum(['grade', 'return_for_revision']).optional().default('grade'),
})

const homeworkTemplateCreateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  instructions: z.string().trim().min(5).max(5000),
  language: z.string().trim().min(1).max(64),
  max_grade: z.number().int().min(1).max(100).optional().default(20),
  rubric_notes: z.string().trim().max(1000).optional().default(''),
})

const evaluationCreateSchema = z.object({
  student_id: z.string().min(1),
  booking_id: z.string().nullable().optional().default(null),
  title: z.string().trim().min(2).max(200),
  cefr_level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  score: z.number().min(0).max(20),
  completed_topics: z.array(z.string().trim().min(1).max(120)).max(20).optional().default([]),
  skills: z.object({
    speaking: z.number().min(0).max(100),
    listening: z.number().min(0).max(100),
    reading: z.number().min(0).max(100),
    writing: z.number().min(0).max(100),
    grammar: z.number().min(0).max(100),
    vocabulary: z.number().min(0).max(100),
  }),
  summary: z.string().trim().min(3).max(2000),
})

const weakAreaCreateSchema = z.object({
  student_id: z.string().min(1),
  title: z.string().trim().min(2).max(200),
  skill: z.enum(['speaking', 'listening', 'reading', 'writing', 'grammar', 'vocabulary']),
  severity: z.enum(['high', 'medium', 'low']),
  instructor_note: z.string().trim().min(2).max(1000),
  recommended_practice: z.string().trim().min(2).max(1000),
})

const studentNoteSchema = z.object({
  note: z.string().max(3000),
})

const messageCreateSchema = z.object({
  body: z.string().trim().min(1).max(2000),
})

const reviewModerationSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
})

// Instructor Availability Slots
app.get('/api/v1/instructor/slots', checkPermission('instructor:slots'), (req: AuthedRequest, res) => {
  res.json(getInstructorSlots(req.currentUser!.id))
})

app.post('/api/v1/instructor/slots', checkPermission('instructor:slots'), (req: AuthedRequest, res) => {
  const parsed = slotCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const baseStart = new Date(parsed.data.start_at).getTime()
  const baseEnd = new Date(parsed.data.end_at).getTime()
  if (!Number.isFinite(baseStart) || !Number.isFinite(baseEnd) || baseEnd <= baseStart) {
    sendError(res, 422, 'VALIDATION_ERROR', 'End time must be after start time')
    return
  }

  const instructorId = req.currentUser!.id
  const existingSlots = getInstructorSlots(instructorId)
  const existingTimeOff = listInstructorTimeOff(instructorId)

  const pendingSlots: AvailabilitySlot[] = []
  for (let week = 0; week < parsed.data.repeat_weeks; week += 1) {
    const startMs = baseStart + week * 7 * 86_400_000
    const endMs = baseEnd + week * 7 * 86_400_000

    const overlapsSlot = existingSlots.some((s) => {
      const sStart = new Date(s.start_at).getTime()
      const sEnd = new Date(s.end_at).getTime()
      return startMs < sEnd && endMs > sStart
    })
    if (overlapsSlot) {
      sendError(res, 409, 'SLOT_OVERLAP', 'This availability slot overlaps an existing slot')
      return
    }

    const overlapsTimeOff = existingTimeOff.some((t) => {
      const tStart = new Date(t.start_at).getTime()
      const tEnd = new Date(t.end_at).getTime()
      return startMs < tEnd && endMs > tStart
    })
    if (overlapsTimeOff) {
      sendError(res, 409, 'TIMEOFF_CONFLICT', 'This slot falls inside a scheduled time-off block')
      return
    }

    const slot: AvailabilitySlot = {
      id: crypto.randomUUID(),
      instructor_id: instructorId,
      start_at: new Date(startMs).toISOString(),
      end_at: new Date(endMs).toISOString(),
      is_booked: false,
      booked_by_booking_id: null,
    }
    existingSlots.push(slot)
    pendingSlots.push(slot)
  }

  for (const slot of pendingSlots) {
    insertSlot(slot)
  }

  res.status(201).json(pendingSlots)
})

app.delete(
  '/api/v1/instructor/slots/:slotId',
  checkPermission('instructor:slots'),
  (req: AuthedRequest, res) => {
    const slot = getSlotById(String(req.params.slotId))
    if (!slot || slot.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'SLOT_NOT_FOUND', 'Availability slot not found')
      return
    }
    if (slot.is_booked) {
      sendError(
        res,
        409,
        'SLOT_BOOKED',
        'Booked slot cannot be deleted directly; manage the booking instead',
      )
      return
    }
    deleteSlot(slot.id)
    res.json({ ok: true, id: slot.id })
  },
)

// Instructor Time-Off & Conflict Resolution
app.get('/api/v1/instructor/time-off', checkPermission('instructor:slots'), (req: AuthedRequest, res) => {
  res.json(listInstructorTimeOff(req.currentUser!.id))
})

app.post('/api/v1/instructor/time-off', checkPermission('instructor:slots'), (req: AuthedRequest, res) => {
  const parsed = timeOffCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const startMs = new Date(parsed.data.start_at).getTime()
  const endMs = new Date(parsed.data.end_at).getTime()
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    sendError(res, 422, 'VALIDATION_ERROR', 'End time must be after start time')
    return
  }

  const instructorId = req.currentUser!.id
  const conflictingBookings = listBookings({ instructorId }).filter((b) => {
    if (b.status !== 'confirmed' && b.status !== 'rescheduled') return false
    const bStart = new Date(b.start_at).getTime()
    const bEnd = new Date(b.end_at).getTime()
    return startMs < bEnd && endMs > bStart
  })

  if (conflictingBookings.length > 0 && !parsed.data.resolve_conflicts) {
    sendError(
      res,
      409,
      'BOOKING_CONFLICT',
      'Time-off overlaps existing confirmed bookings. Confirm conflict workflow to notify affected students.',
      { conflicts: conflictingBookings.map(enrichBooking) },
    )
    return
  }

  deleteUnbookedOverlappingSlots(instructorId, startMs, endMs)

  for (const b of conflictingBookings) {
    createNotification({
      user_id: b.student_id,
      title: 'نیاز به هماهنگی تغییر زمان کلاس',
      message: `مدرس برای بازه انتخاب‌شده مرخصی ثبت کرده است (${parsed.data.reason}). لطفاً از بخش کلاس‌های من زمان جدید را انتخاب کنید.`,
      type: 'booking',
      link: '/dashboard/classes',
    })
  }

  const block: TimeOffBlock = {
    id: crypto.randomUUID(),
    instructor_id: instructorId,
    start_at: new Date(startMs).toISOString(),
    end_at: new Date(endMs).toISOString(),
    reason: parsed.data.reason,
    created_at: new Date().toISOString(),
  }
  insertTimeOff(block)
  res.status(201).json({ block, notified_conflicts: conflictingBookings.length })
})

app.delete(
  '/api/v1/instructor/time-off/:blockId',
  checkPermission('instructor:slots'),
  (req: AuthedRequest, res) => {
    const block = getTimeOffById(String(req.params.blockId))
    if (!block || block.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Time-off block not found')
      return
    }
    deleteTimeOff(block.id)
    res.json({ ok: true, id: block.id })
  },
)

// Instructor Bookings, Sessions, Attendance & Materials
app.get(
  '/api/v1/instructor/bookings',
  checkPermission('instructor:bookings'),
  (req: AuthedRequest, res) => {
    const items = listBookings({ instructorId: req.currentUser!.id }).map(enrichBooking)
    res.json(items)
  },
)

app.patch(
  '/api/v1/instructor/bookings/:bookingId/attendance',
  checkPermission('instructor:bookings'),
  (req: AuthedRequest, res) => {
    const parsed = attendanceUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    const prevAttendance = booking.attendance
    booking.attendance = parsed.data.attendance
    if (parsed.data.resolve_dispute) {
      booking.attendance_dispute_reason = null
    }
    if (parsed.data.attendance === 'absent' && booking.status === 'confirmed') {
      booking.status = 'no_show_student'
    }
    updateBooking(booking)
    recordBookingHistory({
      booking_id: booking.id,
      action: 'attendance_recorded',
      previous_value: prevAttendance,
      new_value: booking.attendance,
      actor: req.currentUser!,
      reason: parsed.data.resolve_dispute ? 'رسیدگی به اعتراض زبان‌آموز توسط مدرس' : 'ثبت حضور و غیاب جلسه',
    })
    createNotification({
      user_id: booking.student_id,
      title: 'ثبت وضعیت حضور و غیاب کلاس',
      message: 'وضعیت حضور شما در جلسه توسط مدرس ثبت شد.',
      type: 'booking',
      link: '/dashboard/classes',
    })
    res.json(enrichBooking(booking))
  },
)

app.post(
  '/api/v1/instructor/bookings/:bookingId/complete',
  checkPermission('instructor:bookings'),
  (req: AuthedRequest, res) => {
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    if (!isBookingActiveStatus(booking.status)) {
      sendError(res, 409, 'INVALID_TRANSITION', 'Booking cannot be completed in its current state')
      return
    }
    const bodyAttendance =
      typeof req.body?.attendance === 'string' &&
      ['present', 'late', 'absent', 'excused'].includes(req.body.attendance)
        ? (req.body.attendance as BookingRecord['attendance'])
        : null

    booking.status = 'completed'
    booking.session_status = 'completed'
    booking.attendance =
      bodyAttendance ?? (booking.attendance === 'pending' ? 'present' : booking.attendance)
    updateBooking(booking)

    const student = getUserById(booking.student_id)
    const studentName = student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز'
    const instructor = req.currentUser!
    const autoId = `auto-${booking.id}`
    if (!instructor.teaching_history.some((entry) => entry.id === autoId)) {
      const nextHistory = [
        {
          id: autoId,
          title: `برگزاری جلسه آموزشی (${studentName})`,
          institution: getPlatformSettings().institute_name,
          period: booking.start_at.slice(0, 10),
          description: booking.note || 'جلسه آنلاین تکمیل‌شده و ثبت‌شده در سامانه',
          auto_generated: true,
        },
        ...instructor.teaching_history,
      ]
      updateUser(instructor.id, { teaching_history: nextHistory })
    }

    createNotification({
      user_id: booking.student_id,
      title: 'جلسه آموزشی توسط مدرس تکمیل شد',
      message: 'حضور و غیاب جلسه ثبت شد. اکنون می‌توانید منابع جلسه را مرور کرده و امتیاز دهید.',
      type: 'booking',
      link: '/dashboard/classes',
    })

    res.json(enrichBooking(booking))
  },
)

app.patch(
  '/api/v1/instructor/bookings/:bookingId/cancel',
  checkPermission('instructor:bookings'),
  (req: AuthedRequest, res) => {
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    if (!isBookingActiveStatus(booking.status)) {
      sendError(res, 409, 'INVALID_TRANSITION', 'Booking cannot be cancelled in its current state')
      return
    }
    const prevStatus = booking.status
    booking.status = 'cancelled_by_instructor'
    booking.session_status = 'cancelled'
    updateBooking(booking)
    updateSlotBooking(booking.slot_id, false, null)
    recordBookingHistory({
      booking_id: booking.id,
      action: 'instructor_cancel',
      previous_value: prevStatus,
      new_value: 'cancelled_by_instructor',
      actor: req.currentUser!,
    })

    createNotification({
      user_id: booking.student_id,
      title: 'لغو جلسه توسط مدرس',
      message: 'متأسفانه یکی از جلسات پیش‌رو توسط مدرس لغو شد. می‌توانید زمان دیگری را انتخاب کنید.',
      type: 'booking',
      link: '/dashboard/classes',
    })

    res.json(enrichBooking(booking))
  },
)

app.post(
  '/api/v1/instructor/bookings/:bookingId/materials',
  checkPermission('instructor:bookings'),
  (req: AuthedRequest, res) => {
    const parsed = materialCreateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking || booking.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    booking.materials.push({
      id: crypto.randomUUID(),
      title: parsed.data.title,
      kind: parsed.data.kind,
      summary: parsed.data.summary,
    })
    if (parsed.data.recording_url !== undefined && parsed.data.recording_url) {
      booking.recording_url = parsed.data.recording_url
    }
    updateBooking(booking)

    createNotification({
      user_id: booking.student_id,
      title: 'جزوه یا فایل ضبط جدید منتشر شد',
      message: `منبع «${parsed.data.title}» برای جلسه شما منتشر شد.`,
      type: 'booking',
      link: '/dashboard/classes',
    })

    res.status(201).json(enrichBooking(booking))
  },
)

// Instructor Students Roster, Private Notes & Messaging
app.get('/api/v1/instructor/students', checkPermission('instructor:students'), (req: AuthedRequest, res) => {
  const instructorId = req.currentUser!.id
  const myBookings = listBookings({ instructorId })
  const myHomework = listHomework({ instructorId })

  const studentIds = new Set<string>()
  for (const b of myBookings) studentIds.add(b.student_id)
  for (const h of myHomework) studentIds.add(h.student_id)

  const roster = Array.from(studentIds)
    .map((studentId) => {
      const student = getUserById(studentId)
      if (!student) return null
      const bookings = myBookings.filter((b) => b.student_id === studentId)
      const completedCount = bookings.filter((b) => b.status === 'completed').length
      const upcomingCount = bookings.filter(
        (b) => b.status === 'confirmed' || b.status === 'rescheduled',
      ).length
      const studentHw = myHomework.filter((h) => h.student_id === studentId).map(enrichHomework)
      const graded = studentHw.filter((h) => h.grade !== null).map((h) => h.grade as number)
      const studentEvals = listEvaluations({ instructorId, studentId })
      const evalScores = studentEvals.map((e) => e.score)
      const allScores = [...graded, ...evalScores]
      const averageScore =
        allScores.length > 0
          ? Number((allScores.reduce((acc, v) => acc + v, 0) / allScores.length).toFixed(1))
          : null
      const weakAreas = listWeakAreas({ instructorId, studentId })
      const latestEval = studentEvals[0]

      return {
        id: student.id,
        full_name: student.full_name.trim() || student.email.split('@')[0],
        email: student.email,
        avatar_url: student.avatar_url,
        current_level: student.current_level || 'beginner',
        cefr_level: latestEval?.cefr_level ?? 'B1',
        learning_goal: student.learning_goal || '',
        completed_classes: completedCount,
        upcoming_classes: upcomingCount,
        homework_count: studentHw.length,
        average_score: averageScore,
        active_weak_areas: weakAreas.filter((w) => !w.completed).length,
        private_note: getInstructorStudentNote(instructorId, studentId),
        evaluations: studentEvals,
        weak_areas: weakAreas,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.full_name.localeCompare(b.full_name))

  res.json(roster)
})

app.put(
  '/api/v1/instructor/students/:studentId/note',
  checkPermission('instructor:students'),
  (req: AuthedRequest, res) => {
    const parsed = studentNoteSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const studentId = String(req.params.studentId)
    if (!isStudentAssignedToInstructor(req.currentUser!.id, studentId)) {
      sendError(res, 403, 'FORBIDDEN', 'Student is not assigned to this instructor')
      return
    }
    setInstructorStudentNote(req.currentUser!.id, studentId, parsed.data.note)
    res.json({ student_id: studentId, private_note: parsed.data.note })
  },
)

app.get(
  '/api/v1/instructor/students/:studentId/messages',
  checkPermission('instructor:students'),
  (req: AuthedRequest, res) => {
    const studentId = String(req.params.studentId)
    if (!isStudentAssignedToInstructor(req.currentUser!.id, studentId)) {
      sendError(res, 403, 'FORBIDDEN', 'Messaging is allowed only for assigned students')
      return
    }
    res.json(listMessages(req.currentUser!.id, studentId))
  },
)

app.post(
  '/api/v1/instructor/students/:studentId/messages',
  checkPermission('instructor:students'),
  (req: AuthedRequest, res) => {
    const parsed = messageCreateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const studentId = String(req.params.studentId)
    if (!isStudentAssignedToInstructor(req.currentUser!.id, studentId)) {
      sendError(res, 403, 'FORBIDDEN', 'Messaging is allowed only for assigned students')
      return
    }
    const message: ClassMessage = {
      id: crypto.randomUUID(),
      instructor_id: req.currentUser!.id,
      student_id: studentId,
      sender_id: req.currentUser!.id,
      sender_role: 'instructor',
      body: parsed.data.body,
      created_at: new Date().toISOString(),
    }
    insertMessage(message)
    createNotification({
      user_id: studentId,
      title: 'پیام جدید از مدرس',
      message: `${req.currentUser!.full_name || 'مدرس'} برای شما پیامی ارسال کرد.`,
      type: 'system',
      link: '/dashboard/classes',
    })
    res.status(201).json(message)
  },
)

// Instructor Homework, Grading & Templates
app.get('/api/v1/instructor/homework', checkPermission('instructor:homework'), (req: AuthedRequest, res) => {
  const items = listHomework({ instructorId: req.currentUser!.id }).map(enrichHomework)
  res.json(items)
})

app.post('/api/v1/instructor/homework', checkPermission('instructor:homework'), (req: AuthedRequest, res) => {
  const parsed = homeworkCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const student = getUserById(parsed.data.student_id)
  if (!student || !student.roles.includes('student')) {
    sendError(res, 404, 'STUDENT_NOT_FOUND', 'Student not found')
    return
  }
  const instructorId = req.currentUser!.id
  if (!isStudentAssignedToInstructor(instructorId, student.id)) {
    sendError(res, 403, 'FORBIDDEN', 'Cannot assign homework to a student who is not assigned to you')
    return
  }

  const hw: HomeworkRecord = {
    id: crypto.randomUUID(),
    student_id: student.id,
    instructor_id: instructorId,
    booking_id: parsed.data.booking_id,
    title: parsed.data.title,
    instructions: parsed.data.instructions,
    language: parsed.data.language,
    due_at: new Date(parsed.data.due_at).toISOString(),
    status: parsed.data.status,
    attachment_name: parsed.data.attachment_name,
    submission_text: '',
    submission_file_name: null,
    submitted_at: null,
    grade: null,
    max_grade: parsed.data.max_grade,
    feedback: '',
    created_at: new Date().toISOString(),
  }
  insertHomework(hw)

  if (hw.status === 'published') {
    createNotification({
      user_id: student.id,
      title: 'تکلیف جدید ثبت شد',
      message: `مدرس شما تکلیف «${hw.title}» را منتشر کرد.`,
      type: 'homework',
      link: '/dashboard/homework',
    })
  }

  res.status(201).json(enrichHomework(hw))
})

app.patch(
  '/api/v1/instructor/homework/:homeworkId/publish',
  checkPermission('instructor:homework'),
  (req: AuthedRequest, res) => {
    const hw = getHomeworkById(String(req.params.homeworkId))
    if (!hw || hw.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Homework not found')
      return
    }
    if (hw.status !== 'draft') {
      sendError(res, 409, 'INVALID_TRANSITION', 'Only draft homework can be published')
      return
    }
    hw.status = 'published'
    updateHomework(hw)
    createNotification({
      user_id: hw.student_id,
      title: 'تکلیف جدید منتشر شد',
      message: `تکلیف «${hw.title}» اکنون برای ارسال پاسخ در دسترس است.`,
      type: 'homework',
      link: '/dashboard/homework',
    })
    res.json(enrichHomework(hw))
  },
)

app.post(
  '/api/v1/instructor/homework/:homeworkId/grade',
  checkPermission('instructor:homework'),
  (req: AuthedRequest, res) => {
    const parsed = homeworkGradeSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const hw = getHomeworkById(String(req.params.homeworkId))
    if (!hw || hw.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Homework not found')
      return
    }
    if (parsed.data.grade > hw.max_grade) {
      sendError(res, 422, 'VALIDATION_ERROR', `Grade cannot exceed ${hw.max_grade}`)
      return
    }

    hw.grade = parsed.data.grade
    hw.feedback = parsed.data.feedback
    hw.status = parsed.data.action === 'return_for_revision' ? 'returned_for_revision' : 'graded'
    updateHomework(hw)

    createNotification({
      user_id: hw.student_id,
      title:
        hw.status === 'returned_for_revision'
          ? 'درخواست اصلاح و ارسال مجدد تکلیف'
          : 'نمره تکلیف شما ثبت شد',
      message:
        hw.status === 'returned_for_revision'
          ? `تکلیف «${hw.title}» برای بازنگری به شما برگردانده شد.`
          : `نمره ${hw.grade} از ${hw.max_grade} برای تکلیف «${hw.title}» ثبت شد.`,
      type: 'grade',
      link: '/dashboard/homework',
    })

    res.json(enrichHomework(hw))
  },
)

app.get(
  '/api/v1/instructor/homework-templates',
  checkPermission('instructor:homework'),
  (req: AuthedRequest, res) => {
    res.json(listHomeworkTemplates(req.currentUser!.id))
  },
)

app.post(
  '/api/v1/instructor/homework-templates',
  checkPermission('instructor:homework'),
  (req: AuthedRequest, res) => {
    const parsed = homeworkTemplateCreateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const tpl: HomeworkTemplate = {
      id: crypto.randomUUID(),
      instructor_id: req.currentUser!.id,
      title: parsed.data.title,
      instructions: parsed.data.instructions,
      language: parsed.data.language,
      max_grade: parsed.data.max_grade,
      rubric_notes: parsed.data.rubric_notes,
      created_at: new Date().toISOString(),
    }
    insertHomeworkTemplate(tpl)
    res.status(201).json(tpl)
  },
)

app.delete(
  '/api/v1/instructor/homework-templates/:templateId',
  checkPermission('instructor:homework'),
  (req: AuthedRequest, res) => {
    const tpl = getHomeworkTemplateById(String(req.params.templateId))
    if (!tpl || tpl.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Template not found')
      return
    }
    deleteHomeworkTemplate(tpl.id)
    res.json({ ok: true, id: tpl.id })
  },
)

// Instructor Evaluations, Weak Areas, Reviews & Export
app.get(
  '/api/v1/instructor/evaluations',
  checkPermission('instructor:evaluations'),
  (req: AuthedRequest, res) => {
    const items = listEvaluations({ instructorId: req.currentUser!.id }).map((e) => {
      const student = getUserById(e.student_id)
      return {
        ...e,
        student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
      }
    })
    res.json(items)
  },
)

app.post(
  '/api/v1/instructor/evaluations',
  checkPermission('instructor:evaluations'),
  (req: AuthedRequest, res) => {
    const parsed = evaluationCreateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const instructorId = req.currentUser!.id
    if (!isStudentAssignedToInstructor(instructorId, parsed.data.student_id)) {
      sendError(res, 403, 'FORBIDDEN', 'Student is not assigned to this instructor')
      return
    }
    const evalItem: EvaluationRecord = {
      id: crypto.randomUUID(),
      student_id: parsed.data.student_id,
      instructor_id: instructorId,
      booking_id: parsed.data.booking_id,
      title: parsed.data.title,
      completed_topics: parsed.data.completed_topics,
      score: parsed.data.score,
      cefr_level: parsed.data.cefr_level,
      skills: parsed.data.skills,
      summary: parsed.data.summary,
      created_at: new Date().toISOString(),
    }
    insertEvaluation(evalItem)

    createNotification({
      user_id: evalItem.student_id,
      title: 'ارزیابی دوره‌ای جدید ثبت شد',
      message: `ارزیابی «${evalItem.title}» با سطح ${evalItem.cefr_level} و امتیاز ${evalItem.score} ثبت شد.`,
      type: 'grade',
      link: '/dashboard/progress',
    })

    const student = getUserById(evalItem.student_id)
    res.status(201).json({
      ...evalItem,
      student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
    })
  },
)

app.get(
  '/api/v1/instructor/weak-areas',
  checkPermission('instructor:evaluations'),
  (req: AuthedRequest, res) => {
    const items = listWeakAreas({ instructorId: req.currentUser!.id }).map((w) => {
      const student = getUserById(w.student_id)
      return {
        ...w,
        student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
      }
    })
    res.json(items)
  },
)

app.post(
  '/api/v1/instructor/weak-areas',
  checkPermission('instructor:evaluations'),
  (req: AuthedRequest, res) => {
    const parsed = weakAreaCreateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const instructorId = req.currentUser!.id
    if (!isStudentAssignedToInstructor(instructorId, parsed.data.student_id)) {
      sendError(res, 403, 'FORBIDDEN', 'Student is not assigned to this instructor')
      return
    }
    const item: WeakAreaRecord = {
      id: crypto.randomUUID(),
      student_id: parsed.data.student_id,
      instructor_id: instructorId,
      title: parsed.data.title,
      skill: parsed.data.skill,
      severity: parsed.data.severity,
      instructor_note: parsed.data.instructor_note,
      recommended_practice: parsed.data.recommended_practice,
      completed: false,
      created_at: new Date().toISOString(),
    }
    insertWeakArea(item)

    createNotification({
      user_id: item.student_id,
      title: 'نقطه ضعف و تمرین جدید ثبت شد',
      message: `مدرس برای مهارت ${item.skill} تمرین پیشنهادی «${item.title}» را ثبت کرد.`,
      type: 'grade',
      link: '/dashboard/progress',
    })

    const student = getUserById(item.student_id)
    res.status(201).json({
      ...item,
      student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
    })
  },
)

app.delete(
  '/api/v1/instructor/weak-areas/:areaId',
  checkPermission('instructor:evaluations'),
  (req: AuthedRequest, res) => {
    const area = getWeakAreaById(String(req.params.areaId))
    if (!area || area.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Weak area not found')
      return
    }
    deleteWeakArea(area.id)
    res.json({ ok: true, id: area.id })
  },
)

app.get('/api/v1/instructor/reviews', checkPermission('instructor:reviews'), (req: AuthedRequest, res) => {
  const instructor = req.currentUser!
  const allMods = listModerationRequests()
  const reviews = listReviews({ instructorId: instructor.id }).map((r) => ({
    ...r,
    moderation_request: allMods.find((m) => m.review_id === r.id) ?? null,
  }))
  const stats = getInstructorRatingStats(instructor.id)
  const completedBookings = listBookings({ instructorId: instructor.id }).filter(
    (b) => b.status === 'completed',
  )
  const settings = getPlatformSettings()
  const gross = completedBookings.reduce(
    (sum, booking) => sum + calculateBookingGrossAmount(booking, settings),
    0,
  )
  const commission = Math.round(gross * (settings.commission_rate / 100))

  res.json({
    average_rating: stats.average_rating,
    review_count: stats.review_count,
    reviews,
    earnings: {
      completed_sessions: completedBookings.length,
      hourly_rate: instructor.hourly_rate || settings.default_hourly_rate,
      gross_amount: gross,
      commission_rate: settings.commission_rate,
      commission_amount: commission,
      net_amount: gross - commission,
      currency: settings.currency,
    },
  })
})

app.post(
  '/api/v1/instructor/reviews/:reviewId/moderation-request',
  checkPermission('instructor:reviews'),
  (req: AuthedRequest, res) => {
    const parsed = reviewModerationSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const review = getReviewById(String(req.params.reviewId))
    if (!review || review.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Review not found')
      return
    }
    const mod: ReviewModerationRequest = {
      id: crypto.randomUUID(),
      review_id: review.id,
      instructor_id: req.currentUser!.id,
      reason: parsed.data.reason,
      status: 'pending',
      created_at: new Date().toISOString(),
    }
    insertModerationRequest(mod)
    res.status(201).json(mod)
  },
)

app.get(
  '/api/v1/instructor/export/records',
  checkPermission('instructor:export'),
  (req: AuthedRequest, res) => {
    const instructorId = req.currentUser!.id
    const rows: string[] = [
      ['Type', 'Student', 'Title', 'Score', 'LevelOrMax', 'Date', 'Notes'].map(csvCell).join(','),
    ]

    for (const ev of listEvaluations({ instructorId })) {
      const student = getUserById(ev.student_id)
      rows.push(
        [
          'Evaluation',
          student?.full_name || student?.email || '',
          ev.title,
          ev.score,
          ev.cefr_level,
          ev.created_at.slice(0, 10),
          ev.summary,
        ]
          .map(csvCell)
          .join(','),
      )
    }

    for (const hw of listHomework({ instructorId })) {
      if (hw.grade === null) continue
      const student = getUserById(hw.student_id)
      rows.push(
        [
          'Homework',
          student?.full_name || student?.email || '',
          hw.title,
          hw.grade,
          hw.max_grade,
          hw.submitted_at?.slice(0, 10) || hw.created_at.slice(0, 10),
          hw.feedback,
        ]
          .map(csvCell)
          .join(','),
      )
    }

    const csvBody = '\uFEFF' + rows.join('\n')
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="instructor-academic-records.csv"')
    res.send(csvBody)
  },
)

// ==================== Admin & RBAC Routes ====================

app.get('/api/v1/admin/users', checkPermission('admin:users:view'), (req, res) => {
  const includeAdmins = req.query.include_admins === 'true'
  const users = listUsers().filter(
    (u) => includeAdmins || (u.role !== 'admin' && !u.roles.includes('admin')),
  )
  res.json(users.map(toUserResponse))
})

app.post('/api/v1/admin/admins', checkPermission('admin:users:manage'), (req: AuthedRequest, res) => {
  const parsed = createAdminSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const normalizedEmail = parsed.data.email.toLowerCase()
  if (getUserByEmail(normalizedEmail)) {
    sendError(res, 409, 'EMAIL_EXISTS', 'A user with this email already exists')
    return
  }
  const adminUser = createUser({
    email: normalizedEmail,
    password: parsed.data.password,
    role: 'admin',
    roles: ['admin'],
    full_name: parsed.data.full_name,
    phone_number: parsed.data.phone_number,
    is_approved: true,
    is_active: true,
  })
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'admin.create',
    entity_type: 'user',
    entity_id: adminUser.id,
    before: null,
    after: { email: adminUser.email, role: adminUser.role, full_name: adminUser.full_name },
  })
  res.status(201).json(toUserResponse(adminUser))
})

app.patch(
  '/api/v1/admin/users/:userId',
  checkPermission('admin:users:manage'),
  (req: AuthedRequest, res) => {
    const parsed = adminUserUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const user = getUserById(String(req.params.userId))
    if (!user) {
      sendError(res, 404, 'USER_NOT_FOUND', 'User not found')
      return
    }
    const before = {
      full_name: user.full_name,
      phone_number: user.phone_number,
      timezone: user.timezone,
      current_level: user.current_level,
      hourly_rate: user.hourly_rate,
      education_level: user.education_level,
    }
    const d = parsed.data
    const patch: Parameters<typeof updateUser>[1] = {}
    if (d.full_name !== undefined) patch.full_name = d.full_name
    if (d.phone_number !== undefined) patch.phone_number = d.phone_number
    if (d.timezone !== undefined) patch.timezone = d.timezone
    if (user.roles.includes('student') && d.current_level !== undefined) {
      patch.current_level = d.current_level
    }
    if (user.roles.includes('instructor')) {
      if (d.hourly_rate !== undefined) patch.hourly_rate = d.hourly_rate
      if (d.education_level !== undefined) patch.education_level = d.education_level
    }
    const updated = updateUser(user.id, patch) ?? user

    recordAuditEvent({
      actor: req.currentUser!,
      action: 'user.update',
      entity_type: 'user',
      entity_id: updated.id,
      before,
      after: {
        full_name: updated.full_name,
        phone_number: updated.phone_number,
        timezone: updated.timezone,
        current_level: updated.current_level,
        hourly_rate: updated.hourly_rate,
        education_level: updated.education_level,
      },
    })
    res.json(toUserResponse(updated))
  },
)

app.patch(
  '/api/v1/admin/users/:userId/suspend',
  checkPermission('admin:users:manage'),
  (req: AuthedRequest, res) => {
    const user = getUserById(String(req.params.userId))
    if (!user) {
      sendError(res, 404, 'USER_NOT_FOUND', 'User not found')
      return
    }
    if (user.id === req.currentUser!.id) {
      sendError(res, 400, 'CANNOT_SUSPEND_SELF', 'Admins cannot suspend their own account')
      return
    }
    if (user.is_active && user.roles.includes('admin') && countActiveAdminsExcluding(user.id) === 0) {
      sendError(res, 409, 'CANNOT_SUSPEND_LAST_ADMIN', 'Cannot suspend the last active admin account')
      return
    }
    const previousActive = user.is_active
    const updated = updateUser(user.id, { is_active: !previousActive }) ?? user
    recordAuditEvent({
      actor: req.currentUser!,
      action: updated.is_active ? 'user.activate' : 'user.suspend',
      entity_type: 'user',
      entity_id: updated.id,
      before: { is_active: previousActive },
      after: { is_active: updated.is_active },
    })
    createNotification({
      user_id: updated.id,
      title: updated.is_active ? 'فعال‌سازی مجدد حساب' : 'تعلیق موقت حساب کاربری',
      message: updated.is_active
        ? 'دسترسی حساب کاربری شما توسط مدیر مؤسسه مجدداً فعال شد.'
        : 'حساب کاربری شما موقتاً توسط مدیر مؤسسه معلق شده است.',
      type: 'system',
      link: '/dashboard/profile',
    })
    res.json(toUserResponse(updated))
  },
)

// Role & Permission Management (True RBAC)
app.get('/api/v1/admin/roles', checkPermission('admin:roles:manage'), (_req, res) => {
  res.json(listRoles())
})

app.get('/api/v1/admin/permissions', checkPermission('admin:roles:manage'), (_req, res) => {
  res.json(listPermissions())
})

app.post('/api/v1/admin/roles', checkPermission('admin:roles:manage'), (req: AuthedRequest, res) => {
  const parsed = roleCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const code = parsed.data.code.toLowerCase()
  if (getRoleByCode(code)) {
    sendError(res, 409, 'ROLE_EXISTS', 'A role with this code already exists')
    return
  }
  const validPerms = new Set(listPermissions().map((p) => p.code))
  const invalidPerms = parsed.data.permissions.filter((p) => !validPerms.has(p))
  if (invalidPerms.length > 0) {
    sendError(res, 422, 'INVALID_PERMISSIONS', 'Unknown permissions provided', { invalidPerms })
    return
  }
  const role = createRole({
    code,
    name_fa: parsed.data.name_fa,
    name_en: parsed.data.name_en,
    description: parsed.data.description,
    permission_codes: parsed.data.permissions,
  })
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'rbac.role_create',
    entity_type: 'role',
    entity_id: role.id,
    before: null,
    after: { code: role.code, permissions: role.permissions },
  })
  res.status(201).json(role)
})

app.patch(
  '/api/v1/admin/roles/:roleId',
  checkPermission('admin:roles:manage'),
  (req: AuthedRequest, res) => {
    const parsed = roleUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const existing = getRoleById(String(req.params.roleId))
    if (!existing) {
      sendError(res, 404, 'ROLE_NOT_FOUND', 'Role not found')
      return
    }
    const validPerms = new Set(listPermissions().map((p) => p.code))
    const invalidPerms = parsed.data.permissions.filter((p) => !validPerms.has(p))
    if (invalidPerms.length > 0) {
      sendError(res, 422, 'INVALID_PERMISSIONS', 'Unknown permissions provided', { invalidPerms })
      return
    }
    // Keep admin:roles:manage on system admin so admin cannot lock out RBAC
    const permCodes =
      existing.code === 'admin'
        ? Array.from(new Set([...parsed.data.permissions, 'admin:roles:manage', 'admin:dashboard']))
        : parsed.data.permissions

    const updated = updateRolePermissions(existing.id, {
      name_fa: parsed.data.name_fa,
      name_en: parsed.data.name_en,
      description: parsed.data.description,
      permission_codes: permCodes,
    })
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'rbac.role_update',
      entity_type: 'role',
      entity_id: existing.id,
      before: { permissions: existing.permissions },
      after: { permissions: updated?.permissions ?? permCodes },
    })
    res.json(updated)
  },
)

app.put(
  '/api/v1/admin/users/:userId/roles',
  checkPermission('admin:roles:manage'),
  (req: AuthedRequest, res) => {
    const parsed = userRolesUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const user = getUserById(String(req.params.userId))
    if (!user) {
      sendError(res, 404, 'USER_NOT_FOUND', 'User not found')
      return
    }
    const requestedCodes = Array.from(new Set(parsed.data.roles.map((r) => r.trim().toLowerCase())))
    const availableCodes = new Set(listRoles().map((r) => r.code))
    const unknownCodes = requestedCodes.filter((code) => !availableCodes.has(code))
    if (unknownCodes.length > 0) {
      sendError(res, 422, 'INVALID_ROLES', 'One or more roles do not exist', { unknownCodes })
      return
    }

    if (
      user.roles.includes('admin') &&
      !requestedCodes.includes('admin') &&
      countActiveAdminsExcluding(user.id) === 0
    ) {
      sendError(
        res,
        409,
        'CANNOT_REMOVE_LAST_ADMIN',
        'Cannot remove admin role from the last active administrator',
      )
      return
    }

    const beforeRoles = [...user.roles]
    const updated = setUserRoles(user.id, requestedCodes) ?? user

    recordAuditEvent({
      actor: req.currentUser!,
      action: 'rbac.user_roles_update',
      entity_type: 'user',
      entity_id: updated.id,
      before: { roles: beforeRoles },
      after: { roles: updated.roles },
    })
    createNotification({
      user_id: updated.id,
      title: 'به‌روزرسانی نقش‌های کاربری',
      message: `نقش‌های حساب کاربری شما توسط مدیر سامانه به «${updated.roles.join('، ')}» به‌روزرسانی شد.`,
      type: 'system',
      link: '/dashboard/profile',
    })
    res.json(toUserResponse(updated))
  },
)

app.get('/api/v1/admin/settings', checkPermission('admin:settings:manage'), (_req, res) => {
  res.json(getPlatformSettings())
})

app.put('/api/v1/admin/settings', checkPermission('admin:settings:manage'), (req: AuthedRequest, res) => {
  const parsed = platformSettingsUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const before = getPlatformSettings()
  const next = { ...before }
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) {
      ;(next as unknown as Record<string, unknown>)[key] = value
    }
  }
  savePlatformSettings(next)
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'settings.update',
    entity_type: 'platform_settings',
    entity_id: 'global',
    before: before as unknown as Record<string, unknown>,
    after: next as unknown as Record<string, unknown>,
  })
  res.json(next)
})

app.get('/api/v1/admin/instructors', checkPermission('admin:instructors:manage'), (_req, res) => {
  const instructors = listUsers().filter((u) => u.roles.includes('instructor'))
  res.json(instructors.map(toUserResponse))
})

app.get(
  '/api/v1/admin/instructors/pending',
  checkPermission('admin:instructors:manage'),
  (_req, res) => {
    const pending = listUsers()
      .filter((u) => u.roles.includes('instructor') && !u.is_approved)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
    res.json(pending.map(toUserResponse))
  },
)

app.patch(
  '/api/v1/admin/instructors/:instructorId/approve',
  checkPermission('admin:instructors:manage'),
  (req: AuthedRequest, res) => {
    const instructor = getUserById(String(req.params.instructorId))
    if (!instructor || !instructor.roles.includes('instructor')) {
      sendError(res, 404, 'INSTRUCTOR_NOT_FOUND', 'Instructor not found')
      return
    }
    const before = { is_approved: instructor.is_approved, rejection_reason: instructor.rejection_reason }
    const updated =
      updateUser(instructor.id, { is_approved: true, rejection_reason: null }) ?? instructor
    if (getInstructorSlots(updated.id).length === 0) {
      seedWeeklySlotsForInstructor(updated.id, [10, 14, 17])
    }
    createNotification({
      user_id: updated.id,
      title: 'تأیید پرونده مدرس',
      message:
        'پرونده و مدارک تدریس شما توسط مدیر مؤسسه تأیید شد و اکنون در فهرست کشف مدرسان نمایش داده می‌شوید.',
      type: 'system',
      link: '/dashboard/instructor',
    })
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'instructor.approve',
      entity_type: 'user',
      entity_id: updated.id,
      before,
      after: { is_approved: true, rejection_reason: null },
    })
    res.json(toUserResponse(updated))
  },
)

app.patch(
  '/api/v1/admin/instructors/:instructorId/reject',
  checkPermission('admin:instructors:manage'),
  (req: AuthedRequest, res) => {
    const parsed = instructorRejectSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const instructor = getUserById(String(req.params.instructorId))
    if (!instructor || !instructor.roles.includes('instructor')) {
      sendError(res, 404, 'INSTRUCTOR_NOT_FOUND', 'Instructor not found')
      return
    }
    const reason =
      parsed.data.reason && parsed.data.reason.length > 0
        ? parsed.data.reason
        : 'مدارک و اطلاعات پروفایل نیازمند تکمیل و بازبینی مجدد است.'
    const before = { is_approved: instructor.is_approved, rejection_reason: instructor.rejection_reason }
    const updated = updateUser(instructor.id, { is_approved: false, rejection_reason: reason }) ?? instructor
    createNotification({
      user_id: updated.id,
      title: 'نیاز به تکمیل مدارک مدرس',
      message: `پرونده شما رد/معلق شد. دلیل: ${reason}`,
      type: 'system',
      link: '/dashboard/profile',
    })
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'instructor.reject',
      entity_type: 'user',
      entity_id: updated.id,
      before,
      after: { is_approved: false, rejection_reason: reason },
      reason,
    })
    res.json(toUserResponse(updated))
  },
)

app.get('/api/v1/admin/bookings', checkPermission('admin:bookings:manage'), (_req, res) => {
  const list = listBookings().map((booking) => ({
    ...enrichBooking(booking),
    history: getBookingHistory(booking.id),
  }))
  res.json(list)
})

app.patch(
  '/api/v1/admin/bookings/:bookingId/status',
  checkPermission('admin:bookings:manage'),
  (req: AuthedRequest, res) => {
    const parsed = adminBookingCancelSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    const prevStatus = booking.status
    booking.status = 'cancelled_by_admin'
    booking.session_status = 'cancelled'
    updateBooking(booking)
    const slot = getSlotById(booking.slot_id)
    if (slot && slot.booked_by_booking_id === booking.id) {
      updateSlotBooking(slot.id, false, null)
    }
    recordBookingHistory({
      booking_id: booking.id,
      action: 'admin_cancel',
      previous_value: prevStatus,
      new_value: 'cancelled_by_admin',
      actor: req.currentUser!,
      reason: parsed.data.reason,
    })
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'booking.cancel_admin',
      entity_type: 'booking',
      entity_id: booking.id,
      before: { status: prevStatus },
      after: { status: booking.status },
      reason: parsed.data.reason,
    })
    for (const uid of [booking.student_id, booking.instructor_id]) {
      createNotification({
        user_id: uid,
        title: 'لغو جلسه توسط مدیر مؤسسه',
        message: `جلسه به دلیل زیر توسط مدیر لغو شد: ${parsed.data.reason}`,
        type: 'booking',
        link: '/dashboard/classes',
      })
    }
    res.json({
      ...enrichBooking(booking),
      history: getBookingHistory(booking.id),
    })
  },
)

app.patch(
  '/api/v1/admin/bookings/:bookingId/attendance',
  checkPermission('admin:bookings:manage'),
  (req: AuthedRequest, res) => {
    const parsed = adminAttendanceCorrectionSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = getBookingById(String(req.params.bookingId))
    if (!booking) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    const prevAttendance = booking.attendance
    booking.attendance = parsed.data.attendance
    booking.attendance_dispute_reason = null
    updateBooking(booking)
    recordBookingHistory({
      booking_id: booking.id,
      action: 'admin_attendance_correction',
      previous_value: prevAttendance,
      new_value: parsed.data.attendance,
      actor: req.currentUser!,
      reason: parsed.data.reason,
    })
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'booking.attendance_correct',
      entity_type: 'booking',
      entity_id: booking.id,
      before: { attendance: prevAttendance },
      after: { attendance: parsed.data.attendance },
      reason: parsed.data.reason,
    })
    for (const uid of [booking.student_id, booking.instructor_id]) {
      createNotification({
        user_id: uid,
        title: 'اصلاح وضعیت حضور و غیاب',
        message: `وضعیت حضور و غیاب جلسه توسط مدیر به «${parsed.data.attendance}» تغییر یافت (${parsed.data.reason}).`,
        type: 'booking',
        link: '/dashboard/classes',
      })
    }
    res.json({
      ...enrichBooking(booking),
      history: getBookingHistory(booking.id),
    })
  },
)

app.get('/api/v1/admin/reviews', checkPermission('admin:reviews:moderate'), (_req, res) => {
  const moderationRequests = listModerationRequests()
  const items = listReviews().map((review) => {
    const instructor = getUserById(review.instructor_id)
    const modRequest =
      moderationRequests.find((m) => m.review_id === review.id && m.status === 'pending') ??
      moderationRequests.find((m) => m.review_id === review.id) ??
      null
    return {
      ...review,
      instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
      instructor_email: instructor?.email ?? '',
      moderation_request: modRequest,
    }
  })
  res.json(items)
})

app.patch(
  '/api/v1/admin/reviews/:reviewId/moderate',
  checkPermission('admin:reviews:moderate'),
  (req: AuthedRequest, res) => {
    const parsed = adminReviewModerateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const review = getReviewById(String(req.params.reviewId))
    if (!review) {
      sendError(res, 404, 'NOT_FOUND', 'Review not found')
      return
    }
    const prevStatus = review.moderation_status
    const nowIso = new Date().toISOString()
    updateReviewModeration(review.id, parsed.data.moderation_status, parsed.data.reason, nowIso)
    review.moderation_status = parsed.data.moderation_status
    review.moderation_reason = parsed.data.reason
    review.moderated_at = nowIso

    recordAuditEvent({
      actor: req.currentUser!,
      action: 'review.moderate',
      entity_type: 'review',
      entity_id: review.id,
      before: { moderation_status: prevStatus },
      after: { moderation_status: review.moderation_status },
      reason: parsed.data.reason,
    })
    res.json(review)
  },
)

app.get('/api/v1/admin/complaints', checkPermission('admin:complaints:manage'), (_req, res) => {
  const items = listComplaints().map((complaint) => {
    const submitter = getUserById(complaint.user_id)
    const userName = submitter
      ? submitter.full_name.trim() || submitter.email.split('@')[0]
      : 'Unknown'
    return {
      ...complaint,
      user_name: userName,
      user_email: submitter?.email ?? 'unknown@institute.com',
    }
  })
  res.json(items)
})

app.patch(
  '/api/v1/admin/complaints/:complaintId',
  checkPermission('admin:complaints:manage'),
  (req: AuthedRequest, res) => {
    const parsed = adminComplaintUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const complaint = getComplaintById(String(req.params.complaintId))
    if (!complaint) {
      sendError(res, 404, 'COMPLAINT_NOT_FOUND', 'Complaint not found')
      return
    }
    const before = {
      status: complaint.status,
      admin_reply: complaint.admin_reply,
      assigned_to: complaint.assigned_to,
    }
    const d = parsed.data
    if (d.status !== undefined) complaint.status = d.status
    if (d.internal_note !== undefined) complaint.internal_note = d.internal_note.trim()
    if (d.assigned_to !== undefined) complaint.assigned_to = d.assigned_to?.trim() || null
    let replyUpdated = false
    if (d.admin_reply !== undefined) {
      const trimmedReply = d.admin_reply.trim()
      if (trimmedReply !== complaint.admin_reply) {
        complaint.admin_reply = trimmedReply
        complaint.responded_at = trimmedReply ? new Date().toISOString() : complaint.responded_at
        replyUpdated = Boolean(trimmedReply)
      }
    }
    updateComplaint(complaint)

    if (replyUpdated || d.status !== undefined) {
      createNotification({
        user_id: complaint.user_id,
        title: replyUpdated ? 'پاسخ مدیر به تیکت پشتیبانی' : 'به‌روزرسانی وضعیت تیکت پشتیبانی',
        message: replyUpdated
          ? `پاسخ رسمی مدیر برای تیکت «${complaint.subject}» ثبت شد.`
          : `وضعیت تیکت «${complaint.subject}» به‌روزرسانی شد.`,
        type: 'support',
        link: '/dashboard/support',
      })
    }
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'complaint.update',
      entity_type: 'complaint',
      entity_id: complaint.id,
      before,
      after: {
        status: complaint.status,
        has_admin_reply: Boolean(complaint.admin_reply),
        assigned_to: complaint.assigned_to,
      },
    })
    const submitter = getUserById(complaint.user_id)
    res.json({
      ...complaint,
      user_name: submitter ? submitter.full_name.trim() || submitter.email.split('@')[0] : 'Unknown',
      user_email: submitter?.email ?? 'unknown@institute.com',
    })
  },
)

app.patch(
  '/api/v1/admin/complaints/:complaintId/status',
  checkPermission('admin:complaints:manage'),
  (req: AuthedRequest, res) => {
    const parsed = complaintStatusUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const complaint = getComplaintById(String(req.params.complaintId))
    if (!complaint) {
      sendError(res, 404, 'COMPLAINT_NOT_FOUND', 'Complaint not found')
      return
    }
    const prevStatus = complaint.status
    complaint.status = parsed.data.status
    updateComplaint(complaint)
    createNotification({
      user_id: complaint.user_id,
      title: 'به‌روزرسانی وضعیت تیکت پشتیبانی',
      message: `وضعیت تیکت «${complaint.subject}» به ${
        parsed.data.status === 'resolved' ? 'حل‌شده' : 'در حال بررسی'
      } تغییر یافت.`,
      type: 'support',
      link: '/dashboard/support',
    })
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'complaint.status',
      entity_type: 'complaint',
      entity_id: complaint.id,
      before: { status: prevStatus },
      after: { status: complaint.status },
    })
    res.json(complaint)
  },
)

app.get('/api/v1/admin/taxonomy', checkPermission('admin:taxonomy:manage'), (_req, res) => {
  res.json(listTaxonomy(false))
})

app.post('/api/v1/admin/taxonomy', checkPermission('admin:taxonomy:manage'), (req: AuthedRequest, res) => {
  const parsed = taxonomyCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const normalizedCode = parsed.data.code.toLowerCase()
  if (hasTaxonomyDuplicate(parsed.data.kind, normalizedCode)) {
    sendError(res, 409, 'TAXONOMY_EXISTS', 'A taxonomy item with this kind and code already exists')
    return
  }
  const item: TaxonomyItem = {
    id: crypto.randomUUID(),
    kind: parsed.data.kind,
    code: normalizedCode,
    label_fa: parsed.data.label_fa,
    label_en: parsed.data.label_en,
    active: parsed.data.active,
    created_at: new Date().toISOString(),
  }
  insertTaxonomy(item)
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'taxonomy.create',
    entity_type: 'taxonomy',
    entity_id: item.id,
    before: null,
    after: { kind: item.kind, code: item.code, label_fa: item.label_fa },
  })
  res.status(201).json(item)
})

app.patch(
  '/api/v1/admin/taxonomy/:itemId',
  checkPermission('admin:taxonomy:manage'),
  (req: AuthedRequest, res) => {
    const parsed = taxonomyUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const item = getTaxonomyById(String(req.params.itemId))
    if (!item) {
      sendError(res, 404, 'NOT_FOUND', 'Taxonomy item not found')
      return
    }
    const before = { label_fa: item.label_fa, label_en: item.label_en, active: item.active }
    if (parsed.data.label_fa !== undefined) item.label_fa = parsed.data.label_fa
    if (parsed.data.label_en !== undefined) item.label_en = parsed.data.label_en
    if (parsed.data.active !== undefined) item.active = parsed.data.active
    updateTaxonomy(item)
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'taxonomy.update',
      entity_type: 'taxonomy',
      entity_id: item.id,
      before,
      after: { label_fa: item.label_fa, label_en: item.label_en, active: item.active },
    })
    res.json(item)
  },
)

app.delete(
  '/api/v1/admin/taxonomy/:itemId',
  checkPermission('admin:taxonomy:manage'),
  (req: AuthedRequest, res) => {
    const item = getTaxonomyById(String(req.params.itemId))
    if (!item) {
      sendError(res, 404, 'NOT_FOUND', 'Taxonomy item not found')
      return
    }
    deleteTaxonomy(item.id)
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'taxonomy.delete',
      entity_type: 'taxonomy',
      entity_id: item.id,
      before: { kind: item.kind, code: item.code, label_fa: item.label_fa },
      after: null,
    })
    res.status(204).send()
  },
)

app.get('/api/v1/admin/integrations/smtp', checkPermission('admin:settings:manage'), (_req, res) => {
  res.json(getMaskedSmtpConfig())
})

app.put(
  '/api/v1/admin/integrations/smtp',
  checkPermission('admin:settings:manage'),
  (req: AuthedRequest, res) => {
    const parsed = smtpUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const d = parsed.data
    const smtp = getSmtpSettings()
    smtp.host = d.host
    smtp.port = d.port
    smtp.username = d.username
    if (d.password && d.password.trim() !== '') {
      smtp.password = d.password
    }
    smtp.sender_name = d.sender_name
    smtp.sender_email = d.sender_email
    smtp.use_tls = d.use_tls
    saveSmtpSettings(smtp)
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'integrations.smtp_update',
      entity_type: 'smtp_settings',
      entity_id: 'global',
      before: null,
      after: {
        host: smtp.host,
        port: smtp.port,
        sender_email: smtp.sender_email,
        use_tls: smtp.use_tls,
        password_updated: Boolean(d.password && d.password.trim() !== ''),
      },
    })
    res.json(getMaskedSmtpConfig())
  },
)

app.post(
  '/api/v1/admin/integrations/smtp/test',
  checkPermission('admin:settings:manage'),
  (req: AuthedRequest, res) => {
    const parsed = smtpTestSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const nowIso = new Date().toISOString()
    const smtp = getSmtpSettings()
    smtp.last_test_at = nowIso
    smtp.last_test_status = `ارسال آزمایشی به ${parsed.data.recipient_email} با موفقیت شبیه‌سازی شد.`
    saveSmtpSettings(smtp)
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'integrations.smtp_test',
      entity_type: 'smtp_settings',
      entity_id: 'global',
      before: null,
      after: { recipient_email: parsed.data.recipient_email, tested_at: nowIso },
    })
    res.json(getMaskedSmtpConfig())
  },
)

app.get('/api/v1/admin/integrations/payment', checkPermission('admin:settings:manage'), (_req, res) => {
  res.json(getMaskedPaymentConfig())
})

app.put(
  '/api/v1/admin/integrations/payment',
  checkPermission('admin:settings:manage'),
  (req: AuthedRequest, res) => {
    const parsed = paymentUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const d = parsed.data
    const payment = getPaymentSettings()
    payment.provider = d.provider
    payment.merchant_id = d.merchant_id
    if (d.secret_key && d.secret_key.trim() !== '') {
      payment.secret_key = d.secret_key
    }
    if (d.webhook_secret && d.webhook_secret.trim() !== '') {
      payment.webhook_secret = d.webhook_secret
    }
    payment.currency = d.currency
    payment.enabled_methods = [...d.enabled_methods]
    payment.sandbox_mode = d.sandbox_mode
    savePaymentSettings(payment)
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'integrations.payment_update',
      entity_type: 'payment_settings',
      entity_id: 'global',
      before: null,
      after: {
        provider: payment.provider,
        sandbox_mode: payment.sandbox_mode,
        enabled_methods: payment.enabled_methods,
      },
    })
    res.json(getMaskedPaymentConfig())
  },
)

app.get('/api/v1/admin/policies', checkPermission('admin:settings:manage'), (_req, res) => {
  res.json(getPolicyRetentionSettings())
})

app.put('/api/v1/admin/policies', checkPermission('admin:settings:manage'), (req: AuthedRequest, res) => {
  const parsed = policyRetentionUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const before = getPolicyRetentionSettings()
  const next = { ...before, ...parsed.data }
  savePolicyRetentionSettings(next)
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'policies.update',
    entity_type: 'policy_retention',
    entity_id: 'global',
    before: before as unknown as Record<string, unknown>,
    after: next as unknown as Record<string, unknown>,
  })
  res.json(next)
})

app.get(
  '/api/v1/admin/notification-templates',
  checkPermission('admin:settings:manage'),
  (_req, res) => {
    res.json(listNotificationTemplates())
  },
)

app.put(
  '/api/v1/admin/notification-templates/:key',
  checkPermission('admin:settings:manage'),
  (req: AuthedRequest, res) => {
    const parsed = notificationTemplateUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const tpl = getNotificationTemplate(String(req.params.key))
    if (!tpl) {
      sendError(res, 404, 'NOT_FOUND', 'Notification template not found')
      return
    }
    const before = { ...tpl }
    tpl.channel_email = parsed.data.channel_email
    tpl.channel_in_app = parsed.data.channel_in_app
    tpl.subject_fa = parsed.data.subject_fa
    tpl.body_fa = parsed.data.body_fa
    saveNotificationTemplate(tpl)
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'notification_template.update',
      entity_type: 'notification_template',
      entity_id: tpl.key,
      before,
      after: { ...tpl },
    })
    res.json(tpl)
  },
)

app.get('/api/v1/admin/audit-logs', checkPermission('admin:audit:view'), (req, res) => {
  const actor = typeof req.query.actor === 'string' ? req.query.actor.trim().toLowerCase() : ''
  const action = typeof req.query.action === 'string' ? req.query.action.trim().toLowerCase() : ''
  const entityType =
    typeof req.query.entity_type === 'string' ? req.query.entity_type.trim().toLowerCase() : ''
  const from = typeof req.query.from === 'string' ? req.query.from.trim() : ''
  const to = typeof req.query.to === 'string' ? req.query.to.trim() : ''

  const filtered = listAuditEvents().filter((ev) => {
    if (actor && !ev.actor_email.toLowerCase().includes(actor)) return false
    if (action && !ev.action.toLowerCase().includes(action)) return false
    if (entityType && ev.entity_type.toLowerCase() !== entityType) return false
    if (from && ev.created_at.slice(0, 10) < from) return false
    if (to && ev.created_at.slice(0, 10) > to) return false
    return true
  })
  res.json(filtered.slice(0, 200))
})

app.get('/api/v1/admin/stats/registrations', checkPermission('admin:analytics:view'), (req, res) => {
  const rawDays = Number(req.query.days)
  const windowDays = rawDays === 30 || rawDays === 90 ? rawDays : REGISTRATION_WINDOW_DAYS

  const countsByDay = new Map<string, number>()
  for (const user of listUsers()) {
    const dayKey = user.created_at.slice(0, 10)
    countsByDay.set(dayKey, (countsByDay.get(dayKey) ?? 0) + 1)
  }

  const now = new Date()
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const days: Array<{ date: string; count: number }> = []
  for (let offset = windowDays - 1; offset >= 0; offset -= 1) {
    const day = new Date(todayUtc.getTime() - offset * 86_400_000)
    const key = day.toISOString().slice(0, 10)
    days.push({ date: key, count: countsByDay.get(key) ?? 0 })
  }
  res.json({ days })
})

app.get('/api/v1/admin/analytics/summary', checkPermission('admin:analytics:view'), (_req, res) => {
  const allUsers = listUsers()
  const students = allUsers.filter((u) => u.roles.includes('student'))
  const instructors = allUsers.filter((u) => u.roles.includes('instructor'))
  const admins = allUsers.filter((u) => u.roles.includes('admin'))

  const allBookings = listBookings()
  const bookingsBreakdown = {
    total: allBookings.length,
    confirmed: allBookings.filter((b) => b.status === 'confirmed' || b.status === 'rescheduled').length,
    completed: allBookings.filter((b) => b.status === 'completed').length,
    cancelled: allBookings.filter((b) => b.status.startsWith('cancelled_')).length,
    disputed_attendance: allBookings.filter((b) => Boolean(b.attendance_dispute_reason)).length,
  }

  const attendanceBreakdown = {
    present: allBookings.filter((b) => b.attendance === 'present').length,
    late: allBookings.filter((b) => b.attendance === 'late').length,
    absent: allBookings.filter((b) => b.attendance === 'absent').length,
    excused: allBookings.filter((b) => b.attendance === 'excused').length,
    pending: allBookings.filter((b) => b.attendance === 'pending').length,
  }

  const settings = getPlatformSettings()
  let grossRevenue = 0
  for (const b of allBookings) {
    grossRevenue += calculateBookingGrossAmount(b, settings)
  }
  const commissionRevenue = Math.round((grossRevenue * settings.commission_rate) / 100)
  const netInstructorPayouts = Math.max(0, grossRevenue - commissionRevenue)

  const allReviews = listReviews()
  const publishedReviews = allReviews.filter((r) => r.moderation_status === 'published')
  const avgPublishedRating =
    publishedReviews.length > 0
      ? Number(
          (
            publishedReviews.reduce((acc, r) => acc + r.rating, 0) / publishedReviews.length
          ).toFixed(1),
        )
      : 0

  const allComplaints = listComplaints()
  res.json({
    users: {
      total: allUsers.length,
      students: students.length,
      instructors: instructors.length,
      admins: admins.length,
      pending_instructors: instructors.filter((i) => !i.is_approved && i.is_active).length,
      approved_instructors: instructors.filter((i) => i.is_approved && i.is_active).length,
      suspended_users: allUsers.filter((u) => !u.is_active).length,
    },
    bookings: bookingsBreakdown,
    attendance: attendanceBreakdown,
    revenue: {
      currency: settings.currency,
      commission_rate: settings.commission_rate,
      gross_revenue: grossRevenue,
      commission_revenue: commissionRevenue,
      net_instructor_payouts: netInstructorPayouts,
    },
    reviews: {
      total: allReviews.length,
      published: publishedReviews.length,
      hidden: allReviews.filter((r) => r.moderation_status === 'hidden').length,
      rejected: allReviews.filter((r) => r.moderation_status === 'rejected').length,
      pending_moderation_requests: listModerationRequests().filter((m) => m.status === 'pending').length,
      average_rating: avgPublishedRating,
    },
    complaints: {
      total: allComplaints.length,
      open: allComplaints.filter((c) => c.status === 'open').length,
      in_progress: allComplaints.filter((c) => c.status === 'in_progress').length,
      resolved: allComplaints.filter((c) => c.status === 'resolved').length,
    },
  })
})

app.get('/api/v1/admin/health', checkPermission('admin:analytics:view'), (_req, res) => {
  const instructors = listUsers().filter((u) => u.roles.includes('instructor'))
  const settings = getPlatformSettings()
  const smtp = getSmtpSettings()
  const payment = getPaymentSettings()
  res.json({
    status: 'ok',
    uptime_seconds: Math.round(process.uptime()),
    maintenance_mode: settings.maintenance_mode,
    smtp_configured: Boolean(smtp.password || smtp.host),
    smtp_last_test_status: smtp.last_test_status,
    payment_provider: payment.provider,
    payment_sandbox_mode: payment.sandbox_mode,
    pending_instructors: instructors.filter((u) => !u.is_approved && u.is_active).length,
    open_complaints: listComplaints().filter((c) => c.status !== 'resolved').length,
    pending_moderation: listModerationRequests().filter((m) => m.status === 'pending').length,
    unread_notifications_total: countUnreadNotifications(),
  })
})

app.get('/api/v1/admin/export/:exportType', checkPermission('admin:export'), (req: AuthedRequest, res) => {
  const exportType = String(req.params.exportType)
  const rows: string[] = []
  let filename = 'admin-export.csv'
  const settings = getPlatformSettings()

  if (exportType === 'users') {
    filename = 'admin-users-export.csv'
    rows.push(
      ['ID', 'FullName', 'Email', 'Roles', 'Approved', 'Active', 'CreatedAt'].map(csvCell).join(','),
    )
    for (const u of listUsers()) {
      rows.push(
        [u.id, u.full_name, u.email, u.roles.join('|'), u.is_approved, u.is_active, u.created_at]
          .map(csvCell)
          .join(','),
      )
    }
  } else if (exportType === 'bookings') {
    filename = 'admin-bookings-export.csv'
    rows.push(
      ['ID', 'Student', 'Instructor', 'StartAt', 'Status', 'Attendance', 'IsTrial']
        .map(csvCell)
        .join(','),
    )
    for (const b of listBookings()) {
      const eb = enrichBooking(b)
      rows.push(
        [b.id, eb.student_name, eb.instructor_name, b.start_at, b.status, b.attendance, b.is_trial]
          .map(csvCell)
          .join(','),
      )
    }
  } else if (exportType === 'audit') {
    filename = 'admin-audit-logs.csv'
    rows.push(
      ['ID', 'ActorEmail', 'Action', 'EntityType', 'EntityID', 'Reason', 'CreatedAt']
        .map(csvCell)
        .join(','),
    )
    for (const ev of listAuditEvents()) {
      rows.push(
        [ev.id, ev.actor_email, ev.action, ev.entity_type, ev.entity_id, ev.reason, ev.created_at]
          .map(csvCell)
          .join(','),
      )
    }
  } else if (exportType === 'revenue') {
    filename = 'admin-revenue-export.csv'
    rows.push(
      ['BookingID', 'Instructor', 'Student', 'CompletedAt', 'GrossAmount', 'Commission', 'NetPayout']
        .map(csvCell)
        .join(','),
    )
    for (const b of listBookings()) {
      if (b.status !== 'completed') continue
      const eb = enrichBooking(b)
      const gross = calculateBookingGrossAmount(b, settings)
      const comm = Math.round((gross * settings.commission_rate) / 100)
      rows.push(
        [b.id, eb.instructor_name, eb.student_name, b.start_at, gross, comm, Math.max(0, gross - comm)]
          .map(csvCell)
          .join(','),
      )
    }
  } else {
    sendError(res, 404, 'NOT_FOUND', 'Unknown export type')
    return
  }

  recordAuditEvent({
    actor: req.currentUser!,
    action: 'export.csv',
    entity_type: exportType,
    entity_id: filename,
  })
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send('\uFEFF' + rows.join('\n'))
})

app.get('/api/v1/admin/quality', checkPermission('admin:analytics:view'), (_req, res) => {
  const suspendedUsers = listUsers().filter(
    (u) => !u.roles.includes('admin') && !u.is_active,
  ).length
  const completedCount = listBookings().filter((b) => b.status === 'completed').length
  const publishedReviews = listReviews().filter((r) => r.moderation_status === 'published')
  const averageRating =
    publishedReviews.length > 0
      ? Number(
          (
            publishedReviews.reduce((acc, r) => acc + r.rating, 0) / publishedReviews.length
          ).toFixed(1),
        )
      : 0.0
  res.json({
    total_classes: completedCount,
    average_rating: averageRating,
    suspended_users: suspendedUsers,
  })
})

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(SERVER_DIR, 'frontend/dist')
    app.use('/assets', express.static(path.join(distDir, 'assets'), { fallthrough: false, maxAge: '1y' }))
    app.use(express.static(distDir))
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/media/') ||
        path.extname(req.path) !== ''
      ) {
        next()
        return
      }
      res.sendFile(path.join(distDir, 'index.html'))
    })
  } else {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      configFile: path.resolve(SERVER_DIR, 'frontend/vite.config.ts'),
      root: path.resolve(SERVER_DIR, 'frontend'),
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`)
  })
}

export { app, startServer }

const isDirectServerRun =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (isDirectServerRun && !process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err)
    process.exit(1)
  })
}
