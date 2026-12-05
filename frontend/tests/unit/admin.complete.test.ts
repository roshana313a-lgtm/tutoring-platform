// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import AdminSettingsPage from '../../src/features/admin/pages/AdminSettingsPage.vue'
import ComplaintsPage from '../../src/features/admin/pages/ComplaintsPage.vue'
import ManageInstructorsPage from '../../src/features/admin/pages/ManageInstructorsPage.vue'
import ServiceQualityPage from '../../src/features/admin/pages/ServiceQualityPage.vue'
import UserManagementPage from '../../src/features/admin/pages/UserManagementPage.vue'
import type { User } from '../../src/features/auth/api/auth'
import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import AdminDashboard from '../../src/features/dashboard/pages/AdminDashboard.vue'
import SupportPage from '../../src/features/support/pages/SupportPage.vue'
import { routes } from '../../src/router'
import { clearStoredToken, http, setStoredToken } from '../../src/shared/api/http'

function activateRole(role: 'admin' | 'student' = 'admin') {
  setStoredToken('test-token')
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = {
    id: `${role}-1`,
    email: `${role}@institute.com`,
    role,
    created_at: '2026-11-26T10:00:00Z',
    full_name: role === 'admin' ? 'مدیر مؤسسه' : 'زبان‌آموز تست',
  }
  return pinia
}

async function mountWithRouter(component: unknown, path: string, role: 'admin' | 'student' = 'admin') {
  const pinia = activateRole(role)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component as never, { global: { plugins: [pinia, router] } })
  await flushPromises()
  await flushPromises()
  return wrapper
}

function makeInstructor(): User {
  return {
    id: 'inst-10',
    email: 'nima@institute.com',
    role: 'instructor',
    created_at: '2026-11-26T10:00:00Z',
    full_name: 'نیما کاظمی',
    bio: 'مدرس آیلتس',
    education_level: 'کارشناسی ارشد',
    years_of_experience: 5,
    hourly_rate: 280000,
    teaching_languages: ['انگلیسی'],
    resume_file_name: 'nima-cv.pdf',
    certifications: ['CELTA'],
    teaching_history: [],
    is_approved: false,
    is_active: true,
  }
}

afterEach(() => {
  clearStoredToken()
  vi.restoreAllMocks()
})

describe('complete admin panel workflows', () => {
  it('opens verification drawer and sends reject reason', async () => {
    vi.spyOn(http, 'get').mockResolvedValue([makeInstructor()])
    const patchSpy = vi.spyOn(http, 'patch').mockResolvedValue({
      ...makeInstructor(),
      rejection_reason: 'رزومه واضح‌تر بارگذاری شود',
    })

    const wrapper = await mountWithRouter(ManageInstructorsPage, '/dashboard/manage-instructors')
    await wrapper.get('[data-test="inspect-instructor"]').trigger('click')
    expect(wrapper.get('[data-test="instructor-drawer"]').text()).toContain('nima-cv.pdf')
    expect(wrapper.get('[data-test="instructor-discovery-preview"]').text()).toContain('نیما کاظمی')

    await wrapper.get('[data-test="drawer-reject-reason"]').setValue('رزومه واضح‌تر بارگذاری شود')
    await wrapper.get('[data-test="drawer-reject-submit"]').trigger('click')
    await flushPromises()

    expect(patchSpy).toHaveBeenCalledWith('/api/v1/admin/instructors/inst-10/reject', {
      reason: 'رزومه واضح‌تر بارگذاری شود',
    })
  })

  it('creates a new admin and edits an existing user', async () => {
    const student: User = {
      id: 'stu-1',
      email: 'ali@institute.com',
      role: 'student',
      created_at: '2026-11-26T10:00:00Z',
      full_name: 'علی مرادی',
      phone_number: '09120001122',
      timezone: 'Asia/Tehran',
      current_level: 'B1',
      is_active: true,
    }
    vi.spyOn(http, 'get').mockResolvedValue([student])
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      id: 'adm-2',
      email: 'ops@institute.com',
      role: 'admin',
      created_at: '2026-11-27T10:00:00Z',
      full_name: 'مدیر عملیات',
      is_active: true,
    })
    const patchSpy = vi.spyOn(http, 'patch').mockResolvedValue({
      ...student,
      full_name: 'علی مرادی جدید',
    })

    const wrapper = await mountWithRouter(UserManagementPage, '/dashboard/admin/users')

    await wrapper.get('[data-test="open-create-admin"]').trigger('click')
    await wrapper.get('[data-test="admin-create-name"]').setValue('مدیر عملیات')
    await wrapper.get('[data-test="admin-create-email"]').setValue('ops@institute.com')
    await wrapper.get('[data-test="admin-create-password"]').setValue('StrongPass123!')
    await wrapper.get('[data-test="create-admin-modal"] form').trigger('submit.prevent')
    await flushPromises()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/admin/admins', {
      full_name: 'مدیر عملیات',
      email: 'ops@institute.com',
      password: 'StrongPass123!',
      phone_number: '',
    })

    await wrapper.get('[data-test="edit-user"]').trigger('click')
    await wrapper.get('[data-test="edit-user-name"]').setValue('علی مرادی جدید')
    await wrapper.get('[data-test="edit-user-drawer"] form').trigger('submit.prevent')
    await flushPromises()

    expect(patchSpy).toHaveBeenCalledWith(
      '/api/v1/admin/users/stu-1',
      expect.objectContaining({ full_name: 'علی مرادی جدید' }),
    )
  })

  it('saves complaint official reply and internal note, and displays reply on SupportPage', async () => {
    const ticket = {
      id: 'cmp-1',
      user_id: 'stu-1',
      user_name: 'علی مرادی',
      user_email: 'ali@institute.com',
      subject: 'اختلال در ورود به کلاس',
      description: 'لینک جلسه باز نشد.',
      status: 'open' as const,
      admin_reply: '',
      internal_note: '',
      assigned_to: null,
      created_at: '2026-11-26T10:00:00Z',
    }
    vi.spyOn(http, 'get').mockResolvedValue([ticket])
    const patchSpy = vi.spyOn(http, 'patch').mockResolvedValue({
      ...ticket,
      status: 'in_progress',
      admin_reply: 'لینک جدید ارسال شد.',
      internal_note: 'یادداشت داخلی تیم فنی',
      assigned_to: 'پشتیبانی فنی',
    })

    const adminWrapper = await mountWithRouter(ComplaintsPage, '/dashboard/admin/complaints')
    await adminWrapper.get('[data-test="complaint-drawer-btn"]').trigger('click')
    await adminWrapper.get('[data-test="drawer-status-select"]').setValue('in_progress')
    await adminWrapper.get('[data-test="drawer-assigned-to"]').setValue('پشتیبانی فنی')
    await adminWrapper.get('[data-test="drawer-admin-reply"]').setValue('لینک جدید ارسال شد.')
    await adminWrapper.get('[data-test="drawer-internal-note"]').setValue('یادداشت داخلی تیم فنی')
    await adminWrapper.get('[data-test="complaint-drawer"] form').trigger('submit.prevent')
    await flushPromises()

    expect(patchSpy).toHaveBeenCalledWith('/api/v1/admin/complaints/cmp-1', {
      status: 'in_progress',
      assigned_to: 'پشتیبانی فنی',
      admin_reply: 'لینک جدید ارسال شد.',
      internal_note: 'یادداشت داخلی تیم فنی',
    })

    vi.spyOn(http, 'get').mockResolvedValue([
      {
        id: 'cmp-1',
        user_id: 'stu-1',
        subject: 'اختلال در ورود به کلاس',
        description: 'لینک جلسه باز نشد.',
        status: 'in_progress',
        admin_reply: 'لینک جدید ارسال شد.',
        created_at: '2026-11-26T10:00:00Z',
      },
    ])
    const supportWrapper = await mountWithRouter(SupportPage, '/dashboard/support', 'student')
    expect(supportWrapper.get('[data-test="ticket-admin-reply"]').text()).toContain('لینک جدید ارسال شد.')
    expect(supportWrapper.text()).not.toContain('یادداشت داخلی تیم فنی')
  })

  it('corrects booking attendance with reason and moderates reviews in ServiceQualityPage', async () => {
    const getSpy = vi.spyOn(http, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/v1/admin/quality') {
        return { total_classes: 5, average_rating: 4.5, suspended_users: 1 }
      }
      if (url === '/api/v1/admin/bookings') {
        return [
          {
            id: 'bk-1',
            student_id: 'stu-1',
            instructor_id: 'inst-1',
            student_name: 'علی',
            student_email: 'ali@institute.com',
            instructor_name: 'سارا',
            start_at: '2026-11-26T10:00:00Z',
            end_at: '2026-11-26T11:00:00Z',
            is_trial: false,
            status: 'completed',
            session_status: 'completed',
            attendance: 'absent',
            attendance_dispute_reason: 'اینترنت قطع بود اما حاضر بودم',
            history: [],
          },
        ]
      }
      if (url === '/api/v1/admin/reviews') {
        return [
          {
            id: 'rev-1',
            booking_id: 'bk-1',
            instructor_id: 'inst-1',
            instructor_name: 'سارا',
            instructor_email: 'sara@institute.com',
            student_id: 'stu-1',
            student_name: 'علی',
            rating: 2,
            comment: 'نظر نامربوط',
            moderation_status: 'published',
            moderation_reason: null,
            moderated_at: null,
            created_at: '2026-11-26T10:00:00Z',
            moderation_request: {
              id: 'mod-1',
              review_id: 'rev-1',
              instructor_id: 'inst-1',
              reason: 'خارج از موضوع کلاس',
              status: 'pending',
              created_at: '2026-11-26T12:00:00Z',
            },
          },
        ]
      }
      return []
    })

    const patchSpy = vi.spyOn(http, 'patch').mockResolvedValue({
      id: 'bk-1',
      student_id: 'stu-1',
      instructor_id: 'inst-1',
      student_name: 'علی',
      student_email: 'ali@institute.com',
      instructor_name: 'سارا',
      start_at: '2026-11-26T10:00:00Z',
      end_at: '2026-11-26T11:00:00Z',
      is_trial: false,
      status: 'completed',
      session_status: 'completed',
      attendance: 'present',
      attendance_dispute_reason: null,
      history: [{ id: 'h1', booking_id: 'bk-1', action: 'admin_attendance_correction', previous_value: 'absent', new_value: 'present', actor_id: 'admin-1', actor_email: 'admin@institute.com', reason: 'تایید گزارش فنی', created_at: '2026-11-26T13:00:00Z' }],
    })

    const wrapper = await mountWithRouter(ServiceQualityPage, '/dashboard/quality')
    await wrapper.get('[data-test="quality-tab-bookings"]').trigger('click')
    await flushPromises()
    expect(getSpy).toHaveBeenCalledWith('/api/v1/admin/bookings')

    await wrapper.get('[data-test="correct-attendance-btn"]').trigger('click')
    await wrapper.get('[data-test="attendance-select"]').setValue('present')
    await wrapper.get('[data-test="attendance-reason"]').setValue('تایید گزارش فنی')
    await wrapper.get('[data-test="attendance-modal"] form').trigger('submit.prevent')
    await flushPromises()

    expect(patchSpy).toHaveBeenCalledWith('/api/v1/admin/bookings/bk-1/attendance', {
      attendance: 'present',
      reason: 'تایید گزارش فنی',
    })

    await wrapper.get('[data-test="quality-tab-reviews"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-test="moderate-hide"]').trigger('click')
    await wrapper.get('[data-test="moderate-reason"]').setValue('نقض قوانین محتوا')
    await wrapper.get('[data-test="review-moderate-modal"] form').trigger('submit.prevent')
    await flushPromises()

    expect(patchSpy).toHaveBeenCalledWith('/api/v1/admin/reviews/rev-1/moderate', {
      moderation_status: 'hidden',
      reason: 'نقض قوانین محتوا',
    })
  })

  it('manages taxonomy, masked SMTP config, and audit logs in AdminSettingsPage', async () => {
    vi.spyOn(http, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/v1/admin/settings') {
        return {
          institute_name: 'مؤسسه',
          support_email: 'support@institute.com',
          default_class_duration: 60,
          min_cancellation_hours: 24,
          default_hourly_rate: 250000,
          currency: 'تومان',
          commission_rate: 10,
          enable_email_notifications: true,
          maintenance_mode: false,
        }
      }
      if (url === '/api/v1/admin/taxonomy') {
        return []
      }
      if (url === '/api/v1/admin/integrations/smtp') {
        return {
          host: 'smtp.institute.local',
          port: 587,
          username: 'mailer',
          has_password: true,
          password_masked: '••••••••',
          sender_name: 'مؤسسه',
          sender_email: 'noreply@institute.com',
          use_tls: true,
          last_test_at: null,
          last_test_status: null,
        }
      }
      if (url === '/api/v1/admin/integrations/payment') {
        return {
          provider: 'zarinpal',
          merchant_id: 'merchant-1',
          has_secret_key: true,
          secret_key_masked: '••••1234',
          has_webhook_secret: false,
          webhook_secret_masked: '',
          currency: 'تومان',
          enabled_methods: ['online_gateway'],
          sandbox_mode: true,
        }
      }
      if (url.startsWith('/api/v1/admin/audit-logs')) {
        return [
          {
            id: 'aud-1',
            actor_id: 'admin-1',
            actor_email: 'admin@institute.com',
            actor_role: 'admin',
            action: 'instructor.approve',
            entity_type: 'user',
            entity_id: 'inst-10',
            before: null,
            after: null,
            reason: '',
            created_at: '2026-11-26T10:00:00Z',
          },
        ]
      }
      return []
    })

    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      id: 'tax-1',
      kind: 'subject',
      code: 'ielts',
      label_fa: 'آمادگی آیلتس',
      label_en: 'IELTS Prep',
      active: true,
      created_at: '2026-11-26T10:00:00Z',
    })
    const putSpy = vi.spyOn(http, 'put').mockResolvedValue({
      host: 'smtp.institute.local',
      port: 587,
      username: 'mailer',
      has_password: true,
      password_masked: '••••••••',
      sender_name: 'مؤسسه',
      sender_email: 'noreply@institute.com',
      use_tls: true,
      last_test_at: null,
      last_test_status: null,
    })

    const wrapper = await mountWithRouter(AdminSettingsPage, '/dashboard/admin/settings')

    await wrapper.get('[data-test="settings-workspace-taxonomy"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-test="taxonomy-kind"]').setValue('subject')
    await wrapper.get('[data-test="taxonomy-code"]').setValue('ielts')
    await wrapper.get('[data-test="taxonomy-label-fa"]').setValue('آمادگی آیلتس')
    await wrapper.get('[data-test="taxonomy-label-en"]').setValue('IELTS Prep')
    await wrapper.get('[data-test="taxonomy-panel"] form').trigger('submit.prevent')
    await flushPromises()
    expect(postSpy).toHaveBeenCalledWith('/api/v1/admin/taxonomy', {
      kind: 'subject',
      code: 'ielts',
      label_fa: 'آمادگی آیلتس',
      label_en: 'IELTS Prep',
    })

    await wrapper.get('[data-test="settings-workspace-integrations"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-test="integrations-panel"]').text()).toContain('••••••••')
    expect((wrapper.get('[data-test="smtp-password"]').element as HTMLInputElement).value).toBe('')
    await wrapper.get('[data-test="smtp-save"]').trigger('submit')
    await flushPromises()
    expect(putSpy).toHaveBeenCalled()

    await wrapper.get('[data-test="settings-workspace-audit"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[data-test="audit-row"]')).toHaveLength(1)
  })

  it('switches registration trend date range in AdminDashboard', async () => {
    const getSpy = vi.spyOn(http, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/v1/dashboard/admin/stats') {
        return { total_users: 10, pending_instructors: 1, active_classes: 2, open_complaints: 1 }
      }
      if (url === '/api/v1/admin/users') return []
      if (url === '/api/v1/admin/instructors') return []
      if (url.startsWith('/api/v1/admin/stats/registrations')) {
        return { days: [{ date: '2026-11-26', count: 2 }] }
      }
      return {}
    })

    const wrapper = await mountWithRouter(AdminDashboard, '/dashboard/admin')
    expect(getSpy).toHaveBeenCalledWith('/api/v1/admin/stats/registrations')

    await wrapper.get('[data-test="trend-range-30"]').trigger('click')
    await flushPromises()
    expect(getSpy).toHaveBeenCalledWith('/api/v1/admin/stats/registrations?days=30')
  })
})
