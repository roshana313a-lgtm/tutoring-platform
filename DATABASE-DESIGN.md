# سند جامع طراحی پایگاه داده (Database Design Document)

**نام پروژه:** سامانه آموزش آنلاین زبان مؤسسه آموزشی  
**مبنای طراحی:** تحلیل مدل‌های داده درون‌حافظه‌ای (`server/store.ts`)، منطق سرور (`server.ts`)، سند نیازمندی‌ها (`docs/requirements/SRS.md`) و تصمیم معماری `docs/adr/ADR-005-database-portability.md`  
**هدف سند:** ارائه نقشه راه کامل برای مهاجرت از ذخیره‌سازی درون‌حافظه‌ای (`Map` / `Array`) به پایگاه داده رابطه‌ای پایدار **SQLite** (محیط توسعه و تست) و **PostgreSQL 16** (محیط عملیاتی و Staging) با رعایت اصول نرمال‌سازی (3NF) و سازگاری دوگانه (Dialect Portability).

---

# بخش الف: شناسایی موجودیت‌ها (Part A: Entity Identification)

بر اساس ساختار فعلی `server/store.ts` و تفکیک موجودیت‌های ترکیبی (مانند جداسازی پروفایل‌های نقشی از `UserRecord`، جداسازی جلسه کلاس از `BookingRecord` و جداسازی ارسال/تصحیح از `HomeworkRecord`)، **۲۲ جدول** در ۵ دامنه منطقی شناسایی شده‌اند:

### ۱. دامنه کاربران، دسترسی و پروفایل‌ها (Identity, RBAC & Profiles)
1. **`users`**: حساب‌های کاربری، اطلاعات احراز هویت (ایمیل، هش رمز عبور)، نقش (`role`) و فیلدهای مشترک پروفایل.
2. **`student_profiles`**: اطلاعات تکمیلی مختص زبان‌آموزان (سطح فعلی و هدف یادگیری).
3. **`instructor_profiles`**: اطلاعات تخصصی مدرسان (نرخ ساعتی، رزومه، زبان‌ها، مدارک، وضعیت تأیید و دلیل رد).
4. **`instructor_teaching_history`**: سوابق تدریس ساختارمند مدرس (دستی و خودکار پلتفرم).
5. **`student_favorites`** *(جدول واسط)*: فهرست مدرسان مورد علاقه هر زبان‌آموز.
6. **`instructor_student_notes`**: یادداشت‌های محرمانه مدرس برای هر زبان‌آموز اختصاصی.

### ۲. دامنه زمان‌بندی، کلاس‌ها و ارتباطات (Scheduling, Classes & Messaging)
7. **`availability_slots`**: بازه‌های زمانی آزاد تعریف‌شده توسط مدرس در تقویم هفتگی.
8. **`time_off_blocks`**: بازه‌های مرخصی و عدم دسترسی مدرس.
9. **`bookings`**: اطلاعات رزرو کلاس بین زبان‌آموز و مدرس روی یک اسلات زمانی.
10. **`class_sessions`**: جزئیات اجرایی جلسه آنلاین متصل به رزرو (لینک ورود، ضبط ویدیویی، وضعیت جلسه، حضوروغیاب و اعتراض).
11. **`class_materials`**: فایل‌ها و منابع آموزشی منتشرشده برای هر جلسه کلاس (`PDF`، اسلاید، صوت).
12. **`booking_history`**: تاریخچه تغییرات وضعیت و حضوروغیاب هر رزرو.
13. **`class_messages`**: پیام‌های مستقیم بین زبان‌آموز و مدرس در چارچوب کلاس‌ها.

### ۳. دامنه تکالیف، ارزیابی و بازخورد (Academics, Homework & Reviews)
14. **`homework_templates`**: کتابخانه قالب‌های استاندارد و روبریک‌های تصحیح مدرس.
15. **`homeworks`**: تکالیف تعریف‌شده و تخصیص‌یافته به زبان‌آموزان.
16. **`homework_submissions`**: پاسخ‌های متنی/فایلی ارسالی زبان‌آموز و نمره/بازخورد ثبت‌شده توسط مدرس.
17. **`evaluations`**: کارنامه‌ها و ارزیابی‌های دوره‌ای شش‌مهارتی و سطح CEFR.
18. **`weak_areas`**: نقاط ضعف آموزشی ثبت‌شده همراه با تمرین پیشنهادی و وضعیت تکمیل.
19. **`reviews`**: امتیازات و نظرات زبان‌آموزان پس از تکمیل کلاس و وضعیت بازبینی آن‌ها.
20. **`review_moderation_requests`**: درخواست‌های مدرسان برای بازبینی نظرات توسط مدیر.

### ۴. دامنه پشتیبانی، اعلان‌ها و پیکربندی (Support, Notifications & Taxonomy)
21. **`complaints`**: تیکت‌ها و شکایات ثبت‌شده توسط زبان‌آموزان/مدرسان و پاسخ‌های مدیر.
22. **`notifications`**: اعلان‌های درون‌برنامه‌ای کاربران.
23. **`taxonomy_items`**: واژگان پایه و دسته‌بندی‌های سامانه (زبان‌ها، سطوح و موضوعات).
24. **`notification_templates`**: قالب‌های چندکاناله پیام‌های ایمیلی و درون‌برنامه‌ای.

### ۵. دامنه امنیت، تنظیمات و ممیزی (Security, Settings & Audit)
25. **`settings`**: مخزن کلید-مقدار (`Key-Value`) تنظیمات پایه مؤسسه، SMTP، درگاه پرداخت و سیاست‌های نگهداری.
26. **`audit_logs`**: گزارش تغییرناپذیر ممیزی رخدادهای حساس مدیریتی و امنیتی.
27. **`role_permissions`** *(جدول پشتیبان RBAC)*: نگاشت مجوزهای سطح عملیات برای سه نقش `student`، `instructor` و `admin`.

---

# بخش ب: مشخصات دقیق جداول (Part B: Table Specifications)

> **قرارداد نوع داده (Portable Types بر اساس ADR-005):**  
> برای سازگاری کامل با **SQLite** و **PostgreSQL 16**، از انواع قابل حمل SQLAlchemy استفاده می‌شود: `UUID` (ذخیره‌شده به صورت `CHAR(36)` در SQLite و `UUID` بومی در PostgreSQL)، `TIMESTAMPTZ` (از طریق مبدل `UtcDateTime` ذخیره در UTC)، `JSON` (به جای `JSONB` بومی) و `VARCHAR`/`CHECK` (به جای `ENUM` بومی).

---

### ۱. جدول `users` (کاربران و احراز هویت)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای کاربر | `gen_random_uuid()` / UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `email` | `VARCHAR(255)` | ایمیل ورود (ذخیره با حروف کوچک) | — | NO | NO | — | `UNIQUE`, `CHECK (email = LOWER(email))` |
| `hashed_password` | `VARCHAR(255)` | هش رمز عبور با الگوریتم bcrypt | — | NO | NO | — | `NOT NULL` |
| `role` | `VARCHAR(20)` | نقش کاربر در سیستم (RBAC) | `'student'` | NO | NO | — | `CHECK (role IN ('student', 'instructor', 'admin'))` |
| `full_name` | `VARCHAR(255)` | نام و نام خانوادگی | `''` | NO | NO | — | — |
| `phone_number` | `VARCHAR(50)` | شماره تماس کاربر | `''` | NO | NO | — | — |
| `avatar_url` | `VARCHAR(500)` | مسیر تصویر آواتار | `''` | NO | NO | — | — |
| `timezone` | `VARCHAR(64)` | منطقه زمانی نمایش ساعت‌ها | `'Asia/Tehran'` | NO | NO | — | — |
| `date_of_birth` | `DATE` | تاریخ تولد | `NULL` | YES | NO | — | — |
| `is_active` | `BOOLEAN` | وضعیت فعال یا تعلیق حساب | `TRUE` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ثبت‌نام کاربر به UTC | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲. جدول `student_profiles` (پروفایل تکمیلی زبان‌آموز)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `user_id` | `UUID` | شناسه کاربر زبان‌آموز | — | NO | YES | `users(id)` | `PRIMARY KEY`, `ON DELETE CASCADE` |
| `current_level` | `VARCHAR(50)` | سطح فعلی زبانی (`beginner`/`intermediate`/`advanced`) | `''` | NO | NO | — | `CHECK (current_level IN ('', 'beginner', 'intermediate', 'advanced'))` |
| `learning_goal` | `TEXT` | هدف آموزشی زبان‌آموز | `''` | NO | NO | — | `CHECK (LENGTH(learning_goal) <= 1000)` |
| `updated_at` | `TIMESTAMPTZ` | آخرین زمان به‌روزرسانی پروفایل | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۳. جدول `instructor_profiles` (پروفایل تخصصی و احراز صلاحیت مدرس)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `user_id` | `UUID` | شناسه کاربر مدرس | — | NO | YES | `users(id)` | `PRIMARY KEY`, `ON DELETE CASCADE` |
| `bio` | `TEXT` | معرفی کامل و سوابق مدرس | `''` | NO | NO | — | `CHECK (LENGTH(bio) <= 5000)` |
| `short_summary` | `VARCHAR(200)` | خلاصه معرفی در کارت جستجو | `''` | NO | NO | — | — |
| `education_level` | `VARCHAR(100)` | مقطع تحصیلی | `''` | NO | NO | — | — |
| `years_of_experience` | `INTEGER` | سال‌های سابقه تدریس | `0` | NO | NO | — | `CHECK (years_of_experience >= 0)` |
| `hourly_rate` | `INTEGER` | نرخ ساعتی تدریس به واحد پول مؤسسه | `0` | NO | NO | — | `CHECK (hourly_rate >= 0)` |
| `teaching_languages` | `JSON` | آرایه کد/نام زبان‌های تدریس | `'[]'` | NO | NO | — | — |
| `resume_file_name` | `VARCHAR(255)` | نام فایل رزومه بارگذاری‌شده | `''` | NO | NO | — | — |
| `certifications` | `JSON` | آرایه مدارک و گواهینامه‌ها | `'[]'` | NO | NO | — | — |
| `is_approved` | `BOOLEAN` | وضعیت تأیید صلاحیت توسط مدیر | `FALSE` | NO | NO | — | — |
| `rejection_reason` | `TEXT` | دلیل رد احتمالی پرونده توسط مدیر | `NULL` | YES | NO | — | — |
| `updated_at` | `TIMESTAMPTZ` | زمان آخرین ویرایش پرونده | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۴. جدول `instructor_teaching_history` (سوابق تدریس مدرس)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای سابقه تدریس | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `instructor_id` | `UUID` | شناسه مدرس صاحب سابقه | — | NO | NO | `instructor_profiles(user_id)` | `ON DELETE CASCADE` |
| `title` | `VARCHAR(255)` | عنوان شغلی یا دوره | — | NO | NO | — | `NOT NULL` |
| `institution` | `VARCHAR(255)` | نام مؤسسه یا پلتفرم | `''` | NO | NO | — | — |
| `period` | `VARCHAR(120)` | بازه زمانی تدریس | `''` | NO | NO | — | — |
| `description` | `TEXT` | شرح دستاوردها و سطوح تدریس | `''` | NO | NO | — | — |
| `auto_generated` | `BOOLEAN` | آیا به‌صورت خودکار پس از تکمیل کلاس ثبت شده؟ | `FALSE` | NO | NO | — | — |

---

### ۵. جدول `student_favorites` (جدول واسط مدرسان برگزیده زبان‌آموز)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `student_id` | `UUID` | شناسه زبان‌آموز | — | NO | YES (Composite) | `users(id)` | `ON DELETE CASCADE` |
| `instructor_id` | `UUID` | شناسه مدرس ذخیره‌شده | — | NO | YES (Composite) | `users(id)` | `ON DELETE CASCADE`, `CHECK (student_id <> instructor_id)` |
| `created_at` | `TIMESTAMPTZ` | زمان افزودن به علاقه‌مندی‌ها | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۶. جدول `instructor_student_notes` (یادداشت‌های خصوصی مدرس روی پرونده دانشجو)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `instructor_id` | `UUID` | شناسه مدرس | — | NO | YES (Composite) | `users(id)` | `ON DELETE CASCADE` |
| `student_id` | `UUID` | شناسه زبان‌آموز | — | NO | YES (Composite) | `users(id)` | `ON DELETE CASCADE` |
| `note_body` | `TEXT` | متن یادداشت محرمانه مدرس | `''` | NO | NO | — | — |
| `updated_at` | `TIMESTAMPTZ` | زمان آخرین ویرایش یادداشت | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۷. جدول `availability_slots` (بازه‌های زمانی آزاد تقویم مدرس)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای بازه زمانی | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `instructor_id` | `UUID` | شناسه مدرس مالک تقویم | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `start_at` | `TIMESTAMPTZ` | زمان شروع بازه (UTC) | — | NO | NO | — | `UNIQUE (instructor_id, start_at)` |
| `end_at` | `TIMESTAMPTZ` | زمان پایان بازه (UTC) | — | NO | NO | — | `CHECK (end_at > start_at)` |
| `is_booked` | `BOOLEAN` | وضعیت رزروشده یا آزاد بودن | `FALSE` | NO | NO | — | — |
| `booked_by_booking_id` | `UUID` | شناسه رزرو اشغال‌کننده اسلات | `NULL` | YES | NO | `bookings(id)` | `ON DELETE SET NULL` |

---

### ۸. جدول `time_off_blocks` (بازه‌های مرخصی و عدم دسترسی مدرس)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه بازه مرخصی | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `instructor_id` | `UUID` | شناسه مدرس | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `start_at` | `TIMESTAMPTZ` | شروع مرخصی (UTC) | — | NO | NO | — | — |
| `end_at` | `TIMESTAMPTZ` | پایان مرخصی (UTC) | — | NO | NO | — | `CHECK (end_at > start_at)` |
| `reason` | `VARCHAR(255)` | علت مرخصی | `''` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ثبت مرخصی | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۹. جدول `bookings` (رزروهای کلاس)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای رزرو | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `student_id` | `UUID` | شناسه زبان‌آموز رزروکننده | — | NO | NO | `users(id)` | `ON DELETE RESTRICT` |
| `instructor_id` | `UUID` | شناسه مدرس جلسه | — | NO | NO | `users(id)` | `ON DELETE RESTRICT`, `CHECK (student_id <> instructor_id)` |
| `slot_id` | `UUID` | شناسه اسلات زمانی انتخاب‌شده | — | NO | NO | `availability_slots(id)` | `ON DELETE RESTRICT` |
| `start_at` | `TIMESTAMPTZ` | زمان شروع جلسه (UTC) | — | NO | NO | — | — |
| `end_at` | `TIMESTAMPTZ` | زمان پایان جلسه (UTC) | — | NO | NO | — | `CHECK (end_at > start_at)` |
| `is_trial` | `BOOLEAN` | آیا جلسه آزمایشی است؟ | `FALSE` | NO | NO | — | — |
| `note` | `TEXT` | یادداشت زبان‌آموز هنگام رزرو | `''` | NO | NO | — | — |
| `status` | `VARCHAR(30)` | وضعیت چرخه رزرو | `'confirmed'` | NO | NO | — | `CHECK (status IN ('confirmed', 'cancelled_by_student', 'cancelled_by_instructor', 'cancelled_by_admin', 'rescheduled', 'completed', 'no_show_student', 'no_show_instructor'))` |
| `created_at` | `TIMESTAMPTZ` | زمان ثبت رزرو | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۰. جدول `class_sessions` (جلسات آنلاین و حضوروغیاب)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه جلسه آنلاین | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `booking_id` | `UUID` | شناسه رزرو متناظر (رابطه ۱:۱) | — | NO | NO | `bookings(id)` | `UNIQUE`, `ON DELETE CASCADE` |
| `session_status` | `VARCHAR(20)` | وضعیت اتاق کلاس آنلاین | `'ready'` | NO | NO | — | `CHECK (session_status IN ('scheduled', 'ready', 'in_progress', 'completed', 'cancelled'))` |
| `attendance` | `VARCHAR(20)` | وضعیت حضوروغیاب زبان‌آموز | `'pending'` | NO | NO | — | `CHECK (attendance IN ('pending', 'present', 'late', 'absent', 'excused'))` |
| `attendance_dispute_reason` | `TEXT` | دلیل اعتراض زبان‌آموز به حضوروغیاب | `NULL` | YES | NO | — | — |
| `join_url` | `VARCHAR(500)` | لینک ورود به اتاق کلاس ویدیویی | — | NO | NO | — | — |
| `recording_url` | `VARCHAR(500)` | لینک ویدیوی ضبط‌شده جلسه | `NULL` | YES | NO | — | — |
| `updated_at` | `TIMESTAMPTZ` | آخرین تغییر وضعیت جلسه | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۱. جدول `class_materials` (جزوات و منابع آموزشی جلسه)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه منبع آموزشی | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `session_id` | `UUID` | شناسه جلسه کلاس مرتبط | — | NO | NO | `class_sessions(id)` | `ON DELETE CASCADE` |
| `title` | `VARCHAR(255)` | عنوان جزوه یا منبع | — | NO | NO | — | `NOT NULL` |
| `kind` | `VARCHAR(20)` | نوع فایل آموزشی | `'pdf'` | NO | NO | — | `CHECK (kind IN ('pdf', 'slides', 'audio'))` |
| `summary` | `TEXT` | توضیح کوتاه محتوای منبع | `''` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان انتشار منبع | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۲. جدول `booking_history` (تاریخچه تغییرات رزرو و حضوروغیاب)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه رکورد تاریخچه | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `booking_id` | `UUID` | شناسه رزرو مرتبط | — | NO | NO | `bookings(id)` | `ON DELETE CASCADE` |
| `action` | `VARCHAR(64)` | نوع تغییر (`reschedule` / `status_change` / `attendance_correction`) | — | NO | NO | — | — |
| `previous_value` | `VARCHAR(255)` | مقدار قبلی فیلد تغییریافته | `''` | NO | NO | — | — |
| `new_value` | `VARCHAR(255)` | مقدار جدید فیلد | `''` | NO | NO | — | — |
| `actor_id` | `UUID` | شناسه کاربر انجام‌دهنده تغییر | — | NO | NO | `users(id)` | `ON DELETE RESTRICT` |
| `actor_email` | `VARCHAR(255)` | ایمیل عامل در زمان ثبت رویداد | — | NO | NO | — | — |
| `reason` | `TEXT` | دلیل تغییر یا اصلاح | `''` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ثبت تغییر | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۳. جدول `class_messages` (پیام‌رسان مستقیم مدرس و زبان‌آموز)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای پیام | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `instructor_id` | `UUID` | شناسه مدرس رشته‌گفتگو | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `student_id` | `UUID` | شناسه زبان‌آموز رشته‌گفتگو | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `sender_id` | `UUID` | شناسه فرستنده پیام | — | NO | NO | `users(id)` | `ON DELETE RESTRICT` |
| `sender_role` | `VARCHAR(20)` | نقش فرستنده در زمان ارسال | — | NO | NO | — | `CHECK (sender_role IN ('student', 'instructor', 'admin'))` |
| `body` | `TEXT` | متن پیام | — | NO | NO | — | `CHECK (LENGTH(TRIM(body)) > 0)` |
| `created_at` | `TIMESTAMPTZ` | زمان ارسال پیام | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۴. جدول `homework_templates` (قالب‌ها و روبریک‌های تکلیف)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای قالب | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `instructor_id` | `UUID` | شناسه مدرس سازنده قالب | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `title` | `VARCHAR(255)` | عنوان قالب تکلیف | — | NO | NO | — | `NOT NULL` |
| `instructions` | `TEXT` | شرح استاندارد تکلیف | `''` | NO | NO | — | — |
| `language` | `VARCHAR(64)` | زبان آموزشی مرتبط | `''` | NO | NO | — | — |
| `max_grade` | `DECIMAL(5,2)` | سقف نمره پیش‌فرض | `20.00` | NO | NO | — | `CHECK (max_grade > 0)` |
| `rubric_notes` | `TEXT` | معیارهای ارزیابی و بارم‌بندی | `''` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ایجاد قالب | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۵. جدول `homeworks` (تکالیف محول‌شده)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای تکلیف | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `student_id` | `UUID` | شناسه زبان‌آموز مخاطب | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `instructor_id` | `UUID` | شناسه مدرس طراح | — | NO | NO | `users(id)` | `ON DELETE RESTRICT` |
| `booking_id` | `UUID` | شناسه رزرو/جلسه مرتبط (اختیاری) | `NULL` | YES | NO | `bookings(id)` | `ON DELETE SET NULL` |
| `template_id` | `UUID` | شناسه قالب منبع (اختیاری) | `NULL` | YES | NO | `homework_templates(id)` | `ON DELETE SET NULL` |
| `title` | `VARCHAR(255)` | عنوان تکلیف | — | NO | NO | — | `NOT NULL` |
| `instructions` | `TEXT` | دستورالعمل کامل انجام تکلیف | `''` | NO | NO | — | — |
| `language` | `VARCHAR(64)` | زبان مرتبط با تمرین | `''` | NO | NO | — | — |
| `due_at` | `TIMESTAMPTZ` | مهلت نهایی ارسال (UTC) | — | NO | NO | — | — |
| `status` | `VARCHAR(30)` | وضعیت چرخه تکلیف | `'draft'` | NO | NO | — | `CHECK (status IN ('draft', 'published', 'submitted', 'late_submitted', 'graded', 'returned_for_revision', 'overdue'))` |
| `attachment_name` | `VARCHAR(255)` | نام فایل راهنمای مدرس | `NULL` | YES | NO | — | — |
| `max_grade` | `DECIMAL(5,2)` | حداکثر نمره قابل کسب | `20.00` | NO | NO | — | `CHECK (max_grade > 0)` |
| `created_at` | `TIMESTAMPTZ` | زمان ایجاد تکلیف | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۶. جدول `homework_submissions` (پاسخ‌های ارسالی و تصحیح تکلیف)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای ارسال پاسخ | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `homework_id` | `UUID` | شناسه تکلیف متناظر | — | NO | NO | `homeworks(id)` | `ON DELETE CASCADE` |
| `student_id` | `UUID` | شناسه زبان‌آموز ارسال‌کننده | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `submission_text` | `TEXT` | متن پاسخ ارسالی زبان‌آموز | `''` | NO | NO | — | — |
| `submission_file_name` | `VARCHAR(255)` | نام فایل پیوست پاسخ زبان‌آموز | `NULL` | YES | NO | — | — |
| `submitted_at` | `TIMESTAMPTZ` | زمان ثبت ارسال (UTC) | `CURRENT_TIMESTAMP` | NO | NO | — | — |
| `grade` | `DECIMAL(5,2)` | نمره داده‌شده توسط مدرس | `NULL` | YES | NO | — | `CHECK (grade IS NULL OR grade >= 0)` |
| `feedback` | `TEXT` | بازخورد تشریحی و نکات اصلاحی مدرس | `''` | NO | NO | — | — |
| `graded_at` | `TIMESTAMPTZ` | زمان ثبت نمره یا بازگشت برای اصلاح | `NULL` | YES | NO | — | — |

---

### ۱۷. جدول `evaluations` (ارزیابی‌های دوره‌ای و کارنامه مهارتی)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای ارزیابی | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `student_id` | `UUID` | شناسه زبان‌آموز | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `instructor_id` | `UUID` | شناسه مدرس ارزیاب | — | NO | NO | `users(id)` | `ON DELETE RESTRICT` |
| `booking_id` | `UUID` | شناسه جلسه مرتبط (اختیاری) | `NULL` | YES | NO | `bookings(id)` | `ON DELETE SET NULL` |
| `title` | `VARCHAR(255)` | عنوان ارزیابی دوره‌ای | — | NO | NO | — | `NOT NULL` |
| `completed_topics` | `JSON` | فهرست مباحث پوشش‌داده‌شده | `'[]'` | NO | NO | — | — |
| `score` | `DECIMAL(4,2)` | امتیاز کل کارنامه (از ۲۰) | `0.00` | NO | NO | — | `CHECK (score >= 0 AND score <= 20)` |
| `cefr_level` | `VARCHAR(10)` | سطح پیشنهادی CEFR (`A1` تا `C2`) | `'B1'` | NO | NO | — | `CHECK (cefr_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'))` |
| `skills` | `JSON` | امتیاز ۶ مهارت (`speaking`, `listening`, `reading`, `writing`, `grammar`, `vocabulary` از ۰ تا ۱۰۰) | `'{}'` | NO | NO | — | — |
| `summary` | `TEXT` | جمع‌بندی و توصیه مدرس | `''` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ثبت ارزیابی | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۸. جدول `weak_areas` (نقاط ضعف و تمرین‌های پیشنهادی)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه نقطه ضعف | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `student_id` | `UUID` | شناسه زبان‌آموز | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `instructor_id` | `UUID` | شناسه مدرس ثبت‌کننده | — | NO | NO | `users(id)` | `ON DELETE RESTRICT` |
| `title` | `VARCHAR(255)` | عنوان نقطه ضعف | — | NO | NO | — | `NOT NULL` |
| `skill` | `VARCHAR(20)` | مهارت مرتبط از ۶ مهارت زبانی | — | NO | NO | — | `CHECK (skill IN ('speaking', 'listening', 'reading', 'writing', 'grammar', 'vocabulary'))` |
| `severity` | `VARCHAR(10)` | میزان اولویت (`high`/`medium`/`low`) | `'medium'` | NO | NO | — | `CHECK (severity IN ('high', 'medium', 'low'))` |
| `instructor_note` | `TEXT` | توضیح خطای پرتکرار | `''` | NO | NO | — | — |
| `recommended_practice` | `TEXT` | تمرین عملی پیشنهادی | `''` | NO | NO | — | — |
| `completed` | `BOOLEAN` | وضعیت انجام تمرین توسط زبان‌آموز | `FALSE` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ثبت نقطه ضعف | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۱۹. جدول `reviews` (نظرات و امتیازات جلسات)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه نظر | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `booking_id` | `UUID` | شناسه رزرو تکمیل‌شده | — | NO | NO | `bookings(id)` | `UNIQUE`, `ON DELETE CASCADE` |
| `instructor_id` | `UUID` | شناسه مدرس ارزیابی‌شده | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `student_id` | `UUID` | شناسه زبان‌آموز ثبت‌کننده | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `rating` | `SMALLINT` | امتیاز ستاره‌ای از ۱ تا ۵ | — | NO | NO | — | `CHECK (rating BETWEEN 1 AND 5)` |
| `comment` | `TEXT` | متن نظر زبان‌آموز | `''` | NO | NO | — | — |
| `moderation_status` | `VARCHAR(20)` | وضعیت انتشار پس از بازبینی | `'published'` | NO | NO | — | `CHECK (moderation_status IN ('published', 'hidden', 'rejected'))` |
| `moderation_reason` | `TEXT` | دلیل تصمیم مدیر روی نظر | `NULL` | YES | NO | — | — |
| `moderated_at` | `TIMESTAMPTZ` | زمان بازبینی توسط مدیر | `NULL` | YES | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ثبت نظر | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲۰. جدول `review_moderation_requests` (درخواست بازبینی نظر توسط مدرس)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه درخواست بازبینی | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `review_id` | `UUID` | شناسه نظر مورد اعتراض | — | NO | NO | `reviews(id)` | `ON DELETE CASCADE` |
| `instructor_id` | `UUID` | شناسه مدرس درخواست‌دهنده | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `reason` | `TEXT` | دلیل درخواست بازبینی نظر | — | NO | NO | — | `CHECK (LENGTH(TRIM(reason)) > 0)` |
| `status` | `VARCHAR(20)` | وضعیت درخواست (`pending`/`resolved`) | `'pending'` | NO | NO | — | `CHECK (status IN ('pending', 'resolved'))` |
| `admin_note` | `TEXT` | یادداشت نتیجه مدیر | `''` | NO | NO | — | — |
| `resolved_at` | `TIMESTAMPTZ` | زمان بررسی نهایی | `NULL` | YES | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ارسال درخواست | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲۱. جدول `complaints` (شکایات و تیکت‌های پشتیبانی)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای تیکت/شکایت | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `user_id` | `UUID` | شناسه کاربر ثبت‌کننده (زبان‌آموز/مدرس) | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `subject` | `VARCHAR(255)` | موضوع شکایت یا درخواست | — | NO | NO | — | `NOT NULL` |
| `description` | `TEXT` | شرح کامل مشکل | — | NO | NO | — | `NOT NULL` |
| `status` | `VARCHAR(20)` | وضعیت رسیدگی به تیکت | `'open'` | NO | NO | — | `CHECK (status IN ('open', 'in_progress', 'resolved'))` |
| `admin_reply` | `TEXT` | پاسخ رسمی قابل مشاهده برای کاربر | `''` | NO | NO | — | — |
| `internal_note` | `TEXT` | یادداشت محرمانه داخلی مدیران | `''` | NO | NO | — | — |
| `assigned_to` | `UUID` | شناسه مدیر مسئول پیگیری | `NULL` | YES | NO | `users(id)` | `ON DELETE SET NULL` |
| `responded_at` | `TIMESTAMPTZ` | زمان ثبت اولین پاسخ یا حل شدن | `NULL` | YES | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ایجاد تیکت | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲۲. جدول `notifications` (اعلان‌های درون‌برنامه‌ای)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه اعلان | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `user_id` | `UUID` | شناسه کاربر گیرنده اعلان | — | NO | NO | `users(id)` | `ON DELETE CASCADE` |
| `title` | `VARCHAR(255)` | عنوان اعلان | — | NO | NO | — | `NOT NULL` |
| `message` | `TEXT` | متن پیام اعلان | — | NO | NO | — | `NOT NULL` |
| `type` | `VARCHAR(20)` | دسته‌بندی رویداد اعلان | `'system'` | NO | NO | — | `CHECK (type IN ('booking', 'homework', 'grade', 'support', 'system'))` |
| `link` | `VARCHAR(255)` | مسیر فرانت‌اند برای ناوبری کلیک | `''` | NO | NO | — | — |
| `is_read` | `BOOLEAN` | وضعیت خوانده‌شدن اعلان | `FALSE` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ایجاد اعلان | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲۳. جدول `taxonomy_items` (واژگان و دسته‌بندی‌های آموزشی)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای آیتم دسته‌بندی | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `kind` | `VARCHAR(20)` | نوع دسته‌بندی (`language`/`level`/`subject`) | — | NO | NO | — | `CHECK (kind IN ('language', 'level', 'subject'))` |
| `code` | `VARCHAR(64)` | کد سیستمی یکتا در هر دسته | — | NO | NO | — | `UNIQUE (kind, code)` |
| `label_fa` | `VARCHAR(120)` | برچسب فارسی نمایشی | — | NO | NO | — | `NOT NULL` |
| `label_en` | `VARCHAR(120)` | برچسب انگلیسی نمایشی | — | NO | NO | — | `NOT NULL` |
| `active` | `BOOLEAN` | وضعیت فعال بودن در فرم‌ها | `TRUE` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ایجاد آیتم | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲۴. جدول `notification_templates` (قالب‌های پیام اعلان)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `key` | `VARCHAR(64)` | کلید یکتای قالب رویداد (`booking_confirmed`, ...) | — | NO | YES | — | `PRIMARY KEY` |
| `title_fa` | `VARCHAR(120)` | عنوان فارسی قالب | — | NO | NO | — | `NOT NULL` |
| `title_en` | `VARCHAR(120)` | عنوان انگلیسی قالب | — | NO | NO | — | `NOT NULL` |
| `channel_email` | `BOOLEAN` | فعال بودن ارسال از طریق ایمیل SMTP | `TRUE` | NO | NO | — | — |
| `channel_in_app` | `BOOLEAN` | فعال بودن ارسال اعلان درون‌برنامه‌ای | `TRUE` | NO | NO | — | — |
| `subject_fa` | `VARCHAR(255)` | الگوی موضوع ایمیل با متغیرهای `{{...}}` | — | NO | NO | — | — |
| `body_fa` | `TEXT` | متن الگوی پیام با متغیرهای `{{...}}` | — | NO | NO | — | — |
| `updated_at` | `TIMESTAMPTZ` | آخرین ویرایش قالب | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲۵. جدول `settings` (تنظیمات کلید-مقدار مؤسسه، SMTP، پرداخت و سیاست‌ها)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `setting_key` | `VARCHAR(120)` | نام یکتای کلید تنظیمات (مثلاً `platform.commission_rate`) | — | NO | YES | — | `PRIMARY KEY` |
| `category` | `VARCHAR(30)` | گروه تنظیمات (`platform`/`smtp`/`payment`/`policy`) | — | NO | NO | — | `CHECK (category IN ('platform', 'smtp', 'payment', 'policy'))` |
| `setting_value` | `TEXT` | مقدار ذخیره‌شده (رشته یا JSON سریالایزشده) | `''` | NO | NO | — | — |
| `value_type` | `VARCHAR(20)` | نوع منطقی مقدار (`string`/`number`/`boolean`/`json`) | `'string'` | NO | NO | — | `CHECK (value_type IN ('string', 'number', 'boolean', 'json'))` |
| `is_secret` | `BOOLEAN` | آیا مقدار حساس است و در API ماسک می‌شود؟ | `FALSE` | NO | NO | — | — |
| `updated_by` | `UUID` | شناسه آخرین مدیر ویرایش‌کننده | `NULL` | YES | NO | `users(id)` | `ON DELETE SET NULL` |
| `updated_at` | `TIMESTAMPTZ` | زمان آخرین تغییر مقدار | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲۶. جدول `audit_logs` (گزارش ممیزی تغییرناپذیر سیستم)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای رخداد ممیزی | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `actor_id` | `UUID` | شناسه کاربر انجام‌دهنده کنش | — | NO | NO | `users(id)` | `ON DELETE RESTRICT` |
| `actor_email` | `VARCHAR(255)` | ایمیل عامل در لحظه وقوع رخداد (اسنپ‌شات) | — | NO | NO | — | `NOT NULL` |
| `actor_role` | `VARCHAR(20)` | نقش عامل در لحظه کنش | — | NO | NO | — | `CHECK (actor_role IN ('student', 'instructor', 'admin'))` |
| `action` | `VARCHAR(100)` | نام کنش (مانند `instructor.approve`, `attendance.correct`) | — | NO | NO | — | `NOT NULL` |
| `entity_type` | `VARCHAR(64)` | نوع موجودیت هدف (`user`, `booking`, `review`, `settings`) | — | NO | NO | — | `NOT NULL` |
| `entity_id` | `VARCHAR(64)` | شناسه موجودیت هدف | — | NO | NO | — | `NOT NULL` |
| `before_state` | `JSON` | وضعیت داده پیش از تغییر | `NULL` | YES | NO | — | — |
| `after_state` | `JSON` | وضعیت داده پس از تغییر | `NULL` | YES | NO | — | — |
| `reason` | `TEXT` | دلیل اجباری یا توضیح کنش مدیریتی | `''` | NO | NO | — | — |
| `created_at` | `TIMESTAMPTZ` | زمان ثبت رخداد (فقط درج / Append-Only) | `CURRENT_TIMESTAMP` | NO | NO | — | — |

---

### ۲۷. جدول `role_permissions` (جدول مجوزهای نقش RBAC)

| Column Name (نام ستون) | Data Type (نوع داده) | Description (توضیح) | Default Value (مقدار پیش‌فرض) | Nullable? (NULL) | Primary Key (PK) | Foreign Key (FK) | Constraints (محدودیت‌ها) |
|---|---|---|---|---|---|---|---|
| `id` | `UUID` | شناسه یکتای نگاشت مجوز | UUIDv4 | NO | YES | — | `PRIMARY KEY` |
| `role` | `VARCHAR(20)` | نقش هدف | — | NO | NO | — | `CHECK (role IN ('student', 'instructor', 'admin'))` |
| `permission_code` | `VARCHAR(100)` | کد مجوز عملیاتی (مانند `instructor:approve`, `booking:create`) | — | NO | NO | — | `UNIQUE (role, permission_code)` |
| `description` | `VARCHAR(255)` | توضیح سطح مجوز | `''` | NO | NO | — | — |

---

# بخش ج: روابط بین جداول (Part C: Relationships)

### ۱. روابط یک‌به‌یک (One-to-One — `1:1`)
- **`users` ↔ `student_profiles`**: هر کاربر با نقش `student` حداکثر یک رکورد پروفایل زبان‌آموز (`user_id` به‌عنوان PK و FK هم‌زمان) دارد.
- **`users` ↔ `instructor_profiles`**: هر کاربر با نقش `instructor` یک رکورد پروفایل تخصصی (`user_id` به‌عنوان PK و FK هم‌زمان) دارد.
- **`bookings` ↔ `class_sessions`**: هر رزرو تاییدشده یک جلسه کلاس آنلاین متناظر دارد (`class_sessions.booking_id` دارای قید `UNIQUE`).
- **`bookings` ↔ `reviews`**: هر رزرو تکمیل‌شده حداکثر یک نظر از سوی زبان‌آموز دریافت می‌کند (`reviews.booking_id` دارای قید `UNIQUE`).
- **`availability_slots` ↔ `bookings`**: هر اسلات آزاد هنگام رزرو شدن به یک رزرو فعال (`booked_by_booking_id`) متصل می‌شود.

### ۲. روابط یک‌به‌چند (One-to-Many — `1:N`)
- **`instructor_profiles` → `instructor_teaching_history`**: یک مدرس می‌تواند چندین سابقه تدریس داشته باشد.
- **`users` (Instructor) → `availability_slots` و `time_off_blocks`**: یک مدرس دارای متعدد بازه‌های آزاد هفتگی و بازه‌های مرخصی است.
- **`users` (Student & Instructor) → `bookings`**: هر زبان‌آموز و هر مدرس می‌توانند چندین رزرو کلاس داشته باشند.
- **`class_sessions` → `class_materials`**: یک جلسه کلاس می‌تواند شامل چندین جزوه PDF، اسلاید یا فایل صوتی باشد.
- **`bookings` → `booking_history`**: یک رزرو می‌تواند چندین رکورد تاریخچه تغییر وضعیت/حضوروغیاب داشته باشد.
- **`users` (Instructor) → `homework_templates`**: یک مدرس می‌تواند چندین قالب تکلیف استاندارد بسازد.
- **`users` (Student & Instructor) → `homeworks`**: هر مدرس تکالیف متعددی برای زبان‌آموزان خود تعریف می‌کند؛ هر `booking` نیز می‌تواند `0..N` تکلیف مرتبط داشته باشد.
- **`homeworks` → `homework_submissions`**: یک تکلیف می‌تواند یک یا چند نوبت ارسال پاسخ داشته باشد (به‌ویژه در چرخه `returned_for_revision` و ارسال مجدد).
- **`users` → `evaluations` و `weak_areas`**: زبان‌آموز چندین کارنامه دوره‌ای و نقطه ضعف دریافتی از مدرسان دارد.
- **`reviews` → `review_moderation_requests`**: روی یک نظر ممکن است درخواست بازبینی ثبت شود.
- **`users` → `complaints` و `notifications`**: هر کاربر می‌تواند چندین تیکت پشتیبانی و اعلان دریافت/ثبت کند؛ مدیران نیز به چندین تیکت (`assigned_to`) منتسب می‌شوند.
- **`users` → `audit_logs`**: هر مدیر یا کاربر عامل (`actor_id`) می‌تواند صدها رخداد ممیزی ثبت کند.

### ۳. روابط چندبه‌چند و جداول واسط (Many-to-Many & Junction Tables)
1. **علاقه‌مندی‌های زبان‌آموز به مدرسان (`users [student]` ↔ `users [instructor]`):**  
   - **جدول واسط:** `student_favorites` با کلید اصلی ترکیبی `(student_id, instructor_id)`. یک زبان‌آموز می‌تواند چندین مدرس را ذخیره کند و یک مدرس در لیست علاقه‌مندی‌های بسیاری از زبان‌آموزان قرار گیرد.
2. **یادداشت خصوصی و رشته‌پیام مدرس و زبان‌آموز (`users [instructor]` ↔ `users [student]`):**  
   - **جداول واسط:** `instructor_student_notes` با کلید ترکیبی `(instructor_id, student_id)` برای یادداشت محرمانه یکتای هر جفت، و `class_messages` با شاخص `(instructor_id, student_id, created_at)` برای تاریخچه گفتگوی دوجانبه.

---

# بخش د: جداول امنیتی و مدیریتی (Part D: Security & Management Tables)

1. **مدیریت کاربران و کنترل دسترسی (RBAC — `users` و `role_permissions`):**
   - در پیاده‌سازی فعلی، مدل RBAC از طریق ستون `users.role` (`student` | `instructor` | `admin`) و میدل‌ور `requireRole(...)` پیاده‌سازی شده است.
   - برای مستندسازی صریح مجوزها و مقیاس‌پذیری آینده، جدول `role_permissions` نیز تعریف شده است تا هر نقش مجموعه‌ای از کدهای مجوز (`permission_code`) مشخص (مانند `instructor:approve`، `attendance:correct_audited`، `settings:write`) را در خود نگه دارد.
   - رمزهای عبور منحصراً به‌صورت هش `bcrypt` در `hashed_password` ذخیره می‌شوند و وضعیت `is_active` امکان تعلیق فوری بدون حذف سوابق مالی و آموزشی را فراهم می‌کند.

2. **لاگ ممیزی تغییرناپذیر (`audit_logs`):**
   - بر اساس نیازمندی `FR-S-13`، تمام کنش‌های حساس (تأیید/رد مدرس، تغییر وضعیت کاربر، اصلاح حضوروغیاب، لغو مدیریتی کلاس، بازبینی نظر، تغییر تنظیمات و درخواست بازیابی رمز) در `audit_logs` ثبت می‌شوند.
   - این جدول به‌صورت **Append-Only** طراحی شده و علاوه بر `actor_id`، ایمیل و نقش لحظه‌ای عامل (`actor_email`, `actor_role`) و تصویر قبل/بعد (`before_state`, `after_state`) و `reason` را نگهداری می‌کند.

3. **پیکربندی کلید-مقدار و حفاظت اسرار (`settings`):**
   - تمام تنظیمات ۴ گانه فعلی (`platformSettings`، `smtpSettings`، `paymentSettings` و `policyRetentionSettings`) در یک جدول منعطف `settings` مبتنی بر `(setting_key, category, setting_value, is_secret)` مدل‌سازی شده‌اند.
   - رکوردهای دارای `is_secret = TRUE` (نظیر رمز SMTP و `secret_key` / `webhook_secret` درگاه پرداخت) در لایه سرویس پیش از ارسال به مرورگر ماسک می‌شوند و هر تغییر توسط مدیر در `audit_logs` ثبت می‌گردد.

---

# بخش هـ: شاخص‌ها و محدودیت‌ها (Part E: Indexes & Constraints)

### ۱. شاخص‌های کلیدی کارایی (Performance Indexes)
| جدول | نام شاخص پیشنهادی | ستون‌های شاخص | هدف و کاربرد |
|---|---|---|---|
| `users` | `idx_users_email` | `(email)` — Unique | جستجوی سریع هنگام ورود (`/auth/login`) و جلوگیری از تکرار ایمیل |
| `users` | `idx_users_role_active` | `(role, is_active)` | فیلتر کاربران در پنل مدیر و شمارش نقش‌ها |
| `instructor_profiles` | `idx_inst_approved` | `(is_approved, hourly_rate)` | جستجو و کشف مدرسان تأییدشده با فیلتر سقف قیمت |
| `availability_slots` | `idx_slots_inst_start` | `(instructor_id, start_at, is_booked)` | بارگذاری تقویم زمان‌های آزاد و کشف نزدیک‌ترین اسلات |
| `bookings` | `idx_bookings_student_start` | `(student_id, start_at)` | لیست کلاس‌های پیش‌رو و گذشته زبان‌آموز |
| `bookings` | `idx_bookings_inst_status` | `(instructor_id, status, start_at)` | داشبورد کلاس‌های امروز و تقویم مدرس |
| `homeworks` | `idx_hw_student_status` | `(student_id, status, due_at)` | فیلتر تکالیف زبان‌آموز و تشخیص تکالیف سررسیدگذشته |
| `homeworks` | `idx_hw_inst_status` | `(instructor_id, status)` | صندوق تصحیح مدرس (`needs_grading`) |
| `class_messages` | `idx_msg_thread` | `(instructor_id, student_id, created_at)` | بارگذاری مرتب رشته‌پیام بین مدرس و زبان‌آموز |
| `notifications` | `idx_notif_user_unread` | `(user_id, is_read, created_at DESC)` | شمارشگر زنگوله و پاپ‌اور اعلان‌ها |
| `audit_logs` | `idx_audit_created_action` | `(created_at DESC, action, entity_type)` | فیلتر و خروجی CSV گزارش ممیزی در تنظیمات مدیر |

### ۲. محدودیت‌های یکپارچگی داده (Integrity Constraints)
- **قیدهای یکتایی (`UNIQUE`):**
  - `users(email)` — یکتایی ایمیل کاربران.
  - `availability_slots(instructor_id, start_at)` — تضمین عدم رزرو مضاعف و عدم ایجاد اسلات تکراری هم‌زمان برای یک مدرس (`ADR-012`).
  - `class_sessions(booking_id)` و `reviews(booking_id)` — حداکثر یک جلسه و یک نظر به ازای هر رزرو.
  - `taxonomy_items(kind, code)` — عدم تکرار کد واژگان در هر دسته.
  - `role_permissions(role, permission_code)` — عدم تکرار مجوز روی یک نقش.
- **قیدهای بررسی (`CHECK`):**
  - محدودیت مقادیر مجاز برای `role`، `status` رزرو/تکلیف/تیکت/بازبینی، `session_status`، `attendance`، `cefr_level` (`A1..C2`)، `skill`، `severity` و `taxonomy.kind`.
  - صحت بازه زمانی: `end_at > start_at` در `availability_slots`، `time_off_blocks` و `bookings`.
  - بازه‌های عددی: `rating BETWEEN 1 AND 5`، `score BETWEEN 0 AND 20`، `hourly_rate >= 0`، `years_of_experience >= 0` و `max_grade > 0`.
  - عدم امکان رزرو یا ثبت علاقه‌مندی کاربر با خودش: `student_id <> instructor_id`.
- **قیدهای ارجاعی (`FOREIGN KEY`):**
  - استفاده از `ON DELETE CASCADE` برای داده‌های وابسته به کاربر/والد (مانند پروفایل، اسلات، اعلان، جزوه) و `ON DELETE RESTRICT` برای حفظ زنجیره تاریخی و مالی (مانند `bookings`، `audit_logs`، `evaluations`).

---

# بخش و: نمودار موجودیت-رابطه (Part F: ERD Diagram — Mermaid.js)

```mermaid
erDiagram
    USERS {
        uuid id PK
        varchar email UK
        varchar hashed_password
        varchar role
        varchar full_name
        varchar phone_number
        varchar avatar_url
        varchar timezone
        date date_of_birth
        boolean is_active
        timestamptz created_at
    }

    STUDENT_PROFILES {
        uuid user_id PK,FK
        varchar current_level
        text learning_goal
        timestamptz updated_at
    }

    INSTRUCTOR_PROFILES {
        uuid user_id PK,FK
        text bio
        varchar short_summary
        varchar education_level
        integer years_of_experience
        integer hourly_rate
        json teaching_languages
        varchar resume_file_name
        json certifications
        boolean is_approved
        text rejection_reason
        timestamptz updated_at
    }

    INSTRUCTOR_TEACHING_HISTORY {
        uuid id PK
        uuid instructor_id FK
        varchar title
        varchar institution
        varchar period
        text description
        boolean auto_generated
    }

    STUDENT_FAVORITES {
        uuid student_id PK,FK
        uuid instructor_id PK,FK
        timestamptz created_at
    }

    INSTRUCTOR_STUDENT_NOTES {
        uuid instructor_id PK,FK
        uuid student_id PK,FK
        text note_body
        timestamptz updated_at
    }

    AVAILABILITY_SLOTS {
        uuid id PK
        uuid instructor_id FK
        timestamptz start_at
        timestamptz end_at
        boolean is_booked
        uuid booked_by_booking_id FK
    }

    TIME_OFF_BLOCKS {
        uuid id PK
        uuid instructor_id FK
        timestamptz start_at
        timestamptz end_at
        varchar reason
        timestamptz created_at
    }

    BOOKINGS {
        uuid id PK
        uuid student_id FK
        uuid instructor_id FK
        uuid slot_id FK
        timestamptz start_at
        timestamptz end_at
        boolean is_trial
        text note
        varchar status
        timestamptz created_at
    }

    CLASS_SESSIONS {
        uuid id PK
        uuid booking_id UK,FK
        varchar session_status
        varchar attendance
        text attendance_dispute_reason
        varchar join_url
        varchar recording_url
        timestamptz updated_at
    }

    CLASS_MATERIALS {
        uuid id PK
        uuid session_id FK
        varchar title
        varchar kind
        text summary
        timestamptz created_at
    }

    BOOKING_HISTORY {
        uuid id PK
        uuid booking_id FK
        varchar action
        varchar previous_value
        varchar new_value
        uuid actor_id FK
        varchar actor_email
        text reason
        timestamptz created_at
    }

    CLASS_MESSAGES {
        uuid id PK
        uuid instructor_id FK
        uuid student_id FK
        uuid sender_id FK
        varchar sender_role
        text body
        timestamptz created_at
    }

    HOMEWORK_TEMPLATES {
        uuid id PK
        uuid instructor_id FK
        varchar title
        text instructions
        varchar language
        decimal max_grade
        text rubric_notes
        timestamptz created_at
    }

    HOMEWORKS {
        uuid id PK
        uuid student_id FK
        uuid instructor_id FK
        uuid booking_id FK
        uuid template_id FK
        varchar title
        text instructions
        varchar language
        timestamptz due_at
        varchar status
        varchar attachment_name
        decimal max_grade
        timestamptz created_at
    }

    HOMEWORK_SUBMISSIONS {
        uuid id PK
        uuid homework_id FK
        uuid student_id FK
        text submission_text
        varchar submission_file_name
        timestamptz submitted_at
        decimal grade
        text feedback
        timestamptz graded_at
    }

    EVALUATIONS {
        uuid id PK
        uuid student_id FK
        uuid instructor_id FK
        uuid booking_id FK
        varchar title
        json completed_topics
        decimal score
        varchar cefr_level
        json skills
        text summary
        timestamptz created_at
    }

    WEAK_AREAS {
        uuid id PK
        uuid student_id FK
        uuid instructor_id FK
        varchar title
        varchar skill
        varchar severity
        text instructor_note
        text recommended_practice
        boolean completed
        timestamptz created_at
    }

    REVIEWS {
        uuid id PK
        uuid booking_id UK,FK
        uuid instructor_id FK
        uuid student_id FK
        smallint rating
        text comment
        varchar moderation_status
        text moderation_reason
        timestamptz moderated_at
        timestamptz created_at
    }

    REVIEW_MODERATION_REQUESTS {
        uuid id PK
        uuid review_id FK
        uuid instructor_id FK
        text reason
        varchar status
        text admin_note
        timestamptz resolved_at
        timestamptz created_at
    }

    COMPLAINTS {
        uuid id PK
        uuid user_id FK
        varchar subject
        text description
        varchar status
        text admin_reply
        text internal_note
        uuid assigned_to FK
        timestamptz responded_at
        timestamptz created_at
    }

    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        varchar title
        text message
        varchar type
        varchar link
        boolean is_read
        timestamptz created_at
    }

    TAXONOMY_ITEMS {
        uuid id PK
        varchar kind
        varchar code
        varchar label_fa
        varchar label_en
        boolean active
        timestamptz created_at
    }

    NOTIFICATION_TEMPLATES {
        varchar key PK
        varchar title_fa
        varchar title_en
        boolean channel_email
        boolean channel_in_app
        varchar subject_fa
        text body_fa
        timestamptz updated_at
    }

    SETTINGS {
        varchar setting_key PK
        varchar category
        text setting_value
        varchar value_type
        boolean is_secret
        uuid updated_by FK
        timestamptz updated_at
    }

    AUDIT_LOGS {
        uuid id PK
        uuid actor_id FK
        varchar actor_email
        varchar actor_role
        varchar action
        varchar entity_type
        varchar entity_id
        json before_state
        json after_state
        text reason
        timestamptz created_at
    }

    ROLE_PERMISSIONS {
        uuid id PK
        varchar role
        varchar permission_code
        varchar description
    }

    USERS ||--o| STUDENT_PROFILES : "has"
    USERS ||--o| INSTRUCTOR_PROFILES : "has"
    INSTRUCTOR_PROFILES ||--o{ INSTRUCTOR_TEACHING_HISTORY : "owns"
    USERS ||--o{ STUDENT_FAVORITES : "favorites"
    USERS ||--o{ INSTRUCTOR_STUDENT_NOTES : "notes"
    USERS ||--o{ AVAILABILITY_SLOTS : "publishes"
    USERS ||--o{ TIME_OFF_BLOCKS : "blocks"
    USERS ||--o{ BOOKINGS : "participates"
    AVAILABILITY_SLOTS ||--o| BOOKINGS : "reserved_by"
    BOOKINGS ||--|| CLASS_SESSIONS : "instantiates"
    CLASS_SESSIONS ||--o{ CLASS_MATERIALS : "attaches"
    BOOKINGS ||--o{ BOOKING_HISTORY : "tracks"
    USERS ||--o{ CLASS_MESSAGES : "sends"
    USERS ||--o{ HOMEWORK_TEMPLATES : "authors"
    HOMEWORK_TEMPLATES ||--o{ HOMEWORKS : "seeds"
    BOOKINGS ||--o{ HOMEWORKS : "assigns"
    HOMEWORKS ||--o{ HOMEWORK_SUBMISSIONS : "receives"
    BOOKINGS ||--o{ EVALUATIONS : "evaluates"
    USERS ||--o{ WEAK_AREAS : "records"
    BOOKINGS ||--o| REVIEWS : "reviewed_in"
    REVIEWS ||--o{ REVIEW_MODERATION_REQUESTS : "disputed_by"
    USERS ||--o{ COMPLAINTS : "files"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ SETTINGS : "updates"
    USERS ||--o{ AUDIT_LOGS : "triggers"
```

---

# بخش ز: مقیاس‌پذیری و مهاجرت بین SQLite و PostgreSQL (Part G: Scalability & Portability)

**پشتیبانی از قابلیت‌های آتی (Future Scalability):**  
این طراحی رابطه‌ای به‌گونه‌ای ماژولار تدوین شده است که بدون نیاز به تغییر ساختار جداول هسته، قابلیت‌های آتی فازهای P2 و P3 را پشتیبانی کند. جداسازی پروفایل‌های نقشی (`student_profiles` و `instructor_profiles`)، ساختار کلید-مقدار جدول `settings`، و جدول `role_permissions` امکان افزودن ساده قابلیت‌هایی نظیر درگاه پرداخت و جدول تراکنش‌ها و استردادها (`payments` / `refunds` متصل به `bookings.id`)، صف انتظار جلسات (`waitlists` متصل به `availability_slots`)، توکن‌های یک‌بارمصرف بازیابی رمز عبور (`password_reset_tokens` مطابق `FR-S-11`)، کلاس‌های گروهی (`course_enrollments`) و جدول صف کارهای پس‌زمینه (`background_jobs` طبق `ADR-007`) را با حداقل تغییر و صرفاً از طریق مهاجرت‌های افزایشی `Alembic` فراهم می‌سازد.

**پایبندی به SQL استاندارد و پرهیز از ویژگی‌های خاص SQLite / PostgreSQL (Dialect Portability طبق ADR-005):**  
برای آنکه مهاجرت از **SQLite** (محیط توسعه و تست سریع) به **PostgreSQL 16** (محیط عملیاتی و هم‌زمانی بالا) بدون تغییر کد و بدون خطاهای رفتاری انجام شود، تمامی جداول از SQL استاندارد و انواع قابل حمل (`UUID`، `VARCHAR` همراه با قید `CHECK`، `JSON` عمومی، `DECIMAL` دقیق و `UtcDateTime`) استفاده می‌کنند. به‌طور مشخص، از ویژگی‌ها و رفتارهای خاص SQLite مانند `INTEGER PRIMARY KEY AUTOINCREMENT` (تولید شناسه در لایه برنامه با `UUIDv4` انجام می‌شود)، تایپ‌لس بودن یا تکیه بر Type Affinity در مقادیر عددی/بولی (`BOOLEAN` و `DECIMAL` صریح تعریف شده‌اند)، نادیده‌گرفتن پیش‌فرض کلیدهای خارجی (`PRAGMA foreign_keys = ON` در لایه اتصال فعال می‌شود) و ذخیره تاریخ‌های بدون منطقه زمانی پرهیز شده است؛ هم‌زمان از ساختارهای انحصاری PostgreSQL نظیر `SERIAL`، `JSONB`، `ARRAY`، `ENUM` بومی، `ILIKE` و قفل‌های مشورتی (`advisory locks`) نیز اجتناب شده است تا رفتار قیدهای یکتایی (مانند قفل دوگانه اسلات در `ADR-012`) و کوئری‌های مخازن داده در هر دو موتور کاملاً یکسان باقی بماند.

