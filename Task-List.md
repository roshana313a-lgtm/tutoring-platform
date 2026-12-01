| # | Feature | SPEC | PLAN | ADR | Status |
| 1 | User authentication & role-based access | features/auth/SPEC.md | features/auth/PLAN.md | docs/adr/ADR-002-auth-strategy.md | Done |
| 2 | Instructor profile | — | — | — | Done |
| 2a | User profile completion (onboarding) | features/profile-completion/SPEC.md | features/profile-completion/PLAN.md | — | Done |
| 2b | Dashboard layout (role-based) | — | features/dashboard/PLAN.md | — | Done |
| 2c | Role-specific profile page | features/profile-page/SPEC.md | features/profile-page/PLAN.md | — | Done |
| 2d | Role-based dashboards | features/role-dashboards/SPEC.md | features/role-dashboards/PLAN.md | — | Done |
| 2e | Instructor approval (admin panel) | features/instructor-approval/SPEC.md | features/instructor-approval/PLAN.md | — | Done |
| 2f | User management & platform settings | features/admin-user-settings/SPEC.md | features/admin-user-settings/PLAN.md | — | Done |
| 2g | Real dashboard data & admin panels | — | features/role-dashboards/PLAN.md | — | Done |
| 3 | Instructor discovery & comparison | — | — | — | pending |
| 4 | Class booking & scheduling | — | — | — | pending |
| 5 | Online class sessions | — | — | — | pending |
| 6 | Payments | — | — | — | pending |
| 7 | Assignments | — | — | — | pending |
| 8 | Performance evaluation & progress tracking | — | — | — | pending |
| 9 | Admin dashboard | — | — | — | pending |
| 10 | **[MVP][UX]** Interactive Topbar Command Palette (`⌘K`), working Notification Center popover (`Bell`), user dropdown menu with mobile logout, and unified Toast notification system across all roles | — | — | — | pending |
| 11 | **[MVP][Auth/Profile]** Password reset & Forgot Password flow (`FR-S-11`), `confirmPassword` validation in Register, and exposing `bio`, `date_of_birth`, and `timezone` in `ProfilePage.vue` with a Profile Completion Progress Stepper | — | — | — | pending |
| 12 | **[MVP][Student]** Interactive side-by-side Instructor Comparison tray, advanced discovery filters (language, availability, rating, sort), and Skeleton Loaders (`FR-B-01`, `FR-B-02`) | — | — | — | pending |
| 13 | **[MVP][Student/Instructor]** Timezone-aware Weekly Availability & Time-off Calendar for instructors (`FR-P-04`, `FR-P-16`) and Sticky Booking Calendar Drawer on `InstructorDetailPage.vue` (`FR-B-04`, `FR-B-05`) | — | — | — | pending |
| 14 | **[MVP][Classes]** Real Class Sessions hub (`/dashboard/classes`) replacing `PlaceholderPage.vue`: booking requests accept/decline, pre-join device check, join-window session launch, class history, and attendance recording (`FR-B-06`, `FR-B-21`, `FR-P-05`, `FR-P-06`, `FR-P-20`, `FR-P-21`) | — | — | — | pending |
| 15 | **[MVP][Assignments]** Homework & Grading workflow replacing `/dashboard/homework` and `/dashboard/homework/new` placeholders: assignment builder with attachments, student submission upload, status badges, and split-pane grading inbox (`FR-B-07`–`FR-B-09`, `FR-P-07`, `FR-P-08`, `FR-P-22`) | — | — | — | pending |
| 16 | **[MVP][Instructor]** Instructor verification onboarding: resume/certificate upload, teaching history, live public card preview, and non-destructive rejection with recorded reason & resubmission (`FR-P-02`, `FR-P-03`, `FR-A-03`, `FR-A-05`) | — | — | — | pending |
| 17 | **[MVP][Admin]** Slide-over Instructor Verification Drawer, Admin Taxonomy Management page (languages, levels, subjects), and Admin Booking/Session Oversight view (`FR-A-04`, `FR-A-05`, `FR-A-19`) | — | — | — | pending |
| 18 | **[MVP][Admin/UX]** Table search, role/status filters, sorting, and pagination across User Management, Manage Instructors, and Complaints pages (`FR-A-01`, `FR-A-02`) | — | — | — | pending |
| 19 | **[P2][Student]** Student Progress & Evaluations dashboard replacing `/dashboard/progress` placeholder: CEFR skill roadmap, weak-area tags, attendance history & dispute request (`FR-B-11`–`FR-B-13`, `FR-B-22`) | — | — | — | pending |
| 20 | **[P2][Instructor]** Student Roster & Post-Session Evaluation flow replacing `/dashboard/students` and `/dashboard/evaluations` placeholders: student learning context, quick post-class evaluation drawer, and weak-area tagging (`FR-P-09`–`FR-P-11`) | — | — | — | pending |
| 21 | **[P2][Support]** Student/Instructor "My Tickets" history & status tracking on `SupportPage.vue`, and Admin Complaint Thread Drawer with public replies, internal notes, and assignment (`FR-B-23`, `FR-P-23`, `FR-A-20`) | — | — | — | pending |
| 22 | **[P2][Engagement]** Booking cancellation & rescheduling workflow (`FR-B-10`), post-session ratings & reviews with moderation queue (`FR-B-14`, `FR-P-12`, `FR-A-12`), class materials/recordings hub (`FR-B-16`, `FR-P-14`), and Student–Instructor messaging (`FR-B-17`, `FR-P-15`) | — | — | — | pending |
| 23 | **[P2][Payments]** Payment gateway checkout, session package purchasing, transaction invoices, and instructor earnings/commission payout dashboard (`FR-B-15`, `FR-A-08`, `FR-A-09`, `FR-A-11`) | — | — | — | pending |
| 24 | **[P2][Admin/Governance]** Audit Log viewer (`FR-A-15`), Admin account creation (`FR-A-06`), SMTP & notification template configuration (`FR-A-07`, `FR-A-13`), attendance correction with audit (`FR-A-21`), and real backend health/queue metrics (`FR-A-14`) | — | — | — | pending |
| 25 | **[P3][Growth]** Favorite instructors & availability alerts (`FR-B-18`), class waitlists (`FR-B-19`), and recommended practice exercises linked to weak areas (`FR-B-20`) | — | — | — | pending |
| 26 | **[P3][Productivity/Analytics]** Reusable homework templates & grading rubrics (`FR-P-17`), grade/evaluation exports (`FR-P-18`), review correction workflow (`FR-P-19`), and Admin date-range analytics & CSV report exports (`FR-A-16`) | — | — | — | pending |
