<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  LoaderCircle,
  Pencil,
  Search,
  Shield,
  ShieldBan,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-vue-next'

import { formatNumber } from '../../../i18n/format'
import { resolveMediaUrl } from '../../../shared/api/media'
import { useToast } from '../../../shared/ui/useToast'
import type { User } from '../../auth/api/auth'
import { useAuthStore } from '../../auth/stores/useAuthStore'
import {
  createAdminUser,
  fetchUsers,
  toggleUserSuspension,
  updateAdminUser,
} from '../api/users'

const PAGE_SIZE = 10

const { t, locale } = useI18n()
const auth = useAuthStore()
const toast = useToast()

const canManageUsers = computed(
  () => auth.hasPermission('admin:users:manage') || (auth.userPermissions.length === 0 && auth.hasRole('admin')),
)
const canManageRoles = computed(
  () => auth.hasPermission('admin:roles:manage') || (auth.userPermissions.length === 0 && auth.hasRole('admin')),
)

const users = ref<User[]>([])
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const successMessage = ref('')
const busyId = ref<string | null>(null)

const searchQuery = ref('')
const roleFilter = ref<'all' | 'student' | 'instructor' | 'admin'>('all')
const statusFilter = ref<'all' | 'active' | 'suspended'>('all')
const includeAdmins = ref(false)
const currentPage = ref(1)

const showCreateAdmin = ref(false)
const createSubmitting = ref(false)
const createForm = reactive({
  full_name: '',
  email: '',
  password: '',
  phone_number: '',
})

const editingUser = ref<User | null>(null)
const editSubmitting = ref(false)
const editForm = reactive({
  full_name: '',
  phone_number: '',
  timezone: 'Asia/Tehran',
  current_level: '',
  hourly_rate: 0,
  education_level: '',
})

const filteredUsers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return users.value.filter((u) => {
    const roles = userRoles(u)
    if (roleFilter.value !== 'all' && !roles.includes(roleFilter.value)) return false
    if (statusFilter.value === 'active' && u.is_active === false) return false
    if (statusFilter.value === 'suspended' && u.is_active !== false) return false
    if (!q) return true
    return (
      displayName(u).toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    )
  })
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredUsers.value.length / PAGE_SIZE)))

const pagedUsers = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE
  return filteredUsers.value.slice(start, start + PAGE_SIZE)
})

watch([searchQuery, roleFilter, statusFilter], () => {
  currentPage.value = 1
})

function displayName(user: User): string {
  const fullName = user.full_name?.trim()
  return fullName && fullName.length > 0 ? fullName : '—'
}

function avatarSrc(user: User): string {
  return resolveMediaUrl(user.avatar_url)
}

function initial(user: User): string {
  return displayName(user).charAt(0).toUpperCase()
}

function userRoles(user: User): string[] {
  return Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : [user.role]
}

function roleLabel(role: string): string {
  if (role === 'admin' || role === 'instructor' || role === 'student' || role === 'academic_manager') {
    return t(`roles.${role}`)
  }
  return role
}

async function load(withAdmins = includeAdmins.value): Promise<void> {
  loading.value = true
  loadError.value = ''

  try {
    users.value = withAdmins ? await fetchUsers(true) : await fetchUsers()
  } catch {
    loadError.value = t('errors.users')
  } finally {
    loading.value = false
  }
}

async function toggleIncludeAdmins(): Promise<void> {
  if (!includeAdmins.value && roleFilter.value === 'admin') {
    roleFilter.value = 'all'
  }
  await load(includeAdmins.value)
}

async function toggle(user: User): Promise<void> {
  busyId.value = user.id
  actionError.value = ''
  successMessage.value = ''

  try {
    const updated = await toggleUserSuspension(user.id)
    users.value = users.value.map((item) =>
      item.id === updated.id ? { ...item, is_active: updated.is_active } : item,
    )
    const msg = updated.is_active
      ? t('admin.users.activatedMessage', { name: displayName(user) })
      : t('admin.users.suspendedMessage', { name: displayName(user) })
    successMessage.value = msg
    toast.success(msg)
  } catch {
    actionError.value = t('errors.userToggle')
    toast.error(t('errors.userToggle'))
  } finally {
    busyId.value = null
  }
}

function openEditDrawer(user: User): void {
  editingUser.value = user
  editForm.full_name = user.full_name ?? ''
  editForm.phone_number = user.phone_number ?? ''
  editForm.timezone = user.timezone || 'Asia/Tehran'
  editForm.current_level = user.current_level ?? ''
  editForm.hourly_rate = user.hourly_rate ?? 0
  editForm.education_level = user.education_level ?? ''
}

async function submitEditUser(): Promise<void> {
  if (!editingUser.value) return
  editSubmitting.value = true
  actionError.value = ''
  successMessage.value = ''
  try {
    const roles = userRoles(editingUser.value)
    const payload: Record<string, unknown> = {
      full_name: editForm.full_name.trim(),
      phone_number: editForm.phone_number.trim(),
      timezone: editForm.timezone.trim(),
    }
    if (roles.includes('instructor')) {
      payload.hourly_rate = Number(editForm.hourly_rate)
      payload.education_level = editForm.education_level.trim()
    }
    if (roles.includes('student')) {
      payload.current_level = editForm.current_level.trim()
    }

    const updated = await updateAdminUser(editingUser.value.id, payload)
    users.value = users.value.map((item) => (item.id === updated.id ? updated : item))
    editingUser.value = null
    successMessage.value = t('admin.users.updateSuccess', { name: displayName(updated) })
    toast.success(successMessage.value)
  } catch {
    actionError.value = t('admin.users.updateError')
    toast.error(actionError.value)
  } finally {
    editSubmitting.value = false
  }
}

async function submitCreateAdmin(): Promise<void> {
  createSubmitting.value = true
  actionError.value = ''
  successMessage.value = ''
  try {
    const created = await createAdminUser({
      full_name: createForm.full_name.trim(),
      email: createForm.email.trim(),
      password: createForm.password,
      phone_number: createForm.phone_number.trim(),
    })
    showCreateAdmin.value = false
    createForm.full_name = ''
    createForm.email = ''
    createForm.password = ''
    createForm.phone_number = ''
    includeAdmins.value = true
    await load(true)
    successMessage.value = t('admin.users.createSuccess', { name: displayName(created) })
    toast.success(successMessage.value)
  } catch {
    actionError.value = t('admin.users.createError')
    toast.error(actionError.value)
  } finally {
    createSubmitting.value = false
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (editingUser.value) editingUser.value = null
  else if (showCreateAdmin.value) showCreateAdmin.value = false
}

onMounted(() => {
  window.addEventListener('keydown', handleEscape)
  void load(false)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleEscape)
})
</script>

<template>
  <section class="users-page" data-test="users-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('admin.users.eyebrow') }}</p>
        <h2>{{ t('admin.users.title') }}</h2>
        <p class="subtitle">{{ t('admin.users.subtitle') }}</p>
      </div>
      <div class="header-actions">
        <RouterLink
          v-if="canManageRoles"
          :to="{ name: 'dashboard-admin-roles' }"
          class="action"
          data-test="open-role-management"
        >
          <Shield :size="15" />
          {{ t('nav.manageRoles') }}
        </RouterLink>
        <button
          v-if="canManageUsers"
          type="button"
          class="action primary-btn"
          data-test="open-create-admin"
          @click="showCreateAdmin = true"
        >
          <UserPlus :size="15" />
          {{ t('admin.users.addAdminBtn') }}
        </button>
        <span class="counter">
          <Users :size="15" />
          {{ t('admin.users.count', { count: users.length }) }}
        </span>
      </div>
    </header>

    <p v-if="successMessage" class="banner banner-success" data-test="users-success">
      {{ successMessage }}
    </p>
    <p v-if="actionError" class="banner banner-error" role="alert" data-test="users-action-error">
      {{ actionError }}
    </p>

    <div class="toolbar-row">
      <label class="search-box">
        <Search :size="15" aria-hidden="true" />
        <input
          v-model="searchQuery"
          type="search"
          :placeholder="t('admin.users.searchPlaceholder')"
          data-test="users-search"
        />
      </label>

      <div class="filter-controls">
        <select v-model="roleFilter" class="select-control" data-test="users-role-filter">
          <option value="all">{{ t('admin.users.roleFilters.all') }}</option>
          <option value="student">{{ t('roles.student') }}</option>
          <option value="instructor">{{ t('roles.instructor') }}</option>
          <option v-if="includeAdmins" value="admin">{{ t('roles.admin') }}</option>
        </select>

        <select v-model="statusFilter" class="select-control" data-test="users-status-filter">
          <option value="all">{{ t('admin.users.statusFilters.all') }}</option>
          <option value="active">{{ t('admin.users.statusActive') }}</option>
          <option value="suspended">{{ t('admin.users.statusSuspended') }}</option>
        </select>

        <label class="checkbox-label">
          <input
            v-model="includeAdmins"
            type="checkbox"
            data-test="users-include-admins"
            @change="toggleIncludeAdmins"
          />
          {{ t('admin.users.includeAdmins') }}
        </label>
      </div>
    </div>

    <div class="panel">
      <p v-if="loading" class="state" data-test="users-loading">
        <LoaderCircle :size="16" class="spin" />
        {{ t('common.loading') }}
      </p>

      <p v-else-if="loadError" class="state state-error" role="alert" data-test="users-error">
        {{ loadError }}
      </p>

      <p v-else-if="filteredUsers.length === 0" class="state" data-test="users-empty">
        {{ t('admin.users.empty') }}
      </p>

      <div v-else class="table-scroll">
        <table class="users-table">
          <thead>
            <tr>
              <th scope="col">{{ t('admin.users.columns.name') }}</th>
              <th scope="col">{{ t('admin.users.columns.email') }}</th>
              <th scope="col">{{ t('admin.users.columns.role') }}</th>
              <th scope="col">{{ t('admin.users.columns.status') }}</th>
              <th scope="col">{{ t('admin.users.columns.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in pagedUsers" :key="user.id" data-test="user-row">
              <td class="name">
                <span class="name-cell">
                  <img
                    v-if="avatarSrc(user)"
                    :src="avatarSrc(user)"
                    class="name-avatar name-avatar-image"
                    alt=""
                    data-test="user-avatar-image"
                  />
                  <span v-else class="name-avatar" aria-hidden="true">{{ initial(user) }}</span>
                  <span>{{ displayName(user) }}</span>
                </span>
              </td>
              <td class="email">{{ user.email }}</td>
              <td>
                <div class="role-chips" data-test="user-role">
                  <span v-for="code in userRoles(user)" :key="code" class="role-chip">
                    {{ roleLabel(code) }}
                  </span>
                </div>
              </td>
              <td>
                <span
                  class="status-chip"
                  :class="user.is_active === false ? 'status-suspended' : 'status-active'"
                  data-test="user-status"
                >
                  {{ user.is_active === false ? t('admin.users.statusSuspended') : t('admin.users.statusActive') }}
                </span>
              </td>
              <td>
                <div v-if="canManageUsers" class="row-actions">
                  <button
                    type="button"
                    class="action edit-btn"
                    data-test="edit-user"
                    @click="openEditDrawer(user)"
                  >
                    <Pencil :size="14" />
                    {{ t('admin.users.editBtn') }}
                  </button>
                  <button
                    type="button"
                    class="action"
                    :class="user.is_active === false ? 'activate' : 'suspend'"
                    data-test="toggle-button"
                    :disabled="busyId === user.id"
                    @click="toggle(user)"
                  >
                    <ShieldCheck v-if="user.is_active === false" :size="15" />
                    <ShieldBan v-else :size="15" />
                    {{ user.is_active === false ? t('admin.users.activate') : t('admin.users.suspend') }}
                  </button>
                </div>
                <span v-else class="email">—</span>
              </td>
            </tr>
          </tbody>
        </table>

        <div v-if="totalPages > 1" class="pager" data-test="users-pager">
          <button type="button" class="action" :disabled="currentPage <= 1" @click="currentPage -= 1">
            {{ t('common.prevPage') }}
          </button>
          <span class="pager-info tabular">
            {{
              t('common.pageOf', {
                current: formatNumber(currentPage, locale),
                total: formatNumber(totalPages, locale),
              })
            }}
          </span>
          <button type="button" class="action" :disabled="currentPage >= totalPages" @click="currentPage += 1">
            {{ t('common.nextPage') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Create Admin Modal -->
    <div
      v-if="showCreateAdmin"
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      data-test="create-admin-modal"
      @click.self="showCreateAdmin = false"
    >
      <form class="modal-card" @submit.prevent="submitCreateAdmin">
        <header class="modal-head">
          <h3>{{ t('admin.users.createModal.title') }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="showCreateAdmin = false"
          >
            <X :size="16" />
          </button>
        </header>

        <label class="field">
          <span>{{ t('admin.users.createModal.fullName') }}</span>
          <input v-model="createForm.full_name" required type="text" data-test="admin-create-name" />
        </label>
        <label class="field">
          <span>{{ t('admin.users.createModal.email') }}</span>
          <input v-model="createForm.email" required type="email" dir="ltr" data-test="admin-create-email" />
        </label>
        <label class="field">
          <span>{{ t('admin.users.createModal.password') }}</span>
          <input v-model="createForm.password" required minlength="8" type="password" dir="ltr" data-test="admin-create-password" />
        </label>
        <label class="field">
          <span>{{ t('admin.users.createModal.phone') }}</span>
          <input v-model="createForm.phone_number" type="text" dir="ltr" data-test="admin-create-phone" />
        </label>

        <div class="modal-actions">
          <button type="button" class="action" @click="showCreateAdmin = false">{{ t('common.cancel') }}</button>
          <button type="submit" class="action primary-btn" :disabled="createSubmitting" data-test="admin-create-submit">
            {{ createSubmitting ? t('admin.users.createModal.creating') : t('admin.users.createModal.submit') }}
          </button>
        </div>
      </form>
    </div>

    <!-- Edit User Drawer -->
    <div
      v-if="editingUser"
      class="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      data-test="edit-user-drawer"
      @click.self="editingUser = null"
    >
      <form class="drawer-panel" @submit.prevent="submitEditUser">
        <header class="modal-head">
          <div>
            <p class="eyebrow">{{ t('admin.users.editDrawer.eyebrow') }}</p>
            <h3>{{ editingUser.email }}</h3>
          </div>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="editingUser = null"
          >
            <X :size="16" />
          </button>
        </header>

        <label class="field">
          <span>{{ t('admin.users.editDrawer.fullName') }}</span>
          <input v-model="editForm.full_name" required type="text" data-test="edit-user-name" />
        </label>
        <label class="field">
          <span>{{ t('admin.users.editDrawer.phone') }}</span>
          <input v-model="editForm.phone_number" type="text" dir="ltr" data-test="edit-user-phone" />
        </label>
        <label class="field">
          <span>{{ t('admin.users.editDrawer.timezone') }}</span>
          <input v-model="editForm.timezone" type="text" dir="ltr" data-test="edit-user-timezone" />
        </label>

        <label v-if="userRoles(editingUser).includes('student')" class="field">
          <span>{{ t('admin.users.editDrawer.level') }}</span>
          <input v-model="editForm.current_level" type="text" data-test="edit-user-level" />
        </label>

        <template v-if="userRoles(editingUser).includes('instructor')">
          <label class="field">
            <span>{{ t('admin.users.editDrawer.rate') }}</span>
            <input v-model.number="editForm.hourly_rate" type="number" min="0" data-test="edit-user-rate" />
          </label>
          <label class="field">
            <span>{{ t('admin.users.editDrawer.education') }}</span>
            <input v-model="editForm.education_level" type="text" data-test="edit-user-education" />
          </label>
        </template>

        <div class="modal-actions">
          <button type="button" class="action" @click="editingUser = null">{{ t('common.close') }}</button>
          <button type="submit" class="action primary-btn" :disabled="editSubmitting" data-test="edit-user-submit">
            {{ editSubmitting ? t('admin.users.editDrawer.saving') : t('admin.users.editDrawer.save') }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<style scoped>
.users-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  padding: 24px 28px;
  background: var(--primary-surface);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.header-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.page-header h2 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-title);
}

.subtitle {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.counter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-sm);
  font-weight: 700;
  white-space: nowrap;
}

.banner {
  margin: 0;
  padding: 12px 18px;
  border-radius: var(--radius);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.banner-success {
  border: 1px solid rgba(22, 163, 74, 0.35);
  background: rgba(22, 163, 74, 0.08);
  color: var(--success);
}

.banner-error {
  border: 1px solid var(--error);
  background: rgba(185, 28, 28, 0.08);
  color: var(--error);
}

.toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 240px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
  color: var(--text-muted);
}

.search-box input {
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-sm);
  outline: none;
}

.filter-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.select-control {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
}

.checkbox-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text);
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
}

.panel {
  padding: 20px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  padding: 32px 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.state-error {
  color: var(--error);
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.table-scroll {
  overflow-x: auto;
}

.users-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.users-table th,
.users-table td {
  padding: 13px 10px;
  border-bottom: 1px solid var(--border);
  font-size: var(--font-size-sm);
  white-space: nowrap;
}

.users-table th {
  color: var(--text-muted);
  font-weight: 600;
}

.users-table tbody tr:hover {
  background: var(--bg);
}

.name {
  font-weight: 600;
}

.name-cell {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.name-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.name-avatar-image {
  padding: 0;
  object-fit: cover;
}

.email {
  color: var(--text-muted);
}

.role-chips {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.role-chip {
  padding: 4px 11px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.status-chip {
  padding: 4px 11px;
  border-radius: 8px;
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.status-active {
  background: rgba(22, 163, 74, 0.12);
  color: var(--success);
}

.status-suspended {
  background: rgba(185, 28, 28, 0.1);
  color: var(--error);
}

.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 13px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.primary-btn {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.primary-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.edit-btn:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.suspend {
  border-color: var(--border);
  color: var(--error);
}

.suspend:hover:not(:disabled) {
  border-color: var(--error);
  background: rgba(185, 28, 28, 0.08);
}

.activate {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.action:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding-top: 14px;
}

.pager-info {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.tabular {
  font-variant-numeric: tabular-nums;
}

.modal-backdrop,
.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  background: rgba(15, 23, 42, 0.45);
}

.modal-backdrop {
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.drawer-backdrop {
  justify-content: flex-end;
}

.modal-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(440px, 100%);
  padding: 24px;
  border-radius: var(--radius-lg);
  background: var(--card-bg);
}

.drawer-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(440px, 100vw);
  height: 100%;
  overflow-y: auto;
  padding: 24px;
  background: var(--card-bg);
}

.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border);
}

.modal-head h3 {
  margin: 0;
  color: var(--primary);
}

.close-btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.field input {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-sm);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 8px;
}
</style>
