// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('vue-chartjs', () => ({
  Bar: {
    name: 'Bar',
    props: ['data', 'options'],
    template: '<div data-test="mock-skills-chart" />',
  },
}))

import type { User } from '../../src/features/auth/api/auth'
import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import { clearStoredToken, http, setStoredToken } from '../../src/shared/api/http'
import { routes } from '../../src/router'
import StudentDashboard from '../../src/features/dashboard/pages/StudentDashboard.vue'
import InstructorDiscoveryPage from '../../src/features/instructors/pages/InstructorDiscoveryPage.vue'
import InstructorDetailPage from '../../src/features/instructors/pages/InstructorDetailPage.vue'
import StudentClassesPage from '../../src/features/student/pages/StudentClassesPage.vue'
import StudentHomeworkPage from '../../src/features/student/pages/StudentHomeworkPage.vue'
import StudentProgressPage from '../../src/features/student/pages/StudentProgressPage.vue'
import SupportPage from '../../src/features/support/pages/SupportPage.vue'

const studentUser: User = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'student@institute.com',
  role: 'student',
  created_at: '2026-11-26T10:00:00Z',
  full_name: 'نگار رضایی',
  current_level: 'intermediate',
  learning_goal: 'آمادگی آزمون آیلتس',
  timezone: 'Asia/Tehran',
}

async function settle(): Promise<void> {
  for (let round = 0; round < 3; round += 1) {
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  await flushPromises()
}

async function mountAt<P>(component: P, path: string) {
  setStoredToken('test-token')
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = { ...studentUser }

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const wrapper = mount(component as any, { global: { plugins: [pinia, router] } })
  await settle()
  return wrapper
}

afterEach(() => {
  clearStoredToken()
  vi.restoreAllMocks()
})

describe('StudentDashboard', () => {
  it('renders upcoming class spotlight, homework quick list, and weak areas alert', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/dashboard/student/stats') {
        return Promise.resolve({
          upcoming_classes: 1,
          pending_homework: 1,
          average_grade: 18.5,
          completed_classes: 3,
          weak_areas_count: 1,
          next_class: {
            id: 'bk-1',
            instructor_id: 'ins-1',
            instructor_name: 'سارا کریمی',
            start_at: '2026-12-02T14:00:00Z',
            end_at: '2026-12-02T15:00:00Z',
            status: 'confirmed',
            session_status: 'ready',
            is_trial: false,
          },
          recent_homework: [
            {
              id: 'hw-1',
              title: 'تمرین رایتینگ تسک ۲',
              instructor_name: 'سارا کریمی',
              due_at: '2026-12-04T18:00:00Z',
              status: 'published',
              grade: null,
            },
          ],
        })
      }
      if (url.startsWith('/api/v1/instructors')) return Promise.resolve([])
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })

    const wrapper = await mountAt(StudentDashboard, '/dashboard/student')

    expect(wrapper.get('[data-test="next-class-card"]').text()).toContain('سارا کریمی')
    expect(wrapper.get('[data-test="homework-quick-card"]').text()).toContain('تمرین رایتینگ تسک ۲')
    expect(wrapper.get('[data-test="weak-areas-alert"]').exists()).toBe(true)
  })

  it('shows actionable empty CTA when no upcoming class is booked', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/dashboard/student/stats') {
        return Promise.resolve({
          upcoming_classes: 0,
          pending_homework: 0,
          average_grade: null,
          completed_classes: 0,
          weak_areas_count: 0,
          next_class: null,
          recent_homework: [],
        })
      }
      if (url.startsWith('/api/v1/instructors')) return Promise.resolve([])
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })

    const wrapper = await mountAt(StudentDashboard, '/dashboard/student')

    expect(wrapper.get('[data-test="next-class-empty"]').text()).toContain(
      'اولین کلاس آزمایشی خود را رزرو کنید',
    )
  })
})

describe('Instructor comparison & slot booking', () => {
  it('allows comparing two instructors side-by-side and toggling favorite', async () => {
    const list = [
      {
        id: 'ins-1',
        full_name: 'سارا کریمی',
        email: 'sara@institute.com',
        short_summary: 'آیلتس',
        teaching_languages: ['انگلیسی'],
        hourly_rate: 520000,
        education_level: 'کارشناسی ارشد',
        avatar_url: '',
        average_rating: 4.9,
        review_count: 14,
        years_of_experience: 8,
        next_available_slot: '2026-12-03T10:00:00Z',
        is_favorite: false,
      },
      {
        id: 'ins-2',
        full_name: 'امیرحسین مرادی',
        email: 'amir@institute.com',
        short_summary: 'مکالمه',
        teaching_languages: ['آلمانی'],
        hourly_rate: 480000,
        education_level: 'دکتری',
        avatar_url: '',
        average_rating: 4.7,
        review_count: 8,
        years_of_experience: 6,
        next_available_slot: '2026-12-03T12:00:00Z',
        is_favorite: false,
      },
    ]

    vi.spyOn(http, 'get').mockResolvedValue(list)
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({ favorited: true })

    const wrapper = await mountAt(InstructorDiscoveryPage, '/dashboard/student/discover')

    const favBtns = wrapper.findAll('[data-test="favorite-toggle"]')
    await favBtns[0].trigger('click')
    await settle()
    expect(postSpy).toHaveBeenCalledWith('/api/v1/student/favorites/ins-1', {})

    const compareChecks = wrapper.findAll('[data-test="compare-checkbox"]')
    await compareChecks[0].setValue(true)
    await compareChecks[1].setValue(true)
    expect(wrapper.get('[data-test="compare-tray"]').exists()).toBe(true)

    await wrapper.get('[data-test="open-compare-modal"]').trigger('click')
    const modal = wrapper.get('[data-test="compare-modal"]')
    expect(modal.text()).toContain('سارا کریمی')
    expect(modal.text()).toContain('امیرحسین مرادی')
  })

  it('books an available slot on InstructorDetailPage', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({
      id: 'ins-1',
      full_name: 'سارا کریمی',
      avatar_url: '',
      short_summary: 'آیلتس',
      bio: 'تجربه تدریس',
      teaching_languages: ['انگلیسی'],
      hourly_rate: 520000,
      average_rating: 4.9,
      review_count: 2,
      years_of_experience: 8,
      education_level: 'کارشناسی ارشد',
      is_favorite: false,
      availability_slots: [
        {
          id: 'slot-1',
          start_at: new Date(Date.now() + 86_400_000).toISOString(),
          end_at: new Date(Date.now() + 90_000_000).toISOString(),
          is_booked: false,
        },
      ],
      reviews: [],
    })
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({ id: 'bk-new', status: 'confirmed' })

    const wrapper = await mountAt(InstructorDetailPage, '/dashboard/student/discover/ins-1')

    await wrapper.get('[data-test="trial-checkbox"]').setValue(true)
    await wrapper.get('[data-test="booking-note"]').setValue('تمرین اسپیکینگ')
    await wrapper.get('[data-test="book-class"]').trigger('click')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/student/bookings', {
      instructor_id: 'ins-1',
      slot_id: 'slot-1',
      is_trial: true,
      note: 'تمرین اسپیکینگ',
    })
    expect(wrapper.get('[data-test="booking-success"]').exists()).toBe(true)
  })
})

describe('StudentClassesPage', () => {
  it('supports pre-join check, completing session, and submitting review', async () => {
    const initialBooking = {
      id: 'bk-1',
      student_id: studentUser.id,
      instructor_id: 'ins-1',
      instructor_name: 'سارا کریمی',
      instructor_avatar_url: '',
      slot_id: 'slot-1',
      start_at: '2026-12-02T14:00:00Z',
      end_at: '2026-12-02T15:00:00Z',
      is_trial: false,
      note: '',
      status: 'confirmed',
      session_status: 'ready',
      attendance: 'pending',
      attendance_dispute_reason: null,
      materials: [{ id: 'm1', title: 'جزوه درس', summary: 'فایل خلاصه' }],
      recording_url: null,
      review: null,
      created_at: '2026-12-01T08:00:00Z',
    }

    vi.spyOn(http, 'get').mockResolvedValue([initialBooking])
    const postSpy = vi.spyOn(http, 'post').mockImplementation((url: string) => {
      if (url === '/api/v1/student/bookings/bk-1/complete') {
        return Promise.resolve({
          ...initialBooking,
          status: 'completed',
          session_status: 'completed',
          attendance: 'present',
          recording_url: 'https://cdn.institute.local/rec/bk-1.mp4',
        })
      }
      if (url === '/api/v1/student/bookings/bk-1/review') {
        return Promise.resolve({
          id: 'rev-1',
          booking_id: 'bk-1',
          instructor_id: 'ins-1',
          student_name: 'نگار رضایی',
          rating: 5,
          comment: 'کلاس عالی بود',
          created_at: '2026-12-02T16:00:00Z',
        })
      }
      return Promise.reject(new Error(`unexpected POST ${url}`))
    })

    const wrapper = await mountAt(StudentClassesPage, '/dashboard/classes')

    expect(wrapper.findAll('[data-test="class-card"]')).toHaveLength(1)

    await wrapper.get('[data-test="prejoin-btn"]').trigger('click')
    expect(wrapper.get('[data-test="prejoin-modal"]').exists()).toBe(true)

    await wrapper.get('[data-test="enter-room-btn"]').trigger('click')
    expect(wrapper.get('[data-test="classroom-modal"]').exists()).toBe(true)

    await wrapper.get('[data-test="complete-session-btn"]').trigger('click')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/student/bookings/bk-1/complete', {})
    expect(wrapper.get('[data-test="review-btn"]').exists()).toBe(true)

    await wrapper.get('[data-test="review-btn"]').trigger('click')
    await wrapper.get('[data-test="review-comment"]').setValue('کلاس عالی بود')
    await wrapper.get('[data-test="review-submit"]').trigger('click')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/student/bookings/bk-1/review', {
      rating: 5,
      comment: 'کلاس عالی بود',
    })
    expect(wrapper.text()).toContain('کلاس عالی بود')
  })

  it('cancels an upcoming booking and moves it to cancelled tab', async () => {
    const initialBooking = {
      id: 'bk-2',
      student_id: studentUser.id,
      instructor_id: 'ins-1',
      instructor_name: 'سارا کریمی',
      instructor_avatar_url: '',
      slot_id: 'slot-2',
      start_at: '2026-12-03T14:00:00Z',
      end_at: '2026-12-03T15:00:00Z',
      is_trial: false,
      note: '',
      status: 'confirmed',
      session_status: 'scheduled',
      attendance: 'pending',
      attendance_dispute_reason: null,
      materials: [],
      recording_url: null,
      review: null,
      created_at: '2026-12-01T08:00:00Z',
    }
    vi.spyOn(http, 'get').mockResolvedValue([initialBooking])
    const patchSpy = vi.spyOn(http, 'patch').mockResolvedValue({
      ...initialBooking,
      status: 'cancelled_by_student',
      session_status: 'cancelled',
    })

    const wrapper = await mountAt(StudentClassesPage, '/dashboard/classes')
    await wrapper.get('[data-test="cancel-booking-btn"]').trigger('click')
    await settle()

    expect(patchSpy).toHaveBeenCalledWith('/api/v1/student/bookings/bk-2/cancel', {})
    await wrapper.get('[data-test="classes-tab-cancelled"]').trigger('click')
    expect(wrapper.findAll('[data-test="class-card"]')).toHaveLength(1)
  })
})

describe('StudentHomeworkPage', () => {
  it('filters homework and submits a student answer', async () => {
    const hwItem = {
      id: 'hw-1',
      student_id: studentUser.id,
      instructor_id: 'ins-1',
      instructor_name: 'سارا کریمی',
      language: 'انگلیسی',
      title: 'تمرین رایتینگ تسک ۲',
      instructions: 'متن ۲۵۰ کلمه‌ای بنویسید.',
      due_at: '2026-12-05T18:00:00Z',
      attachment_name: 'prompt.pdf',
      status: 'published',
      submission_text: null,
      submission_file_name: null,
      submitted_at: null,
      grade: null,
      max_grade: 20,
      feedback: null,
    }
    vi.spyOn(http, 'get').mockResolvedValue([hwItem])
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      ...hwItem,
      status: 'submitted',
      submission_text: 'پاسخ کامل من',
      submitted_at: '2026-12-02T10:00:00Z',
    })

    const wrapper = await mountAt(StudentHomeworkPage, '/dashboard/homework')

    await wrapper.get('[data-test="open-homework-btn"]').trigger('click')
    await wrapper.get('[data-test="homework-answer-input"]').setValue('پاسخ کامل من')
    await wrapper.get('form.submit-form').trigger('submit')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/student/homework/hw-1/submit', {
      submission_text: 'پاسخ کامل من',
      file_name: null,
    })
  })
})

describe('StudentProgressPage & SupportPage history', () => {
  it('renders CEFR level, skills chart, and toggles weak area practice', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({
      current_level: 'intermediate',
      cefr_level: 'B1 — Intermediate',
      learning_goal: 'آیلتس آکادمیک',
      overall_score: 18.5,
      completed_sessions: 4,
      attendance_summary: { present: 4, absent: 0 },
      skills: { speaking: 78, listening: 82, reading: 85, writing: 74, grammar: 72, vocabulary: 80 },
      weak_areas: [
        {
          id: 'wa-1',
          student_id: studentUser.id,
          skill: 'grammar',
          title: 'ساختارهای شرطی',
          severity: 'high',
          instructor_note: 'نیاز به تمرین بیشتر',
          recommended_practice: '۱۰ جمله بنویسید',
          completed: false,
        },
      ],
      evaluations: [
        {
          id: 'ev-1',
          student_id: studentUser.id,
          instructor_name: 'سارا کریمی',
          title: 'ارزیابی ماه اول',
          score: 18.5,
          summary: 'پیشرفت خوب',
          completed_topics: ['Present Perfect'],
          created_at: '2026-11-30T12:00:00Z',
        },
      ],
    })
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({ id: 'wa-1', completed: true })

    const wrapper = await mountAt(StudentProgressPage, '/dashboard/progress')

    expect(wrapper.text()).toContain('B1 — Intermediate')
    expect(wrapper.get('[data-test="mock-skills-chart"]').exists()).toBe(true)
    expect(wrapper.get('[data-test="weak-area-card"]').text()).toContain('ساختارهای شرطی')

    await wrapper.get('[data-test="toggle-practice-btn"]').trigger('click')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/student/weak-areas/wa-1/practice-toggle', {})
  })

  it('displays previous support tickets on SupportPage', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/complaints/mine') {
        return Promise.resolve([
          {
            id: 'cmp-1',
            user_id: studentUser.id,
            submitter_name: studentUser.full_name,
            submitter_email: studentUser.email,
            submitter_role: 'student',
            subject: 'مشکل زمان‌بندی جلسه',
            description: 'لطفا راهنمایی کنید',
            status: 'in_progress',
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-01T11:00:00Z',
          },
        ])
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })

    const wrapper = await mountAt(SupportPage, '/dashboard/support')

    const tickets = wrapper.findAll('[data-test="my-ticket"]')
    expect(tickets).toHaveLength(1)
    expect(tickets[0].text()).toContain('مشکل زمان‌بندی جلسه')
  })
})
