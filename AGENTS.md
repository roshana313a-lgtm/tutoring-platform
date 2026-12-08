# AGENTS.md

> **Read this file before doing anything in this repository.**
> This document is the single source of truth for how software is designed, built,
> tested, and documented in this project. Any human or AI agent contributing to this
> repository MUST comply with the rules defined here.

---

## 1. Purpose

This repository hosts an **online tutoring platform** for an educational institute.
The project follows **strict software engineering discipline**: spec-driven development,
TDD, architecture decision records, and living documentation.

Every contribution — human or AI-generated — is expected to be **reproducible,
auditable, testable, and documented**.

---

## 2. Product Scope (High Level)

The system supports three roles: **Student**, **Instructor**, and **Admin**.

Initial capabilities (each will become its own SPEC/PLAN feature):

1. User authentication & role-based access (Student / Instructor / Admin)
2. Instructor profile: expertise, resume, teaching history, rating & reviews
3. Instructor discovery & comparison (by expertise, rating, reviews)
4. Class booking & scheduling
5. Online class sessions
6. Payments
7. Assignments (submit & grade)
8. Performance evaluation & learning progress tracking
9. Admin dashboard: manage instructors, users, service quality, and analytics

**Non-goals (for now):** mobile apps, native desktop, third-party marketplace,
multi-tenant organizations, calendar sync with Google/Outlook.

---

## 3. Technology Stack

### Backend
- **Node.js 20+** with **TypeScript** (`tsx`), **Express 4**
- **SQLite (`better-sqlite3`)** persisted at `backend/database.sqlite` (`backend/db.ts`, `backend/seed.ts`, `server/store.ts`)
- **JWT (`jsonwebtoken`)** + **bcryptjs** authentication with multi-role payloads (`roles: string[]`)
- **Dynamic RBAC** (`roles`, `permissions`, `role_permissions`, `user_roles` tables + `checkPermission(...)` middleware)
- **Zod** for request validation and DTO schemas
- **PostgreSQL 16 + FastAPI** remains the planned future production migration target (see `docs/DATABASE-DESIGN.md`)

### Frontend
- **Vue 3** (Composition API, `<script setup>`)
- **TypeScript** (strict)
- **Vite**
- **Pinia** (state), **Vue Router** (multi-role & permission-aware guards)
- **TailwindCSS** + Cedar Green design tokens
- **vue-i18n** (`fa` RTL / `en` LTR)
- **Chart.js** + **Lucide icons**
- **zod** + **vee-validate** (forms)
- **Vitest** + **@vue/test-utils** (unit), **Playwright** (E2E)
- **ESLint** + **Prettier**

### Infra / Ops
- **Docker** + **docker-compose** (local dev)
- **GitHub Actions** (CI: lint, type-check, test, build)

> **Every new dependency requires justification** in the current feature's `PLAN.md`
> under a "Dependencies & Rationale" section.

---

## 4. Repository Layout

```text
E:\ES
├── AGENTS.md
├── Task-List.md
├── README.md
├── docs/
│   ├── adr/                  # Architecture Decision Records
│   └── running.md            # local dev / test / deploy commands
├── backend/
│   ├── app/
│   │   ├── api/v1/           # FastAPI routers
│   │   ├── core/             # config, security, errors
│   │   ├── domain/           # entities, value objects, policies
│   │   ├── infrastructure/   # SQLAlchemy models, repos, Redis, jobs
│   │   ├── schemas/          # Pydantic v2 DTOs
│   │   └── main.py
│   ├── tests/                # unit / integration / e2e
│   ├── alembic/              # migrations
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/       # shadcn-vue-style primitives
│   │   ├── views/
│   │   ├── stores/           # Pinia
│   │   ├── router/
│   │   ├── schemas/          # zod
│   │   └── api/              # generated/typed HTTP client
│   ├── tests/
│   ├── e2e/                  # Playwright
│   ├── package.json
│   └── Dockerfile
├── features/
│   └── <feature>/            # SPEC.md + PLAN.md per feature
├── docker-compose.yml
└── .github/workflows/ci.yml
```

---

## 5. Git Branching Policy

Applies to every new feature, enhancement, bug fix, refactoring task, documentation
update, test-related task, or other development task.

1. **Inspect Git state first.** Before starting any implementation, check the current
   branch and working tree status.
2. **Classify every new task automatically.** Before starting work, determine its
   type: feature, bug fix, refactoring, documentation, testing, or another
   appropriate task type. If the task type or scope is genuinely unclear, ask the
   user for clarification before making changes.
3. **Create the branch automatically before editing files.** For each new task,
   create a new, descriptively named branch with the correct prefix before modifying
   any project files. Branch creation is mandatory; never ask whether a branch
   should be created.
4. **Never work directly on `main` or `master`.** All changes must be made on a
   separate branch.
5. **Use descriptive prefixed branch names:**
   - `feature/` — new features or enhancements
   - `fix/` — bug fixes
   - `refactor/` — refactoring
   - `docs/` — documentation changes
   - `test/` — test-related tasks
6. **Branch from the latest appropriate base branch.** Refresh the base before
   creating a new branch.
7. **One branch per independent task.** For a new independent task, always create a
   new branch. Do not combine unrelated work in a branch or reuse an existing branch
   for an unrelated task. For follow-up work that belongs to the same existing task,
   continue on that task's branch instead of creating an unnecessary new branch.
8. **Protect uncommitted work.** Never overwrite, discard, or commit the user's
   existing uncommitted changes. If the working tree is dirty, do not switch
   branches or overwrite anything; inspect the changes, explain the situation, and
   ask how to proceed if necessary.
9. **Keep each branch isolated to its task.** Do not include unrelated changes.
10. **Verify before completion.** Run the required tests and quality checks for the
    task before considering it complete.
11. **No automatic merges or deletions.** Wait for explicit user approval before
    merging any branch into `main` (or `master`) or deleting any branch.

---

## 6. Database Schema & Persistence (SQLite)

The active application runtime uses **SQLite (`better-sqlite3`)** stored at `backend/database.sqlite` (configurable via `SQLITE_DB_PATH`).

1. **Schema initialization & idempotent seeding:** `backend/db.ts` creates all relational tables (`users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `availability_slots`, `bookings`, `classes`, `homework`, `evaluations`, `complaints`, `settings`, `audit_logs`, `notifications`, etc.) with foreign-key enforcement (`PRAGMA foreign_keys = ON`). `npx tsx backend/seed.ts` (and server boot) idempotently seeds default roles, permissions, admin (`admin@institute.com`), and demo records.
2. **Parameterized queries only:** Every read/write in `server/store.ts` MUST use `better-sqlite3` prepared statements (`db.prepare(...).get/all/run(...)`); no raw string interpolation in SQL and no in-memory mock data fallbacks.
3. **Future PostgreSQL migration:** For the planned production PostgreSQL migration, use `docs/DATABASE-DESIGN.md` and versioned Alembic migrations (`alembic upgrade head`).

---

## 7. Development Workflow & TDD

Every feature follows a spec-driven and test-driven development lifecycle across
requirements, user experience design, implementation, and automated verification.

1. **Mandatory Documentation & End-to-End Verification Rule:**
   **For every new feature, you MUST generate or update the User Journey, User Flow documentation, and write corresponding End-to-End (E2E) tests. No feature is considered complete without E2E tests covering its critical user flows.**
2. **Documentation First & Living Sync:**
   - Update `docs/requirements/SRS.md` and `docs/requirements/User_Journeys_and_Flows.md`
     whenever a new capability, route, or role workflow is introduced or modified.
   - Keep `Task-List.md` synchronized with feature progress.
3. **Multi-Layer Testing Discipline:**
   - **Unit & Component Tests:** Write Vitest (`@vue/test-utils`) and backend tests
     covering business rules, form validation (`zod`), and UI state transitions before
     or alongside implementation.
   - **End-to-End (E2E) Tests:** Place Playwright E2E specs under `e2e/tests/` (and
     verify via `npx playwright test`) for all critical journeys across Student,
     Instructor, and Admin roles before marking any feature complete.
4. **Definition of Done (DoD):**
   - Lint and strict type-check pass (`npm run lint`, `npm run build`).
   - All unit/integration tests pass (`npm test`).
   - All Playwright E2E suites pass (`npx playwright test`).
   - Documentation (`SRS.md` and `User_Journeys_and_Flows.md`) accurately reflects the
     implemented User Journeys, User Flows, and Feature Lists.

