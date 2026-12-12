// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import {
  findScheduleConflicts,
  generateTermClassDates,
  intervalsOverlap,
  normalizeDaysOfWeek,
} from '../../../shared/termSchedule'
import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import InstructorPackagesPage from '../../src/features/instructor/pages/InstructorPackagesPage.vue'
import InstructorDetailPage from '../../src/features/instructors/pages/InstructorDetailPage.vue'
import { routes } from '../../src/router'
import { ApiError, clearStoredToken, setStoredToken } from '../../src/shared/api/http'

const mockCreatePackage = vi.fn()
const mockFetchInstructorPackages = vi.fn()
const mockFetchPublicPackages = vi.fn()
const mockFetchStudentEnrollments = vi.fn()
const mockEnrollInPackage = vi.fn()
const mockFetchInstructor = vi.fn()
const mockCreateBooking = vi.fn()

vi.mock('../../src/features/packages/api/packages', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/features/packages/api/packages')>()
  return {
    ...actual,
    createInstructorPackage: (...args: unknown[]) => mockCreatePackage(...args),
    fetchInstructorPackages: (...args: unknown[]) => mockFetchInstructorPackages(...args),
    fetchPublicPackages: (...args: unknown[]) => mockFetchPublicPackages(...args),
    fetchStudentEnrollments: (...args: unknown[]) => mockFetchStudentEnrollments(...args),
    enrollInPackage: (...args: unknown[]) => mockEnrollInPackage(...args),
  }
})

vi.mock('../../src/features/instructors/api/instructors', () => ({
  fetchInstructors: vi.fn().mockResolvedValue([]),
  fetchInstructor: (...args: unknown[]) => mockFetchInstructor(...args),
}))

vi.mock('../../src/features/student/api/student', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/features/student/api/student')>()
  return {
    ...actual,
    createBooking: (...args: unknown[]) => mockCreateBooking(...args),
    toggleFavoriteInstructor: vi.fn(),
  }
})

describe('Term schedule generator & conflict detection', () => {
  it('generates 8 weekly sessions on the requested day and start time', () => {
    // Reference: Sunday 2026-12-06 08:00 UTC (11:30 Tehran)
    const fromDate = new Date('2026-12-06T08:00:00.000Z')
    const sessions = generateTermClassDates({
      day_of_week: 'Monday',
      start_time: '18:00',
      total_sessions: 8,
      duration_minutes: 90,
      fromDate,
      timezoneOffsetMinutes: 210,
    })

    expect(sessions).toHaveLength(8)
    // Monday 2026-12-07 18:00 Tehran = 14:30 UTC
    expect(sessions[0]?.session_number).toBe(1)
    expect(sessions[0]?.start_at).toBe('2026-12-07T14:30:00.000Z')
    expect(sessions[0]?.end_at).toBe('2026-12-07T16:00:00.000Z')

    for (let i = 1; i < sessions.length; i += 1) {
      const prev = Date.parse(sessions[i - 1]!.start_at)
      const curr = Date.parse(sessions[i]!.start_at)
      expect(curr - prev).toBe(7 * 24 * 60 * 60 * 1000)
      expect(sessions[i]?.session_number).toBe(i + 1)
    }
  })

  it('generates 10 weekly sessions and advances a full week when today target time already passed', () => {
    // Monday 2026-12-07 16:00 UTC (19:30 Tehran), requesting Monday 18:00 Tehran -> starts Dec 14
    const fromDate = new Date('2026-12-07T16:00:00.000Z')
    const sessions = generateTermClassDates({
      day_of_week: 'Monday',
      start_time: '18:00',
      total_sessions: 10,
      duration_minutes: 60,
      fromDate,
      timezoneOffsetMinutes: 210,
    })

    expect(sessions).toHaveLength(10)
    expect(sessions[0]?.start_at).toBe('2026-12-14T14:30:00.000Z')
    expect(sessions[9]?.start_at).toBe('2027-02-15T14:30:00.000Z')
  })

  it('generates 8 chronological sessions across multiple days per week (4 weeks x 2 days)', () => {
    // Reference: Sunday 2026-12-06 08:00 UTC (11:30 Tehran)
    const fromDate = new Date('2026-12-06T08:00:00.000Z')
    const sessions = generateTermClassDates({
      day_of_week: ['Monday', 'Wednesday'],
      start_time: '18:00',
      total_sessions: 8,
      duration_minutes: 60,
      fromDate,
      timezoneOffsetMinutes: 210,
    })

    expect(sessions).toHaveLength(8)
    // Week 1: Mon Dec 7 & Wed Dec 9
    expect(sessions[0]?.start_at).toBe('2026-12-07T14:30:00.000Z')
    expect(sessions[1]?.start_at).toBe('2026-12-09T14:30:00.000Z')
    // Week 2: Mon Dec 14 & Wed Dec 16
    expect(sessions[2]?.start_at).toBe('2026-12-14T14:30:00.000Z')
    expect(sessions[3]?.start_at).toBe('2026-12-16T14:30:00.000Z')
    // Week 4 ends on Wed Dec 30
    expect(sessions[7]?.start_at).toBe('2026-12-30T14:30:00.000Z')
  })

  it('supports alternating_weeks (odd/even cycle scheduling) with multiple days', () => {
    // Reference: Sunday 2026-12-06 08:00 UTC (11:30 Tehran)
    const fromDate = new Date('2026-12-06T08:00:00.000Z')
    const sessions = generateTermClassDates({
      day_of_week: ['Monday', 'Wednesday'],
      start_time: '18:00',
      total_sessions: 6,
      duration_minutes: 60,
      alternating_weeks: true,
      fromDate,
      timezoneOffsetMinutes: 210,
    })

    expect(sessions).toHaveLength(6)
    // Cycle 0: Mon Dec 7, Wed Dec 9
    expect(sessions[0]?.start_at).toBe('2026-12-07T14:30:00.000Z')
    expect(sessions[1]?.start_at).toBe('2026-12-09T14:30:00.000Z')
    // Skips Dec 14 & Dec 16 (Cycle 1) -> Cycle 2: Mon Dec 21, Wed Dec 23
    expect(sessions[2]?.start_at).toBe('2026-12-21T14:30:00.000Z')
    expect(sessions[3]?.start_at).toBe('2026-12-23T14:30:00.000Z')
    // Skips Dec 28 & Dec 30 (Cycle 3) -> Cycle 4: Mon Jan 4, Wed Jan 6
    expect(sessions[4]?.start_at).toBe('2027-01-04T14:30:00.000Z')
    expect(sessions[5]?.start_at).toBe('2027-01-06T14:30:00.000Z')
  })

  it('normalizes legacy strings, JSON arrays, and multiple days cleanly', () => {
    expect(normalizeDaysOfWeek('Thursday')).toEqual(['Thursday'])
    expect(normalizeDaysOfWeek('["Wednesday","Saturday","Wednesday"]')).toEqual([
      'Saturday',
      'Wednesday',
    ])
    expect(() => normalizeDaysOfWeek([])).toThrow()
  })

  it('detects double-booking conflicts and ignores cancelled sessions', () => {
    const candidates = generateTermClassDates({
      day_of_week: 'Thursday',
      start_time: '10:00',
      total_sessions: 8,
      duration_minutes: 90,
      fromDate: new Date('2026-12-06T08:00:00.000Z'),
      timezoneOffsetMinutes: 210,
    })

    // Session 3 is 2026-12-24 06:30 - 08:00 UTC
    const session3 = candidates[2]!
    expect(
      intervalsOverlap(
        session3.start_at,
        session3.end_at,
        '2026-12-24T07:00:00.000Z',
        '2026-12-24T08:30:00.000Z',
      ),
    ).toBe(true)

    const conflicts = findScheduleConflicts(candidates, [
      {
        start_at: '2026-12-24T07:00:00.000Z',
        end_at: '2026-12-24T08:30:00.000Z',
        status: 'confirmed',
        session_status: 'ready',
      },
      {
        start_at: candidates[0]!.start_at,
        end_at: candidates[0]!.end_at,
        status: 'cancelled_by_student',
        session_status: 'cancelled',
      },
    ])

    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]?.session_number).toBe(3)
  })
})

describe('InstructorPackagesPage & InstructorDetailPage term flows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setStoredToken('test-token')
  })

  afterEach(() => {
    clearStoredToken()
  })

  it('allows an instructor to create a multi-day alternating term package and handles validation & 409 conflicts', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = {
      id: 'inst-1',
      email: 'sara@institute.com',
      role: 'instructor',
      roles: ['instructor'],
      permissions: ['instructor:packages'],
      created_at: '2026-12-01T10:00:00Z',
      full_name: 'سارا کریمی',
    }

    mockFetchInstructorPackages.mockResolvedValue({
      packages: [],
      enrollments: [],
    })
    mockCreatePackage
      .mockRejectedValueOnce(
        new ApiError(409, 'SCHEDULE_CONFLICT', 'Conflict', {
          conflicts: [{ start_at: '2026-12-09T14:30:00.000Z' }],
        }),
      )
      .mockResolvedValueOnce({
        id: 'pkg-1',
        instructor_id: 'inst-1',
        title: 'ترم تابستان آیلتس',
        total_sessions: 8,
        price: 3200000,
        duration_minutes: 90,
        day_of_week: ['Monday', 'Wednesday'],
        alternating_weeks: true,
        start_time: '18:00',
        is_active: true,
        enrolled_count: 0,
        created_at: '2026-12-08T10:00:00Z',
      })

    const wrapper = mount(InstructorPackagesPage, {
      global: { plugins: [pinia] },
    })
    await flushPromises()

    expect(wrapper.find('[data-test="packages-empty"]').exists()).toBe(true)

    // Unchecking default Saturday + Wednesday leaves 0 days -> triggers client validation error
    await wrapper.get('[data-test="pkg-title"]').setValue('ترم تابستان آیلتس')
    await wrapper.get('[data-test="pkg-day-Saturday"]').setValue(false)
    await wrapper.get('[data-test="pkg-day-Wednesday"]').setValue(false)
    await wrapper.get('[data-test="create-package-form"]').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-test="pkg-form-error"]').exists()).toBe(true)
    expect(mockCreatePackage).not.toHaveBeenCalled()

    // Quick preset works (2 days: Sat & Tue), then customize to Monday + Wednesday + Alternating Weeks
    await wrapper.get('[data-test="preset-sat-tue"]').trigger('click')
    expect((wrapper.get('[data-test="pkg-day-Saturday"]').element as HTMLInputElement).checked).toBe(true)
    expect((wrapper.get('[data-test="pkg-day-Tuesday"]').element as HTMLInputElement).checked).toBe(true)

    await wrapper.get('[data-test="pkg-day-Saturday"]').setValue(false)
    await wrapper.get('[data-test="pkg-day-Tuesday"]').setValue(false)
    await wrapper.get('[data-test="pkg-day-Monday"]').setValue(true)
    await wrapper.get('[data-test="pkg-day-Wednesday"]').setValue(true)
    await wrapper.get('[data-test="pkg-alternating"]').setValue(true)
    await wrapper.get('[data-test="pkg-sessions"]').setValue(8)
    await wrapper.get('[data-test="pkg-duration"]').setValue(90)
    await wrapper.get('[data-test="pkg-time"]').setValue('18:00')
    await wrapper.get('[data-test="pkg-price"]').setValue(3200000)

    // First submit returns 409 SCHEDULE_CONFLICT
    await wrapper.get('[data-test="create-package-form"]').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-test="pkg-form-error"]').exists()).toBe(true)

    // Second submit succeeds
    await wrapper.get('[data-test="create-package-form"]').trigger('submit')
    await flushPromises()

    expect(mockCreatePackage).toHaveBeenLastCalledWith({
      title: 'ترم تابستان آیلتس',
      total_sessions: 8,
      price: 3200000,
      duration_minutes: 90,
      day_of_week: ['Monday', 'Wednesday'],
      alternating_weeks: true,
      start_time: '18:00',
    })
    expect(wrapper.text()).toContain('ترم تابستان آیلتس')
  })

  it('displays instructor term packages, handles enrollment conflicts, and surfaces clear single-slot unavailable errors', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore(pinia).user = {
      id: 'stu-1',
      email: 'student@institute.com',
      role: 'student',
      roles: ['student'],
      permissions: ['student:enrollments', 'student:bookings', 'instructors:discover'],
      created_at: '2026-12-01T10:00:00Z',
      full_name: 'نیلوفر مرادی',
    }

    const samplePackage = {
      id: 'pkg-10',
      instructor_id: 'inst-1',
      title: 'ترم مکالمه پیشرفته',
      total_sessions: 8,
      price: 3600000,
      duration_minutes: 60,
      day_of_week: ['Saturday', 'Thursday'] as ('Saturday' | 'Thursday')[],
      alternating_weeks: true,
      start_time: '10:00',
      is_active: true,
      enrolled_count: 1,
      created_at: '2026-12-08T10:00:00Z',
    }

    mockFetchInstructor.mockResolvedValue({
      id: 'inst-1',
      full_name: 'سارا کریمی',
      avatar_url: '',
      short_summary: 'مدرس آیلتس',
      bio: 'تجربه تدریس آیلتس',
      teaching_languages: ['انگلیسی'],
      hourly_rate: 450000,
      average_rating: 4.9,
      years_of_experience: 8,
      education_level: 'کارشناسی ارشد',
      is_favorite: false,
      availability_slots: [
        {
          id: 'slot-1',
          start_at: '2027-01-10T10:00:00.000Z',
          end_at: '2027-01-10T11:00:00.000Z',
          is_booked: false,
        },
      ],
      packages: [samplePackage],
      reviews: [],
    })
    mockFetchStudentEnrollments.mockResolvedValue([])
    mockEnrollInPackage
      .mockRejectedValueOnce(
        new ApiError(409, 'SCHEDULE_CONFLICT', 'Conflict', {
          conflicts: [{ start_at: '2026-12-10T06:30:00.000Z' }],
        }),
      )
      .mockResolvedValueOnce({
        enrollment: {
          id: 'enr-1',
          student_id: 'stu-1',
          package_id: 'pkg-10',
          status: 'active',
          amount_paid: 3600000,
          payment_reference: 'PAY-1234ABCD',
          created_at: '2026-12-08T10:00:00Z',
        },
        package: samplePackage,
        classes: new Array(8).fill({ id: 'bk' }),
        payment: {
          status: 'paid',
          method: 'online_gateway',
          amount: 3600000,
          reference: 'PAY-1234ABCD',
        },
      })
    mockCreateBooking.mockRejectedValueOnce(new ApiError(409, 'SLOT_UNAVAILABLE', 'Slot already booked'))

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/dashboard/student/discover/inst-1')
    await router.isReady()

    const wrapper = mount(InstructorDetailPage, {
      global: { plugins: [pinia, router] },
    })
    await flushPromises()

    expect(wrapper.find('[data-test="term-packages-section"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('ترم مکالمه پیشرفته')

    // Verify single-slot unavailable error clears slot and informs user clearly
    await wrapper.get('[data-test="availability-slot"]').trigger('click')
    await wrapper.get('[data-test="book-class"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-test="booking-drawer"]').text()).toContain('تکمیل')

    await wrapper.get('[data-test="enroll-term-btn"]').trigger('click')
    expect(wrapper.find('[data-test="term-enroll-modal"]').exists()).toBe(true)

    // First attempt returns conflict error
    await wrapper.get('[data-test="confirm-term-enroll"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="term-enroll-error"]').exists()).toBe(true)

    // Second attempt succeeds
    await wrapper.get('[data-test="confirm-term-enroll"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="term-enroll-success"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('PAY-1234ABCD')
  })
})

