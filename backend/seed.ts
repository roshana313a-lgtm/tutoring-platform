import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { getDb } from './db.js'
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_POLICY_SETTINGS,
  DEFAULT_SMTP_SETTINGS,
  addFavorite,
  createNotification,
  createPackage,
  createUser,
  getInstructorSlots,
  getUserByEmail,
  insertBooking,
  insertComplaint,
  insertHomework,
  insertHomeworkTemplate,
  insertMessage,
  insertReview,
  insertSlot,
  insertTaxonomy,
  listPackages,
  listUsers,
  saveNotificationTemplate,
  savePaymentSettings,
  savePlatformSettings,
  savePolicyRetentionSettings,
  saveSmtpSettings,
  seedStarterLearningDataForStudent,
  seedWeeklySlotsForInstructor,
  setInstructorStudentNote,
  type TaxonomyKind,
} from '../server/store.js'

interface PermissionSeed {
  code: string
  module: string
  label_fa: string
  label_en: string
}

export const PERMISSION_SEEDS: PermissionSeed[] = [
  { code: 'profile:read', module: 'profile', label_fa: 'مشاهده پروفایل شخصی', label_en: 'Read own profile' },
  { code: 'profile:update', module: 'profile', label_fa: 'ویرایش پروفایل شخصی', label_en: 'Update own profile' },
  { code: 'notifications:manage', module: 'notifications', label_fa: 'مدیریت اعلان‌ها', label_en: 'Manage notifications' },
  { code: 'taxonomy:view', module: 'taxonomy', label_fa: 'مشاهده دسته‌بندی زبان‌ها و سطوح', label_en: 'View taxonomy' },
  { code: 'instructors:discover', module: 'discovery', label_fa: 'جستجو و مشاهده پروفایل مدرسان', label_en: 'Discover instructors' },
  { code: 'support:submit', module: 'support', label_fa: 'ثبت تیکت پشتیبانی', label_en: 'Submit support tickets' },

  { code: 'student:dashboard', module: 'student', label_fa: 'دسترسی به داشبورد زبان‌آموز', label_en: 'Student dashboard' },
  { code: 'student:favorites', module: 'student', label_fa: 'مدیریت مدرسان مورد علاقه', label_en: 'Manage favorite instructors' },
  { code: 'student:bookings', module: 'student', label_fa: 'رزرو، لغو و حضور در کلاس‌ها', label_en: 'Book and attend classes' },
  { code: 'student:enrollments', module: 'student', label_fa: 'ثبت‌نام در بسته‌های ترمی مدرسان', label_en: 'Enroll in term packages' },
  { code: 'student:homework', module: 'student', label_fa: 'مشاهده و ارسال تکالیف', label_en: 'Submit homework' },
  { code: 'student:progress', module: 'student', label_fa: 'مشاهده مسیر پیشرفت و تمرین‌ها', label_en: 'View learning progress' },
  { code: 'student:messages', module: 'student', label_fa: 'گفتگو با مدرس‌های اختصاص‌یافته', label_en: 'Message assigned instructors' },

  { code: 'instructor:dashboard', module: 'instructor', label_fa: 'دسترسی به داشبورد مدرس', label_en: 'Instructor dashboard' },
  { code: 'instructor:resume', module: 'instructor', label_fa: 'آپلود رزومه و سوابق تدریس', label_en: 'Upload instructor resume' },
  { code: 'instructor:slots', module: 'instructor', label_fa: 'مدیریت تقویم و مرخصی مدرس', label_en: 'Manage availability & time-off' },
  { code: 'instructor:packages', module: 'instructor', label_fa: 'تعریف و مدیریت ترم‌های آموزشی', label_en: 'Create & manage term packages' },
  { code: 'instructor:bookings', module: 'instructor', label_fa: 'مدیریت جلسات، حضور و جزوات', label_en: 'Manage sessions & materials' },
  { code: 'instructor:students', module: 'instructor', label_fa: 'مشاهده دانشجویان، یادداشت و گفتگو', label_en: 'Manage student roster & messages' },
  { code: 'instructor:homework', module: 'instructor', label_fa: 'ایجاد و تصحیح تکالیف و قالب‌ها', label_en: 'Create & grade homework' },
  { code: 'instructor:evaluations', module: 'instructor', label_fa: 'ثبت ارزیابی و نقاط ضعف دانشجو', label_en: 'Record evaluations & weak areas' },
  { code: 'instructor:reviews', module: 'instructor', label_fa: 'مشاهده نظرات و درخواست بازبینی', label_en: 'View reviews & request moderation' },
  { code: 'instructor:export', module: 'instructor', label_fa: 'خروجی اکسل سوابق آموزشی مدرس', label_en: 'Export teaching records' },

  { code: 'admin:dashboard', module: 'admin', label_fa: 'دسترسی به داشبورد مدیریت', label_en: 'Admin dashboard' },
  { code: 'admin:users:view', module: 'admin', label_fa: 'مشاهده فهرست کاربران', label_en: 'View platform users' },
  { code: 'admin:users:manage', module: 'admin', label_fa: 'ایجاد، ویرایش و تعلیق کاربران', label_en: 'Create, edit & suspend users' },
  { code: 'admin:instructors:manage', module: 'admin', label_fa: 'تأیید و رد درخواست مدرسان', label_en: 'Approve & reject instructors' },
  { code: 'admin:roles:manage', module: 'admin', label_fa: 'مدیریت نقش‌ها و سطوح دسترسی (RBAC)', label_en: 'Manage roles & permissions' },
  { code: 'admin:bookings:manage', module: 'admin', label_fa: 'مدیریت و اصلاح رزروها و حضور و غیاب', label_en: 'Manage bookings & attendance' },
  { code: 'admin:reviews:moderate', module: 'admin', label_fa: 'بررسی و پالایش نظرات زبان‌آموزان', label_en: 'Moderate student reviews' },
  { code: 'admin:complaints:manage', module: 'admin', label_fa: 'رسیدگی و پاسخ به شکایات و تیکت‌ها', label_en: 'Manage complaints & tickets' },
  { code: 'admin:taxonomy:manage', module: 'admin', label_fa: 'مدیریت زبان‌ها، سطوح و موضوعات', label_en: 'Manage taxonomy items' },
  { code: 'admin:settings:manage', module: 'admin', label_fa: 'پیکربندی تنظیمات، SMTP و درگاه پرداخت', label_en: 'Manage platform & integration settings' },
  { code: 'admin:analytics:view', module: 'admin', label_fa: 'مشاهده آمار تحلیلی و کیفیت خدمات', label_en: 'View analytics & quality metrics' },
  { code: 'admin:audit:view', module: 'admin', label_fa: 'مشاهده گزارش ممیزی (Audit Logs)', label_en: 'View audit logs' },
  { code: 'admin:export', module: 'admin', label_fa: 'دریافت خروجی CSV گزارش‌های مدیریتی', label_en: 'Export admin CSV reports' },
]

interface RoleSeed {
  code: string
  name_fa: string
  name_en: string
  description: string
  is_system: boolean
  permissions: string[]
}

const COMMON_PERMS = [
  'profile:read',
  'profile:update',
  'notifications:manage',
  'taxonomy:view',
  'instructors:discover',
  'support:submit',
]

export const ROLE_SEEDS: RoleSeed[] = [
  {
    code: 'admin',
    name_fa: 'مدیر کل سامانه',
    name_en: 'System Administrator',
    description: 'دسترسی کامل به مدیریت کاربران، مدرسان، نقش‌ها، تنظیمات و گزارش‌ها',
    is_system: true,
    permissions: PERMISSION_SEEDS.map((p) => p.code),
  },
  {
    code: 'instructor',
    name_fa: 'مدرس',
    name_en: 'Instructor',
    description: 'مدیریت تقویم تدریس، کلاس‌های آنلاین، تکالیف، ارزیابی‌ها و پرونده زبان‌آموزان',
    is_system: true,
    permissions: [
      ...COMMON_PERMS,
      'instructor:dashboard',
      'instructor:resume',
      'instructor:slots',
      'instructor:packages',
      'instructor:bookings',
      'instructor:students',
      'instructor:homework',
      'instructor:evaluations',
      'instructor:reviews',
      'instructor:export',
    ],
  },
  {
    code: 'student',
    name_fa: 'زبان‌آموز',
    name_en: 'Student',
    description: 'کشف مدرس، رزرو کلاس، شرکت در جلسه آنلاین، ارسال تکلیف و پیگیری پیشرفت',
    is_system: true,
    permissions: [
      ...COMMON_PERMS,
      'student:dashboard',
      'student:favorites',
      'student:bookings',
      'student:enrollments',
      'student:homework',
      'student:progress',
      'student:messages',
    ],
  },
  {
    code: 'academic_manager',
    name_fa: 'مدیر آموزشی',
    name_en: 'Academic Manager',
    description: 'نظارت بر کیفیت کلاس‌ها، تأیید مدرسان و پالایش نظرات بدون دسترسی به تنظیمات مالی',
    is_system: false,
    permissions: [
      ...COMMON_PERMS,
      'admin:dashboard',
      'admin:users:view',
      'admin:instructors:manage',
      'admin:bookings:manage',
      'admin:reviews:moderate',
      'admin:complaints:manage',
      'admin:analytics:view',
    ],
  },
]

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

function seedRbacCatalog(): void {
  const db = getDb()
  const now = new Date().toISOString()

  const tx = db.transaction(() => {
    const insertPerm = db.prepare(
      `INSERT INTO permissions (id, code, module, label_fa, label_en)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         module = excluded.module,
         label_fa = excluded.label_fa,
         label_en = excluded.label_en`,
    )
    for (const p of PERMISSION_SEEDS) {
      insertPerm.run(crypto.randomUUID(), p.code, p.module, p.label_fa, p.label_en)
    }

    const findRole = db.prepare('SELECT id FROM roles WHERE code = ?')
    const insertRole = db.prepare(
      `INSERT INTO roles (id, code, name_fa, name_en, description, is_system, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    const findPerm = db.prepare('SELECT id FROM permissions WHERE code = ?')
    const insertRp = db.prepare(
      'INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
    )
    const countRp = db.prepare('SELECT COUNT(*) AS cnt FROM role_permissions WHERE role_id = ?')

    for (const r of ROLE_SEEDS) {
      let existing = findRole.get(r.code) as { id: string } | undefined
      if (!existing) {
        const roleId = crypto.randomUUID()
        insertRole.run(roleId, r.code, r.name_fa, r.name_en, r.description, r.is_system ? 1 : 0, now)
        existing = { id: roleId }
      }
      const rpCount = (countRp.get(existing.id) as { cnt: number }).cnt
      const ensureCodes =
        rpCount === 0
          ? r.permissions
          : r.code === 'admin'
            ? ['instructor:packages', 'student:enrollments']
            : r.code === 'instructor'
              ? ['instructor:packages']
              : r.code === 'student'
                ? ['student:enrollments']
                : []
      for (const pCode of ensureCodes) {
        const permRow = findPerm.get(pCode) as { id: string } | undefined
        if (permRow) {
          insertRp.run(existing.id, permRow.id)
        }
      }
    }
  })

  tx()
}

function seedDefaultSettingsAndTemplates(): void {
  const db = getDb()
  const hasSettings = (db.prepare('SELECT COUNT(*) AS cnt FROM settings').get() as { cnt: number }).cnt > 0
  if (!hasSettings) {
    savePlatformSettings(DEFAULT_PLATFORM_SETTINGS)
    saveSmtpSettings(DEFAULT_SMTP_SETTINGS)
    savePaymentSettings(DEFAULT_PAYMENT_SETTINGS)
    savePolicyRetentionSettings(DEFAULT_POLICY_SETTINGS)
  }

  const hasTemplates =
    (db.prepare('SELECT COUNT(*) AS cnt FROM notification_templates').get() as { cnt: number }).cnt > 0
  if (!hasTemplates) {
    for (const tpl of DEFAULT_NOTIFICATION_TEMPLATES) {
      saveNotificationTemplate(tpl)
    }
  }
}

export function seedDatabase(): void {
  seedRbacCatalog()
  seedDefaultSettingsAndTemplates()

  const db = getDb()
  const adminExists = listUsers().some((u) => u.roles.includes('admin'))
  if (!adminExists && !getUserByEmail('admin@institute.com')) {
    createUser({
      email: 'admin@institute.com',
      password: 'Admin@1234',
      role: 'admin',
      roles: ['admin'],
      full_name: 'مدیر سیستم',
      phone_number: '02188001122',
      is_approved: true,
      is_active: true,
    })
  }

  const approvedInstructors = listUsers().filter(
    (u) => u.roles.includes('instructor') && u.is_approved,
  )
  if (approvedInstructors.length === 0) {
    const sara = createUser({
      email: 'sara@institute.com',
      password: 'Password123!',
      role: 'instructor',
      roles: ['instructor'],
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
      roles: ['instructor'],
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
      roles: ['instructor'],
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
      roles: ['instructor'],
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

    const taxCount = (db.prepare('SELECT COUNT(*) AS cnt FROM taxonomy_items').get() as { cnt: number }).cnt
    if (taxCount === 0) {
      const seedTaxonomy: Array<{ kind: TaxonomyKind; code: string; label_fa: string; label_en: string }> = [
        { kind: 'language', code: 'english', label_fa: 'انگلیسی', label_en: 'English' },
        { kind: 'language', code: 'german', label_fa: 'آلمانی', label_en: 'German' },
        { kind: 'language', code: 'french', label_fa: 'فرانسوی', label_en: 'French' },
        { kind: 'language', code: 'arabic', label_fa: 'عربی', label_en: 'Arabic' },
        { kind: 'language', code: 'turkish', label_fa: 'ترکی استانبولی', label_en: 'Turkish' },
        { kind: 'language', code: 'spanish', label_fa: 'اسپانیایی', label_en: 'Spanish' },
        { kind: 'language', code: 'italian', label_fa: 'ایتالیایی', label_en: 'Italian' },
        { kind: 'level', code: 'A1', label_fa: 'مبتدی (A1)', label_en: 'Beginner (A1)' },
        { kind: 'level', code: 'A2', label_fa: 'پایه (A2)', label_en: 'Elementary (A2)' },
        { kind: 'level', code: 'B1', label_fa: 'متوسط (B1)', label_en: 'Intermediate (B1)' },
        { kind: 'level', code: 'B2', label_fa: 'فوق‌متوسط (B2)', label_en: 'Upper-Intermediate (B2)' },
        { kind: 'level', code: 'C1', label_fa: 'پیشرفته (C1)', label_en: 'Advanced (C1)' },
        { kind: 'subject', code: 'ielts', label_fa: 'آمادگی آزمون آیلتس', label_en: 'IELTS Preparation' },
        { kind: 'subject', code: 'conversation', label_fa: 'مکالمه کاربردی', label_en: 'Conversational Fluency' },
        { kind: 'subject', code: 'business', label_fa: 'زبان کسب‌وکار', label_en: 'Business Communication' },
        { kind: 'subject', code: 'goethe', label_fa: 'آزمون گوته و مهاجرت', label_en: 'Goethe Exam Prep' },
      ]
      for (const item of seedTaxonomy) {
        insertTaxonomy({
          id: crypto.randomUUID(),
          ...item,
          active: true,
          created_at: new Date().toISOString(),
        })
      }
    }

    if (!getUserByEmail('nima@institute.com')) {
      createUser({
        email: 'nima@institute.com',
        password: 'Password123!',
        role: 'instructor',
        roles: ['instructor'],
        full_name: 'نیما توسلی',
        phone_number: '09123334455',
        education_level: 'کارشناسی ارشد',
        years_of_experience: 6,
        hourly_rate: 380000,
        teaching_languages: ['انگلیسی', 'ایتالیایی'],
        short_summary: 'مدرس دوره‌های آیلتس جنرال و مکالمه تجاری با سابقه تدریس آنلاین',
        bio: 'دارای مدرک TESOL و بیش از ۶ سال تجربه آموزش بزرگسالان در سطوح متوسط تا پیشرفته.',
        resume_file_name: 'nima-tavasoli-tesol-cv.pdf',
        certifications: ['TESOL', 'IELTS 8.0'],
        teaching_history: [
          {
            id: 'hist-nima-1',
            title: 'مدرس دوره‌های مکالمه تجاری',
            institution: 'آکادمی سخن',
            period: '۱۳۹۹ تاکنون',
            description: 'برگزاری دوره‌های فشرده مصاحبه شغلی به زبان انگلیسی.',
          },
        ],
        is_approved: false,
      })
    }

    const demoStudent =
      getUserByEmail('student@institute.com') ??
      createUser({
        email: 'student@institute.com',
        password: 'Student@1234',
        role: 'student',
        roles: ['student'],
        full_name: 'نیلوفر مرادی',
        phone_number: '09121112233',
        current_level: 'intermediate',
        learning_goal: 'اخذ نمره ۷.۵ در آزمون آیلتس آکادمیک',
        is_approved: true,
      })

    insertReview({
      id: 'seed-rev-1',
      booking_id: 'seed-bk-1',
      instructor_id: sara.id,
      student_id: demoStudent.id,
      student_name: 'نیلوفر مرادی',
      rating: 5,
      comment: 'جلسه بسیار منظم بود و بازخورد دقیق روی گرامر و تلفظ در لحظه ارائه شد.',
      moderation_status: 'published',
      moderation_reason: null,
      moderated_at: null,
      created_at: isoHoursFromNow(-40),
    })
    insertReview({
      id: 'seed-rev-2',
      booking_id: 'seed-bk-2',
      instructor_id: amir.id,
      student_id: demoStudent.id,
      student_name: 'مهرداد کاظمی',
      rating: 5,
      comment: 'تسلط علمی فوق‌العاده و منابع تمرینی بسیار کاربردی.',
      moderation_status: 'published',
      moderation_reason: null,
      moderated_at: null,
      created_at: isoHoursFromNow(-90),
    })
    insertReview({
      id: 'seed-rev-3',
      booking_id: 'seed-bk-3',
      instructor_id: mina.id,
      student_id: demoStudent.id,
      student_name: 'پریسا یوسفی',
      rating: 4,
      comment: 'توضیح گرامر آلمانی خیلی شفاف و قابل فهم بود.',
      moderation_status: 'published',
      moderation_reason: null,
      moderated_at: null,
      created_at: isoHoursFromNow(-120),
    })

    insertComplaint({
      id: crypto.randomUUID(),
      user_id: demoStudent.id,
      subject: 'درخواست بررسی کیفیت صدای جلسه آزمایشی',
      description: 'در ۱۰ دقیقه ابتدایی جلسه آزمایشی، تأخیر صدا وجود داشت و درخواست بررسی پایداری اتاق دارم.',
      status: 'open',
      admin_reply: '',
      internal_note: '',
      assigned_to: null,
      responded_at: null,
      created_at: isoHoursFromNow(-10),
    })

    const todaySlotId = crypto.randomUUID()
    const todayStart = isoDayHour(0, 18)
    const todayEnd = isoDayHour(0, 19)
    const todayBookingId = crypto.randomUUID()
    insertSlot({
      id: todaySlotId,
      instructor_id: sara.id,
      start_at: todayStart,
      end_at: todayEnd,
      is_booked: true,
      booked_by_booking_id: todayBookingId,
    })
    insertBooking({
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

    const saraSlots = getInstructorSlots(sara.id)
    const upcomingSlot = saraSlots.find((s) => !s.is_booked)
    if (upcomingSlot) {
      const upBookingId = crypto.randomUUID()
      db.prepare('UPDATE availability_slots SET is_booked = 1, booked_by_booking_id = ? WHERE id = ?').run(
        upBookingId,
        upcomingSlot.id,
      )
      insertBooking({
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

    insertHomework({
      id: crypto.randomUUID(),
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

    insertHomeworkTemplate({
      id: crypto.randomUUID(),
      instructor_id: sara.id,
      title: 'تمرین نگارش مقاله موافق/مخالف (IELTS Writing Task 2)',
      instructions:
        'یک مقاله ۲۵۰ کلمه‌ای شامل مقدمه، دو پاراگراف بدنه با مثال مشخص و نتیجه‌گیری درباره موضوع جلسه بنویسید.',
      language: 'انگلیسی',
      max_grade: 20,
      rubric_notes: 'Task Response (5) + Coherence (5) + Lexical Resource (5) + Grammar (5)',
      created_at: isoHoursFromNow(-100),
    })
    insertHomeworkTemplate({
      id: crypto.randomUUID(),
      instructor_id: sara.id,
      title: 'پادکست‌خوانی و خلاصه‌گویی صوتی ۳ دقیقه‌ای',
      instructions:
        'پادکست پیوست‌شده را دو بار گوش دهید و نکات کلیدی را با صدای خود در قالب فایل صوتی ۳ دقیقه‌ای یا متن خلاصه ارسال کنید.',
      language: 'انگلیسی',
      max_grade: 20,
      rubric_notes: 'دقت درک مطلب، تلفظ کلمات کلیدی و استفاده از اصطلاحات جدید',
      created_at: isoHoursFromNow(-80),
    })

    insertMessage({
      id: crypto.randomUUID(),
      instructor_id: sara.id,
      student_id: demoStudent.id,
      sender_id: demoStudent.id,
      sender_role: 'student',
      body: 'سلام استاد کریمی، فایل گزارش Writing Task 1 را ارسال کردم. ممنون می‌شوم پیش از جلسه امروز بررسی کنید.',
      created_at: isoHoursFromNow(-3),
    })
    insertMessage({
      id: crypto.randomUUID(),
      instructor_id: sara.id,
      student_id: demoStudent.id,
      sender_id: sara.id,
      sender_role: 'instructor',
      body: 'سلام نیلوفر جان، فایل را دریافت کردم؛ در جلسه امروز دقیق بررسی می‌کنیم و نکات تکمیلی را هم در صندوق تکالیف می‌نویسم.',
      created_at: isoHoursFromNow(-2),
    })

    setInstructorStudentNote(
      sara.id,
      demoStudent.id,
      'زبان‌آموز هدفمند برای آیلتس ۷.۵؛ روی کاهش مکث در Speaking Part 2 و حروف اضافه زمانی تمرکز شود.',
    )

    createNotification({
      user_id: sara.id,
      title: 'تکلیف جدید برای تصحیح ارسال شد',
      message: 'نیلوفر مرادی تکلیف «تحلیل نمودار Writing Task 1» را ارسال کرده است.',
      type: 'homework',
      link: '/dashboard/homework/new',
    })

    addFavorite(demoStudent.id, sara.id)
  }

  if (listPackages().length === 0) {
    const saraUser = getUserByEmail('sara@institute.com')
    const amirUser = getUserByEmail('amir@institute.com')
    if (saraUser) {
      createPackage({
        instructor_id: saraUser.id,
        title: 'ترم تابستان — آمادگی آزمون آیلتس',
        total_sessions: 8,
        price: 3200000,
        duration_minutes: 90,
        day_of_week: ['Saturday', 'Thursday'],
        start_time: '10:00',
        alternating_weeks: false,
      })
    }
    if (amirUser) {
      createPackage({
        instructor_id: amirUser.id,
        title: 'دوره ۱۰ جلسه‌ای مکالمه پیشرفته و تافل',
        total_sessions: 10,
        price: 4500000,
        duration_minutes: 60,
        day_of_week: ['Monday', 'Wednesday'],
        start_time: '10:30',
        alternating_weeks: false,
      })
    }
  }
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isDirectRun) {
  seedDatabase()
  console.log('SQLite database initialized and seeded successfully.')
}
