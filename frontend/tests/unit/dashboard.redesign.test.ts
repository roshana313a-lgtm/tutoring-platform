// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import type { User } from '../../src/features/auth/api/auth'
import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import { clearStoredToken, http, setStoredToken } from '../../src/shared/api/http'
import { routes } from '../../src/router'
import AdminDashboard from '../../src/features/dashboard/pages/AdminDashboard.vue'
import InstructorDashboard from '../../src/features/dashboard/pages/InstructorDashboard.vue'
import StudentDashboard from '../../src/features/dashboard/pages/StudentDashboard.vue'

function makeUser(role: User['role'], overrides: Partial<User> = {}): User {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: `${role}@example.com`,
    role,
    created_at: '2026-11-26T10:00:00Z',
    full_name: 'نگار رضایی',
    phone_number: '09121234567',
    ...overrides,
  }
}

async function mountDashboard(
  component: typeof StudentDashboard | typeof InstructorDashboard | typeof AdminDashboard,
  role: User['role'],
) {
  setStoredToken('test-token')
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = makeUser(role)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(`/dashboard/${role}`)
  await router.isReady()

  const wrapper = mount(component, { global: { plugins: [pinia, router] } })
  await flushPromises()
  await flushPromises()
  return wrapper
}

afterEach(() => {
  clearStoredToken()
  vi.restoreAllMocks()
})

describe('SaaS dashboard redesign', () => {
  it('renders StudentDashboard Level Up bar, study hours chart, and next class countdown CTA', async () => {
    const futureStart = new Date(Date.now() + 3665 * 1000).toISOString()
    const futureEnd = new Date(Date.now() + 7265 * 1000).toISOString()

    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/dashboard/student/stats') {
        return Promise.resolve({
          upcoming_classes: 2,
          pending_homework: 1,
          average_grade: 18.5,
          completed_classes: 6,
          course_progress_percent: 62,
          weekly_study_hours: [
            { date: '2026-11-29', hours: 1.5 },
            { date: '2026-11-30', hours: 2 },
            { date: '2026-12-01', hours: 1 },
            { date: '2026-12-02', hours: 2.5 },
            { date: '2026-12-03', hours: 1 },
            { date: '2026-12-04', hours: 1.5 },
            { date: '2026-12-05', hours: 2 },
          ],
          next_class: {
            id: 'bk-1',
            instructor_id: 'ins-1',
            instructor_name: 'سارا کریمی',
            instructor_avatar_url: '',
            instructor_languages: ['انگلیسی'],
            start_at: futureStart,
            end_at: futureEnd,
            is_trial: false,
            session_status: 'ready',
            join_url: 'https://meet.example.com/bk-1',
          },
          recent_homework: [],
        })
      }
      if (url.startsWith('/api/v1/instructors')) return Promise.resolve([])
      return Promise.reject(new Error(`unexpected url: ${url}`))
    })

    const wrapper = await mountDashboard(StudentDashboard, 'student')

    expect(wrapper.get('[data-test="level-up-progress"]').text()).toContain('مسیر پیشرفت دوره')
    expect(wrapper.get('[data-test="level-up-progress"] [role="progressbar"]').attributes('aria-valuenow')).toBe('62')
    expect(wrapper.get('[data-test="study-hours-chart"]').text()).toContain('ساعات مطالعه این هفته')
    expect(wrapper.get('[data-test="next-class-countdown"]').text()).toContain('شمارش معکوس')
    expect(wrapper.get('[data-test="next-class-card"]').text()).toContain('ورود به کلاس')
  })

  it('renders InstructorDashboard hero metrics, monthly earnings card, 7-day chart, and pending action center', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/dashboard/instructor/stats') {
        return Promise.resolve({
          today_classes: 3,
          pending_grading: 2,
          total_students: 14,
          average_rating: 4.9,
          review_count: 11,
          completed_classes: 28,
          hours_taught: 32.5,
          monthly_earnings: 4500000,
          currency: 'تومان',
          daily_classes_7d: [
            { date: '2026-11-29', count: 1 },
            { date: '2026-11-30', count: 2 },
            { date: '2026-12-01', count: 3 },
            { date: '2026-12-02', count: 1 },
            { date: '2026-12-03', count: 2 },
            { date: '2026-12-04', count: 4 },
            { date: '2026-12-05', count: 3 },
          ],
          upcoming_bookings: [],
          pending_homework_list: [],
          recent_reviews: [],
        })
      }
      return Promise.reject(new Error(`unexpected url: ${url}`))
    })

    const wrapper = await mountDashboard(InstructorDashboard, 'instructor')

    const heroText = wrapper.get('[data-test="instructor-hero-metrics"]').text()
    expect(heroText).toContain('کل زبان‌آموزان')
    expect(heroText).toContain('امتیاز مدرس')
    expect(heroText).toContain('ساعات تدریس')

    const statCardsText = wrapper.get('[data-test="instructor-stats"]').text()
    expect(statCardsText).toContain('درآمد این ماه')
    expect(wrapper.get('[data-test="classes-bar-chart"]').text()).toContain('کلاس‌های تدریس‌شده در ۷ روز گذشته')
    expect(wrapper.get('[data-test="instructor-action-center"]').text()).toContain('تکلیف ارسال‌شده در انتظار تصحیح')
  })

  it('renders AdminDashboard hero platform health summary with uptime, active users, and revenue', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/dashboard/admin/stats') {
        return Promise.resolve({
          pending_instructors: 1,
          total_users: 25,
          active_classes: 4,
          open_complaints: 2,
          uptime_seconds: 86400,
          uptime_percent: 99.9,
          active_users_count: 23,
          total_revenue: 12500000,
          currency: 'تومان',
        })
      }
      if (url === '/api/v1/admin/users' || url === '/api/v1/admin/instructors') return Promise.resolve([])
      if (url.startsWith('/api/v1/admin/stats/registrations')) return Promise.resolve({ days: [] })
      return Promise.reject(new Error(`unexpected url: ${url}`))
    })

    const wrapper = await mountDashboard(AdminDashboard, 'admin')

    const healthStrip = wrapper.get('[data-test="admin-hero-health"]').text()
    expect(healthStrip).toContain('آپتایم سامانه')
    expect(healthStrip).toContain('کاربران فعال')
    expect(healthStrip).toContain('درآمد کل پلتفرم')
  })
})
