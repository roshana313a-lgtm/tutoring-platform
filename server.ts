import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import bcrypt from 'bcryptjs'
import express, { type NextFunction, type Request, type Response } from 'express'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import { z } from 'zod'

import {
  auditEvents,
  bookingHistoryById,
  bookingsById,
  complaintsById,
  createNotification,
  createUser,
  evaluationsById,
  favoritesByStudentId,
  getInstructorRatingStats,
  getInstructorSlots,
  getMaskedPaymentConfig,
  getMaskedSmtpConfig,
  homeworkById,
  homeworkTemplatesById,
  instructorStudentNotes,
  messagesById,
  notificationTemplates,
  notificationsById,
  paymentSettings,
  platformSettings,
  policyRetentionSettings,
  recordAuditEvent,
  recordBookingHistory,
  reviewModerationById,
  reviewsById,
  seedWeeklySlotsForInstructor,
  slotsById,
  smtpSettings,
  taxonomyById,
  timeOffById,
  toUserResponse,
  usersByEmail,
  usersById,
  weakAreasById,
  type AvailabilitySlot,
  type BookingRecord,
  type ClassMessage,
  type ComplaintRecord,
  type EvaluationRecord,
  type HomeworkRecord,
  type HomeworkTemplate,
  type ReviewModerationRequest,
  type ReviewRecord,
  type TaxonomyItem,
  type TimeOffBlock,
  type UserRecord,
  type UserRole,
  type WeakAreaRecord,
} from './server/store.js'

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3000)
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-in-production'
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
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, {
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
      return {
        sub: decoded.sub,
        role: (decoded as { role: UserRole }).role,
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
  const user = usersById.get(payload.sub)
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

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (!req.currentUser || !roles.includes(req.currentUser.role)) {
        sendError(res, 403, 'FORBIDDEN', 'Insufficient role')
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

function enrichBooking(booking: BookingRecord) {
  const instructor = usersById.get(booking.instructor_id)
  const student = usersById.get(booking.student_id)
  const review = Array.from(reviewsById.values()).find((r) => r.booking_id === booking.id) ?? null
  return {
    ...booking,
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
  const instructor = usersById.get(hw.instructor_id)
  const student = usersById.get(hw.student_id)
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

function isStudentAssignedToInstructor(instructorId: string, studentId: string): boolean {
  for (const b of bookingsById.values()) {
    if (b.instructor_id === instructorId && b.student_id === studentId) return true
  }
  for (const h of homeworkById.values()) {
    if (h.instructor_id === instructorId && h.student_id === studentId) return true
  }
  return false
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
  if (token?.role === 'admin') {
    next()
    return
  }
  if (platformSettings.maintenance_mode) {
    sendError(res, 503, 'MAINTENANCE_MODE', MAINTENANCE_MESSAGE)
    return
  }
  next()
})

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

// Auth routes
app.post('/api/v1/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const email = parsed.data.email.toLowerCase()
  if (usersByEmail.has(email)) {
    sendError(res, 409, 'EMAIL_EXISTS', 'Email already registered')
    return
  }
  const user = createUser({
    email,
    password: parsed.data.password,
    role: parsed.data.role,
  })
  if (user.role === 'student') {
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
  const user = usersByEmail.get(email)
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
  const matched = usersByEmail.get(normalizedEmail)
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
  // Always return uniform success message to avoid account enumeration
  res.json({
    ok: true,
    message: 'If this email is registered, password reset instructions have been sent.',
  })
})

app.get('/api/v1/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json(toUserResponse(req.currentUser!))
})

app.put('/api/v1/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const currentUser = req.currentUser!
  const dataRecord = parsed.data as Record<string, unknown>
  const suppliedKeys = Object.keys(dataRecord)
  const forbidden: string[] = []
  for (const key of suppliedKeys) {
    if (dataRecord[key] === undefined) continue
    if (currentUser.role !== 'instructor' && INSTRUCTOR_ONLY_FIELDS.has(key)) {
      forbidden.push(key)
    }
    if (currentUser.role !== 'student' && STUDENT_ONLY_FIELDS.has(key)) {
      forbidden.push(key)
    }
  }
  if (forbidden.length > 0) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Fields not allowed for this role', {
      fields: forbidden.sort(),
    })
    return
  }

  const userRecord = currentUser as unknown as Record<string, unknown>
  for (const key of suppliedKeys) {
    const val = dataRecord[key]
    if (val !== undefined) {
      userRecord[key] = val
    }
  }
  res.json(toUserResponse(currentUser))
})

// Uploads
app.post(
  '/api/v1/uploads/avatar',
  requireAuth,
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
  requireRole('instructor'),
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
    const extByMime = ALLOWED_RESUME_TYPES[(file.mimetype || '').toLowerCase()]
    const extByName = path.extname(file.originalname || '').toLowerCase()
    const allowedExts = new Set(['.pdf', '.doc', '.docx'])
    const finalExt = extByMime || (allowedExts.has(extByName) ? extByName : '')
    if (!finalExt) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Only PDF, DOC, or DOCX resume files are allowed')
      return
    }
    fs.mkdirSync(RESUMES_DIR, { recursive: true })
    const storedName = `${crypto.randomUUID().replace(/-/g, '')}${finalExt}`
    fs.writeFileSync(path.join(RESUMES_DIR, storedName), file.buffer)
    const cleanName = path.basename(file.originalname || storedName).slice(0, 200)
    req.currentUser!.resume_file_name = cleanName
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

app.get('/api/v1/complaints/mine', requireAuth, (req: AuthedRequest, res) => {
  const mine = Array.from(complaintsById.values())
    .filter((c) => c.user_id === req.currentUser!.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(sanitizeComplaintForUser)
  res.json(mine)
})

app.post('/api/v1/complaints', requireAuth, (req: AuthedRequest, res) => {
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
  complaintsById.set(complaint.id, complaint)
  createNotification({
    user_id: req.currentUser!.id,
    title: 'تیکت پشتیبانی ثبت شد',
    message: `تیکت «${complaint.subject}» برای مدیر مؤسسه ارسال شد و در صف بررسی است.`,
    type: 'support',
    link: '/dashboard/support',
  })
  res.status(201).json(sanitizeComplaintForUser(complaint))
})

// Public-authed Taxonomy endpoint (FR-A-04)
app.get('/api/v1/taxonomy', requireAuth, (_req, res) => {
  const items = Array.from(taxonomyById.values()).filter((item) => item.active)
  res.json(items)
})

// Notifications
app.get('/api/v1/notifications', requireAuth, (req: AuthedRequest, res) => {
  const items = Array.from(notificationsById.values())
    .filter((n) => n.user_id === req.currentUser!.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  res.json(items)
})

app.patch('/api/v1/notifications/:notificationId/read', requireAuth, (req: AuthedRequest, res) => {
  const item = notificationsById.get(String(req.params.notificationId))
  if (!item || item.user_id !== req.currentUser!.id) {
    sendError(res, 404, 'NOT_FOUND', 'Notification not found')
    return
  }
  item.is_read = true
  res.json(item)
})

app.post('/api/v1/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  for (const item of notificationsById.values()) {
    if (item.user_id === req.currentUser!.id) {
      item.is_read = true
    }
  }
  res.json({ ok: true })
})

// Dashboard stats
app.get('/api/v1/dashboard/admin/stats', requireRole('admin'), (_req, res) => {
  const users = Array.from(usersById.values())
  const pendingInstructors = users.filter((u) => u.role === 'instructor' && !u.is_approved).length
  const openComplaints = Array.from(complaintsById.values()).filter(
    (c) => c.status === 'open',
  ).length
  const allBookings = Array.from(bookingsById.values())
  const activeClasses = allBookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'rescheduled',
  ).length
  const completedBookings = allBookings.filter((b) => b.status === 'completed')
  const totalRevenue = completedBookings.reduce((sum, booking) => {
    const instructor = usersById.get(booking.instructor_id)
    const rate = instructor?.hourly_rate || platformSettings.default_hourly_rate || 0
    const durationHours = Math.max(
      0.5,
      (Date.parse(booking.end_at) - Date.parse(booking.start_at)) / 3600000 || 1,
    )
    return sum + Math.round(rate * durationHours)
  }, 0)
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
    currency: platformSettings.currency,
  })
})

app.get('/api/v1/dashboard/instructor/stats', requireRole('instructor'), (req: AuthedRequest, res) => {
  const instructor = req.currentUser!
  const instructorId = instructor.id
  const myBookings = Array.from(bookingsById.values()).filter((b) => b.instructor_id === instructorId)
  const todayStr = new Date().toISOString().slice(0, 10)
  const upcomingBookings = myBookings
    .filter((b) => b.status === 'confirmed' || b.status === 'rescheduled')
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
    .map(enrichBooking)

  const todayClasses = upcomingBookings.filter((b) => b.start_at.slice(0, 10) === todayStr).length
  const completedBookings = myBookings.filter((b) => b.status === 'completed')

  const pendingHomeworkItems = Array.from(homeworkById.values())
    .filter(
      (h) =>
        h.instructor_id === instructorId &&
        (h.status === 'submitted' || h.status === 'late_submitted'),
    )
    .sort((a, b) => (b.submitted_at ?? b.created_at).localeCompare(a.submitted_at ?? a.created_at))
    .map(enrichHomework)

  const uniqueStudents = new Set(myBookings.map((b) => b.student_id)).size
  const ratingStats = getInstructorRatingStats(instructorId)
  const openSlotsCount = getInstructorSlots(instructorId).filter(
    (s) => !s.is_booked && new Date(s.start_at).getTime() > Date.now(),
  ).length

  const rate = instructor.hourly_rate || platformSettings.default_hourly_rate
  const commissionRate = platformSettings.commission_rate
  const grossEarnings = completedBookings.length * rate
  const netEarnings = Math.round(grossEarnings * (1 - commissionRate / 100))

  const currentMonthPrefix = new Date().toISOString().slice(0, 7)
  const monthlyCompletedCount = completedBookings.filter(
    (b) => b.start_at.slice(0, 7) === currentMonthPrefix,
  ).length
  const monthlyGross = monthlyCompletedCount * rate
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

  const recentReviews = Array.from(reviewsById.values())
    .filter((r) => r.instructor_id === instructorId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 3)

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
    currency: platformSettings.currency,
    open_slots_count: openSlotsCount,
    daily_classes_7d: dailyClasses7d,
    recent_reviews: recentReviews,
    rejection_reason: instructor.rejection_reason,
    approval_checklist: {
      has_profile_info: Boolean(instructor.full_name.trim() && instructor.bio.trim()),
      has_resume: Boolean(instructor.resume_file_name.trim() || instructor.short_summary.trim()),
      has_rate_and_languages: instructor.hourly_rate > 0 && instructor.teaching_languages.length > 0,
      has_open_slots: openSlotsCount > 0,
    },
  })
})

app.get('/api/v1/dashboard/student/stats', requireRole('student'), (req: AuthedRequest, res) => {
  const studentId = req.currentUser!.id
  const myBookings = Array.from(bookingsById.values()).filter((b) => b.student_id === studentId)
  const upcomingList = myBookings
    .filter((b) => b.status === 'confirmed' || b.status === 'rescheduled')
    .sort((a, b) => a.start_at.localeCompare(b.start_at))

  const completedBookings = myBookings.filter((b) => b.status === 'completed')
  const completedClasses = completedBookings.length

  const myHomework = Array.from(homeworkById.values())
    .filter((h) => h.student_id === studentId)
    .map(enrichHomework)
  const pendingHomeworkList = myHomework.filter(
    (h) => h.status === 'published' || h.status === 'overdue' || h.status === 'returned_for_revision',
  )
  const submittedOrGradedCount = myHomework.filter(
    (h) => h.status === 'submitted' || h.status === 'late_submitted' || h.status === 'graded',
  ).length

  const gradedScores = myHomework
    .filter((h) => h.grade !== null)
    .map((h) => h.grade as number)
  const evalScores = Array.from(evaluationsById.values())
    .filter((e) => e.student_id === studentId)
    .map((e) => e.score)
  const allScores = [...gradedScores, ...evalScores]
  const averageGrade =
    allScores.length > 0
      ? Number((allScores.reduce((acc, s) => acc + s, 0) / allScores.length).toFixed(1))
      : 0.0

  const weakAreasCount = Array.from(weakAreasById.values()).filter(
    (w) => w.student_id === studentId && !w.completed,
  ).length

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
    const hwHours = myHomework
      .filter((h) => h.submitted_at && h.submitted_at.slice(0, 10) === dayDate)
      .length * 0.5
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
})

// Instructors discovery
app.get('/api/v1/instructors', requireAuth, (req: AuthedRequest, res) => {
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

  let instructors = Array.from(usersById.values()).filter(
    (u) => u.role === 'instructor' && u.is_approved && u.is_active,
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

  const studentFavs = favoritesByStudentId.get(req.currentUser!.id) ?? new Set<string>()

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

app.get('/api/v1/instructors/:instructorId', requireAuth, (req: AuthedRequest, res) => {
  const instructor = usersById.get(String(req.params.instructorId))
  if (!instructor || instructor.role !== 'instructor' || !instructor.is_approved || !instructor.is_active) {
    sendError(res, 404, 'NOT_FOUND', 'Instructor not found')
    return
  }
  const stats = getInstructorRatingStats(instructor.id)
  const studentFavs = favoritesByStudentId.get(req.currentUser!.id) ?? new Set<string>()
  const slots = getInstructorSlots(instructor.id)
  const reviews = Array.from(reviewsById.values())
    .filter((r) => r.instructor_id === instructor.id && r.moderation_status === 'published')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))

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
    reviews,
  })
})

// Student Favorites
app.get('/api/v1/student/favorites', requireRole('student'), (req: AuthedRequest, res) => {
  const favs = favoritesByStudentId.get(req.currentUser!.id) ?? new Set<string>()
  res.json(Array.from(favs))
})

app.post('/api/v1/student/favorites/:instructorId', requireRole('student'), (req: AuthedRequest, res) => {
  const instructorId = String(req.params.instructorId)
  const instructor = usersById.get(instructorId)
  if (!instructor || instructor.role !== 'instructor' || !instructor.is_approved) {
    sendError(res, 404, 'NOT_FOUND', 'Instructor not found')
    return
  }
  let favs = favoritesByStudentId.get(req.currentUser!.id)
  if (!favs) {
    favs = new Set<string>()
    favoritesByStudentId.set(req.currentUser!.id, favs)
  }
  favs.add(instructorId)
  res.json({ instructor_id: instructorId, is_favorite: true })
})

app.delete('/api/v1/student/favorites/:instructorId', requireRole('student'), (req: AuthedRequest, res) => {
  const instructorId = String(req.params.instructorId)
  const favs = favoritesByStudentId.get(req.currentUser!.id)
  favs?.delete(instructorId)
  res.json({ instructor_id: instructorId, is_favorite: false })
})

// Student Bookings & Sessions
app.get('/api/v1/student/bookings', requireRole('student'), (req: AuthedRequest, res) => {
  const studentId = req.currentUser!.id
  const items = Array.from(bookingsById.values())
    .filter((b) => b.student_id === studentId)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
    .map(enrichBooking)
  res.json(items)
})

app.post('/api/v1/student/bookings', requireRole('student'), (req: AuthedRequest, res) => {
  const parsed = bookingCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const student = req.currentUser!
  const instructor = usersById.get(parsed.data.instructor_id)
  if (!instructor || instructor.role !== 'instructor' || !instructor.is_approved || !instructor.is_active) {
    sendError(res, 404, 'NOT_FOUND', 'Instructor not found')
    return
  }
  const slot = slotsById.get(parsed.data.slot_id)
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

  // Prevent student overlapping booking at exact same start time
  const hasConflict = Array.from(bookingsById.values()).some(
    (b) =>
      b.student_id === student.id &&
      (b.status === 'confirmed' || b.status === 'rescheduled') &&
      b.start_at === slot.start_at,
  )
  if (hasConflict) {
    sendError(res, 409, 'BOOKING_CONFLICT', 'You already have a class scheduled at this time')
    return
  }

  const bookingId = crypto.randomUUID()
  slot.is_booked = true
  slot.booked_by_booking_id = bookingId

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
  bookingsById.set(booking.id, booking)

  // Add linked starter homework if student doesn't have an active one with this instructor yet
  const hasActiveHwForInstructor = Array.from(homeworkById.values()).some(
    (h) =>
      h.student_id === student.id &&
      h.instructor_id === instructor.id &&
      h.status === 'published',
  )
  if (!hasActiveHwForInstructor) {
    const hwId = crypto.randomUUID()
    homeworkById.set(hwId, {
      id: hwId,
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

app.patch('/api/v1/student/bookings/:bookingId/cancel', requireRole('student'), (req: AuthedRequest, res) => {
  const booking = bookingsById.get(String(req.params.bookingId))
  if (!booking || booking.student_id !== req.currentUser!.id) {
    sendError(res, 404, 'NOT_FOUND', 'Booking not found')
    return
  }
  if (booking.status === 'completed' || booking.status === 'cancelled_by_student') {
    sendError(res, 409, 'INVALID_TRANSITION', 'Booking cannot be cancelled in its current state')
    return
  }
  booking.status = 'cancelled_by_student'
  booking.session_status = 'cancelled'

  const slot = slotsById.get(booking.slot_id)
  if (slot) {
    slot.is_booked = false
    slot.booked_by_booking_id = null
  }

  createNotification({
    user_id: req.currentUser!.id,
    title: 'لغو جلسه ثبت شد',
    message: 'زمان رزروشده آزاد شد و می‌توانید در زمان دیگری کلاس را رزرو کنید.',
    type: 'booking',
    link: '/dashboard/classes',
  })

  res.json(enrichBooking(booking))
})

app.patch('/api/v1/student/bookings/:bookingId/reschedule', requireRole('student'), (req: AuthedRequest, res) => {
  const parsed = bookingRescheduleSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const booking = bookingsById.get(String(req.params.bookingId))
  if (!booking || booking.student_id !== req.currentUser!.id) {
    sendError(res, 404, 'NOT_FOUND', 'Booking not found')
    return
  }
  if (booking.status === 'completed' || booking.status === 'cancelled_by_student') {
    sendError(res, 409, 'INVALID_TRANSITION', 'Booking cannot be rescheduled')
    return
  }
  const newSlot = slotsById.get(parsed.data.new_slot_id)
  if (!newSlot || newSlot.instructor_id !== booking.instructor_id) {
    sendError(res, 404, 'SLOT_NOT_FOUND', 'New slot not found')
    return
  }
  if (newSlot.is_booked) {
    sendError(res, 409, 'SLOT_UNAVAILABLE', 'Selected slot is already booked')
    return
  }

  const oldSlot = slotsById.get(booking.slot_id)
  if (oldSlot) {
    oldSlot.is_booked = false
    oldSlot.booked_by_booking_id = null
  }

  newSlot.is_booked = true
  newSlot.booked_by_booking_id = booking.id
  booking.slot_id = newSlot.id
  booking.start_at = newSlot.start_at
  booking.end_at = newSlot.end_at
  booking.status = 'rescheduled'

  createNotification({
    user_id: req.currentUser!.id,
    title: 'زمان کلاس تغییر یافت',
    message: 'زمان جدید جلسه شما با موفقیت به‌روزرسانی شد.',
    type: 'booking',
    link: '/dashboard/classes',
  })

  res.json(enrichBooking(booking))
})

app.post('/api/v1/student/bookings/:bookingId/complete', requireRole('student'), (req: AuthedRequest, res) => {
  const booking = bookingsById.get(String(req.params.bookingId))
  if (!booking || booking.student_id !== req.currentUser!.id) {
    sendError(res, 404, 'NOT_FOUND', 'Booking not found')
    return
  }
  if (booking.status === 'cancelled_by_student') {
    sendError(res, 409, 'INVALID_TRANSITION', 'Cancelled booking cannot be completed')
    return
  }
  booking.status = 'completed'
  booking.session_status = 'completed'
  booking.attendance = 'present'
  booking.recording_url = `/media/recordings/${booking.id}.mp4`

  createNotification({
    user_id: req.currentUser!.id,
    title: 'جلسه آموزشی تکمیل شد',
    message: 'اکنون می‌توانید به مدرس خود امتیاز دهید و فایل ضبط جلسه را مشاهده کنید.',
    type: 'booking',
    link: '/dashboard/classes',
  })

  res.json(enrichBooking(booking))
})

app.post('/api/v1/student/bookings/:bookingId/review', requireRole('student'), (req: AuthedRequest, res) => {
  const parsed = bookingReviewSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const booking = bookingsById.get(String(req.params.bookingId))
  if (!booking || booking.student_id !== req.currentUser!.id) {
    sendError(res, 404, 'NOT_FOUND', 'Booking not found')
    return
  }
  if (booking.status !== 'completed') {
    sendError(res, 409, 'INVALID_TRANSITION', 'Only completed sessions can be reviewed')
    return
  }
  const duplicate = Array.from(reviewsById.values()).some((r) => r.booking_id === booking.id)
  if (duplicate) {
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
  reviewsById.set(review.id, review)
  res.status(201).json(review)
})

app.post(
  '/api/v1/student/bookings/:bookingId/attendance-dispute',
  requireRole('student'),
  (req: AuthedRequest, res) => {
    const parsed = attendanceDisputeSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = bookingsById.get(String(req.params.bookingId))
    if (!booking || booking.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    booking.attendance_dispute_reason = parsed.data.reason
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
app.get('/api/v1/student/homework', requireRole('student'), (req: AuthedRequest, res) => {
  const studentId = req.currentUser!.id
  const items = Array.from(homeworkById.values())
    .filter((h) => h.student_id === studentId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(enrichHomework)
  res.json(items)
})

app.post('/api/v1/student/homework/:homeworkId/submit', requireRole('student'), (req: AuthedRequest, res) => {
  const parsed = homeworkSubmitSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const hw = homeworkById.get(String(req.params.homeworkId))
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

  hw.submission_text = parsed.data.submission_text
  hw.submission_file_name = parsed.data.file_name ?? null
  hw.submitted_at = new Date().toISOString()
  hw.status = isLate ? 'late_submitted' : 'submitted'

  createNotification({
    user_id: req.currentUser!.id,
    title: 'تکلیف ارسال شد',
    message: `تکلیف «${hw.title}» با موفقیت تحویل داده شد.`,
    type: 'homework',
    link: '/dashboard/homework',
  })

  res.json(enrichHomework(hw))
})

app.get(
  '/api/v1/student/instructors/:instructorId/messages',
  requireRole('student'),
  (req: AuthedRequest, res) => {
    const instructorId = String(req.params.instructorId)
    const studentId = req.currentUser!.id
    if (!isStudentAssignedToInstructor(instructorId, studentId)) {
      sendError(res, 403, 'FORBIDDEN', 'Messaging is allowed only with your assigned instructors')
      return
    }
    const thread = Array.from(messagesById.values())
      .filter((m) => m.instructor_id === instructorId && m.student_id === studentId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
    res.json(thread)
  },
)

app.post(
  '/api/v1/student/instructors/:instructorId/messages',
  requireRole('student'),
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
    messagesById.set(message.id, message)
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
app.get('/api/v1/student/progress', requireRole('student'), (req: AuthedRequest, res) => {
  const student = req.currentUser!
  const myEvaluations = Array.from(evaluationsById.values())
    .filter((e) => e.student_id === student.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((e) => {
      const instructor = usersById.get(e.instructor_id)
      return {
        ...e,
        instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
      }
    })

  const myWeakAreas = Array.from(weakAreasById.values())
    .filter((w) => w.student_id === student.id)
    .sort((a, b) => Number(a.completed) - Number(b.completed))
    .map((w) => {
      const instructor = usersById.get(w.instructor_id)
      return {
        ...w,
        instructor_name: instructor?.full_name.trim() || instructor?.email.split('@')[0] || 'مدرس',
      }
    })

  const myBookings = Array.from(bookingsById.values()).filter((b) => b.student_id === student.id)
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
  requireRole('student'),
  (req: AuthedRequest, res) => {
    const area = weakAreasById.get(String(req.params.areaId))
    if (!area || area.student_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Weak area not found')
      return
    }
    area.completed = !area.completed
    res.json(area)
  },
)

// ==================== Instructor Routes (FR-P-01 .. FR-P-23) ====================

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

// Instructor Availability Slots (FR-P-04)
app.get('/api/v1/instructor/slots', requireRole('instructor'), (req: AuthedRequest, res) => {
  res.json(getInstructorSlots(req.currentUser!.id))
})

app.post('/api/v1/instructor/slots', requireRole('instructor'), (req: AuthedRequest, res) => {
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
  const existingTimeOff = Array.from(timeOffById.values()).filter(
    (t) => t.instructor_id === instructorId,
  )

  const created: AvailabilitySlot[] = []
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
    slotsById.set(slot.id, slot)
    existingSlots.push(slot)
    created.push(slot)
  }

  res.status(201).json(created)
})

app.delete('/api/v1/instructor/slots/:slotId', requireRole('instructor'), (req: AuthedRequest, res) => {
  const slot = slotsById.get(String(req.params.slotId))
  if (!slot || slot.instructor_id !== req.currentUser!.id) {
    sendError(res, 404, 'SLOT_NOT_FOUND', 'Availability slot not found')
    return
  }
  if (slot.is_booked) {
    sendError(res, 409, 'SLOT_BOOKED', 'Booked slot cannot be deleted directly; manage the booking instead')
    return
  }
  slotsById.delete(slot.id)
  res.json({ ok: true, id: slot.id })
})

// Instructor Time-Off & Conflict Resolution (FR-P-16)
app.get('/api/v1/instructor/time-off', requireRole('instructor'), (req: AuthedRequest, res) => {
  const items = Array.from(timeOffById.values())
    .filter((t) => t.instructor_id === req.currentUser!.id)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
  res.json(items)
})

app.post('/api/v1/instructor/time-off', requireRole('instructor'), (req: AuthedRequest, res) => {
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
  const conflictingBookings = Array.from(bookingsById.values()).filter((b) => {
    if (b.instructor_id !== instructorId) return false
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

  // Remove only UNBOOKED overlapping slots; never silently delete existing bookings!
  for (const [slotId, slot] of slotsById.entries()) {
    if (slot.instructor_id !== instructorId || slot.is_booked) continue
    const sStart = new Date(slot.start_at).getTime()
    const sEnd = new Date(slot.end_at).getTime()
    if (startMs < sEnd && endMs > sStart) {
      slotsById.delete(slotId)
    }
  }

  // Trigger conflict notification workflow on any conflicting bookings without silently deleting them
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
  timeOffById.set(block.id, block)
  res.status(201).json({ block, notified_conflicts: conflictingBookings.length })
})

app.delete('/api/v1/instructor/time-off/:blockId', requireRole('instructor'), (req: AuthedRequest, res) => {
  const block = timeOffById.get(String(req.params.blockId))
  if (!block || block.instructor_id !== req.currentUser!.id) {
    sendError(res, 404, 'NOT_FOUND', 'Time-off block not found')
    return
  }
  timeOffById.delete(block.id)
  res.json({ ok: true, id: block.id })
})

// Instructor Bookings, Sessions, Attendance & Materials (FR-P-05, FR-P-06, FR-P-13, FR-P-14, FR-P-20, FR-P-21)
app.get('/api/v1/instructor/bookings', requireRole('instructor'), (req: AuthedRequest, res) => {
  const instructorId = req.currentUser!.id
  const items = Array.from(bookingsById.values())
    .filter((b) => b.instructor_id === instructorId)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
    .map(enrichBooking)
  res.json(items)
})

app.patch(
  '/api/v1/instructor/bookings/:bookingId/attendance',
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const parsed = attendanceUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = bookingsById.get(String(req.params.bookingId))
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
      message: `وضعیت حضور شما در جلسه توسط مدرس ثبت شد.`,
      type: 'booking',
      link: '/dashboard/classes',
    })
    res.json(enrichBooking(booking))
  },
)

app.post(
  '/api/v1/instructor/bookings/:bookingId/complete',
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const booking = bookingsById.get(String(req.params.bookingId))
    if (!booking || booking.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    if (
      booking.status === 'cancelled_by_student' ||
      booking.status === 'cancelled_by_instructor'
    ) {
      sendError(res, 409, 'INVALID_TRANSITION', 'Cancelled booking cannot be completed')
      return
    }
    const bodyAttendance =
      typeof req.body?.attendance === 'string' &&
      ['present', 'late', 'absent', 'excused'].includes(req.body.attendance)
        ? (req.body.attendance as BookingRecord['attendance'])
        : null

    booking.status = 'completed'
    booking.session_status = 'completed'
    booking.attendance = bodyAttendance ?? (booking.attendance === 'pending' ? 'present' : booking.attendance)
    if (!booking.recording_url) {
      booking.recording_url = `/media/recordings/${booking.id}.mp4`
    }

    // FR-P-13: Auto-track distinguishable teaching history entry
    const student = usersById.get(booking.student_id)
    const studentName = student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز'
    const instructor = req.currentUser!
    const autoId = `auto-${booking.id}`
    if (!instructor.teaching_history.some((entry) => entry.id === autoId)) {
      instructor.teaching_history.unshift({
        id: autoId,
        title: `برگزاری جلسه آموزشی (${studentName})`,
        institution: platformSettings.institute_name,
        period: booking.start_at.slice(0, 10),
        description: booking.note || 'جلسه آنلاین تکمیل‌شده و ثبت‌شده در سامانه',
        auto_generated: true,
      })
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
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const booking = bookingsById.get(String(req.params.bookingId))
    if (!booking || booking.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Booking not found')
      return
    }
    if (booking.status === 'completed' || booking.status === 'cancelled_by_instructor') {
      sendError(res, 409, 'INVALID_TRANSITION', 'Booking cannot be cancelled in its current state')
      return
    }
    booking.status = 'cancelled_by_instructor'
    booking.session_status = 'cancelled'

    const slot = slotsById.get(booking.slot_id)
    if (slot) {
      slot.is_booked = false
      slot.booked_by_booking_id = null
    }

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
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const parsed = materialCreateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const booking = bookingsById.get(String(req.params.bookingId))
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

// Instructor Students Roster, Private Notes & Messaging (FR-P-11, FR-P-15)
app.get('/api/v1/instructor/students', requireRole('instructor'), (req: AuthedRequest, res) => {
  const instructorId = req.currentUser!.id
  const myBookings = Array.from(bookingsById.values()).filter((b) => b.instructor_id === instructorId)
  const myHomework = Array.from(homeworkById.values()).filter((h) => h.instructor_id === instructorId)

  const studentIds = new Set<string>()
  for (const b of myBookings) studentIds.add(b.student_id)
  for (const h of myHomework) studentIds.add(h.student_id)

  const roster = Array.from(studentIds)
    .map((studentId) => {
      const student = usersById.get(studentId)
      if (!student) return null
      const bookings = myBookings.filter((b) => b.student_id === studentId)
      const completedCount = bookings.filter((b) => b.status === 'completed').length
      const upcomingCount = bookings.filter(
        (b) => b.status === 'confirmed' || b.status === 'rescheduled',
      ).length
      const studentHw = myHomework.filter((h) => h.student_id === studentId).map(enrichHomework)
      const graded = studentHw.filter((h) => h.grade !== null).map((h) => h.grade as number)
      const studentEvals = Array.from(evaluationsById.values()).filter(
        (e) => e.instructor_id === instructorId && e.student_id === studentId,
      )
      const evalScores = studentEvals.map((e) => e.score)
      const allScores = [...graded, ...evalScores]
      const averageScore =
        allScores.length > 0
          ? Number((allScores.reduce((acc, v) => acc + v, 0) / allScores.length).toFixed(1))
          : null
      const weakAreas = Array.from(weakAreasById.values()).filter(
        (w) => w.instructor_id === instructorId && w.student_id === studentId,
      )
      const latestEval = studentEvals.sort((a, b) => b.created_at.localeCompare(a.created_at))[0]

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
        private_note: instructorStudentNotes.get(`${instructorId}:${studentId}`) ?? '',
        evaluations: studentEvals.sort((a, b) => b.created_at.localeCompare(a.created_at)),
        weak_areas: weakAreas,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.full_name.localeCompare(b.full_name))

  res.json(roster)
})

app.put(
  '/api/v1/instructor/students/:studentId/note',
  requireRole('instructor'),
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
    instructorStudentNotes.set(`${req.currentUser!.id}:${studentId}`, parsed.data.note)
    res.json({ student_id: studentId, private_note: parsed.data.note })
  },
)

app.get(
  '/api/v1/instructor/students/:studentId/messages',
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const studentId = String(req.params.studentId)
    if (!isStudentAssignedToInstructor(req.currentUser!.id, studentId)) {
      sendError(res, 403, 'FORBIDDEN', 'Messaging is allowed only for assigned students')
      return
    }
    const thread = Array.from(messagesById.values())
      .filter((m) => m.instructor_id === req.currentUser!.id && m.student_id === studentId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
    res.json(thread)
  },
)

app.post(
  '/api/v1/instructor/students/:studentId/messages',
  requireRole('instructor'),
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
    messagesById.set(message.id, message)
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

// Instructor Homework, Grading & Templates (FR-P-07, FR-P-08, FR-P-17, FR-P-22)
app.get('/api/v1/instructor/homework', requireRole('instructor'), (req: AuthedRequest, res) => {
  const instructorId = req.currentUser!.id
  const items = Array.from(homeworkById.values())
    .filter((h) => h.instructor_id === instructorId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(enrichHomework)
  res.json(items)
})

app.post('/api/v1/instructor/homework', requireRole('instructor'), (req: AuthedRequest, res) => {
  const parsed = homeworkCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const student = usersById.get(parsed.data.student_id)
  if (!student || student.role !== 'student') {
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
  homeworkById.set(hw.id, hw)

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
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const hw = homeworkById.get(String(req.params.homeworkId))
    if (!hw || hw.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Homework not found')
      return
    }
    if (hw.status !== 'draft') {
      sendError(res, 409, 'INVALID_TRANSITION', 'Only draft homework can be published')
      return
    }
    hw.status = 'published'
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
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const parsed = homeworkGradeSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const hw = homeworkById.get(String(req.params.homeworkId))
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
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const items = Array.from(homeworkTemplatesById.values())
      .filter((t) => t.instructor_id === req.currentUser!.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    res.json(items)
  },
)

app.post(
  '/api/v1/instructor/homework-templates',
  requireRole('instructor'),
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
    homeworkTemplatesById.set(tpl.id, tpl)
    res.status(201).json(tpl)
  },
)

app.delete(
  '/api/v1/instructor/homework-templates/:templateId',
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const tpl = homeworkTemplatesById.get(String(req.params.templateId))
    if (!tpl || tpl.instructor_id !== req.currentUser!.id) {
      sendError(res, 404, 'NOT_FOUND', 'Template not found')
      return
    }
    homeworkTemplatesById.delete(tpl.id)
    res.json({ ok: true, id: tpl.id })
  },
)

// Instructor Evaluations, Weak Areas, Reviews & Export (FR-P-09, FR-P-10, FR-P-12, FR-P-18, FR-P-19)
app.get('/api/v1/instructor/evaluations', requireRole('instructor'), (req: AuthedRequest, res) => {
  const instructorId = req.currentUser!.id
  const items = Array.from(evaluationsById.values())
    .filter((e) => e.instructor_id === instructorId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((e) => {
      const student = usersById.get(e.student_id)
      return {
        ...e,
        student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
      }
    })
  res.json(items)
})

app.post('/api/v1/instructor/evaluations', requireRole('instructor'), (req: AuthedRequest, res) => {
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
  evaluationsById.set(evalItem.id, evalItem)

  createNotification({
    user_id: evalItem.student_id,
    title: 'ارزیابی دوره‌ای جدید ثبت شد',
    message: `ارزیابی «${evalItem.title}» با سطح ${evalItem.cefr_level} و امتیاز ${evalItem.score} ثبت شد.`,
    type: 'grade',
    link: '/dashboard/progress',
  })

  const student = usersById.get(evalItem.student_id)
  res.status(201).json({
    ...evalItem,
    student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
  })
})

app.get('/api/v1/instructor/weak-areas', requireRole('instructor'), (req: AuthedRequest, res) => {
  const instructorId = req.currentUser!.id
  const items = Array.from(weakAreasById.values())
    .filter((w) => w.instructor_id === instructorId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((w) => {
      const student = usersById.get(w.student_id)
      return {
        ...w,
        student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
      }
    })
  res.json(items)
})

app.post('/api/v1/instructor/weak-areas', requireRole('instructor'), (req: AuthedRequest, res) => {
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
  weakAreasById.set(item.id, item)

  createNotification({
    user_id: item.student_id,
    title: 'نقطه ضعف و تمرین جدید ثبت شد',
    message: `مدرس برای مهارت ${item.skill} تمرین پیشنهادی «${item.title}» را ثبت کرد.`,
    type: 'grade',
    link: '/dashboard/progress',
  })

  const student = usersById.get(item.student_id)
  res.status(201).json({
    ...item,
    student_name: student?.full_name.trim() || student?.email.split('@')[0] || 'زبان‌آموز',
  })
})

app.delete('/api/v1/instructor/weak-areas/:areaId', requireRole('instructor'), (req: AuthedRequest, res) => {
  const area = weakAreasById.get(String(req.params.areaId))
  if (!area || area.instructor_id !== req.currentUser!.id) {
    sendError(res, 404, 'NOT_FOUND', 'Weak area not found')
    return
  }
  weakAreasById.delete(area.id)
  res.json({ ok: true, id: area.id })
})

app.get('/api/v1/instructor/reviews', requireRole('instructor'), (req: AuthedRequest, res) => {
  const instructor = req.currentUser!
  const reviews = Array.from(reviewsById.values())
    .filter((r) => r.instructor_id === instructor.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => {
      const mod = Array.from(reviewModerationById.values()).find((m) => m.review_id === r.id) ?? null
      return {
        ...r,
        moderation_request: mod,
      }
    })
  const stats = getInstructorRatingStats(instructor.id)
  const completedCount = Array.from(bookingsById.values()).filter(
    (b) => b.instructor_id === instructor.id && b.status === 'completed',
  ).length
  const gross = completedCount * (instructor.hourly_rate || platformSettings.default_hourly_rate)
  const commission = Math.round(gross * (platformSettings.commission_rate / 100))

  res.json({
    average_rating: stats.average_rating,
    review_count: stats.review_count,
    reviews,
    earnings: {
      completed_sessions: completedCount,
      hourly_rate: instructor.hourly_rate || platformSettings.default_hourly_rate,
      gross_amount: gross,
      commission_rate: platformSettings.commission_rate,
      commission_amount: commission,
      net_amount: gross - commission,
      currency: platformSettings.currency,
    },
  })
})

app.post(
  '/api/v1/instructor/reviews/:reviewId/moderation-request',
  requireRole('instructor'),
  (req: AuthedRequest, res) => {
    const parsed = reviewModerationSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const review = reviewsById.get(String(req.params.reviewId))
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
    reviewModerationById.set(mod.id, mod)
    res.status(201).json(mod)
  },
)

app.get('/api/v1/instructor/export/records', requireRole('instructor'), (req: AuthedRequest, res) => {
  const instructorId = req.currentUser!.id

  const rows: string[] = [
    ['Type', 'Student', 'Title', 'Score', 'LevelOrMax', 'Date', 'Notes'].map(csvCell).join(','),
  ]

  for (const ev of evaluationsById.values()) {
    if (ev.instructor_id !== instructorId) continue
    const student = usersById.get(ev.student_id)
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

  for (const hw of homeworkById.values()) {
    if (hw.instructor_id !== instructorId || hw.grade === null) continue
    const student = usersById.get(hw.student_id)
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
})

// Admin routes
const MANAGED_ROLES = new Set<UserRole>(['student', 'instructor'])

app.get('/api/v1/admin/users', requireRole('admin'), (req, res) => {
  const includeAdmins = req.query.include_admins === 'true'
  const users = Array.from(usersById.values())
    .filter((u) => includeAdmins || MANAGED_ROLES.has(u.role))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  res.json(users.map(toUserResponse))
})

app.post('/api/v1/admin/admins', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = createAdminSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const normalizedEmail = parsed.data.email.toLowerCase()
  if (usersByEmail.has(normalizedEmail)) {
    sendError(res, 409, 'EMAIL_EXISTS', 'A user with this email already exists')
    return
  }
  const adminUser = createUser({
    email: normalizedEmail,
    password: parsed.data.password,
    role: 'admin',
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

app.patch('/api/v1/admin/users/:userId', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = adminUserUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const user = usersById.get(String(req.params.userId))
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
  if (d.full_name !== undefined) user.full_name = d.full_name
  if (d.phone_number !== undefined) user.phone_number = d.phone_number
  if (d.timezone !== undefined) user.timezone = d.timezone
  if (user.role === 'student' && d.current_level !== undefined) {
    user.current_level = d.current_level
  }
  if (user.role === 'instructor') {
    if (d.hourly_rate !== undefined) user.hourly_rate = d.hourly_rate
    if (d.education_level !== undefined) user.education_level = d.education_level
  }
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'user.update',
    entity_type: 'user',
    entity_id: user.id,
    before,
    after: {
      full_name: user.full_name,
      phone_number: user.phone_number,
      timezone: user.timezone,
      current_level: user.current_level,
      hourly_rate: user.hourly_rate,
      education_level: user.education_level,
    },
  })
  res.json(toUserResponse(user))
})

app.patch('/api/v1/admin/users/:userId/suspend', requireRole('admin'), (req: AuthedRequest, res) => {
  const user = usersById.get(String(req.params.userId))
  if (!user) {
    sendError(res, 404, 'USER_NOT_FOUND', 'User not found')
    return
  }
  if (user.id === req.currentUser!.id) {
    sendError(res, 400, 'CANNOT_SUSPEND_SELF', 'Admins cannot suspend their own account')
    return
  }
  const previousActive = user.is_active
  user.is_active = !user.is_active
  recordAuditEvent({
    actor: req.currentUser!,
    action: user.is_active ? 'user.activate' : 'user.suspend',
    entity_type: 'user',
    entity_id: user.id,
    before: { is_active: previousActive },
    after: { is_active: user.is_active },
  })
  createNotification({
    user_id: user.id,
    title: user.is_active ? 'فعال‌سازی مجدد حساب' : 'تعلیق موقت حساب کاربری',
    message: user.is_active
      ? 'دسترسی حساب کاربری شما توسط مدیر مؤسسه مجدداً فعال شد.'
      : 'حساب کاربری شما موقتاً توسط مدیر مؤسسه معلق شده است.',
    type: 'system',
    link: '/dashboard/profile',
  })
  res.json(toUserResponse(user))
})

app.get('/api/v1/admin/settings', requireRole('admin'), (_req, res) => {
  res.json({ ...platformSettings })
})

app.put('/api/v1/admin/settings', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = platformSettingsUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const before = { ...platformSettings }
  const updates = parsed.data
  for (const [key, value] of Object.entries(updates)) {
    if (value !== undefined) {
      ;(platformSettings as unknown as Record<string, unknown>)[key] = value
    }
  }
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'settings.update',
    entity_type: 'platform_settings',
    entity_id: 'global',
    before,
    after: { ...platformSettings },
  })
  res.json({ ...platformSettings })
})

app.get('/api/v1/admin/instructors', requireRole('admin'), (_req, res) => {
  const instructors = Array.from(usersById.values())
    .filter((u) => u.role === 'instructor')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  res.json(instructors.map(toUserResponse))
})

app.get('/api/v1/admin/instructors/pending', requireRole('admin'), (_req, res) => {
  const pending = Array.from(usersById.values())
    .filter((u) => u.role === 'instructor' && !u.is_approved)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  res.json(pending.map(toUserResponse))
})

app.patch('/api/v1/admin/instructors/:instructorId/approve', requireRole('admin'), (req: AuthedRequest, res) => {
  const instructor = usersById.get(String(req.params.instructorId))
  if (!instructor || instructor.role !== 'instructor') {
    sendError(res, 404, 'INSTRUCTOR_NOT_FOUND', 'Instructor not found')
    return
  }
  const before = { is_approved: instructor.is_approved, rejection_reason: instructor.rejection_reason }
  instructor.is_approved = true
  instructor.rejection_reason = null
  if (getInstructorSlots(instructor.id).length === 0) {
    seedWeeklySlotsForInstructor(instructor.id, [10, 14, 17])
  }
  createNotification({
    user_id: instructor.id,
    title: 'تأیید پرونده مدرس',
    message: 'پرونده و مدارک تدریس شما توسط مدیر مؤسسه تأیید شد و اکنون در فهرست کشف مدرسان نمایش داده می‌شوید.',
    type: 'system',
    link: '/dashboard/instructor',
  })
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'instructor.approve',
    entity_type: 'user',
    entity_id: instructor.id,
    before,
    after: { is_approved: true, rejection_reason: null },
  })
  res.json(toUserResponse(instructor))
})

app.patch('/api/v1/admin/instructors/:instructorId/reject', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = instructorRejectSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const instructor = usersById.get(String(req.params.instructorId))
  if (!instructor || instructor.role !== 'instructor') {
    sendError(res, 404, 'INSTRUCTOR_NOT_FOUND', 'Instructor not found')
    return
  }
  const reason =
    parsed.data.reason && parsed.data.reason.length > 0
      ? parsed.data.reason
      : 'مدارک و اطلاعات پروفایل نیازمند تکمیل و بازبینی مجدد است.'
  const before = { is_approved: instructor.is_approved, rejection_reason: instructor.rejection_reason }
  instructor.is_approved = false
  instructor.rejection_reason = reason
  createNotification({
    user_id: instructor.id,
    title: 'نیاز به تکمیل مدارک مدرس',
    message: `پرونده شما رد/معلق شد. دلیل: ${reason}`,
    type: 'system',
    link: '/dashboard/profile',
  })
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'instructor.reject',
    entity_type: 'user',
    entity_id: instructor.id,
    before,
    after: { is_approved: false, rejection_reason: reason },
    reason,
  })
  res.json(toUserResponse(instructor))
})

app.get('/api/v1/admin/bookings', requireRole('admin'), (_req, res) => {
  const list = Array.from(bookingsById.values())
    .sort((a, b) => b.start_at.localeCompare(a.start_at))
    .map((booking) => ({
      ...enrichBooking(booking),
      history: bookingHistoryById.get(booking.id) ?? [],
    }))
  res.json(list)
})

app.patch('/api/v1/admin/bookings/:bookingId/status', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = adminBookingCancelSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const booking = bookingsById.get(String(req.params.bookingId))
  if (!booking) {
    sendError(res, 404, 'NOT_FOUND', 'Booking not found')
    return
  }
  const prevStatus = booking.status
  booking.status = 'cancelled_by_admin'
  booking.session_status = 'cancelled'
  const slot = slotsById.get(booking.slot_id)
  if (slot && slot.booked_by_booking_id === booking.id) {
    slot.is_booked = false
    slot.booked_by_booking_id = null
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
    history: bookingHistoryById.get(booking.id) ?? [],
  })
})

app.patch('/api/v1/admin/bookings/:bookingId/attendance', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = adminAttendanceCorrectionSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const booking = bookingsById.get(String(req.params.bookingId))
  if (!booking) {
    sendError(res, 404, 'NOT_FOUND', 'Booking not found')
    return
  }
  const prevAttendance = booking.attendance
  booking.attendance = parsed.data.attendance
  booking.attendance_dispute_reason = null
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
    history: bookingHistoryById.get(booking.id) ?? [],
  })
})

app.get('/api/v1/admin/reviews', requireRole('admin'), (_req, res) => {
  const moderationRequests = Array.from(reviewModerationById.values())
  const items = Array.from(reviewsById.values())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((review) => {
      const instructor = usersById.get(review.instructor_id)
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

app.patch('/api/v1/admin/reviews/:reviewId/moderate', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = adminReviewModerateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const review = reviewsById.get(String(req.params.reviewId))
  if (!review) {
    sendError(res, 404, 'NOT_FOUND', 'Review not found')
    return
  }
  const prevStatus = review.moderation_status
  const nowIso = new Date().toISOString()
  review.moderation_status = parsed.data.moderation_status
  review.moderation_reason = parsed.data.reason
  review.moderated_at = nowIso
  for (const modReq of reviewModerationById.values()) {
    if (modReq.review_id === review.id && modReq.status === 'pending') {
      modReq.status = 'resolved'
      modReq.admin_note = parsed.data.reason
      modReq.resolved_at = nowIso
    }
  }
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
})

app.get('/api/v1/admin/complaints', requireRole('admin'), (_req, res) => {
  const items = Array.from(complaintsById.values())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((complaint) => {
      const submitter = usersById.get(complaint.user_id)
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

app.patch('/api/v1/admin/complaints/:complaintId', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = adminComplaintUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const complaint = complaintsById.get(String(req.params.complaintId))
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
  const submitter = usersById.get(complaint.user_id)
  res.json({
    ...complaint,
    user_name: submitter ? submitter.full_name.trim() || submitter.email.split('@')[0] : 'Unknown',
    user_email: submitter?.email ?? 'unknown@institute.com',
  })
})

app.patch('/api/v1/admin/complaints/:complaintId/status', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = complaintStatusUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const complaint = complaintsById.get(String(req.params.complaintId))
  if (!complaint) {
    sendError(res, 404, 'COMPLAINT_NOT_FOUND', 'Complaint not found')
    return
  }
  const prevStatus = complaint.status
  complaint.status = parsed.data.status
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
})

app.get('/api/v1/admin/taxonomy', requireRole('admin'), (_req, res) => {
  const items = Array.from(taxonomyById.values()).sort((a, b) => a.created_at.localeCompare(b.created_at))
  res.json(items)
})

app.post('/api/v1/admin/taxonomy', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = taxonomyCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const normalizedCode = parsed.data.code.toLowerCase()
  const dup = Array.from(taxonomyById.values()).some(
    (item) => item.kind === parsed.data.kind && item.code.toLowerCase() === normalizedCode,
  )
  if (dup) {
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
  taxonomyById.set(item.id, item)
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

app.patch('/api/v1/admin/taxonomy/:itemId', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = taxonomyUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const item = taxonomyById.get(String(req.params.itemId))
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Taxonomy item not found')
    return
  }
  const before = { label_fa: item.label_fa, label_en: item.label_en, active: item.active }
  if (parsed.data.label_fa !== undefined) item.label_fa = parsed.data.label_fa
  if (parsed.data.label_en !== undefined) item.label_en = parsed.data.label_en
  if (parsed.data.active !== undefined) item.active = parsed.data.active
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'taxonomy.update',
    entity_type: 'taxonomy',
    entity_id: item.id,
    before,
    after: { label_fa: item.label_fa, label_en: item.label_en, active: item.active },
  })
  res.json(item)
})

app.delete('/api/v1/admin/taxonomy/:itemId', requireRole('admin'), (req: AuthedRequest, res) => {
  const item = taxonomyById.get(String(req.params.itemId))
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Taxonomy item not found')
    return
  }
  taxonomyById.delete(item.id)
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'taxonomy.delete',
    entity_type: 'taxonomy',
    entity_id: item.id,
    before: { kind: item.kind, code: item.code, label_fa: item.label_fa },
    after: null,
  })
  res.status(204).send()
})

app.get('/api/v1/admin/integrations/smtp', requireRole('admin'), (_req, res) => {
  res.json(getMaskedSmtpConfig())
})

app.put('/api/v1/admin/integrations/smtp', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = smtpUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const d = parsed.data
  smtpSettings.host = d.host
  smtpSettings.port = d.port
  smtpSettings.username = d.username
  if (d.password && d.password.trim() !== '') {
    smtpSettings.password = d.password
  }
  smtpSettings.sender_name = d.sender_name
  smtpSettings.sender_email = d.sender_email
  smtpSettings.use_tls = d.use_tls
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'integrations.smtp_update',
    entity_type: 'smtp_settings',
    entity_id: 'global',
    before: null,
    after: {
      host: smtpSettings.host,
      port: smtpSettings.port,
      sender_email: smtpSettings.sender_email,
      use_tls: smtpSettings.use_tls,
      password_updated: Boolean(d.password && d.password.trim() !== ''),
    },
  })
  res.json(getMaskedSmtpConfig())
})

app.post('/api/v1/admin/integrations/smtp/test', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = smtpTestSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const nowIso = new Date().toISOString()
  smtpSettings.last_test_at = nowIso
  smtpSettings.last_test_status = `ارسال آزمایشی به ${parsed.data.recipient_email} با موفقیت شبیه‌سازی شد.`
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'integrations.smtp_test',
    entity_type: 'smtp_settings',
    entity_id: 'global',
    before: null,
    after: { recipient_email: parsed.data.recipient_email, tested_at: nowIso },
  })
  res.json(getMaskedSmtpConfig())
})

app.get('/api/v1/admin/integrations/payment', requireRole('admin'), (_req, res) => {
  res.json(getMaskedPaymentConfig())
})

app.put('/api/v1/admin/integrations/payment', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = paymentUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const d = parsed.data
  paymentSettings.provider = d.provider
  paymentSettings.merchant_id = d.merchant_id
  if (d.secret_key && d.secret_key.trim() !== '') {
    paymentSettings.secret_key = d.secret_key
  }
  if (d.webhook_secret && d.webhook_secret.trim() !== '') {
    paymentSettings.webhook_secret = d.webhook_secret
  }
  paymentSettings.currency = d.currency
  paymentSettings.enabled_methods = [...d.enabled_methods]
  paymentSettings.sandbox_mode = d.sandbox_mode
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'integrations.payment_update',
    entity_type: 'payment_settings',
    entity_id: 'global',
    before: null,
    after: {
      provider: paymentSettings.provider,
      sandbox_mode: paymentSettings.sandbox_mode,
      enabled_methods: paymentSettings.enabled_methods,
    },
  })
  res.json(getMaskedPaymentConfig())
})

app.get('/api/v1/admin/policies', requireRole('admin'), (_req, res) => {
  res.json({ ...policyRetentionSettings })
})

app.put('/api/v1/admin/policies', requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = policyRetentionUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const before = { ...policyRetentionSettings }
  Object.assign(policyRetentionSettings, parsed.data)
  recordAuditEvent({
    actor: req.currentUser!,
    action: 'policies.update',
    entity_type: 'policy_retention',
    entity_id: 'global',
    before,
    after: { ...policyRetentionSettings },
  })
  res.json({ ...policyRetentionSettings })
})

app.get('/api/v1/admin/notification-templates', requireRole('admin'), (_req, res) => {
  res.json(notificationTemplates.map((tpl) => ({ ...tpl })))
})

app.put(
  '/api/v1/admin/notification-templates/:key',
  requireRole('admin'),
  (req: AuthedRequest, res) => {
    const parsed = notificationTemplateUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
      return
    }
    const tpl = notificationTemplates.find((item) => item.key === String(req.params.key))
    if (!tpl) {
      sendError(res, 404, 'NOT_FOUND', 'Notification template not found')
      return
    }
    const before = { ...tpl }
    tpl.channel_email = parsed.data.channel_email
    tpl.channel_in_app = parsed.data.channel_in_app
    tpl.subject_fa = parsed.data.subject_fa
    tpl.body_fa = parsed.data.body_fa
    recordAuditEvent({
      actor: req.currentUser!,
      action: 'notification_template.update',
      entity_type: 'notification_template',
      entity_id: tpl.key,
      before,
      after: { ...tpl },
    })
    res.json({ ...tpl })
  },
)

app.get('/api/v1/admin/audit-logs', requireRole('admin'), (req, res) => {
  const actor = typeof req.query.actor === 'string' ? req.query.actor.trim().toLowerCase() : ''
  const action = typeof req.query.action === 'string' ? req.query.action.trim().toLowerCase() : ''
  const entityType =
    typeof req.query.entity_type === 'string' ? req.query.entity_type.trim().toLowerCase() : ''
  const from = typeof req.query.from === 'string' ? req.query.from.trim() : ''
  const to = typeof req.query.to === 'string' ? req.query.to.trim() : ''

  const filtered = auditEvents.filter((ev) => {
    if (actor && !ev.actor_email.toLowerCase().includes(actor)) return false
    if (action && !ev.action.toLowerCase().includes(action)) return false
    if (entityType && ev.entity_type.toLowerCase() !== entityType) return false
    if (from && ev.created_at.slice(0, 10) < from) return false
    if (to && ev.created_at.slice(0, 10) > to) return false
    return true
  })
  res.json(filtered.slice(0, 200))
})

app.get('/api/v1/admin/stats/registrations', requireRole('admin'), (req, res) => {
  const rawDays = Number(req.query.days)
  const windowDays = rawDays === 30 || rawDays === 90 ? rawDays : REGISTRATION_WINDOW_DAYS

  const countsByDay = new Map<string, number>()
  for (const user of usersById.values()) {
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

app.get('/api/v1/admin/analytics/summary', requireRole('admin'), (_req, res) => {
  const allUsers = Array.from(usersById.values())
  const students = allUsers.filter((u) => u.role === 'student')
  const instructors = allUsers.filter((u) => u.role === 'instructor')
  const admins = allUsers.filter((u) => u.role === 'admin')

  const allBookings = Array.from(bookingsById.values())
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

  let grossRevenue = 0
  for (const b of allBookings) {
    if (b.status === 'completed' && !b.is_trial) {
      const inst = usersById.get(b.instructor_id)
      grossRevenue += inst?.hourly_rate || platformSettings.default_hourly_rate
    }
  }
  const commissionRevenue = Math.round((grossRevenue * platformSettings.commission_rate) / 100)
  const netInstructorPayouts = Math.max(0, grossRevenue - commissionRevenue)

  const allReviews = Array.from(reviewsById.values())
  const publishedReviews = allReviews.filter((r) => r.moderation_status === 'published')
  const avgPublishedRating =
    publishedReviews.length > 0
      ? Number(
          (
            publishedReviews.reduce((acc, r) => acc + r.rating, 0) / publishedReviews.length
          ).toFixed(1),
        )
      : 0

  const allComplaints = Array.from(complaintsById.values())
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
      currency: platformSettings.currency,
      commission_rate: platformSettings.commission_rate,
      gross_revenue: grossRevenue,
      commission_revenue: commissionRevenue,
      net_instructor_payouts: netInstructorPayouts,
    },
    reviews: {
      total: allReviews.length,
      published: publishedReviews.length,
      hidden: allReviews.filter((r) => r.moderation_status === 'hidden').length,
      rejected: allReviews.filter((r) => r.moderation_status === 'rejected').length,
      pending_moderation_requests: Array.from(reviewModerationById.values()).filter(
        (m) => m.status === 'pending',
      ).length,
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

app.get('/api/v1/admin/health', requireRole('admin'), (_req, res) => {
  const instructors = Array.from(usersById.values()).filter((u) => u.role === 'instructor')
  res.json({
    status: 'ok',
    uptime_seconds: Math.round(process.uptime()),
    maintenance_mode: platformSettings.maintenance_mode,
    smtp_configured: Boolean(smtpSettings.password || smtpSettings.host),
    smtp_last_test_status: smtpSettings.last_test_status,
    payment_provider: paymentSettings.provider,
    payment_sandbox_mode: paymentSettings.sandbox_mode,
    pending_instructors: instructors.filter((u) => !u.is_approved && u.is_active).length,
    open_complaints: Array.from(complaintsById.values()).filter((c) => c.status !== 'resolved').length,
    pending_moderation: Array.from(reviewModerationById.values()).filter(
      (m) => m.status === 'pending',
    ).length,
    unread_notifications_total: Array.from(notificationsById.values()).filter((n) => !n.is_read)
      .length,
  })
})

app.get('/api/v1/admin/export/:exportType', requireRole('admin'), (req: AuthedRequest, res) => {
  const exportType = String(req.params.exportType)
  const rows: string[] = []
  let filename = 'admin-export.csv'

  if (exportType === 'users') {
    filename = 'admin-users-export.csv'
    rows.push(
      ['ID', 'FullName', 'Email', 'Role', 'Approved', 'Active', 'CreatedAt'].map(csvCell).join(','),
    )
    for (const u of usersById.values()) {
      rows.push(
        [u.id, u.full_name, u.email, u.role, u.is_approved, u.is_active, u.created_at]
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
    for (const b of bookingsById.values()) {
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
    for (const ev of auditEvents) {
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
    for (const b of bookingsById.values()) {
      if (b.status !== 'completed') continue
      const eb = enrichBooking(b)
      const gross = b.is_trial ? 0 : eb.instructor_rate || platformSettings.default_hourly_rate
      const comm = Math.round((gross * platformSettings.commission_rate) / 100)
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

app.get('/api/v1/admin/quality', requireRole('admin'), (_req, res) => {
  const suspendedUsers = Array.from(usersById.values()).filter(
    (u) => MANAGED_ROLES.has(u.role) && !u.is_active,
  ).length
  const completedCount = Array.from(bookingsById.values()).filter(
    (b) => b.status === 'completed',
  ).length
  const publishedReviews = Array.from(reviewsById.values()).filter(
    (r) => r.moderation_status === 'published',
  )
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

startServer().catch((err) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
