import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'

export type UserRole = 'student' | 'instructor' | 'admin'
export type ComplaintStatus = 'open' | 'in_progress' | 'resolved'
export type BookingStatus =
  | 'confirmed'
  | 'cancelled_by_student'
  | 'cancelled_by_instructor'
  | 'rescheduled'
  | 'completed'
  | 'no_show_student'
  | 'no_show_instructor'
export type SessionStatus = 'scheduled' | 'ready' | 'in_progress' | 'completed' | 'cancelled'
export type AttendanceStatus = 'pending' | 'present' | 'late' | 'absent' | 'excused'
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
  created_at: string
}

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

export interface ComplaintRecord {
  id: string
  user_id: string
  subject: string
  description: string
  status: ComplaintStatus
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
  created_at: string
}

export interface BookingRecord {
  id: string
  student_id: string
  instructor_id: string
  slot_id: string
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
    resume_file_name: user.resume_file_name,
    certifications: [...user.certifications],
    teaching_history: user.teaching_history.map((item) => ({ ...item })),
    rejection_reason: user.rejection_reason,
    is_approved: user.is_approved,
    is_active: user.is_active,
  }
}

export const usersById = new Map<string, UserRecord>()
export const usersByEmail = new Map<string, UserRecord>()
export const complaintsById = new Map<string, ComplaintRecord>()
export const slotsById = new Map<string, AvailabilitySlot>()
export const bookingsById = new Map<string, BookingRecord>()
export const reviewsById = new Map<string, ReviewRecord>()
export const homeworkById = new Map<string, HomeworkRecord>()
export const evaluationsById = new Map<string, EvaluationRecord>()
export const weakAreasById = new Map<string, WeakAreaRecord>()
export const notificationsById = new Map<string, NotificationRecord>()
export const favoritesByStudentId = new Map<string, Set<string>>()
export const timeOffById = new Map<string, TimeOffBlock>()
export const homeworkTemplatesById = new Map<string, HomeworkTemplate>()
export const messagesById = new Map<string, ClassMessage>()
export const reviewModerationById = new Map<string, ReviewModerationRequest>()
export const instructorStudentNotes = new Map<string, string>()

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
  id?: string
  email: string
  password: string
  role: UserRole
  full_name?: string
  phone_number?: string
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
  const email = params.email.toLowerCase()
  const user: UserRecord = {
    id: params.id ?? crypto.randomUUID(),
    email,
    hashed_password: bcrypt.hashSync(params.password, 10),
    role: params.role,
    created_at: new Date().toISOString(),
    full_name: params.full_name ?? '',
    phone_number: params.phone_number ?? '',
    avatar_url: '',
    timezone: params.timezone ?? 'Asia/Tehran',
    bio: params.bio ?? '',
    years_of_experience: params.years_of_experience ?? 0,
    current_level: params.current_level ?? '',
    date_of_birth: null,
    education_level: params.education_level ?? '',
    short_summary: params.short_summary ?? '',
    hourly_rate: params.hourly_rate ?? 0,
    teaching_languages: params.teaching_languages ? [...params.teaching_languages] : [],
    learning_goal: params.learning_goal ?? '',
    resume_file_name: params.resume_file_name ?? '',
    certifications: params.certifications ? [...params.certifications] : [],
    teaching_history: params.teaching_history ? params.teaching_history.map((e) => ({ ...e })) : [],
    rejection_reason: params.rejection_reason ?? null,
    is_approved: params.is_approved ?? false,
    is_active: params.is_active ?? true,
  }
  usersById.set(user.id, user)
  usersByEmail.set(user.email, user)
  return user
}

export function deleteUser(user: UserRecord): void {
  usersById.delete(user.id)
  usersByEmail.delete(user.email)
  favoritesByStudentId.delete(user.id)
  for (const [complaintId, complaint] of complaintsById.entries()) {
    if (complaint.user_id === user.id) {
      complaintsById.delete(complaintId)
    }
  }
  for (const [slotId, slot] of slotsById.entries()) {
    if (slot.instructor_id === user.id) {
      slotsById.delete(slotId)
    }
  }
  for (const [bookingId, booking] of bookingsById.entries()) {
    if (booking.student_id === user.id || booking.instructor_id === user.id) {
      bookingsById.delete(bookingId)
    }
  }
  for (const [notifId, notif] of notificationsById.entries()) {
    if (notif.user_id === user.id) {
      notificationsById.delete(notifId)
    }
  }
  for (const [blockId, block] of timeOffById.entries()) {
    if (block.instructor_id === user.id) {
      timeOffById.delete(blockId)
    }
  }
  for (const [tplId, tpl] of homeworkTemplatesById.entries()) {
    if (tpl.instructor_id === user.id) {
      homeworkTemplatesById.delete(tplId)
    }
  }
  for (const [msgId, msg] of messagesById.entries()) {
    if (msg.instructor_id === user.id || msg.student_id === user.id) {
      messagesById.delete(msgId)
    }
  }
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
  notificationsById.set(notif.id, notif)
  return notif
}

export function getInstructorRatingStats(instructorId: string): {
  average_rating: number | null
  review_count: number
} {
  const reviews = Array.from(reviewsById.values()).filter((r) => r.instructor_id === instructorId)
  if (reviews.length === 0) {
    return { average_rating: null, review_count: 0 }
  }
  const sum = reviews.reduce((acc, item) => acc + item.rating, 0)
  return {
    average_rating: Number((sum / reviews.length).toFixed(1)),
    review_count: reviews.length,
  }
}

export function getInstructorSlots(instructorId: string): AvailabilitySlot[] {
  return Array.from(slotsById.values())
    .filter((s) => s.instructor_id === instructorId)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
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
      const slot: AvailabilitySlot = {
        id: crypto.randomUUID(),
        instructor_id: instructorId,
        start_at: start,
        end_at: end,
        is_booked: false,
        booked_by_booking_id: null,
      }
      slotsById.set(slot.id, slot)
    }
  }
}

export function seedStarterLearningDataForStudent(studentId: string): void {
  const existingHomework = Array.from(homeworkById.values()).some((h) => h.student_id === studentId)
  if (existingHomework) return

  const instructors = Array.from(usersById.values()).filter(
    (u) => u.role === 'instructor' && u.is_approved && u.is_active,
  )
  const sara = instructors[0]
  const amir = instructors[1] ?? instructors[0]
  if (!sara) return

  // Welcome notification
  createNotification({
    user_id: studentId,
    title: 'به پنل زبان‌آموز خوش آمدید',
    message: 'برای شروع مسیر یادگیری، از بخش جستجوی مدرس اولین جلسه آزمایشی خود را رزرو کنید.',
    type: 'system',
    link: '/dashboard/student/discover',
  })

  // One completed class + one upcoming ready class for immediate UX exploration
  const pastStart = isoHoursFromNow(-48)
  const pastEnd = isoHoursFromNow(-47)
  const pastBookingId = crypto.randomUUID()
  bookingsById.set(pastBookingId, {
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

  // Starter homework items (1 pending, 1 graded)
  const pendingHwId = crypto.randomUUID()
  homeworkById.set(pendingHwId, {
    id: pendingHwId,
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

  const gradedHwId = crypto.randomUUID()
  homeworkById.set(gradedHwId, {
    id: gradedHwId,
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

  // Starter Evaluation + Weak Areas for Progress page
  const eval1Id = crypto.randomUUID()
  evaluationsById.set(eval1Id, {
    id: eval1Id,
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
    summary: 'پایه لغت و درک مطلب بسیار خوب است؛ تمرکز اصلی هفته‌های آینده روی روانی مکالمه و زمان‌های کامل خواهد بود.',
    created_at: isoHoursFromNow(-46),
  })

  const weak1Id = crypto.randomUUID()
  weakAreasById.set(weak1Id, {
    id: weak1Id,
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

  const weak2Id = crypto.randomUUID()
  weakAreasById.set(weak2Id, {
    id: weak2Id,
    student_id: studentId,
    instructor_id: sara.id,
    title: 'مکث میانی در IELTS Speaking Part 2',
    skill: 'speaking',
    severity: 'medium',
    instructor_note: 'هنگام فکر کردن برای ایده بعدی، از عبارات پرکننده طبیعی مثل "Actually, what stands out to me is..." استفاده کنید.',
    recommended_practice: 'ضبط صدای ۹۰ ثانیه‌ای روی موضوع «یک سفر به‌یادماندنی» بدون توقف بیش از ۲ ثانیه',
    completed: false,
    created_at: isoHoursFromNow(-46),
  })
}

export function seedInitialPlatformData(): void {
  const adminExists = Array.from(usersById.values()).some((u) => u.role === 'admin')
  if (!adminExists && !usersByEmail.has('admin@institute.com')) {
    createUser({
      email: 'admin@institute.com',
      password: 'Admin@1234',
      role: 'admin',
      full_name: 'مدیر سیستم',
      phone_number: '02188001122',
      is_approved: true,
    })
  }

  // Seed approved instructors if none exist yet
  const approvedInstructors = Array.from(usersById.values()).filter(
    (u) => u.role === 'instructor' && u.is_approved,
  )
  if (approvedInstructors.length === 0) {
    const sara = createUser({
      email: 'sara@institute.com',
      password: 'Password123!',
      role: 'instructor',
      full_name: 'سارا کریمی',
      phone_number: '09123456789',
      education_level: 'کارشناسی ارشد',
      years_of_experience: 8,
      hourly_rate: 450000,
      teaching_languages: ['انگلیسی', 'آلمانی'],
      short_summary: 'مدرس تخصصی آیلتس و مکالمه تجاری با ۸ سال سابقه تدریس بین‌المللی',
      bio: 'دارای مدرک CELTA و کارشناسی ارشد آموزش زبان انگلیسی. تمرکز من بر تقویت هم‌زمان روانی مکالمه، دقت گرامری و آماده‌سازی هدفمند برای آزمون‌های آیلتس آکادمیک و جنرال است.',
      resume_file_name: 'sara-karimi-celta-cv.pdf',
      certifications: ['CELTA Cambridge', 'IELTS Band 8.5', 'TTC'],
      teaching_history: [
        {
          id: 'hist-1',
          title: 'مدرس ارشد دوره‌های آیلتس و مکالمه',
          institution: 'مؤسسه آموزش آنلاین',
          period: '۱۴۰۰ تاکنون',
          description: 'برگزاری بیش از ۴۵۰ جلسه آنلاین آمادگی آزمون آیلتس آکادمیک و جنرال.',
          auto_generated: false,
        },
        {
          id: 'hist-2',
          title: 'تکمیل خودکار جلسه تعیین سطح آیلتس (نیلوفر مرادی)',
          institution: 'ثبت خودکار پلتفرم',
          period: 'این هفته',
          description: 'ثبت سیستمی از سوابق جلسات تکمیل‌شده در پلتفرم.',
          auto_generated: true,
        },
      ],
      is_approved: true,
    })
    const amir = createUser({
      email: 'amir@institute.com',
      password: 'Password123!',
      role: 'instructor',
      full_name: 'امیرحسین رضایی',
      phone_number: '09125554433',
      education_level: 'دکتری',
      years_of_experience: 11,
      hourly_rate: 520000,
      teaching_languages: ['انگلیسی', 'فرانسوی'],
      short_summary: 'دکتری زبان‌شناسی کاربردی، مدرس دوره‌های پیشرفته تافل و مکالمه',
      bio: 'بیش از ۱۱ سال تجربه تدریس در مؤسسات معتبر و طراحی برنامه شخصی‌سازی‌شده برای متقاضیان مهاجرت تحصیلی و کاری.',
      resume_file_name: 'amir-rezaei-phd-cv.pdf',
      certifications: ['PhD Applied Linguistics', 'TEFL'],
      is_approved: true,
    })
    const mina = createUser({
      email: 'mina@institute.com',
      password: 'Password123!',
      role: 'instructor',
      full_name: 'مینا فرهادی',
      phone_number: '09127778899',
      education_level: 'کارشناسی ارشد',
      years_of_experience: 5,
      hourly_rate: 320000,
      teaching_languages: ['آلمانی', 'انگلیسی'],
      short_summary: 'مدرس آزمون‌های گوته (A1 تا C1) با روش یادگیری تعاملی و پروژه محور',
      bio: 'آموزش گام‌به‌گام زبان آلمانی با تأکید بر تلفظ صحیح، ساختار جمله و آمادگی کامل برای بخش‌های چهارگانه آزمون گوته و Telc.',
      is_approved: true,
    })
    const navid = createUser({
      email: 'navid@institute.com',
      password: 'Password123!',
      role: 'instructor',
      full_name: 'نوید شریفی',
      phone_number: '09129991100',
      education_level: 'کارشناسی',
      years_of_experience: 4,
      hourly_rate: 260000,
      teaching_languages: ['اسپانیایی', 'ترکی استانبولی'],
      short_summary: 'مکالمه سریع و کاربردی اسپانیایی و ترکی استانبولی ویژه سفر و کسب‌وکار',
      bio: 'جلسات پویا و مکالمه‌محور برای افرادی که می‌خواهند در کوتاه‌ترین زمان با اعتمادبه‌نفس صحبت کنند.',
      is_approved: true,
    })

    seedWeeklySlotsForInstructor(sara.id, [9, 11, 14, 16])
    seedWeeklySlotsForInstructor(amir.id, [10, 12, 15, 17])
    seedWeeklySlotsForInstructor(mina.id, [8, 13, 16, 18])
    seedWeeklySlotsForInstructor(navid.id, [11, 14, 17, 19])

    // Seed demo student account for instant testing
    const demoStudent = createUser({
      email: 'student@institute.com',
      password: 'Student@1234',
      role: 'student',
      full_name: 'نیلوفر مرادی',
      phone_number: '09121112233',
      current_level: 'intermediate',
      learning_goal: 'اخذ نمره ۷.۵ در آزمون آیلتس آکادمیک',
      is_approved: true,
    })

    // Seed published sample reviews on instructors so ratings display realistically
    reviewsById.set('seed-rev-1', {
      id: 'seed-rev-1',
      booking_id: 'seed-bk-1',
      instructor_id: sara.id,
      student_id: demoStudent.id,
      student_name: 'نیلوفر مرادی',
      rating: 5,
      comment: 'جلسه بسیار منظم بود و بازخورد دقیق روی گرامر و تلفظ در لحظه ارائه شد.',
      created_at: isoHoursFromNow(-40),
    })
    reviewsById.set('seed-rev-2', {
      id: 'seed-rev-2',
      booking_id: 'seed-bk-2',
      instructor_id: amir.id,
      student_id: demoStudent.id,
      student_name: 'مهرداد کاظمی',
      rating: 5,
      comment: 'تسلط علمی فوق‌العاده و منابع تمرینی بسیار کاربردی.',
      created_at: isoHoursFromNow(-90),
    })
    reviewsById.set('seed-rev-3', {
      id: 'seed-rev-3',
      booking_id: 'seed-bk-3',
      instructor_id: mina.id,
      student_id: demoStudent.id,
      student_name: 'پریسا یوسفی',
      rating: 4,
      comment: 'توضیح گرامر آلمانی خیلی شفاف و قابل فهم بود.',
      created_at: isoHoursFromNow(-120),
    })

    // Add 1 TODAY slot + booking for demo student & sara so instructor dashboard has a live today class
    const todaySlotId = crypto.randomUUID()
    const todayStart = isoDayHour(0, 18)
    const todayEnd = isoDayHour(0, 19)
    const todayBookingId = crypto.randomUUID()
    slotsById.set(todaySlotId, {
      id: todaySlotId,
      instructor_id: sara.id,
      start_at: todayStart,
      end_at: todayEnd,
      is_booked: true,
      booked_by_booking_id: todayBookingId,
    })
    bookingsById.set(todayBookingId, {
      id: todayBookingId,
      student_id: demoStudent.id,
      instructor_id: sara.id,
      slot_id: todaySlotId,
      start_at: todayStart,
      end_at: todayEnd,
      is_trial: false,
      note: 'تمرین شبیه‌سازی کامل IELTS Speaking Part 2 و ۳',
      status: 'confirmed',
      session_status: 'ready',
      attendance: 'pending',
      attendance_dispute_reason: null,
      join_url: `https://classroom.institute.local/room/${todayBookingId}`,
      recording_url: null,
      materials: [
        {
          id: crypto.randomUUID(),
          title: 'چک‌لیست امتیازدهی معیار Fluency & Coherence',
          kind: 'pdf',
          summary: 'شاخص‌های ارزیابی نمره ۷ تا ۸.۵ در آزمون آیلتس',
        },
      ],
      created_at: isoHoursFromNow(-20),
    })

    // Add 1 upcoming booked session for demo student
    const saraSlots = getInstructorSlots(sara.id)
    const upcomingSlot = saraSlots.find((s) => !s.is_booked)
    if (upcomingSlot) {
      const upBookingId = crypto.randomUUID()
      upcomingSlot.is_booked = true
      upcomingSlot.booked_by_booking_id = upBookingId
      bookingsById.set(upBookingId, {
        id: upBookingId,
        student_id: demoStudent.id,
        instructor_id: sara.id,
        slot_id: upcomingSlot.id,
        start_at: upcomingSlot.start_at,
        end_at: upcomingSlot.end_at,
        is_trial: false,
        note: 'مرور تکلیف Writing و تمرین مکالمه موضوعی',
        status: 'confirmed',
        session_status: 'ready',
        attendance: 'pending',
        attendance_dispute_reason: null,
        join_url: `https://classroom.institute.local/room/${upBookingId}`,
        recording_url: null,
        materials: [
          {
            id: crypto.randomUUID(),
            title: 'اسلایدهای جلسه آینده — Academic Vocabulary',
            kind: 'slides',
            summary: 'پیش‌مطالعه ۳۰ واژه کلیدی برای جلسه پیش‌رو',
          },
        ],
        created_at: isoHoursFromNow(-12),
      })
    }

    seedStarterLearningDataForStudent(demoStudent.id)

    // Seed 1 submitted homework awaiting Sara's grading
    const submittedHwId = crypto.randomUUID()
    homeworkById.set(submittedHwId, {
      id: submittedHwId,
      student_id: demoStudent.id,
      instructor_id: sara.id,
      booking_id: todayBookingId,
      title: 'تحلیل نمودار Writing Task 1 — تغییرات انرژی‌های تجدیدپذیر',
      instructions:
        'گزارش ۱۵۰ تا ۱۸۰ کلمه‌ای درباره روند مصرف انرژی در سه کشور بنویسید و از ساختارهای مقایسه‌ای استاندارد استفاده کنید.',
      language: 'انگلیسی',
      due_at: isoHoursFromNow(18),
      status: 'submitted',
      attachment_name: 'ielts-chart-sample.pdf',
      submission_text:
        'The bar chart illustrates the proportion of renewable energy consumption across three European nations between 2010 and 2022. Overall, all three countries experienced a steady upward trend, with Sweden consistently recording the highest share.',
      submission_file_name: 'niloofar-task1-report.pdf',
      submitted_at: isoHoursFromNow(-3),
      grade: null,
      max_grade: 20,
      feedback: '',
      created_at: isoHoursFromNow(-30),
    })

    // Seed reusable homework templates for Sara (FR-P-17)
    const tpl1Id = crypto.randomUUID()
    homeworkTemplatesById.set(tpl1Id, {
      id: tpl1Id,
      instructor_id: sara.id,
      title: 'تمرین نگارش مقاله موافق/مخالف (IELTS Writing Task 2)',
      instructions:
        'یک مقاله ۲۵۰ کلمه‌ای شامل مقدمه، دو پاراگراف بدنه با مثال مشخص و نتیجه‌گیری درباره موضوع جلسه بنویسید.',
      language: 'انگلیسی',
      max_grade: 20,
      rubric_notes: 'Task Response (5) + Coherence (5) + Lexical Resource (5) + Grammar (5)',
      created_at: isoHoursFromNow(-100),
    })
    const tpl2Id = crypto.randomUUID()
    homeworkTemplatesById.set(tpl2Id, {
      id: tpl2Id,
      instructor_id: sara.id,
      title: 'پادکست‌خوانی و خلاصه‌گویی صوتی ۳ دقیقه‌ای',
      instructions:
        'پادکست پیوست‌شده را دو بار گوش دهید و نکات کلیدی را با صدای خود در قالب فایل صوتی ۳ دقیقه‌ای یا متن خلاصه ارسال کنید.',
      language: 'انگلیسی',
      max_grade: 20,
      rubric_notes: 'دقت درک مطلب، تلفظ کلمات کلیدی و استفاده از اصطلاحات جدید',
      created_at: isoHoursFromNow(-80),
    })

    // Seed starter message thread between Sara and Niloofar (FR-P-15)
    const msg1Id = crypto.randomUUID()
    messagesById.set(msg1Id, {
      id: msg1Id,
      instructor_id: sara.id,
      student_id: demoStudent.id,
      sender_id: demoStudent.id,
      sender_role: 'student',
      body: 'سلام استاد کریمی، فایل گزارش Writing Task 1 را ارسال کردم. ممنون می‌شوم پیش از جلسه امروز بررسی کنید.',
      created_at: isoHoursFromNow(-3),
    })
    const msg2Id = crypto.randomUUID()
    messagesById.set(msg2Id, {
      id: msg2Id,
      instructor_id: sara.id,
      student_id: demoStudent.id,
      sender_id: sara.id,
      sender_role: 'instructor',
      body: 'سلام نیلوفر جان، فایل را دریافت کردم؛ در جلسه امروز دقیق بررسی می‌کنیم و نکات تکمیلی را هم در صندوق تکالیف می‌نویسم.',
      created_at: isoHoursFromNow(-2),
    })

    instructorStudentNotes.set(
      `${sara.id}:${demoStudent.id}`,
      'زبان‌آموز هدفمند برای آیلتس ۷.۵؛ روی کاهش مکث در Speaking Part 2 و حروف اضافه زمانی تمرکز شود.',
    )

    createNotification({
      user_id: sara.id,
      title: 'تکلیف جدید برای تصحیح ارسال شد',
      message: 'نیلوفر مرادی تکلیف «تحلیل نمودار Writing Task 1» را ارسال کرده است.',
      type: 'homework',
      link: '/dashboard/homework/new',
    })

    favoritesByStudentId.set(demoStudent.id, new Set([sara.id]))
  }
}

seedInitialPlatformData()
