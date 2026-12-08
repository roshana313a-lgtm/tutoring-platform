<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Check,
  KeyRound,
  LoaderCircle,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-vue-next'

import { formatNumber } from '../../../i18n/format'
import { ApiError } from '../../../shared/api/http'
import { resolveMediaUrl } from '../../../shared/api/media'
import { useToast } from '../../../shared/ui/useToast'
import type { User } from '../../auth/api/auth'
import { fetchUsers } from '../api/users'
import {
  createRole,
  fetchPermissions,
  fetchRoles,
  updateRole,
  updateUserRoles,
  type PermissionItem,
  type RoleItem,
} from '../api/roles'

const { t, locale } = useI18n()
const toast = useToast()

const activeTab = ref<'user-roles' | 'roles-matrix'>('user-roles')
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const successMessage = ref('')

const roles = ref<RoleItem[]>([])
const permissions = ref<PermissionItem[]>([])
const users = ref<User[]>([])

const searchQuery = ref('')
const roleFilter = ref<string>('all')

// User-role assignment modal state
const editingUser = ref<User | null>(null)
const selectedUserRoles = ref<string[]>([])
const savingUserRoles = ref(false)

// Role permissions editor state
const selectedRoleId = ref<string>('')
const editingPermissions = ref<string[]>([])
const savingRolePermissions = ref(false)

// Create custom role modal state
const showCreateRole = ref(false)
const creatingRole = ref(false)
const createRoleForm = reactive({
  code: '',
  name_fa: '',
  name_en: '',
  description: '',
  permissions: [] as string[],
})

const LOCKED_ADMIN_PERMISSIONS = new Set(['admin:roles:manage', 'admin:dashboard'])

const roleByCode = computed(() => {
  const map = new Map<string, RoleItem>()
  for (const role of roles.value) {
    map.set(role.code, role)
  }
  return map
})

const selectedRole = computed(() =>
  roles.value.find((role) => role.id === selectedRoleId.value) ?? null,
)

const permissionModules = computed(() => {
  const groups = new Map<string, PermissionItem[]>()
  for (const perm of permissions.value) {
    const existing = groups.get(perm.module) ?? []
    existing.push(perm)
    groups.set(perm.module, existing)
  }
  return Array.from(groups.entries()).map(([moduleName, items]) => ({
    module: moduleName,
    items,
  }))
})

const filteredUsers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return users.value.filter((user) => {
    const currentRoles = effectiveUserRoles(user)
    if (roleFilter.value !== 'all' && !currentRoles.includes(roleFilter.value)) {
      return false
    }
    if (!q) return true
    return (
      displayName(user).toLowerCase().includes(q) ||
      user.email.toLowerCase().includes(q) ||
      currentRoles.some((code) => roleLabel(code).toLowerCase().includes(q))
    )
  })
})

function effectiveUserRoles(user: User): string[] {
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    return user.roles
  }
  return user.role ? [user.role] : []
}

function displayName(user: User): string {
  const fullName = user.full_name?.trim()
  return fullName && fullName.length > 0 ? fullName : user.email.split('@')[0] || '—'
}

function avatarSrc(user: User): string {
  return resolveMediaUrl(user.avatar_url)
}

function initial(user: User): string {
  return displayName(user).charAt(0).toUpperCase()
}

function roleLabel(code: string): string {
  const found = roleByCode.value.get(code)
  if (found) {
    return locale.value === 'en' ? found.name_en : found.name_fa
  }
  if (code === 'admin' || code === 'instructor' || code === 'student' || code === 'academic_manager') {
    return t(`roles.${code}`)
  }
  return code
}

function roleDisplayName(role: RoleItem): string {
  return locale.value === 'en' ? role.name_en : role.name_fa
}

function permissionLabel(perm: PermissionItem): string {
  return locale.value === 'en' ? perm.label_en : perm.label_fa
}

function selectRole(role: RoleItem): void {
  selectedRoleId.value = role.id
  editingPermissions.value = [...role.permissions]
}

async function loadAll(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    const [rolesData, permsData, usersData] = await Promise.all([
      fetchRoles(),
      fetchPermissions(),
      fetchUsers(true),
    ])
    roles.value = rolesData
    permissions.value = permsData
    users.value = usersData
    if (rolesData.length > 0) {
      const current = rolesData.find((r) => r.id === selectedRoleId.value) ?? rolesData[0]!
      selectRole(current)
    }
  } catch {
    loadError.value = t('admin.roles.loadError')
  } finally {
    loading.value = false
  }
}

function openUserRolesModal(user: User): void {
  actionError.value = ''
  successMessage.value = ''
  editingUser.value = user
  selectedUserRoles.value = [...effectiveUserRoles(user)]
}

function toggleUserRole(code: string): void {
  if (selectedUserRoles.value.includes(code)) {
    selectedUserRoles.value = selectedUserRoles.value.filter((item) => item !== code)
  } else {
    selectedUserRoles.value = [...selectedUserRoles.value, code]
  }
}

async function submitUserRoles(): Promise<void> {
  if (!editingUser.value || selectedUserRoles.value.length === 0) return
  savingUserRoles.value = true
  actionError.value = ''
  successMessage.value = ''
  try {
    const updated = await updateUserRoles(editingUser.value.id, selectedUserRoles.value)
    users.value = users.value.map((item) => (item.id === updated.id ? updated : item))
    roles.value = await fetchRoles()
    const msg = t('admin.roles.userRolesSaved', { name: displayName(updated) })
    successMessage.value = msg
    toast.success(msg)
    editingUser.value = null
  } catch (err) {
    if (err instanceof ApiError && err.code === 'CANNOT_REMOVE_LAST_ADMIN') {
      actionError.value = t('admin.roles.lastAdminError')
    } else {
      actionError.value = t('admin.roles.saveError')
    }
    toast.error(actionError.value)
  } finally {
    savingUserRoles.value = false
  }
}

function isLockedPermission(permCode: string): boolean {
  return selectedRole.value?.code === 'admin' && LOCKED_ADMIN_PERMISSIONS.has(permCode)
}

function toggleRolePermission(permCode: string): void {
  if (isLockedPermission(permCode)) return
  if (editingPermissions.value.includes(permCode)) {
    editingPermissions.value = editingPermissions.value.filter((item) => item !== permCode)
  } else {
    editingPermissions.value = [...editingPermissions.value, permCode]
  }
}

async function submitRolePermissions(): Promise<void> {
  if (!selectedRole.value) return
  savingRolePermissions.value = true
  actionError.value = ''
  successMessage.value = ''
  try {
    const updated = await updateRole(selectedRole.value.id, {
      permissions: editingPermissions.value,
    })
    roles.value = roles.value.map((item) => (item.id === updated.id ? updated : item))
    editingPermissions.value = [...updated.permissions]
    const msg = t('admin.roles.rolePermissionsSaved', { role: roleDisplayName(updated) })
    successMessage.value = msg
    toast.success(msg)
  } catch {
    actionError.value = t('admin.roles.saveError')
    toast.error(actionError.value)
  } finally {
    savingRolePermissions.value = false
  }
}

function openCreateRoleModal(): void {
  actionError.value = ''
  successMessage.value = ''
  createRoleForm.code = ''
  createRoleForm.name_fa = ''
  createRoleForm.name_en = ''
  createRoleForm.description = ''
  createRoleForm.permissions = ['profile:read', 'profile:update', 'notifications:manage']
  showCreateRole.value = true
}

function toggleCreatePermission(permCode: string): void {
  if (createRoleForm.permissions.includes(permCode)) {
    createRoleForm.permissions = createRoleForm.permissions.filter((item) => item !== permCode)
  } else {
    createRoleForm.permissions = [...createRoleForm.permissions, permCode]
  }
}

async function submitCreateRole(): Promise<void> {
  creatingRole.value = true
  actionError.value = ''
  successMessage.value = ''
  try {
    const created = await createRole({
      code: createRoleForm.code.trim().toLowerCase(),
      name_fa: createRoleForm.name_fa.trim(),
      name_en: createRoleForm.name_en.trim(),
      description: createRoleForm.description.trim(),
      permissions: createRoleForm.permissions,
    })
    roles.value = [...roles.value, created]
    selectRole(created)
    showCreateRole.value = false
    activeTab.value = 'roles-matrix'
    const msg = t('admin.roles.roleCreated', { role: roleDisplayName(created) })
    successMessage.value = msg
    toast.success(msg)
  } catch (err) {
    if (err instanceof ApiError && err.code === 'ROLE_EXISTS') {
      actionError.value = t('admin.roles.duplicateCodeError')
    } else {
      actionError.value = t('admin.roles.createError')
    }
    toast.error(actionError.value)
  } finally {
    creatingRole.value = false
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (editingUser.value) editingUser.value = null
  else if (showCreateRole.value) showCreateRole.value = false
}

onMounted(() => {
  window.addEventListener('keydown', handleEscape)
  void loadAll()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleEscape)
})
</script>

<template>
  <section class="roles-page" data-test="roles-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('admin.roles.eyebrow') }}</p>
        <h2>{{ t('admin.roles.title') }}</h2>
        <p class="subtitle">{{ t('admin.roles.subtitle') }}</p>
      </div>

      <div class="header-actions">
        <button
          type="button"
          class="action primary-btn"
          data-test="open-create-role"
          @click="openCreateRoleModal"
        >
          <Plus :size="15" />
          {{ t('admin.roles.createRoleBtn') }}
        </button>
        <span class="counter" data-test="roles-count">
          <Shield :size="15" />
          {{ t('admin.roles.rolesCount', { count: formatNumber(roles.length, locale) }) }}
        </span>
      </div>
    </header>

    <div class="tabs-bar" role="tablist">
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'user-roles'"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'user-roles' }"
        data-test="roles-tab-users"
        @click="activeTab = 'user-roles'"
      >
        <Users :size="16" />
        {{ t('admin.roles.tabs.userRoles') }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'roles-matrix'"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'roles-matrix' }"
        data-test="roles-tab-matrix"
        @click="activeTab = 'roles-matrix'"
      >
        <KeyRound :size="16" />
        {{ t('admin.roles.tabs.rolesMatrix') }}
      </button>
    </div>

    <p v-if="successMessage" class="banner banner-success" data-test="roles-success">
      {{ successMessage }}
    </p>
    <p v-if="actionError" class="banner banner-error" role="alert" data-test="roles-action-error">
      {{ actionError }}
    </p>

    <div v-if="loading" class="panel state" data-test="roles-loading">
      <LoaderCircle :size="18" class="spin" />
      <span>{{ t('common.loading') }}</span>
    </div>

    <div v-else-if="loadError" class="panel state state-error" role="alert" data-test="roles-error">
      {{ loadError }}
    </div>

    <!-- Tab 1: Multi-role User Assignment -->
    <template v-else-if="activeTab === 'user-roles'">
      <div class="toolbar-row">
        <label class="search-box">
          <Search :size="15" aria-hidden="true" />
          <input
            v-model="searchQuery"
            type="search"
            :placeholder="t('admin.roles.searchUsersPlaceholder')"
            data-test="roles-user-search"
          />
        </label>

        <select v-model="roleFilter" class="select-control" data-test="roles-user-filter">
          <option value="all">{{ t('admin.roles.allRoles') }}</option>
          <option v-for="role in roles" :key="role.id" :value="role.code">
            {{ roleDisplayName(role) }}
          </option>
        </select>
      </div>

      <div class="panel">
        <p v-if="filteredUsers.length === 0" class="state" data-test="roles-users-empty">
          {{ t('admin.roles.usersEmpty') }}
        </p>

        <div v-else class="table-scroll">
          <table class="roles-table">
            <thead>
              <tr>
                <th scope="col">{{ t('admin.users.columns.name') }}</th>
                <th scope="col">{{ t('admin.users.columns.email') }}</th>
                <th scope="col">{{ t('admin.roles.assignedRolesCol') }}</th>
                <th scope="col">{{ t('admin.users.columns.actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in filteredUsers" :key="user.id" data-test="roles-user-row">
                <td class="name">
                  <span class="name-cell">
                    <img
                      v-if="avatarSrc(user)"
                      :src="avatarSrc(user)"
                      class="name-avatar name-avatar-image"
                      alt=""
                    />
                    <span v-else class="name-avatar" aria-hidden="true">{{ initial(user) }}</span>
                    <span>{{ displayName(user) }}</span>
                  </span>
                </td>
                <td class="email">{{ user.email }}</td>
                <td>
                  <div class="role-chips" data-test="user-roles-badges">
                    <span
                      v-for="code in effectiveUserRoles(user)"
                      :key="code"
                      class="role-chip"
                      :class="`role-${code}`"
                    >
                      {{ roleLabel(code) }}
                    </span>
                  </div>
                </td>
                <td>
                  <button
                    type="button"
                    class="action edit-btn"
                    data-test="edit-user-roles"
                    @click="openUserRolesModal(user)"
                  >
                    <UserCog :size="15" />
                    {{ t('admin.roles.assignRolesBtn') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- Tab 2: Roles & Permissions Matrix -->
    <div v-else class="matrix-grid" data-test="roles-matrix">
      <aside class="panel role-list-panel">
        <header class="panel-head">
          <h3>{{ t('admin.roles.rolesListTitle') }}</h3>
          <p>{{ t('admin.roles.rolesListHint') }}</p>
        </header>

        <div class="role-cards">
          <button
            v-for="role in roles"
            :key="role.id"
            type="button"
            class="role-card"
            :class="{ 'is-selected': selectedRole?.id === role.id }"
            :data-test="`role-item-${role.code}`"
            @click="selectRole(role)"
          >
            <div class="role-card-top">
              <strong>{{ roleDisplayName(role) }}</strong>
              <span class="badge" :class="role.is_system ? 'badge-system' : 'badge-custom'">
                {{ role.is_system ? t('admin.roles.systemRole') : t('admin.roles.customRole') }}
              </span>
            </div>
            <span class="role-code" dir="ltr">{{ role.code }}</span>
            <p v-if="role.description" class="role-desc">{{ role.description }}</p>
            <div class="role-meta">
              <span>{{ t('admin.roles.userCount', { count: formatNumber(role.user_count, locale) }) }}</span>
              <span>{{ t('admin.roles.permCount', { count: formatNumber(role.permissions.length, locale) }) }}</span>
            </div>
          </button>
        </div>
      </aside>

      <section v-if="selectedRole" class="panel permissions-panel" data-test="permissions-editor">
        <header class="panel-head permissions-head">
          <div>
            <h3>{{ roleDisplayName(selectedRole) }}</h3>
            <p>{{ selectedRole.description || selectedRole.code }}</p>
          </div>
          <button
            type="button"
            class="action primary-btn"
            :disabled="savingRolePermissions"
            data-test="save-role-permissions"
            @click="submitRolePermissions"
          >
            <Check :size="15" />
            {{ savingRolePermissions ? t('common.saving') : t('admin.roles.saveRolePermsBtn') }}
          </button>
        </header>

        <p v-if="selectedRole.code === 'admin'" class="info-note">
          <ShieldCheck :size="15" />
          {{ t('admin.roles.systemAdminNote') }}
        </p>

        <div class="modules-grid">
          <div v-for="group in permissionModules" :key="group.module" class="module-card">
            <h4 class="module-title">{{ group.module }}</h4>
            <div class="perm-list">
              <label
                v-for="perm in group.items"
                :key="perm.code"
                class="perm-item"
                :class="{ 'is-locked': isLockedPermission(perm.code) }"
              >
                <input
                  type="checkbox"
                  :checked="editingPermissions.includes(perm.code)"
                  :disabled="isLockedPermission(perm.code)"
                  :data-test="`perm-checkbox-${perm.code}`"
                  @change="toggleRolePermission(perm.code)"
                />
                <span class="perm-copy">
                  <span class="perm-label">{{ permissionLabel(perm) }}</span>
                  <span class="perm-code" dir="ltr">{{ perm.code }}</span>
                </span>
              </label>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- Modal: Assign Multiple Roles to User -->
    <div
      v-if="editingUser"
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      data-test="user-roles-modal"
      @click.self="editingUser = null"
    >
      <form class="modal-card" @submit.prevent="submitUserRoles">
        <header class="modal-head">
          <div>
            <p class="eyebrow">{{ t('admin.roles.assignModalEyebrow') }}</p>
            <h3>{{ displayName(editingUser) }} ({{ editingUser.email }})</h3>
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

        <p class="modal-hint">{{ t('admin.roles.assignModalHint') }}</p>

        <div class="role-checklist">
          <label v-for="role in roles" :key="role.id" class="role-check-item">
            <input
              type="checkbox"
              :checked="selectedUserRoles.includes(role.code)"
              :data-test="`role-checkbox-${role.code}`"
              @change="toggleUserRole(role.code)"
            />
            <span class="role-check-copy">
              <strong>{{ roleDisplayName(role) }}</strong>
              <span class="role-code" dir="ltr">{{ role.code }}</span>
              <span v-if="role.description" class="role-desc">{{ role.description }}</span>
            </span>
          </label>
        </div>

        <p v-if="selectedUserRoles.length === 0" class="inline-warning">
          {{ t('admin.roles.atLeastOneRole') }}
        </p>

        <div class="modal-actions">
          <button type="button" class="action" @click="editingUser = null">
            {{ t('common.cancel') }}
          </button>
          <button
            type="submit"
            class="action primary-btn"
            :disabled="savingUserRoles || selectedUserRoles.length === 0"
            data-test="save-user-roles"
          >
            {{ savingUserRoles ? t('common.saving') : t('admin.roles.saveUserRolesBtn') }}
          </button>
        </div>
      </form>
    </div>

    <!-- Modal: Create Custom Role -->
    <div
      v-if="showCreateRole"
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      data-test="create-role-modal"
      @click.self="showCreateRole = false"
    >
      <form class="modal-card modal-card-wide" @submit.prevent="submitCreateRole">
        <header class="modal-head">
          <div>
            <p class="eyebrow">{{ t('admin.roles.createModalEyebrow') }}</p>
            <h3>{{ t('admin.roles.createRoleBtn') }}</h3>
          </div>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="showCreateRole = false"
          >
            <X :size="16" />
          </button>
        </header>

        <div class="form-grid">
          <label class="field">
            <span>{{ t('admin.roles.form.code') }}</span>
            <input
              v-model="createRoleForm.code"
              required
              pattern="^[a-z][a-z0-9_]{1,49}$"
              dir="ltr"
              placeholder="e.g. content_reviewer"
              data-test="create-role-code"
            />
          </label>

          <label class="field">
            <span>{{ t('admin.roles.form.nameFa') }}</span>
            <input
              v-model="createRoleForm.name_fa"
              required
              placeholder="مثلاً: ناظر محتوا"
              data-test="create-role-name-fa"
            />
          </label>

          <label class="field">
            <span>{{ t('admin.roles.form.nameEn') }}</span>
            <input
              v-model="createRoleForm.name_en"
              required
              dir="ltr"
              placeholder="Content Reviewer"
              data-test="create-role-name-en"
            />
          </label>

          <label class="field">
            <span>{{ t('admin.roles.form.description') }}</span>
            <input
              v-model="createRoleForm.description"
              :placeholder="t('admin.roles.form.descriptionPlaceholder')"
              data-test="create-role-description"
            />
          </label>
        </div>

        <div class="create-perms-box">
          <p class="field-label">{{ t('admin.roles.form.permissions') }}</p>
          <div class="modules-grid modules-grid-compact">
            <div v-for="group in permissionModules" :key="group.module" class="module-card">
              <h4 class="module-title">{{ group.module }}</h4>
              <div class="perm-list">
                <label v-for="perm in group.items" :key="perm.code" class="perm-item">
                  <input
                    type="checkbox"
                    :checked="createRoleForm.permissions.includes(perm.code)"
                    :data-test="`create-perm-${perm.code}`"
                    @change="toggleCreatePermission(perm.code)"
                  />
                  <span class="perm-copy">
                    <span class="perm-label">{{ permissionLabel(perm) }}</span>
                  </span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <div class="modal-actions">
          <button type="button" class="action" @click="showCreateRole = false">
            {{ t('common.cancel') }}
          </button>
          <button
            type="submit"
            class="action primary-btn"
            :disabled="creatingRole"
            data-test="create-role-submit"
          >
            {{ creatingRole ? t('common.saving') : t('admin.roles.createRoleBtn') }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<style scoped>
.roles-page {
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
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.header-actions {
  display: flex;
  align-items: center;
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
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-sm);
  font-weight: 700;
  white-space: nowrap;
}

.tabs-bar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
  color: var(--text-muted);
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
}

.tab-btn:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.tab-btn.is-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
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
  min-width: 260px;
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

.select-control {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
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

.roles-table {
  width: 100%;
  border-collapse: collapse;
  text-align: inherit;
}

.roles-table th,
.roles-table td {
  padding: 13px 10px;
  border-bottom: 1px solid var(--border);
  font-size: var(--font-size-sm);
}

.roles-table th {
  color: var(--text-muted);
  font-weight: 600;
}

.roles-table tbody tr:hover {
  background: var(--bg);
}

.name-cell {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-weight: 600;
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
  object-fit: cover;
}

.email {
  color: var(--text-muted);
}

.role-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.role-chip {
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 600;
  white-space: nowrap;
}

.role-chip.role-admin {
  background: #fef3c7;
  color: #b45309;
}

.role-chip.role-instructor {
  background: #eef2ff;
  color: #4f46e5;
}

.role-chip.role-academic_manager {
  background: #f0fdf4;
  color: #15803d;
}

.matrix-grid {
  display: grid;
  grid-template-columns: minmax(260px, 320px) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.panel-head {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 14px;
}

.panel-head h3 {
  margin: 0;
  font-size: 1rem;
  color: var(--text);
}

.panel-head p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.permissions-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.role-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.role-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  text-align: inherit;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.16s ease;
}

.role-card:hover {
  border-color: var(--primary);
}

.role-card.is-selected {
  border-color: var(--primary);
  background: var(--primary-light);
}

.role-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.role-card-top strong {
  color: var(--text);
  font-size: var(--font-size-sm);
}

.badge {
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
}

.badge-system {
  background: rgba(15, 23, 42, 0.08);
  color: var(--text-muted);
}

.badge-custom {
  background: rgba(31, 111, 92, 0.15);
  color: var(--primary);
}

.role-code {
  color: var(--text-muted);
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.role-desc {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.5;
}

.role-meta {
  display: flex;
  justify-content: space-between;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
}

.info-note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  padding: 10px 14px;
  border-radius: var(--radius);
  background: #fffbeb;
  color: #92400e;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.modules-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 14px;
}

.modules-grid-compact {
  max-height: 280px;
  overflow-y: auto;
  padding: 2px;
}

.module-card {
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.module-title {
  margin: 0 0 10px;
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
}

.perm-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.perm-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.perm-item.is-locked {
  opacity: 0.75;
  cursor: not-allowed;
}

.perm-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.perm-label {
  color: var(--text);
  font-weight: 600;
}

.perm-code {
  color: var(--text-muted);
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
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

.action:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(15, 23, 42, 0.45);
}

.modal-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(480px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  padding: 24px;
  border-radius: var(--radius-lg);
  background: var(--card-bg);
}

.modal-card-wide {
  width: min(740px, 100%);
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
  font-size: 1rem;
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

.modal-hint {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.role-checklist {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.role-check-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  cursor: pointer;
}

.role-check-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.role-check-copy strong {
  color: var(--text);
  font-size: var(--font-size-sm);
}

.inline-warning {
  margin: 0;
  color: var(--error);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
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

.field-label {
  margin: 0 0 8px;
  font-size: var(--font-size-xs);
  font-weight: 700;
  color: var(--text);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 8px;
}

@media (max-width: 900px) {
  .matrix-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .form-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
