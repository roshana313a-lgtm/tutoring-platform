# گزارش بررسی مهندسی نرم‌افزار، باگ‌ها و بهبودهای UI/UX (`task.md`)

این سند نتیجه بررسی جامع کدبیس (Backend: `server.ts`, `server/store.ts`, `backend/*` — Frontend: `Vue 3`, `Pinia`, `Vue Router`, `i18n`, `theme.css`) و تست زنده تمامی نقش‌ها (**زبان‌آموز / Student**، **مدرس / Instructor**، **مدیر / Admin** و **مدیر آموزشی / Multi-Role Academic Manager**) در حالت‌های دسکتاپ (`1440×900`)، موبایل (`390×844`) و دو زبان **فارسی (RTL)** و **انگلیسی (LTR)** است.

---

## ۱. خلاصه نتایج بررسی و تست زنده نقش‌ها

| نقش | حساب تست‌شده | وضعیت جریان‌های اصلی | مهم‌ترین یافته‌ها |
|---|---|---|---|
| **Student** (`زبان‌آموز`) | `student@institute.com` | ورود، جستجو/مقایسه اساتید، جزئیات مدرس و ثبت‌نام ترمی، کلاس‌ها، تکالیف، پیشرفت، تیکت پشتیبانی | عدم اعمال `min_cancellation_hours` و `booking_horizon_days` و `late_submission_policy`؛ نبود بررسی تداخل بازه‌ای (overlap) در `hasStudentBookingConflict`؛ اجازه تکمیل جلسات لغوشده؛ سرریز افقی در موبایل (`539px > 390px`)؛ باگ جهت و `left` فیزیکی در `StudentProgressPage` و `InstructorDetailPage`؛ علامت `٪` سخت‌کدشده در حالت انگلیسی |
| **Instructor** (`مدرس تأییدشده` و `در انتظار`) | `sara@institute.com` و `nima@institute.com` | داشبورد، مدیریت کلاس و تقویم، تعریف ترم، پرونده دانشجویان، صندوق تصحیح تکالیف، ارزیابی‌ها و درآمد | نمایش کلید خام شکسته `profile.languageOptions.انگلیسی` در صفحه تکالیف مدرس به‌علت ناهم‌خوانی زبان فارسی در `seed.ts`؛ محاسبه ناهماهنگ درآمد با Admin Analytics؛ نداشتن اعتبارسنجی `cancelled_by_admin` هنگام تکمیل کلاس؛ سرریز موبایل در Topbar؛ `/۲۰` و `/۵` سخت‌کدشده در ارزیابی‌ها |
| **Admin** (`مدیر کل`) | `admin@institute.com` | داشبورد، تأیید/رد مدرسان، مدیریت کاربران، ماتریس RBAC، کیفیت خدمات و آنالیتیکس، شکایات، تنظیمات و Audit Log | **لودینگ بی‌نهایت در `AdminDashboard.vue`** وقتی مدرسی نباشد (`instructors.length === 0`)؛ نبود ترجمه انگلیسی در ده‌ها بخش از `AdminSettingsPage` (۹۳ خط فارسی)، `ServiceQualityPage` (۷۷ خط)، `UserManagementPage` (۳۴ خط)، `ManageInstructorsPage` (۲۹ خط) و `ComplaintsPage` (۸ خط)؛ ناهماهنگی فرمول درآمد بین ۴ endpoint مختلف |
| **Academic Manager / Multi-Role** (`چندنقشی`) | `amir@institute.com` (`instructor` + `academic_manager`) | ورود و هدایت به داشبورد، منوی جانبی ترکیبی، صفحه پروفایل، دسترسی به صفحات مجاز بدون دسترسی مالی | **`LoginPage.vue`** به اشتباه از `auth.user.role` استفاده می‌کند و کاربر `instructor + academic_manager` را به‌جای `/dashboard/admin` به `/dashboard/instructor` می‌فرستد؛ **`ProfilePage.vue`** فقط `auth.user.role` و `v-else-if` می‌بیند و نقش دوم و بخش‌های پروفایل مربوطه را نمایش نمی‌دهد؛ **`ClassesRouteView.vue`** بدون سوئیچ نقش برای `student + instructor`؛ **`UserManagementPage.vue`** دکمه‌های ایجاد مدیر و ویرایش/مسدودسازی را برای نقش فقط‌خواندنی (`admin:users:view`) مخفی نمی‌کند |

---

## ۲. لیست کامل تغییرات و اصلاحات مورد نیاز (اولوی‌بندی‌شده)

### 🔴 P0 — باگ‌های بحرانی منطقی، امنیتی، همزمانی و داده

- [x] **P0-1. رفع باگ کلید خام ترجمه زبان در تکالیف مدرس (`profile.languageOptions.انگلیسی`)**
  - **علت:** در `backend/seed.ts` فیلد `language` تکالیف با مقدار فارسی `'انگلیسی'` ذخیره شده، ولی در `frontend/src/features/instructor/pages/InstructorHomeworkPage.vue` مستقیماً `t('profile.languageOptions.' + hw.language)` فراخوانی می‌شود که فقط کلیدهای انگلیسی (`english`, `french`, ...) را می‌شناسد.
  - **راه‌حل:** افزودن helper نرمال‌سازی زبان در `InstructorHomeworkPage.vue` (و/یا پشتیبانی دوطرفه در `seed.ts`) تا مقادیر فارسی یا انگلیسی بدون خطای کلید ترجمه شوند.

- [x] **P0-2. رفع لودینگ بی‌نهایت و متن سخت‌کدشده در `AdminDashboard.vue`**
  - **فایل:** `frontend/src/features/dashboard/pages/AdminDashboard.vue` (خط ۷۴۱ و خطوط ۵۶۸/۵۷۸)
  - **علت:** شرط `v-if="usersLoading || instructors.length === 0"` باعث می‌شود در نبود مدرس یا خطای دریافت، وضعیت لودینگ (`timeline-loading`) هرگز بسته نشود. همچنین `aria-label="بازه زمانی نمودار"` و `{{ days }} روز` بدون i18n است.

- [x] **P0-3. رفع Race Condition در رزرو کلاس تک‌جلسه‌ای و بررسی تداخل بازه‌ای (Interval Overlap)**
  - **فایل‌ها:** `server.ts` (`POST /api/v1/student/bookings`, `PATCH /reschedule`) و `server/store.ts` (`hasStudentBookingConflict`)
  - **علت:**
    1. بررسی `slot.is_booked` و اجرای `updateSlotBooking` + `insertBooking` داخل تراکنش اتمیک نیست و دو درخواست همزمان می‌توانند یک اسلات را دوبار رزرو کنند.
    2. `hasStudentBookingConflict` تنها تساوی دقیق `start_at = ?` را چک می‌کند و تداخل جلسات ۴۵/۶۰/۹۰ دقیقه‌ای را نمی‌گیرد (`start_at < endAt AND end_at > startAt`).

- [x] **P0-4. اعمال سیاست‌های واقعی مؤسسه در رزرو، لغو، تغییر زمان و ارسال تکلیف**
  - **فایل:** `server.ts`
  - **موارد ناقص:**
    1. اعمال `min_cancellation_hours` از `settings` در `PATCH /student/bookings/:id/cancel` و `PATCH /student/bookings/:id/reschedule` (خطوط ۱۵۸۲–۱۶۵۹).
    2. اعمال `booking_horizon_days` از `policy_retention` در رزرو کلاس جدید و تغییر زمان (`reschedule`).
    3. جلوگیری از تغییر زمان (`reschedule`) به اسلات منقضی‌شده، اسلات دارای تداخل با کلاس دیگر زبان‌آموز، یا اسلات داخل `time_off_blocks` و ثبت تغییر در `booking_history`.
    4. اعمال `late_submission_policy === 'block_after_deadline'` در `POST /api/v1/student/homework/:id/submit`.
    5. جلوگیری از تکمیل کلاس‌های لغوشده یا غایب (`cancelled_*`, `no_show_*`) در `student/bookings/:id/complete` و `instructor/bookings/:id/complete`، و جلوگیری از لغو مجدد کلاس‌های از پیش لغوشده در `cancel`.

- [x] **P0-5. یکسان‌سازی فرمول محاسبه درآمد و کمیسیون در ۴ endpoint مختلف**
  - **فایل:** `server.ts` (`/api/v1/dashboard/admin/stats`, `/api/v1/admin/analytics/summary`, `/api/v1/dashboard/instructor/stats`, `/api/v1/instructor/reviews`, `/api/v1/admin/export/revenue`)
  - **علت:** برخی نقاط مدت جلسه (`durationHours`) را ضرب می‌کنند و جلسه آزمایشی (`is_trial`) را حساب می‌کنند، و برخی دیگر `is_trial` را حذف کرده و فقط `hourly_rate` را جمع می‌زنند (و درآمد پکیج‌های ترمی نیز باید شفاف و سازگار باشد). تعریف helper مشترک محاسبه درآمد جلسات تکمیل‌شده در backend.

---

### 🟠 P1 — باگ‌های RBAC، چندنقشی (Multi-Role) و روتینگ

- [x] **P1-1. اصلاح هدایت پس از ورود برای کاربران چندنقشی در `LoginPage.vue`**
  - **فایل:** `frontend/src/features/auth/pages/LoginPage.vue` (خط ۱۰۰)
  - **علت:** استفاده از `dashboardLocation(auth.user?.role)` به جای `dashboardRouteNameForUser(auth.user)` باعث می‌شود کاربر با نقش‌های `instructor + academic_manager` به داشبورد مدرس هدایت شود.

- [x] **P1-2. اصلاح کامل پشتیبانی چندنقشی در `ProfilePage.vue` و `ClassesRouteView.vue`**
  - **فایل‌ها:** `frontend/src/features/profile/pages/ProfilePage.vue`, `frontend/src/features/dashboard/pages/ClassesRouteView.vue`
  - **علت:**
    - `ProfilePage.vue` تنها `auth.user?.role` و `v-else-if="isInstructor"` را بررسی می‌کند و برای کاربر چندنقشی فقط یک نقش و یک بخش اطلاعاتی را نمایش می‌دهد.
    - `ClassesRouteView.vue` برای کاربر `student + instructor` همیشه نمای مدرس را قفل می‌کند و امکان سوئیچ به کلاس‌های زبان‌آموز را ندارد.

- [x] **P1-3. کنترل دسترسی دقیق در `UserManagementPage.vue` و ایمنی مسیرها در `router/index.ts`**
  - **فایل‌ها:** `frontend/src/features/admin/pages/UserManagementPage.vue`, `frontend/src/router/index.ts`
  - **علت:**
    - نقش `academic_manager` دارای مجوز `admin:users:view` است ولی `admin:users:manage` ندارد؛ بنابراین دکمه‌های «افزودن مدیر جدید»، «مدیریت نقش‌ها»، «ویرایش» و «مسدود/فعال» باید فقط در صورت داشتن مجوز مربوطه (`auth.hasPermission('admin:users:manage')` / `'admin:roles:manage'`) نمایش داده شوند تا با 403 روبه‌رو نشود.
    - افزودن redirect مسیر `/dashboard/admin/instructors` -> `{ name: 'dashboard-manage-instructors' }` در `router/index.ts` و جلوگیری از لوپ ریدایرکت در `dashboardRouteNameForUser` برای نقش‌های سفارشی.

- [x] **P1-4. رفع اخطار Vue `Invalid prop: type check failed for prop "modelValue"` در `BaseInput.vue` و درخواست 401 غیرضروری اعلان‌ها**
  - **فایل‌ها:** `frontend/src/features/auth/components/BaseInput.vue`, `frontend/src/features/dashboard/components/DashboardLayout.vue`
  - **علت:** نبود `withDefaults(..., { modelValue: '' })` در `BaseInput.vue` و شرط `if (!auth.token)` در `loadNotifications()`.

- [x] **P1-5. سخت‌گیری اعتبارسنجی آپلود رزومه و مسیر ضبط غیرواقعی کلاس**
  - **فایل:** `server.ts` (`POST /api/v1/uploads/resume`, completion `recording_url`)
  - **علت:** تکیه بر پسوند فایل هنگام `application/octet-stream` و تولید خودکار لینک `recording_url: /media/recordings/...mp4` برای فایلی که روی دیسک وجود ندارد (باید تنها در صورت آپلود/ثبت واقعی توسط مدرس ذخیره شود یا در UI با بررسی ایمن مدیریت شود).

---

### 🟡 P2 — بهبودهای UI/UX، طراحی واکنش‌گرا (Responsive)، جهت RTL/LTR و بومی‌سازی (i18n)

- [x] **P2-1. رفع کامل سرریز افقی موبایل (`539px > 390px`) و بهبود ناوبری موبایل در `DashboardLayout.vue`**
  - **فایل:** `frontend/src/features/dashboard/components/DashboardLayout.vue`
  - **علت:** `.topbar-actions` در عرض زیر `900px` wrap نمی‌شود (`width: 521px`) و باعث اسکرول افقی در کل صفحات پنل می‌شود. همچنین در عرض زیر `600px` دکمه خروج مخفی می‌شود و `.notifications-popover` / `.search-popover` عرض ثابت دارند؛ علاوه بر این در دسکتاپ با ۱۲ لینک چندنقشی، `.sidebar` نیاز به `overflow-y: auto` دارد.
  - **بهبود UX:** افزودن منوی کشویی موبایل (Mobile Drawer) یا نوار فشرده منظم با قابلیت دسترسی سریع به خروج و تنظیمات، `flex-wrap: wrap; max-width: 100%` روی `.topbar-actions` و واکنش‌گرا کردن Popoverها (`width: min(330px, calc(100vw - 24px))`).

- [x] **P2-2. تبدیل ویژگی‌های فیزیکی CSS به Logical Properties برای تطابق کامل RTL و LTR**
  - **فایل‌ها:** `DashboardLayout.vue`, `BaseInput.vue`, `StudentProgressPage.vue`, `InstructorDetailPage.vue`, `AdminSettingsPage.vue`, `InstructorDiscoveryPage.vue`
  - **موارد:**
    - `DashboardLayout.vue`: تبدیل `right: 5px` به `inset-inline-start: 5px`، `right: -3px` به `inset-inline-end: -3px`، `text-align: right` به `text-align: start`، و انطباق `translateX` در حالت `ltr`.
    - `BaseInput.vue`: تبدیل `.eye-button { left: 10px }` به `inset-inline-end: 10px` و `text-align: start`.
    - `StudentProgressPage.vue`: تبدیل `.kpi-icon { left: 20px }` به `inset-inline-end: 20px`.
    - `InstructorDetailPage.vue`: چرخش مناسب آیکون بازگشت (`ArrowRight` / `ArrowLeft`) در حالت `ltr`.

- [x] **P2-3. یکپارچه‌سازی زبان انگلیسی (i18n) و حذف متن‌های فارسی سخت‌کدشده**
  - **فایل‌ها و حجم متون سخت‌کدشده شناسایی‌شده:**
    - `AdminSettingsPage.vue` (~۹۳ خط فارسی سخت‌کدشده در Workspaces: تاکسونومی، SMTP/پرداخت، قالب‌ها، سیاست‌ها، لاگ ممیزی)
    - `ServiceQualityPage.vue` (~۷۷ خط فارسی سخت‌کدشده در تب‌های نظارت بر کلاس، نظرات، آنالیتیکس و سلامت سیستم)
    - `UserManagementPage.vue` (~۳۴ خط فارسی در فیلترها، مودال ایجاد مدیر و کشوی ویرایش)
    - `ManageInstructorsPage.vue` (~۲۹ خط فارسی در جستجو، صفحه‌بندی و کشوی پرونده مدرس)
    - `ProfilePage.vue` (~۱۳ خط فارسی در وضعیت تأیید مدرس و تاریخچه)
    - `ComplaintsPage.vue` (~۸ خط فارسی)، `InstructorDiscoveryPage.vue` (~۷ خط فارسی + جداکننده `'، '`)، `AdminDashboard.vue` (بازه نمودار و `روز`)، `StudentDashboard.vue` (`٪`)، `InstructorDashboard.vue` (`'، '`)، `InstructorEvaluationsPage.vue` (`/۲۰`, `/۵`)، `ToastContainer.vue` (`aria-label="بستن"`).

- [x] **P2-4. ارتقای ثبات بصری Cedar Green و استاندارد `frontend-design` (کاهش قرص‌های افراطی `999px` و بهبود هدر صفحات)**
  - **بهبودهای UX:**
    - اعمال ظاهر یکدست Cedar Green روی هدر `ProfilePage.vue` و صفحات داخلی مهم (پس‌زمینه نرم `--primary-light` / `--primary-surface` و حاشیه ظریف `--primary-border`).
    - اصلاح `border-radius: 999px` در برچسب‌های وضعیت/فیلتر به `8px`–`10px` مطابق دیسیپلین طراحی داشبورد SaaS (حفظ `50%` فقط برای آواتار و نشانگر عددی کوچک).
    - افزودن قابلیت سوئیچ مستقیم نقش در `ClassesRouteView.vue` برای کاربران چندنقشی (`student` + `instructor`) و نمایش چندنقشی کامل در `ProfilePage.vue`.

---

### 🔵 P3 — بهبودهای معماری و توسعه آتی (Backlog)

- [ ] **P3-1. تکمیل درگاه پرداخت واقعی و تسویه حساب مدرسان (Wallet / Payout Ledger)**
  - در حال حاضر پرداخت بسته‌های ترمی شبیه‌سازی‌شده (`PAY-...`) است و درخواست/تسویه برداشت مدرسان وجود ندارد.
- [ ] **P3-2. ارتقای کلاس آنلاین از لینک شبیه‌سازی‌شده به WebRTC / Jitsi / LiveKit واقعی + ضبط واقعی**
  - هم‌اکنون `join_url` یک آدرس نمایشی است و `recording_url` به‌صورت خودکار به فایل ناموجود ارجاع می‌دهد.
- [ ] **P3-3. تفکیک فایل‌های Backend (`server.ts`) به روترهای ماژولار (`auth`, `student`, `instructor`, `admin`, `packages`)**
  - فایل `server.ts` به ۴۱۴۳ خط رسیده و برای نگهداری بلندمدت بهتر است به ماژول‌های مجزا تقسیم شود (یا در مهاجرت به FastAPI طبق `AGENTS.md`).
- [ ] **P3-4. افزودن CSRF Protection / Rate Limiting کامل روی تمامی مسیرهای حساس و پاکسازی دوره‌ای Audit/Notifications طبق Retention Settings**
  - تنظیمات `retention_audit_days` و `retention_recordings_days` در UI ذخیره می‌شوند اما هنوز Scheduled Job برای پاکسازی خودکار ندارند.
