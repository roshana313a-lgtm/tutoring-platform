// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import type { User } from '../../src/features/auth/api/auth'
import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import LoginPage from '../../src/features/auth/pages/LoginPage.vue'
import RegisterPage from '../../src/features/auth/pages/RegisterPage.vue'
import StudentClassesPage from '../../src/features/student/pages/StudentClassesPage.vue'
import StudentHomeworkPage from '../../src/features/student/pages/StudentHomeworkPage.vue'
import { routes } from '../../src/router'
import { authGuard } from '../../src/router/guards'
import { clearStoredToken, http, setStoredToken } from '../../src/shared/api/http'

const studentUser: User = {
  id: 'stu-1',
  email: 'student@institute.com',
  role: 'student',
  created_at: '2026-11-26T10:00:00Z',
  full_name: 'نگار رضایی',
  current_level: 'intermediate',
  learning_goal: 'آیلتس',
  timezone: 'Asia/Tehran',
}

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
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

describe('Audit Fixes: Auth Guard Role Isolation', () => {
  it('redirects an authenticated student away from admin-only routes to student dashboard', async () => {
    setStoredToken('token-student')
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = { ...studentUser }

    const Dummy = { render: () => null }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/login', name: 'login', component: Dummy },
        {
          path: '/dashboard',
          beforeEnter: authGuard,
          children: [
            { path: 'student', name: 'dashboard-student', component: Dummy, meta: { roles: ['student'] } },
            { path: 'admin', name: 'dashboard-admin', component: Dummy, meta: { roles: ['admin'] } },
          ],
        },
      ],
    })

    await router.push('/dashboard/admin')
    expect(router.currentRoute.value.name).toBe('dashboard-student')
  })
})

describe('Audit Fixes: Register Confirm Password & Login Forgot Password', () => {
  it('blocks registration submit when confirmPassword does not match password', async () => {
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({})
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/register')
    await router.isReady()

    const wrapper = mount(RegisterPage, { global: { plugins: [createPinia(), router] } })
    await wrapper.get('input[name="email"]').setValue('new@institute.com')
    await wrapper.get('input[name="password"]').setValue('Password123!')
    await wrapper.get('input[name="confirmPassword"]').setValue('Mismatch123!')
    await wrapper.get('form').trigger('submit')
    await settle()

    expect(postSpy).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('تکرار رمز عبور')
  })

  it('opens forgot-password modal from LoginPage and submits reset request', async () => {
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      ok: true,
      message: 'لینک بازیابی ارسال شد.',
    })
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/login')
    await router.isReady()

    const wrapper = mount(LoginPage, { global: { plugins: [createPinia(), router] } })
    await wrapper.get('[data-test="forgot-password-btn"]').trigger('click')
    expect(wrapper.get('[data-test="forgot-password-modal"]').exists()).toBe(true)

    await wrapper.get('[data-test="forgot-password-modal"] input[name="forgotEmail"]').setValue('student@institute.com')
    await wrapper.get('[data-test="forgot-password-modal"] form').trigger('submit')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/auth/forgot-password', {
      email: 'student@institute.com',
    })
    expect(wrapper.get('[data-test="forgot-password-modal"] .banner-success').text()).toContain('راهنمای بازیابی رمز عبور')
  })
})

describe('Audit Fixes: Student Homework Revision & Class Cancellation/Messaging', () => {
  it('shows returned_for_revision homework in pending tab with revision feedback and allows resubmission', async () => {
    const revItem = {
      id: 'hw-rev',
      student_id: studentUser.id,
      instructor_id: 'ins-1',
      instructor_name: 'سارا کریمی',
      booking_id: null,
      title: 'بازنویسی پاراگراف دوم',
      instructions: 'لطفاً زمان افعال را اصلاح کنید.',
      language: 'انگلیسی',
      due_at: new Date(Date.now() + 86_400_000).toISOString(),
      status: 'returned_for_revision',
      attachment_name: null,
      submission_text: 'متن قبلی',
      submission_file_name: null,
      submitted_at: '2026-12-01T10:00:00Z',
      grade: null,
      max_grade: 20,
      feedback: 'لطفاً جملات شرطی را بازنویسی کنید.',
      created_at: '2026-11-30T10:00:00Z',
    }
    vi.spyOn(http, 'get').mockResolvedValue([revItem])
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      ...revItem,
      status: 'submitted',
      submission_text: 'متن اصلاح‌شده',
    })

    setStoredToken('token-student')
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = { ...studentUser }
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/dashboard/homework')
    await router.isReady()

    const wrapper = mount(StudentHomeworkPage, { global: { plugins: [pinia, router] } })
    await settle()

    await wrapper.get('[data-test="hw-tab-pending"]').trigger('click')
    expect(wrapper.findAll('[data-test="homework-card"]')).toHaveLength(1)

    await wrapper.get('[data-test="open-homework-btn"]').trigger('click')
    expect(wrapper.get('[data-test="homework-feedback-box"]').classes()).toContain('is-revision')
    expect(wrapper.get('[data-test="homework-feedback-box"]').text()).toContain(
      'لطفاً جملات شرطی را بازنویسی کنید.',
    )

    await wrapper.get('[data-test="homework-answer-input"]').setValue('متن اصلاح‌شده')
    await wrapper.get('form.submit-form').trigger('submit')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/student/homework/hw-rev/submit', {
      submission_text: 'متن اصلاح‌شده',
      file_name: null,
    })
  })

  it('lists cancelled_by_instructor in cancelled tab and lets student message instructor', async () => {
    const upcoming = {
      id: 'bk-up',
      student_id: studentUser.id,
      instructor_id: 'ins-1',
      instructor_name: 'سارا کریمی',
      instructor_avatar_url: '',
      instructor_languages: ['انگلیسی'],
      instructor_rate: 520000,
      slot_id: 'slot-1',
      start_at: new Date(Date.now() + 86_400_000).toISOString(),
      end_at: new Date(Date.now() + 90_000_000).toISOString(),
      is_trial: false,
      note: '',
      status: 'confirmed',
      session_status: 'scheduled',
      attendance: 'pending',
      attendance_dispute_reason: null,
      join_url: '/room/bk-up',
      materials: [],
      recording_url: null,
      review: null,
      created_at: '2026-12-01T08:00:00Z',
    }
    const cancelledByInstructor = {
      ...upcoming,
      id: 'bk-cxi',
      status: 'cancelled_by_instructor',
      session_status: 'cancelled',
    }

    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/student/bookings') {
        return Promise.resolve([upcoming, cancelledByInstructor])
      }
      if (url === '/api/v1/student/instructors/ins-1/messages') {
        return Promise.resolve([])
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      id: 'msg-1',
      instructor_id: 'ins-1',
      student_id: studentUser.id,
      sender_id: studentUser.id,
      sender_role: 'student',
      body: 'سلام استاد، منابع جلسه رو لطفاً می‌فرستید؟',
      created_at: new Date().toISOString(),
    })

    setStoredToken('token-student')
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = { ...studentUser }
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/dashboard/classes')
    await router.isReady()

    const wrapper = mount(StudentClassesPage, { global: { plugins: [pinia, router] } })
    await settle()

    await wrapper.get('[data-test="classes-tab-cancelled"]').trigger('click')
    const cancelledCards = wrapper.findAll('[data-test="class-card"]')
    expect(cancelledCards).toHaveLength(1)
    expect(cancelledCards[0].text()).toContain('لغو توسط مدرس')

    await wrapper.get('[data-test="classes-tab-upcoming"]').trigger('click')
    await wrapper.get('[data-test="message-instructor-btn"]').trigger('click')
    await settle()

    expect(wrapper.get('[data-test="student-message-modal"]').exists()).toBe(true)
    await wrapper
      .get('[data-test="student-message-input"]')
      .setValue('سلام استاد، منابع جلسه رو لطفاً می‌فرستید؟')
    await wrapper.get('[data-test="student-message-modal"] form').trigger('submit')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/student/instructors/ins-1/messages', {
      body: 'سلام استاد، منابع جلسه رو لطفاً می‌فرستید؟',
    })
    expect(wrapper.get('[data-test="student-message-thread"]').text()).toContain(
      'سلام استاد، منابع جلسه رو لطفاً می‌فرستید؟',
    )
  })
})
