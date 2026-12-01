import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'

export type UserRole = 'student' | 'instructor' | 'admin'
export type ComplaintStatus = 'open' | 'in_progress' | 'resolved'

export interface UserRecord {
  id: string
  email: string
  hashed_password: string
  role: UserRole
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
  is_approved: boolean
  is_active: boolean
}

export interface UserResponse {
  id: string
  email: string
  role: UserRole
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
  is_approved: boolean
  is_active: boolean
}

export interface ComplaintRecord {
  id: string
  user_id: string
  subject: string
  description: string
  status: ComplaintStatus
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

export function toUserResponse(user: UserRecord): UserResponse {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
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
    is_approved: user.is_approved,
    is_active: user.is_active,
  }
}

export const usersById = new Map<string, UserRecord>()
export const usersByEmail = new Map<string, UserRecord>()
export const complaintsById = new Map<string, ComplaintRecord>()

export const platformSettings: PlatformSettings = {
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

export function createUser(params: {
  email: string
  password: string
  role: UserRole
  full_name?: string
  is_approved?: boolean
}): UserRecord {
  const email = params.email.toLowerCase()
  const user: UserRecord = {
    id: crypto.randomUUID(),
    email,
    hashed_password: bcrypt.hashSync(params.password, 10),
    role: params.role,
    created_at: new Date().toISOString(),
    full_name: params.full_name ?? '',
    phone_number: '',
    avatar_url: '',
    timezone: 'Asia/Tehran',
    bio: '',
    years_of_experience: 0,
    current_level: '',
    date_of_birth: null,
    education_level: '',
    short_summary: '',
    hourly_rate: 0,
    teaching_languages: [],
    learning_goal: '',
    is_approved: params.is_approved ?? false,
    is_active: true,
  }
  usersById.set(user.id, user)
  usersByEmail.set(user.email, user)
  return user
}

export function deleteUser(user: UserRecord): void {
  usersById.delete(user.id)
  usersByEmail.delete(user.email)
  for (const [complaintId, complaint] of complaintsById.entries()) {
    if (complaint.user_id === user.id) {
      complaintsById.delete(complaintId)
    }
  }
}

export function seedDefaultAdmin(): void {
  const adminExists = Array.from(usersById.values()).some((u) => u.role === 'admin')
  if (adminExists || usersByEmail.has('admin@institute.com')) {
    return
  }
  createUser({
    email: 'admin@institute.com',
    password: 'Admin@1234',
    role: 'admin',
    full_name: 'System Administrator',
    is_approved: true,
  })
}

seedDefaultAdmin()
