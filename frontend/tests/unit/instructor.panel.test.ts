// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import type { User } from '../../src/features/auth/api/auth'
import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import { ApiError, clearStoredToken, http, setStoredToken } from '../../src/shared/api/http'
import { routes } from '../../src/router'
import InstructorClassesPage from '../../src/features/instructor/pages/InstructorClassesPage.vue'
import InstructorStudentsPage from '../../src/features/instructor/pages/InstructorStudentsPage.vue'
import InstructorHomeworkPage from '../../src/features/instructor/pages/InstructorHomeworkPage.vue'
import InstructorEvaluationsPage from '../../src/features/instructor/pages/InstructorEvaluationsPage.vue'

const instructorUser: User = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'sara@institute.com',
  role: 'instructor',
  created_at: '2026-11-26T10:00:00Z',
  full_name: 'سارا کریمی',
  is_approved: true,
  hourly_rate: 380000,
  teaching_languages: ['english'],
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
  setStoredToken('instructor-token')
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = { ...instructorUser }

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

const sampleBooking = {
  id: 'bk-10',
  student_id: 'stu-1',
  instructor_id: instructorUser.id,
  slot_id: 'slot-10',
  start_at: '2026-12-03T15:00:00Z',
  end_at: '2026-12-03T16:00:00Z',
  is_trial: false,
  note: 'تمرین مکالمه آیلتس',
  status: 'confirmed' as const,
  session_status: 'ready' as const,
  attendance: 'pending' as const,
  attendance_dispute_reason: null,
  join_url: 'https://meet.example.com/bk-10',
  recording_url: null,
  materials: [],
  student_name: 'نگار رضایی',
  student_email: 'student@institute.com',
  student_avatar_url: '',
  student_level: 'intermediate',
  student_goal: 'آیلتس ۷.۵',
  created_at: '2026-12-01T10:00:00Z',
}

const sampleStudent = {
  id: 'stu-1',
  full_name: 'نگار رضایی',
  email: 'student@institute.com',
  avatar_url: '',
  current_level: 'intermediate',
  cefr_level: 'B1',
  learning_goal: 'آیلتس ۷.۵',
  completed_classes: 3,
  upcoming_classes: 1,
  homework_count: 2,
  average_score: 18,
  active_weak_areas: 1,
  private_note: 'نیاز به تمرین زمان حال کامل',
  evaluations: [],
  weak_areas: [],
}

describe('InstructorClassesPage', () => {
  it('renders bookings and completes session with attendance', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/instructor/bookings') return Promise.resolve([sampleBooking])
      if (url === '/api/v1/instructor/slots') return Promise.resolve([])
      if (url === '/api/v1/instructor/time-off') return Promise.resolve([])
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      ...sampleBooking,
      status: 'completed',
      session_status: 'completed',
      attendance: 'present',
    })

    const wrapper = await mountAt(InstructorClassesPage, '/dashboard/classes')

    expect(wrapper.findAll('[data-test="instructor-booking-card"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('نگار رضایی')

    await wrapper.get('[data-test="post-session-btn"]').trigger('click')
    await wrapper.get('[data-test="attendance-select"]').setValue('present')
    await wrapper.get('[data-test="complete-session-save-btn"]').trigger('click')
    await settle()

    expect(postSpy).toHaveBeenCalledWith(
      '/api/v1/instructor/bookings/bk-10/complete',
      { attendance: 'present' },
    )
  })

  it('adds availability slot and handles time-off conflict prompt', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/instructor/bookings') return Promise.resolve([sampleBooking])
      if (url === '/api/v1/instructor/slots') return Promise.resolve([])
      if (url === '/api/v1/instructor/time-off') return Promise.resolve([])
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    const postSpy = vi.spyOn(http, 'post').mockImplementation((url: string, body?: unknown) => {
      if (url === '/api/v1/instructor/slots') {
        return Promise.resolve([
          {
            id: 'slot-new',
            instructor_id: instructorUser.id,
            start_at: '2026-12-05T10:00:00Z',
            end_at: '2026-12-05T11:00:00Z',
            is_booked: false,
            booking_id: null,
          },
        ])
      }
      if (url === '/api/v1/instructor/time-off') {
        const payload = body as { resolve_conflicts?: boolean }
        if (!payload.resolve_conflicts) {
          return Promise.reject(
            new ApiError(409, 'BOOKING_CONFLICT', 'Conflict with existing booking', {
              conflicts: [sampleBooking],
            }),
          )
        }
        return Promise.resolve({
          block: {
            id: 'to-1',
            instructor_id: instructorUser.id,
            start_at: '2026-12-06T08:00:00Z',
            end_at: '2026-12-06T18:00:00Z',
            reason: 'سمینار',
            created_at: '2026-12-03T10:00:00Z',
          },
          notified_conflicts: 1,
        })
      }
      return Promise.reject(new Error(`unexpected POST ${url}`))
    })

    const wrapper = await mountAt(InstructorClassesPage, '/dashboard/classes?tab=availability')
    expect(wrapper.get('[data-test="availability-manager"]').exists()).toBe(true)

    await wrapper.get('[data-test="add-slot-btn"]').trigger('submit')
    await settle()
    expect(wrapper.findAll('[data-test="availability-slot-item"]')).toHaveLength(1)

    await wrapper.get('[data-test="timeoff-reason"]').setValue('سمینار')
    await wrapper.get('[data-test="add-timeoff-btn"]').trigger('submit')
    await settle()
    expect(wrapper.get('[data-test="timeoff-conflict-box"]').exists()).toBe(true)

    await wrapper.get('[data-test="timeoff-confirm-conflict-btn"]').trigger('click')
    await settle()
    expect(postSpy).toHaveBeenCalledWith(
      '/api/v1/instructor/time-off',
      expect.objectContaining({ resolve_conflicts: true, reason: 'سمینار' }),
    )
    expect(wrapper.findAll('[data-test="timeoff-item"]')).toHaveLength(1)
  })
})

describe('InstructorStudentsPage', () => {
  it('opens student dossier, saves private note, and sends direct message', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/instructor/students') return Promise.resolve([sampleStudent])
      if (url === '/api/v1/instructor/students/stu-1/messages') {
        return Promise.resolve([
          {
            id: 'msg-1',
            instructor_id: instructorUser.id,
            student_id: 'stu-1',
            sender_id: 'stu-1',
            sender_role: 'student',
            body: 'سلام استاد',
            created_at: '2026-12-02T10:00:00Z',
          },
        ])
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    const putSpy = vi.spyOn(http, 'put').mockResolvedValue({
      student_id: 'stu-1',
      private_note: 'یادداشت جدید مدرس',
    })
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      id: 'msg-2',
      instructor_id: instructorUser.id,
      student_id: 'stu-1',
      sender_id: instructorUser.id,
      sender_role: 'instructor',
      body: 'فایل را بررسی کردم',
      created_at: '2026-12-03T11:00:00Z',
    })

    const wrapper = await mountAt(InstructorStudentsPage, '/dashboard/students')
    expect(wrapper.findAll('[data-test="student-roster-card"]')).toHaveLength(1)

    await wrapper.get('[data-test="open-dossier-btn"]').trigger('click')
    await settle()

    expect(wrapper.get('[data-test="student-dossier-modal"]').text()).toContain('سلام استاد')
    await wrapper.get('[data-test="private-note-input"]').setValue('یادداشت جدید مدرس')
    await wrapper.get('[data-test="save-note-btn"]').trigger('click')
    await settle()
    expect(putSpy).toHaveBeenCalledWith('/api/v1/instructor/students/stu-1/note', {
      note: 'یادداشت جدید مدرس',
    })

    await wrapper.get('[data-test="message-input"]').setValue('فایل را بررسی کردم')
    await wrapper.get('[data-test="send-message-btn"]').trigger('submit')
    await settle()
    expect(postSpy).toHaveBeenCalledWith('/api/v1/instructor/students/stu-1/messages', {
      body: 'فایل را بررسی کردم',
    })
    expect(wrapper.get('[data-test="messages-thread"]').text()).toContain('فایل را بررسی کردم')
  })
})

describe('InstructorHomeworkPage', () => {
  it('grades submitted homework in split-pane inbox and creates new homework & template', async () => {
    const submittedHw = {
      id: 'hw-10',
      student_id: 'stu-1',
      instructor_id: instructorUser.id,
      booking_id: null,
      title: 'تمرین رایتینگ اول',
      instructions: '۲۵۰ کلمه بنویسید.',
      language: 'english',
      due_at: '2026-12-05T18:00:00Z',
      status: 'submitted' as const,
      attachment_name: null,
      submission_text: 'متن پاسخ زبان‌آموز',
      submission_file_name: 'essay.pdf',
      submitted_at: '2026-12-03T10:00:00Z',
      grade: null,
      max_grade: 20,
      feedback: '',
      student_name: 'نگار رضایی',
      created_at: '2026-12-01T10:00:00Z',
    }

    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/instructor/homework') return Promise.resolve([submittedHw])
      if (url === '/api/v1/instructor/students') return Promise.resolve([sampleStudent])
      if (url === '/api/v1/instructor/homework-templates') return Promise.resolve([])
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    const postSpy = vi.spyOn(http, 'post').mockImplementation((url: string) => {
      if (url === '/api/v1/instructor/homework/hw-10/grade') {
        return Promise.resolve({ ...submittedHw, status: 'graded', grade: 19, feedback: 'عالی بود' })
      }
      if (url === '/api/v1/instructor/homework') {
        return Promise.resolve({
          ...submittedHw,
          id: 'hw-11',
          title: 'تکلیف جدید',
          status: 'published',
          submission_text: '',
          submission_file_name: null,
        })
      }
      if (url === '/api/v1/instructor/homework-templates') {
        return Promise.resolve({
          id: 'tpl-1',
          instructor_id: instructorUser.id,
          title: 'قالب رایتینگ',
          instructions: 'شرح قالب',
          language: 'english',
          max_grade: 20,
          rubric_notes: 'گرامر ۵۰٪',
          created_at: '2026-12-03T10:00:00Z',
        })
      }
      return Promise.reject(new Error(`unexpected POST ${url}`))
    })

    const wrapper = await mountAt(InstructorHomeworkPage, '/dashboard/homework/new')
    expect(wrapper.get('[data-test="hw-detail-pane"]').text()).toContain('متن پاسخ زبان‌آموز')

    await wrapper.get('[data-test="grade-input"]').setValue('19')
    await wrapper.get('[data-test="feedback-input"]').setValue('عالی بود')
    await wrapper.get('[data-test="save-grade-btn"]').trigger('submit')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/instructor/homework/hw-10/grade', {
      grade: 19,
      feedback: 'عالی بود',
      action: 'grade',
    })

    // Switch to create mode and publish a new homework
    await wrapper.get('[data-test="mode-create"]').trigger('click')
    await wrapper.get('[data-test="hw-title-input"]').setValue('تکلیف جدید')
    await wrapper.get('[data-test="hw-instructions-input"]').setValue('تمرین گرامر درس ۵')
    await wrapper.get('[data-test="publish-hw-btn"]').trigger('click')
    await settle()
    expect(postSpy).toHaveBeenCalledWith(
      '/api/v1/instructor/homework',
      expect.objectContaining({ title: 'تکلیف جدید', status: 'published' }),
    )

    // Switch to templates mode and save template
    await wrapper.get('[data-test="mode-templates"]').trigger('click')
    await wrapper.get('[data-test="tpl-title-input"]').setValue('قالب رایتینگ')
    await wrapper.get('[data-test="tpl-instructions-input"]').setValue('شرح قالب')
    await wrapper.get('[data-test="save-template-btn"]').trigger('submit')
    await settle()
    expect(wrapper.findAll('[data-test="template-card"]')).toHaveLength(1)
  })
})

describe('InstructorEvaluationsPage', () => {
  it('submits periodic evaluations, weak areas, and review moderation requests', async () => {
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url === '/api/v1/instructor/students') return Promise.resolve([sampleStudent])
      if (url === '/api/v1/instructor/evaluations') return Promise.resolve([])
      if (url === '/api/v1/instructor/weak-areas') return Promise.resolve([])
      if (url === '/api/v1/instructor/reviews') {
        return Promise.resolve({
          average_rating: 4.8,
          review_count: 1,
          reviews: [
            {
              id: 'rev-1',
              booking_id: 'bk-1',
              instructor_id: instructorUser.id,
              student_id: 'stu-1',
              student_name: 'نگار رضایی',
              rating: 4,
              comment: 'جلسه مفید بود',
              created_at: '2026-12-01T10:00:00Z',
              moderation_request: null,
            },
          ],
          earnings: {
            completed_sessions: 3,
            hourly_rate: 380000,
            gross_amount: 1140000,
            commission_rate: 15,
            commission_amount: 171000,
            net_amount: 969000,
            currency: 'تومان',
          },
        })
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    const postSpy = vi.spyOn(http, 'post').mockImplementation((url: string) => {
      if (url === '/api/v1/instructor/evaluations') {
        return Promise.resolve({
          id: 'ev-1',
          student_id: 'stu-1',
          student_name: 'نگار رضایی',
          instructor_id: instructorUser.id,
          instructor_name: instructorUser.full_name,
          booking_id: null,
          title: 'ارزیابی ماهانه',
          cefr_level: 'B2',
          score: 18,
          completed_topics: ['Speaking'],
          skills: {
            speaking: 72,
            listening: 75,
            reading: 70,
            writing: 68,
            grammar: 74,
            vocabulary: 76,
          },
          summary: 'پیشرفت عالی',
          created_at: '2026-12-03T10:00:00Z',
        })
      }
      if (url === '/api/v1/instructor/weak-areas') {
        return Promise.resolve({
          id: 'wa-1',
          student_id: 'stu-1',
          student_name: 'نگار رضایی',
          instructor_id: instructorUser.id,
          instructor_name: instructorUser.full_name,
          title: 'تلفظ th',
          skill: 'speaking',
          severity: 'medium',
          instructor_note: 'نیاز به تمرین',
          recommended_practice: 'تکرار روزانه',
          completed: false,
          created_at: '2026-12-03T10:00:00Z',
        })
      }
      if (url === '/api/v1/instructor/reviews/rev-1/moderation-request') {
        return Promise.resolve({
          id: 'mod-1',
          review_id: 'rev-1',
          reason: 'اطلاعات اشتباه درباره مدت کلاس',
          status: 'pending',
        })
      }
      return Promise.reject(new Error(`unexpected POST ${url}`))
    })

    const wrapper = await mountAt(InstructorEvaluationsPage, '/dashboard/evaluations')

    await wrapper.get('[data-test="eval-title-input"]').setValue('ارزیابی ماهانه')
    await wrapper.get('[data-test="eval-summary-input"]').setValue('پیشرفت عالی')
    await wrapper.get('[data-test="submit-eval-btn"]').trigger('submit')
    await settle()
    expect(wrapper.findAll('[data-test="eval-record"]')).toHaveLength(1)

    await wrapper.get('[data-test="tab-weakAreas"]').trigger('click')
    await wrapper.get('[data-test="weak-title-input"]').setValue('تلفظ th')
    await wrapper.get('[data-test="submit-weak-btn"]').trigger('submit')
    await settle()
    expect(wrapper.findAll('[data-test="weak-record"]')).toHaveLength(1)

    await wrapper.get('[data-test="tab-reviews"]').trigger('click')
    expect(wrapper.get('[data-test="earnings-summary-card"]').exists()).toBe(true)
    await wrapper.get('[data-test="request-moderation-btn"]').trigger('click')
    await wrapper.get('[data-test="moderation-reason-input"]').setValue('اطلاعات اشتباه درباره مدت کلاس')
    await wrapper.get('[data-test="submit-moderation-btn"]').trigger('click')
    await settle()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/instructor/reviews/rev-1/moderation-request', {
      reason: 'اطلاعات اشتباه درباره مدت کلاس',
    })
    expect(wrapper.get('[data-test="moderation-pending"]').exists()).toBe(true)
  })
})
