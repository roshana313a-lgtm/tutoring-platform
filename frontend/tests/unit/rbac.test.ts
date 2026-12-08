// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import RoleManagementPage from '../../src/features/admin/pages/RoleManagementPage.vue'
import type { User } from '../../src/features/auth/api/auth'
import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import { routes } from '../../src/router'
import { ApiError, clearStoredToken, http, setStoredToken } from '../../src/shared/api/http'

const ROLES_FIXTURE = [
  {
    id: 'role-admin',
    code: 'admin',
    name_fa: 'مدیر کل سامانه',
    name_en: 'System Administrator',
    description: 'دسترسی کامل',
    is_system: true,
    permissions: ['admin:dashboard', 'admin:roles:manage', 'admin:users:view'],
    user_count: 1,
    created_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 'role-instructor',
    code: 'instructor',
    name_fa: 'مدرس',
    name_en: 'Instructor',
    description: 'مدیریت کلاس‌ها',
    is_system: true,
    permissions: ['instructor:dashboard'],
    user_count: 2,
    created_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 'role-academic',
    code: 'academic_manager',
    name_fa: 'مدیر آموزشی',
    name_en: 'Academic Manager',
    description: 'نظارت آموزشی',
    is_system: false,
    permissions: ['admin:dashboard', 'admin:analytics:view'],
    user_count: 0,
    created_at: '2026-12-01T10:00:00Z',
  },
]

const PERMS_FIXTURE = [
  {
    id: 'p1',
    code: 'admin:dashboard',
    module: 'admin',
    label_fa: 'داشبورد مدیریت',
    label_en: 'Admin dashboard',
  },
  {
    id: 'p2',
    code: 'admin:roles:manage',
    module: 'admin',
    label_fa: 'مدیریت نقش‌ها',
    label_en: 'Manage roles',
  },
  {
    id: 'p3',
    code: 'admin:analytics:view',
    module: 'admin',
    label_fa: 'مشاهده آمار',
    label_en: 'View analytics',
  },
  {
    id: 'p4',
    code: 'instructor:dashboard',
    module: 'instructor',
    label_fa: 'داشبورد مدرس',
    label_en: 'Instructor dashboard',
  },
]

const USERS_FIXTURE: User[] = [
  {
    id: 'adm-1',
    email: 'admin@institute.com',
    role: 'admin',
    roles: ['admin'],
    created_at: '2026-12-01T10:00:00Z',
    full_name: 'مدیر مؤسسه',
    is_active: true,
  },
  {
    id: 'inst-1',
    email: 'sara@institute.com',
    role: 'instructor',
    roles: ['instructor'],
    created_at: '2026-12-01T10:00:00Z',
    full_name: 'سارا کریمی',
    is_active: true,
  },
]

async function mountRolesPage() {
  setStoredToken('test-token')
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = {
    id: 'adm-1',
    email: 'admin@institute.com',
    role: 'admin',
    roles: ['admin'],
    permissions: ['admin:dashboard', 'admin:roles:manage'],
    created_at: '2026-12-01T10:00:00Z',
    full_name: 'مدیر مؤسسه',
  }

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/dashboard/admin/roles')
  await router.isReady()

  const wrapper = mount(RoleManagementPage, { global: { plugins: [pinia, router] } })
  await flushPromises()
  await flushPromises()
  return { wrapper, router, pinia }
}

afterEach(() => {
  clearStoredToken()
  vi.restoreAllMocks()
})

describe('Multi-role RBAC & RoleManagementPage', () => {
  it('supports multi-role and permission helpers on useAuthStore', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore(pinia)
    auth.user = {
      id: 'u-1',
      email: 'multi@institute.com',
      role: 'instructor',
      roles: ['instructor', 'academic_manager'],
      permissions: ['instructor:dashboard', 'admin:dashboard'],
      created_at: '2026-12-01T10:00:00Z',
    }

    expect(auth.userRoles).toEqual(['instructor', 'academic_manager'])
    expect(auth.hasRole('academic_manager')).toBe(true)
    expect(auth.hasAnyRole(['admin', 'academic_manager'])).toBe(true)
    expect(auth.hasPermission('admin:dashboard')).toBe(true)
    expect(auth.hasPermission('admin:roles:manage')).toBe(false)
  })

  it('assigns multiple roles to a user and handles last-admin 409 error', async () => {
    vi.spyOn(http, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/v1/admin/roles') return ROLES_FIXTURE
      if (url === '/api/v1/admin/permissions') return PERMS_FIXTURE
      if (url === '/api/v1/admin/users?include_admins=true') return USERS_FIXTURE
      return []
    })

    const putSpy = vi.spyOn(http, 'put').mockResolvedValueOnce({
      ...USERS_FIXTURE[1]!,
      roles: ['instructor', 'academic_manager'],
    })

    const { wrapper } = await mountRolesPage()

    const rows = wrapper.findAll('[data-test="roles-user-row"]')
    expect(rows).toHaveLength(2)

    await rows[1]!.get('[data-test="edit-user-roles"]').trigger('click')
    await wrapper.get('[data-test="role-checkbox-academic_manager"]').setValue(true)
    await wrapper.get('[data-test="user-roles-modal"] form').trigger('submit.prevent')
    await flushPromises()

    expect(putSpy).toHaveBeenCalledWith('/api/v1/admin/users/inst-1/roles', {
      roles: ['instructor', 'academic_manager'],
    })
    expect(wrapper.get('[data-test="roles-success"]').text()).toContain('سارا کریمی')

    putSpy.mockRejectedValueOnce(
      new ApiError(409, 'CANNOT_REMOVE_LAST_ADMIN', 'Cannot remove admin role from last admin'),
    )
    await rows[0]!.get('[data-test="edit-user-roles"]').trigger('click')
    await wrapper.get('[data-test="role-checkbox-admin"]').setValue(false)
    await wrapper.get('[data-test="role-checkbox-instructor"]').setValue(true)
    await wrapper.get('[data-test="user-roles-modal"] form').trigger('submit.prevent')
    await flushPromises()

    expect(wrapper.get('[data-test="roles-action-error"]').text()).toContain('آخرین مدیر فعال')
  })

  it('creates a custom role and edits permissions in the matrix tab', async () => {
    vi.spyOn(http, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/v1/admin/roles') return ROLES_FIXTURE
      if (url === '/api/v1/admin/permissions') return PERMS_FIXTURE
      if (url === '/api/v1/admin/users?include_admins=true') return USERS_FIXTURE
      return []
    })

    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      id: 'role-reviewer',
      code: 'content_reviewer',
      name_fa: 'ناظر محتوا',
      name_en: 'Content Reviewer',
      description: 'بازبینی نظرات',
      is_system: false,
      permissions: ['profile:read', 'admin:analytics:view'],
      user_count: 0,
      created_at: '2026-12-01T12:00:00Z',
    })

    const { wrapper } = await mountRolesPage()

    await wrapper.get('[data-test="open-create-role"]').trigger('click')
    await wrapper.get('[data-test="create-role-code"]').setValue('content_reviewer')
    await wrapper.get('[data-test="create-role-name-fa"]').setValue('ناظر محتوا')
    await wrapper.get('[data-test="create-role-name-en"]').setValue('Content Reviewer')
    await wrapper.get('[data-test="create-role-description"]').setValue('بازبینی نظرات')
    await wrapper.get('[data-test="create-perm-admin:analytics:view"]').setValue(true)
    await wrapper.get('[data-test="create-role-modal"] form').trigger('submit.prevent')
    await flushPromises()

    expect(postSpy).toHaveBeenCalledWith(
      '/api/v1/admin/roles',
      expect.objectContaining({
        code: 'content_reviewer',
        name_fa: 'ناظر محتوا',
        name_en: 'Content Reviewer',
      }),
    )
    expect(wrapper.get('[data-test="roles-success"]').text()).toContain('ناظر محتوا')
    expect(wrapper.find('[data-test="role-item-content_reviewer"]').exists()).toBe(true)
  })
})
