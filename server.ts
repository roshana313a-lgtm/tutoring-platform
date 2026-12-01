import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import bcrypt from 'bcryptjs'
import express, { type NextFunction, type Request, type Response } from 'express'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import { z } from 'zod'

import {
  complaintsById,
  createUser,
  deleteUser,
  platformSettings,
  toUserResponse,
  usersByEmail,
  usersById,
  type ComplaintRecord,
  type UserRecord,
  type UserRole,
} from './server/store.js'

const PORT = Number(process.env.PORT || 3000)
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-in-production'
const JWT_EXPIRE_MINUTES = Number(process.env.JWT_EXPIRE_MINUTES || 60)
const MEDIA_DIR = process.env.MEDIA_DIR || path.resolve('media')
const AVATARS_DIR = path.join(MEDIA_DIR, 'avatars')

fs.mkdirSync(AVATARS_DIR, { recursive: true })

const MAINTENANCE_MESSAGE = 'سامانه موقتاً در حال به‌روزرسانی است. لطفاً بعداً مراجعه کنید.'
const REGISTRATION_WINDOW_DAYS = 7
const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const ALLOWED_AVATAR_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

const INSTRUCTOR_ONLY_FIELDS = new Set([
  'bio',
  'years_of_experience',
  'short_summary',
  'hourly_rate',
  'teaching_languages',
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

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AVATAR_BYTES + 1 },
})

const app = express()
app.use(express.json())

// Maintenance mode middleware matching backend/app/core/maintenance.py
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

app.use('/media', express.static(MEDIA_DIR))

// Complaints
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
  res.status(201).json(complaint)
})

// Dashboard stats
app.get('/api/v1/dashboard/admin/stats', requireRole('admin'), (_req, res) => {
  const users = Array.from(usersById.values())
  const pendingInstructors = users.filter((u) => u.role === 'instructor' && !u.is_approved).length
  const openComplaints = Array.from(complaintsById.values()).filter(
    (c) => c.status === 'open',
  ).length
  res.json({
    pending_instructors: pendingInstructors,
    total_users: users.length,
    active_classes: 0,
    open_complaints: openComplaints,
  })
})

app.get('/api/v1/dashboard/instructor/stats', requireRole('instructor'), (_req, res) => {
  res.json({
    today_classes: 0,
    pending_grading: 0,
    total_students: 0,
  })
})

app.get('/api/v1/dashboard/student/stats', requireRole('student'), (_req, res) => {
  res.json({
    upcoming_classes: 0,
    pending_homework: 0,
    average_grade: 0.0,
  })
})

// Instructors discovery
app.get('/api/v1/instructors', requireAuth, (req, res) => {
  const rawSearch = typeof req.query.search === 'string' ? req.query.search.slice(0, 100) : ''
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

  let instructors = Array.from(usersById.values()).filter(
    (u) => u.role === 'instructor' && u.is_approved && u.is_active,
  )

  if (maxPrice !== null) {
    instructors = instructors.filter((u) => u.hourly_rate <= maxPrice)
  }

  const term = rawSearch.trim().toLowerCase()
  if (term) {
    instructors = instructors.filter(
      (u) =>
        u.full_name.toLowerCase().includes(term) ||
        u.teaching_languages.some((lang) => lang.toLowerCase().includes(term)),
    )
  }

  instructors.sort((a, b) => {
    const byName = a.full_name.localeCompare(b.full_name)
    return byName !== 0 ? byName : a.email.localeCompare(b.email)
  })

  res.json(
    instructors.map((u) => ({
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      short_summary: u.short_summary,
      teaching_languages: [...u.teaching_languages],
      hourly_rate: u.hourly_rate,
      education_level: u.education_level,
      avatar_url: u.avatar_url,
      average_rating: null,
    })),
  )
})

app.get('/api/v1/instructors/:instructorId', requireAuth, (req, res) => {
  const instructor = usersById.get(String(req.params.instructorId))
  if (!instructor || instructor.role !== 'instructor' || !instructor.is_approved || !instructor.is_active) {
    sendError(res, 404, 'NOT_FOUND', 'Instructor not found')
    return
  }
  res.json({
    id: instructor.id,
    full_name: instructor.full_name,
    avatar_url: instructor.avatar_url,
    short_summary: instructor.short_summary,
    bio: instructor.bio,
    teaching_languages: [...instructor.teaching_languages],
    hourly_rate: instructor.hourly_rate,
    average_rating: null,
    years_of_experience: instructor.years_of_experience,
    education_level: instructor.education_level,
  })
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
  res.json({
    total_classes: 0,
    average_rating: 0.0,
    suspended_users: suspendedUsers,
  })
})

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve('frontend/dist')
    app.use(express.static(distDir))
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  } else {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      configFile: path.resolve('frontend/vite.config.ts'),
      root: path.resolve('frontend'),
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
