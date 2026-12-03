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
  bookingsById,
  complaintsById,
  createNotification,
  createUser,
  deleteUser,
  evaluationsById,
  favoritesByStudentId,
  getInstructorRatingStats,
  getInstructorSlots,
  homeworkById,
  homeworkTemplatesById,
  instructorStudentNotes,
  messagesById,
  notificationsById,
  platformSettings,
  reviewModerationById,
  reviewsById,
  seedWeeklySlotsForInstructor,
  slotsById,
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
    avatar_url: z.string().max(1024).optional(),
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
const ALWAYS_ALLOWED_PATHS = new Set(['/health', '/api/v1/auth/login'])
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
app.get('/api/v1/complaints/mine', requireAuth, (req: AuthedRequest, res) => {
  const mine = Array.from(complaintsById.values())
    .filter((c) => c.user_id === req.currentUser!.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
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
  res.status(201).json(complaint)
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
  const activeClasses = Array.from(bookingsById.values()).filter(
    (b) => b.status === 'confirmed' || b.status === 'rescheduled',
  ).length
  res.json({
    pending_instructors: pendingInstructors,
    total_users: users.length,
    active_classes: activeClasses,
    open_complaints: openComplaints,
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

  const grossEarnings = completedBookings.length * (instructor.hourly_rate || platformSettings.default_hourly_rate)
  const commissionRate = platformSettings.commission_rate
  const netEarnings = Math.round(grossEarnings * (1 - commissionRate / 100))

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
    gross_earnings: grossEarnings,
    commission_rate: commissionRate,
    net_earnings: netEarnings,
    currency: platformSettings.currency,
    open_slots_count: openSlotsCount,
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

  const completedClasses = myBookings.filter((b) => b.status === 'completed').length

  const myHomework = Array.from(homeworkById.values())
    .filter((h) => h.student_id === studentId)
    .map(enrichHomework)
  const pendingHomeworkList = myHomework.filter(
    (h) => h.status === 'published' || h.status === 'overdue',
  )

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

  res.json({
    upcoming_classes: upcomingList.length,
    pending_homework: pendingHomeworkList.length,
    average_grade: averageGrade,
    completed_classes: completedClasses,
    weak_areas_count: weakAreasCount,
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
    .filter((r) => r.instructor_id === instructor.id)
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
  recording_url: z.string().trim().max(500).nullable().optional(),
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
    booking.attendance = parsed.data.attendance
    if (parsed.data.resolve_dispute) {
      booking.attendance_dispute_reason = null
    }
    if (parsed.data.attendance === 'absent' && booking.status === 'confirmed') {
      booking.status = 'no_show_student'
    }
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
  const escapeCsv = (val: unknown): string => {
    const str = String(val ?? '').replace(/"/g, '""')
    return `"${str}"`
  }

  const rows: string[] = [
    ['Type', 'Student', 'Title', 'Score', 'LevelOrMax', 'Date', 'Notes'].map(escapeCsv).join(','),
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
        .map(escapeCsv)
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
        .map(escapeCsv)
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

app.get('/api/v1/admin/users', requireRole('admin'), (_req, res) => {
  const users = Array.from(usersById.values())
    .filter((u) => MANAGED_ROLES.has(u.role))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  res.json(users.map(toUserResponse))
})

app.patch('/api/v1/admin/users/:userId/suspend', requireRole('admin'), (req, res) => {
  const user = usersById.get(String(req.params.userId))
  if (!user || !MANAGED_ROLES.has(user.role)) {
    sendError(res, 404, 'USER_NOT_FOUND', 'User not found')
    return
  }
  user.is_active = !user.is_active
  res.json(toUserResponse(user))
})

app.get('/api/v1/admin/settings', requireRole('admin'), (_req, res) => {
  res.json({ ...platformSettings })
})

app.put('/api/v1/admin/settings', requireRole('admin'), (req, res) => {
  const parsed = platformSettingsUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed', parsed.error.issues)
    return
  }
  const updates = parsed.data
  for (const [key, value] of Object.entries(updates)) {
    if (value !== undefined) {
      ;(platformSettings as unknown as Record<string, unknown>)[key] = value
    }
  }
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

app.patch('/api/v1/admin/instructors/:instructorId/approve', requireRole('admin'), (req, res) => {
  const instructor = usersById.get(String(req.params.instructorId))
  if (!instructor || instructor.role !== 'instructor') {
    sendError(res, 404, 'INSTRUCTOR_NOT_FOUND', 'Instructor not found')
    return
  }
  instructor.is_approved = true
  if (getInstructorSlots(instructor.id).length === 0) {
    seedWeeklySlotsForInstructor(instructor.id, [10, 14, 17])
  }
  res.json(toUserResponse(instructor))
})

app.patch('/api/v1/admin/instructors/:instructorId/reject', requireRole('admin'), (req, res) => {
  const instructor = usersById.get(String(req.params.instructorId))
  if (!instructor || instructor.role !== 'instructor') {
    sendError(res, 404, 'INSTRUCTOR_NOT_FOUND', 'Instructor not found')
    return
  }
  deleteUser(instructor)
  res.status(204).send()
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

app.patch('/api/v1/admin/complaints/:complaintId/status', requireRole('admin'), (req, res) => {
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
  res.json(complaint)
})

app.get('/api/v1/admin/stats/registrations', requireRole('admin'), (_req, res) => {
  const countsByDay = new Map<string, number>()
  for (const user of usersById.values()) {
    const dayKey = user.created_at.slice(0, 10)
    countsByDay.set(dayKey, (countsByDay.get(dayKey) ?? 0) + 1)
  }

  const now = new Date()
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const days: Array<{ date: string; count: number }> = []
  for (let offset = REGISTRATION_WINDOW_DAYS - 1; offset >= 0; offset -= 1) {
    const day = new Date(todayUtc.getTime() - offset * 86_400_000)
    const key = day.toISOString().slice(0, 10)
    days.push({ date: key, count: countsByDay.get(key) ?? 0 })
  }
  res.json({ days })
})

app.get('/api/v1/admin/quality', requireRole('admin'), (_req, res) => {
  const suspendedUsers = Array.from(usersById.values()).filter(
    (u) => MANAGED_ROLES.has(u.role) && !u.is_active,
  ).length
  const completedCount = Array.from(bookingsById.values()).filter(
    (b) => b.status === 'completed',
  ).length
  const allReviews = Array.from(reviewsById.values())
  const averageRating =
    allReviews.length > 0
      ? Number((allReviews.reduce((acc, r) => acc + r.rating, 0) / allReviews.length).toFixed(1))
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
