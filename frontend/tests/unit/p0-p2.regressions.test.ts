// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import AdminDashboard from '../../src/features/dashboard/pages/AdminDashboard.vue'
import ClassesRouteView from '../../src/features/dashboard/pages/ClassesRouteView.vue'
import LoginPage from '../../src/features/auth/pages/LoginPage.vue'
import type { User } from '../../src/features/auth/api/auth'
import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import InstructorHomeworkPage from '../../src/features/instructor/pages/InstructorHomeworkPage.vue'
import ProfilePage from '../../src/features/profile/pages/ProfilePage.vue'
import UserManagementPage from '../../src/features/admin/pages/UserManagementPage.vue'
import enLocale from '../../src/locales/en.json'
import faLocale from '../../src/locales/fa.json'
import { routes } from '../../src/router'
import { clearStoredToken, http, setStoredToken } from '../../src/shared/api/http'

function collectLeafKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = []
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, full))
    } else {
      keys.push(full)
    }
  }
  return keys.sort()
}

async function settle(): Promise<void> {
  for (let round = 0; round < 3; round += 1) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 5))
  }
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  clearStoredToken()
})

afterEach(() => {
  clearStoredToken()
  vi.restoreAllMocks()
})

describe('P0-1: InstructorHomeworkPage language normalization', () => {
  it('normalizes legacy Persian language labels without rendering raw i18n keys', async () => {
    setStoredToken('token-inst')
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = {
      id: 'inst-1',
      email: 'sara@institute.com',
      role: 'instructor',
      roles: ['instructor'],
      permissions: ['instructor:homework'],
      created_at: '2026-12-01T10:00:00Z',
      full_name: 'سارا کریمی',
    }

    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/instructor/homework') {
        return Promise.resolve([
          {
            id: 'hw-fa-lang',
            student_id: 'stu-1',
            student_name: 'نیلوفر مرادی',
            instructor_id: 'inst-1',
            booking_id: null,
            title: 'Writing Task 1',
            instructions: 'Write 150 words',
            language: 'انگلیسی',
            due_at: new Date(Date.now() + 86_400_000).toISOString(),
            status: 'submitted',
            attachment_name: null,
            submission_text: 'Draft text',
            submission_file_name: null,
            submitted_at: new Date().toISOString(),
            grade: null,
            max_grade: 20,
            feedback: '',
            created_at: new Date().toISOString(),
          },
        ])
      }
      if (url === '/api/v1/instructor/students') return Promise.resolve([])
      if (url === '/api/v1/instructor/homework-templates') return Promise.resolve([])
      return Promise.resolve([])
    })

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/dashboard/homework/new')
    await router.isReady()

    const wrapper = mount(InstructorHomeworkPage, { global: { plugins: [pinia, router] } })
    await settle()

    expect(wrapper.text()).toContain('انگلیسی')
    expect(wrapper.text()).not.toContain('profile.languageOptions.')
  })
})

describe('P0-2: AdminDashboard stops loading when instructors list is empty', () => {
  it('clears timeline-loading and shows empty timeline state when there are zero instructors', async () => {
    setStoredToken('token-admin')
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = {
      id: 'adm-1',
      email: 'admin@institute.com',
      role: 'admin',
      roles: ['admin'],
      permissions: ['admin:dashboard', 'admin:users:view'],
      created_at: '2026-12-01T10:00:00Z',
      full_name: 'مدیر کل',
    }

    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/dashboard/admin/stats') {
        return Promise.resolve({ pending_instructors: 0, total_users: 0, active_classes: 0 })
      }
      if (url === '/api/v1/instructors') return Promise.resolve([])
      if (url === '/api/v1/admin/users') return Promise.resolve([])
      if (url.startsWith('/api/v1/admin/analytics/registration-trend')) return Promise.resolve({ days: [] })
      return Promise.resolve([])
    })

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/dashboard/admin')
    await router.isReady()

    const wrapper = mount(AdminDashboard, { global: { plugins: [pinia, router] } })
    await settle()

    expect(wrapper.find('[data-test="timeline-loading"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="timeline-empty"]').exists()).toBe(true)
  })
})

describe('P1-1, P1-2, P1-3: Multi-Role Login, Profile, Classes Switcher & View-Only Admin RBAC', () => {
  it('redirects an instructor + academic_manager user to /dashboard/admin upon login', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore(pinia)

    const multiUser: User = {
      id: 'amir-1',
      email: 'amir@institute.com',
      role: 'instructor',
      roles: ['instructor', 'academic_manager'],
      permissions: ['instructor:dashboard', 'admin:dashboard', 'admin:users:view'],
      created_at: '2026-12-01T10:00:00Z',
      full_name: 'امیرحسین رضایی',
    }

    vi.spyOn(auth, 'login').mockImplementation(async () => {
      auth.user = multiUser
      auth.token = 'tok-multi'
      setStoredToken('tok-multi')
      return { token: 'tok-multi', user: multiUser }
    })

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/login')
    await router.isReady()

    const wrapper = mount(LoginPage, { global: { plugins: [pinia, router] } })
    await wrapper.get('input[name="email"]').setValue('amir@institute.com')
    await wrapper.get('input[name="password"]').setValue('Password123!')
    await settle()

    await wrapper.get('form').trigger('submit')
    await new Promise((r) => setTimeout(r, 1200))
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('dashboard-admin')
  })

  it('renders both student and instructor sections + all role badges in ProfilePage for multi-role users', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore(pinia)
    auth.user = {
      id: 'dual-1',
      email: 'dual@institute.com',
      role: 'student',
      roles: ['student', 'instructor'],
      permissions: ['profile:read', 'profile:update'],
      created_at: '2026-12-01T10:00:00Z',
      full_name: 'کاربر دوگانه',
      teaching_languages: ['انگلیسی'],
    }
    vi.spyOn(http, 'get').mockResolvedValue([])

    const wrapper = mount(ProfilePage, { global: { plugins: [pinia] } })
    await settle()

    expect(wrapper.find('[data-test="student-section"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="instructor-section"]').exists()).toBe(true)
    const badgesText = wrapper.get('[data-test="profile-roles"]').text()
    expect(badgesText).toContain(faLocale.roles.student)
    expect(badgesText).toContain(faLocale.roles.instructor)
  })

  it('allows switching between instructor and student class views in ClassesRouteView for dual-role users', async () => {
    setStoredToken('tok-dual')
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = {
      id: 'dual-1',
      email: 'dual@institute.com',
      role: 'instructor',
      roles: ['instructor', 'student'],
      permissions: ['instructor:bookings', 'student:bookings'],
      created_at: '2026-12-01T10:00:00Z',
      full_name: 'کاربر دوگانه',
    }

    vi.spyOn(http, 'get').mockResolvedValue([])
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/dashboard/classes')
    await router.isReady()

    const wrapper = mount(ClassesRouteView, { global: { plugins: [pinia, router] } })
    await settle()

    expect(wrapper.find('[data-test="classes-role-switch"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="instructor-classes-page"]').exists()).toBe(true)

    await wrapper.get('[data-test="switch-to-student-classes"]').trigger('click')
    await settle()

    expect(wrapper.find('[data-test="student-classes-page"]').exists()).toBe(true)
  })

  it('hides user/role mutation buttons in UserManagementPage when user only has admin:users:view', async () => {
    setStoredToken('tok-am')
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = {
      id: 'am-1',
      email: 'am@institute.com',
      role: 'academic_manager',
      roles: ['academic_manager'],
      permissions: ['admin:dashboard', 'admin:users:view'],
      created_at: '2026-12-01T10:00:00Z',
      full_name: 'مدیر آموزشی',
    }

    vi.spyOn(http, 'get').mockResolvedValue([
      {
        id: 'stu-1',
        email: 'student@institute.com',
        role: 'student',
        roles: ['student'],
        created_at: '2026-12-01T10:00:00Z',
        full_name: 'نیلوفر مرادی',
        is_active: true,
      },
    ])

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/dashboard/admin/users')
    await router.isReady()

    const wrapper = mount(UserManagementPage, { global: { plugins: [pinia, router] } })
    await settle()

    expect(wrapper.find('[data-test="user-row"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="open-create-admin"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="open-role-management"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="edit-user"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="toggle-button"]').exists()).toBe(false)
  })
})

describe('P2-3: fa.json and en.json full key parity', () => {
  it('has identical translation key trees between Persian and English locale files', () => {
    const faKeys = collectLeafKeys(faLocale as Record<string, unknown>)
    const enKeys = collectLeafKeys(enLocale as Record<string, unknown>)
    expect(faKeys).toEqual(enKeys)
  })
})
