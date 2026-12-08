# سند جامع طرح آزمون نرم‌افزار (Software Test Plan)

**نام پروژه:** سامانه آموزش آنلاین زبان مؤسسه آموزشی  
**مسیر فایل:** `docs/test-plan.md`  
**استانداردهای مرجع:** `AGENTS.md` (بخش Development Workflow & TDD)، `docs/requirements/SRS.md`، `docs/user-journey.md` و `docs/role-permission-matrix.md`  
**محدوده فنی:** Frontend (`Vue 3` + `TypeScript` + `Pinia` + `Vue Router`)، Backend (`Express 4` + `better-sqlite3` SQLite + `JWT` + `Dynamic RBAC`)

---

## ۱. استراتژی آزمون (Testing Strategy)

برای تضمین صحت عملکرد منطق کسب‌وکار، امنیت کنترل دسترسی (RBAC)، پایداری ذخیره‌سازی داده در SQLite و یکپارچگی جریان‌های کاربری در نقش‌های **زبان‌آموز (`student`)**، **مدرس (`instructor`)**، **مدیر کل (`admin`)** و **مدیر آموزشی (`academic_manager`)**، از یک هرم آزمون سه‌لایه (3-Layer Testing Pyramid) استفاده می‌شود:

### ۱.۱ آزمون واحد و کامپوننت (Unit & Component Testing — `Vitest`)
- **ابزارها:** `Vitest 2.1` به‌همراه `@vue/test-utils` و محیط شبیه‌سازی DOM (`happy-dom`).
- **پیکربندی:** فایل `frontend/vite.config.ts` و راه‌اندازی پایه در `frontend/tests/setup.ts`.
- **اهداف:**
  - بررسی ایزوله کامپوننت‌های Vue، ویوها، استورهای `Pinia` (`useAuthStore`)، توابع کمکی مسیریابی (`dashboardRouteNameForUser`) و لایه‌های کلاینت API.
  - اعتبارسنجی قواعد فرم‌ها (`zod` و `vee-validate`)، منطق نمایش نقش‌ها و مجوزها، دو‌زبانه‌سازی (`vue-i18n` با پشتیبانی RTL فارسی و LTR انگلیسی) و رفتار مودال‌ها/بنرها.
  - اجرای سریع و قطعی بدون نیاز به مرورگر واقعی یا سرور خارجی (با Stub/Mock لایه شبکه در تست‌های واحد).

### ۱.۲ آزمون یکپارچه‌سازی (Integration Testing)
- **لایه Frontend (Router + Store + Component Integration):**
  - بررسی تعامل هم‌زمان `Vue Router`، گاردهای احراز هویت و دسترسی (`authGuard` و `beforeEach`)، استور `Pinia` و کامپوننت‌های داشبورد (مانند `DashboardLayout` و `RoleManagementPage`) برای اطمینان از هدایت صحیح نقش‌ها و فیلترشدن منوها بر اساس `roles` و `permissions`.
- **لایه Backend & Persistence (Express API + Middleware + SQLite):**
  - اعتبارسنجی زنجیره کامل درخواست در `server.ts`: احراز هویت `JWT` (`requireAuth`)، میدل‌ور کنترل مجوز پویا (`checkPermission`)، اعتبارسنجی ورودی‌ها با `Zod`، و اجرای تراکنش‌ها و Prepared Statements در `server/store.ts` روی دیتابیس `better-sqlite3` (`backend/db.ts`).
  - در اجرای آزمون‌های E2E، سرور واقعی Express روی پورت اختصاصی `3100` همراه با دیتابیس واقعی و ایزوله `backend/e2e-test.sqlite` بالا می‌آید تا کل زنجیره Frontend ↔ API ↔ RBAC ↔ SQLite به‌صورت یکپارچه آزموده شود.

### ۱.۳ آزمون سرتاسری (End-to-End Testing — `Playwright`)
- **ابزارها:** `@playwright/test 1.65` با موتور مرورگر واقعی **Chromium** (حالت Headless).
- **پیکربندی:** فایل `playwright.config.ts` که به‌صورت خودکار پیش از اجرای تست‌ها دیتابیس موقت `backend/e2e-test.sqlite` را بازسازی و Seed می‌کند، سرور `tsx server.ts` را روی `http://127.0.0.1:3100` راه‌اندازی می‌کند و از `health` endpoint اطمینان می‌یابد (`workers: 1` برای حفظ ترتیب و ایزوله‌سازی).
- **اهداف:**
  - شبیه‌سازی دقیق رفتار کاربر واقعی در مرورگر از ورود (`Login`) تا انجام عملیات کلیدی، مشاهده بازخوردهای UI، و بررسی ماندگاری داده‌ها (Persistence) پس از بارگذاری مجدد صفحه (`page.reload()`).
  - تضمین عدم وجود خطای رگرسیون در مسیرهای بحرانی هر سه نقش و مرزهای امنیتی بین نقش‌ها.

---

## ۲. پوشش آزمون‌های واحد (Unit Test Coverage — ۱۷۵ تست در ۲۵ فایل)

مجموع **۱۷۵ آزمون واحد و کامپوننت** در مسیر `frontend/tests/unit/` قرار دارند و حوزه‌های زیر را پوشش می‌دهند:

| حوزه عملکردی | فایل‌های تست مرتبط | تعداد تست | موارد تحت پوشش (Coverage Scope) |
| :--- | :--- | :---: | :--- |
| **احراز هویت و گاردهای مسیر (Auth & Guards)** | `auth.api.test.ts` (8)، `auth.store.test.ts` (4)، `auth.guard.test.ts` (2)، `audit.fixes.test.ts` (5) | **۱۹** | قراردادهای API ورود/ثبت‌نام، ذخیره‌سازی توکن و پروفایل در `useAuthStore`، جلوگیری از دسترسی ناشناس در `authGuard`، تطابق رمز عبور و تکرار آن در ثبت‌نام، مودال فراموشی رمز عبور و اعلان شبکه‌های اجتماعی. |
| **کنترل دسترسی چندنقشی (Dynamic RBAC)** | `rbac.test.ts` (3) | **۳** | توابع `hasRole`، `hasAnyRole` و `hasPermission` با پشتیبانی سازگاری عقب‌رو (Backward Compatibility)، تخصیص چند نقش هم‌زمان به کاربر، ساخت نقش سفارشی و ویرایش ماتریس مجوزها در `RoleManagementPage.vue`. |
| **داشبوردها، طراحی SaaS و نوار کناری (Dashboards & UI)** | `dashboard.roles.test.ts` (10)، `dashboard.sidebar.test.ts` (5)، `dashboard.realdata.test.ts` (11)، `dashboard.redesign.test.ts` (3)، `dashboard.profile-banner.test.ts` (10) | **۳۹** | هدایت مبتنی بر نقش (`dashboardRouteNameForUser`)، فیلتر منوی کناری بر اساس نقش/مجوز، نمایش آمار واقعی API در داشبورد مدیر، نمودارها و کارت‌های طراحی SaaS، و بنر تکمیل پروفایل در داشبوردها. |
| **پنل مدیر و مدیریت کلان (Admin Panel & Oversight)** | `admin.command-center.test.ts` (11)، `admin.complete.test.ts` (6)، `admin.pages.test.ts` (11)، `admin.panel.test.ts` (8)، `admin.settings.test.ts` (11) | **۴۷** | مرکز فرماندهی ادمین و هشدار مدرسان در انتظار تأیید، نظارت بر کیفیت خدمات و کلاس‌ها، مدیریت کاربران و ایجاد ادمین جدید، تنظیمات مالی/درگاه/نگهداری و سیاست‌های Retention، و ممیزی گزارش‌ها. |
| **فرآیندهای مدرس (Instructor Flows)** | `instructor.approval.test.ts` (5)، `instructor.discovery.test.ts` (9)، `instructor.panel.test.ts` (5) | **۱۹** | لینک مستقیم بررسی مدرسان در انتظار تأیید، جستجو/فیلتر/مقایسه مدرسان تأییدشده، صفحه جزئیات مدرس و تقویم بازه‌های آزاد، مدیریت کلاس‌ها و نمره‌دهی تکالیف در پنل مدرس. |
| **فرآیندهای زبان‌آموز (Student Panel)** | `student.panel.test.ts` (9) | **۹** | مدیریت کلاس‌های زبان‌آموز، ارسال تکلیف، پیگیری پیشرفت تحصیلی و مشاهده بازخورد و نمرات. |
| **پروفایل کاربری و سوابق تحصیلی (Profile & Education)** | `profile.display.test.ts` (5)، `profile.education.test.ts` (4)، `profile.page.test.ts` (12) | **۲۱** | نمایش آواتار و حرف اول نام در نبود تصویر، به‌روزرسانی آنی آواتار در هدر، فرم سوابق تحصیلی/تخصصی و اعتبارسنجی ویرایش پروفایل. |
| **پشتیبانی، شکایات، چندزبانه‌سازی و کامپوننت پایه** | `support.complaints.test.ts` (10)، `i18n.test.ts` (4)، `BaseBanner.test.ts` (4) | **۱۸** | ثبت تیکت پشتیبانی و کشوی بررسی شکایات، تغییر زبان فارسی (`RTL`) ↔ انگلیسی (`LTR`) و کلیدهای ترجمه، و حالت‌های نمایشی کامپوننت `BaseBanner`. |
| **جمع کل آزمون‌های واحد** | **۲۵ فایل تست** | **۱۷۵** | **پوشش جامع منطق کلاینت، فرم‌ها، RBAC و رابط کاربری** |

---

## ۳. سناریوهای آزمون سرتاسری (E2E Test Scenarios — ۱۰ سناریو در ۴ فایل)

تمامی **۱۰ سناریوی E2E** در پوشه `e2e/tests/` تعریف شده‌اند و با دیتابیس واقعی SQLite (`backend/e2e-test.sqlite`) اجرا می‌شوند:

### ۳.۱ سناریوهای احراز هویت و گاردهای امنیتی (`e2e/tests/auth-and-guards.spec.ts`)
1. **اعتبارسنجی ثبت‌نام و اعلان ورود اجتماعی (`Register confirms matching password and surfaces social notice`)**
   - ورود مقادیر نامتطابق برای رمز عبور و تکرار آن در `/register` و اطمینان از جلوگیری از ارسال فرم و نمایش پیام خطای فارسی؛ بررسی نمایش پیام راهنما با کلیک روی دکمه ورود اجتماعی.
2. **بازیابی رمز عبور و دسترسی‌پذیری مودال (`Login forgot-password modal submits request and closes on Escape`)**
   - باز کردن مودال فراموشی رمز عبور از `/login`، ثبت درخواست بازیابی با ایمیل معتبر (`student@institute.com`)، مشاهده بنر موفقیت و بستن مودال با کلید `Escape`.
3. **کنترل مرزهای دسترسی بین نقش‌ها (`Cross-role routes enforce Student and Instructor access boundaries`)**
   - ورود با حساب زبان‌آموز (`student@institute.com`) و تلاش برای دسترسی به `/dashboard/admin`، `/dashboard/instructor` و مسیر ناشناس `/dashboard/unknown-route` و اطمینان از بازگرداندن خودکار به `/dashboard/student`.
   - خروج امن (`logout`)، ورود با حساب مدرس (`sara@institute.com`) و اطمینان از مسدود شدن دسترسی به `/dashboard/admin` و هدایت به `/dashboard/instructor`.

### ۳.۲ سناریوهای جریان کاربری زبان‌آموز (`e2e/tests/student.spec.ts`)
4. **جستجوی مدرس تا رزرو کلاس (`Login → Discovery → View Instructor → Book Class`)**
   - ورود زبان‌آموز، رفتن به `/dashboard/student/discover`، انتخاب پروفایل «سارا کریمی»، مشاهده تقویم بازه‌های آزاد (`availability-calendar`)، انتخاب اولین اسلات آزاد، فعال‌سازی گزینه جلسه آزمایشی (`trial`)، ثبت یادداشت و نهایی‌سازی رزرو با نمایش پیام موفقیت.
5. **کلاس‌های من، پیام‌رسانی، جلسه آنلاین، ارسال تکلیف، پیشرفت و پشتیبانی (`My Classes Messaging & Session, Homework Submission, Progress & Support Ticket`)**
   - ارسال پیام مستقیم به مدرس در `/dashboard/classes`، ورود به کلاس از طریق Pre-join و تکمیل جلسه آنلاین، ارسال پاسخ تکلیف در `/dashboard/homework`، بررسی صفحه پیشرفت یادگیری (`/dashboard/progress`) و ثبت تیکت پشتیبانی همراه با مشاهده آن در تاریخچه (`/dashboard/support`).

### ۳.۳ سناریوهای جریان کاربری مدرس (`e2e/tests/instructor.spec.ts`)
6. **ورود، داشبورد مدرس و نمره‌دهی تکلیف (`Login → View Dashboard → Grade a Submission`)**
   - ورود مدرس (`sara@institute.com`)، بررسی بارگذاری اجزای داشبورد (`instructor-hero`، آمار، نمودار میله‌ای و Action Center)، ورود به `/dashboard/homework/new`، انتخاب تکلیف در انتظار نمره، ثبت نمره `19` و بازخورد متنی، و بررسی انتقال تکلیف به تب «نمره‌داده‌شده» (`Graded`).
7. **مدیریت بازه‌های آزاد، پرونده دانشجو و ارزیابی شش‌مهارتی (`Classes Availability, Student Dossier Messaging & Evaluations`)**
   - باز کردن مودال گزارش پس از جلسه در `/dashboard/classes` و افزودن بازه زمانی آزاد جدید در تقویم؛ باز کردن پرونده دانشجو در `/dashboard/students` و ارسال پیام؛ ثبت ارزیابی جدید در `/dashboard/evaluations` و بررسی تب نظرات.

### ۳.۴ سناریوهای جریان کاربری مدیر و RBAC (`e2e/tests/admin.spec.ts`)
8. **ورود مدیر و تأیید مدرس در انتظار (`Login → Manage Instructors → Approve an Instructor`)**
   - ورود مدیر کل (`admin@institute.com`)، مراجعه به `/dashboard/manage-instructors`، فیلتر کردن مدرسان در انتظار (`Pending`)، تأیید مدرس («نیما توسلی») و تأیید انتقال نام او به لیست «تأییدشده» (`Approved`).
9. **نظارت بر کیفیت خدمات، کشوی شکایات و مدیریت کاربران (`Service Quality Oversight, Complaints Drawer & User Management Modals`)**
   - بررسی خودکار جدول رزروها و مودال اصلاح حضوروغیاب و تب‌های نظرات و سلامت سیستم در `/dashboard/quality`؛ بررسی لیست شکایات و باز/بسته‌شدن کشوی جزئیات در `/dashboard/admin/complaints`؛ فیلتر کردن کاربران بر اساس نقش و مودال ایجاد ادمین در `/dashboard/admin/users`.
10. **مدیریت نقش‌ها و ماندگاری چندنقشی در SQLite (`Role Management: assign multiple roles to a user and persist across reload in SQLite`)**
    - مراجعه به `/dashboard/admin/roles`، افزودن نقش `academic_manager` در کنار `instructor` به کاربر `sara@institute.com`، اجرای `page.reload()` و اطمینان از ماندگاری هر دو نشان نقش در دیتابیس SQLite، بازگرداندن نقش به حالت پایه برای حفظ ایزوله‌سازی تست‌ها، و ایجاد نقش سفارشی جدید (`quality_auditor` / «ناظر کیفیت») بدون تغییر کد منبع.

---

## ۴. نحوه اجرای آزمون‌ها و بررسی‌های کیفیت (How to Run Tests)

پیش از اجرای آزمون‌ها، اطمینان حاصل کنید وابستگی‌ها نصب شده‌اند (`npm install`).

### ۴.۱ اجرای آزمون‌های واحد (`Vitest`)
```bash
npm run test
```
*(معادل مستقیم دستور زیر از مسیر ریشه پروژه:)*
```bash
npm --prefix frontend run test
```

### ۴.۲ اجرای آزمون‌های سرتاسری (`Playwright E2E`)
دستور زیر به‌صورت خودکار سرور Express را با دیتابیس آزمایشی ایزوله (`backend/e2e-test.sqlite`) روی پورت `3100` راه‌اندازی کرده و تمامی ۱۰ سناریو را روی Chromium اجرا می‌کند:
```bash
npx playwright test
```
دستورات کمکی پرکاربرد هنگام توسعه و دیباگ:
```bash
# اجرای E2E با نمایش مرورگر
npx playwright test --headed

# اجرای یک فایل مشخص
npx playwright test e2e/tests/admin.spec.ts

# نمایش رابط تعاملی Playwright UI
npx playwright test --ui
```

### ۴.۳ بررسی تایپ‌اسکریپت و ساخت نسخه نهایی (`Type-Check & Build`)
```bash
# بررسی نوع داده‌ها در Backend و Frontend
npm run lint

# ساخت نسخه تولیدی Frontend و اعتبارسنجی TypeScript
npm run build
```

---

## ۵. نتایج آخرین اجرای آزمون‌ها (Current Test Results)

تمامی آزمون‌ها و بررسی‌های کیفیت در آخرین وضعیت کدبیس با موفقیت کامل پاس شده‌اند:

| نوع آزمون / بررسی | ابزار | وضعیت | نتیجه دقیق |
| :--- | :--- | :---: | :--- |
| **آزمون‌های واحد و کامپوننت** | Vitest + `@vue/test-utils` | **PASS** | **۱۷۵ تست از ۱۷۵ تست پاس شد** (در ۲۵ فایل تست) |
| **آزمون‌های سرتاسری (E2E)** | Playwright (Chromium + SQLite) | **PASS** | **۱۰ سناریو از ۱۰ سناریو پاس شد** (در ۴ فایل `spec.ts`) |
| **بررسی استاتیک و تایپ‌چک** | `tsc --noEmit` + `vue-tsc` | **PASS** | **۰ خطا** |
| **ساخت نسخه تولیدی** | `npm run build` | **PASS** | بیلد موفق بدون خطا |
