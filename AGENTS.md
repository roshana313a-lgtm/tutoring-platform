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
- **Python 3.12+**
- **FastAPI** (async), **Uvicorn**
- **SQLAlchemy 2.0 (async)**; **Alembic** for database migrations (schema versioning)
- **PostgreSQL 16**
- **Redis 7** (cache + queue)
- **ARQ** (or Celery) for background jobs (emails, notifications)
- **Pydantic v2** for schemas & settings
- **pytest**, **pytest-asyncio**, **httpx.AsyncClient**, **testcontainers**, **freezegun**
- **ruff**, **mypy (strict)**, **pre-commit**

### Frontend
- **Vue 3** (Composition API, `<script setup>`)
- **TypeScript** (strict)
- **Vite**
- **Pinia** (state), **Vue Router**
- **TailwindCSS** + **shadcn-vue**-style primitives
- **zod** + **vee-validate** (forms)
- **Vitest** + **@vue/test-utils** (unit), **Playwright** (E2E)
- **ESLint** + **Prettier**

### Infra / Ops
- **Docker** + **docker-compose** (local dev)
- **GitHub Actions** (CI: lint, type-check, test, build)
- **Conventional Commits** + **Changesets** (for versioning later)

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

## 6. Database Migrations

Database initialization and every schema change MUST go through Alembic. A database
is never brought up to date by any other means.

1. **Initialize the database with `alembic upgrade head`.** This is the only supported
   way to create or update the schema, whether for a fresh local database, CI, or a
   deployed environment.
2. **Every schema change requires a revision.** Add a new revision under
   `backend/alembic/versions/` and apply it with `alembic upgrade head`. Code that
   depends on a schema change must not ship without its migration.
3. **No manual DDL and no implicit schema creation.** Do not create, alter, or drop
   tables, columns, indexes, or constraints by hand in PostgreSQL, and do not use
   `Base.metadata.create_all()` (outside test fixtures that build a throwaway
   database) as a substitute for a migration.
4. **Migrations are reviewed together with the feature.** They belong in the same
   branch as the code that depends on them and are part of the feature's completion
   checks.
5. **Migrations are reversible where practical.** Implement `downgrade()` alongside
   `upgrade()`, and migrate from the repository root so the Alembic configuration is
   resolved correctly.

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

