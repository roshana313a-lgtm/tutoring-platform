<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import {
  Bell,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  CheckCheck,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Globe,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MessagesSquare,
  Search,
  Settings,
  Shield,
  TrendingUp,
  UserRound,
  Users,
} from 'lucide-vue-next'

import { useAuthStore } from '../../auth/stores/useAuthStore'
import { resolveMediaUrl } from '../../../shared/api/media'
import { setAppLocale, SUPPORTED_LOCALES, type AppLocale } from '../../../i18n'
import { formatDate } from '../../../i18n/format'
import ToastContainer from '../../../shared/ui/ToastContainer.vue'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '../../student/api/student'
import { dashboardRouteNameForUser } from '../roleDashboard'

interface MenuItem {
  labelKey: string
  to: RouteLocationRaw
  icon: Component
  permission?: string
}

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()

const searchQuery = ref('')
const searchOpen = ref(false)
const searchInputRef = ref<HTMLInputElement | null>(null)
const notificationsOpen = ref(false)
const userMenuOpen = ref(false)
const notifications = ref<NotificationItem[]>([])

const studentMenu: MenuItem[] = [
  { labelKey: 'nav.instructorSearch', to: { name: 'dashboard-student-discover' }, icon: Search },
  { labelKey: 'nav.myClasses', to: { name: 'dashboard-classes' }, icon: CalendarDays },
  { labelKey: 'nav.myHomework', to: { name: 'dashboard-homework' }, icon: BookOpen },
  { labelKey: 'nav.myProgress', to: { name: 'dashboard-progress' }, icon: TrendingUp },
  { labelKey: 'nav.support', to: { name: 'dashboard-support' }, icon: LifeBuoy },
  { labelKey: 'nav.myProfile', to: { name: 'profile' }, icon: UserRound },
]

const instructorMenu: MenuItem[] = [
  { labelKey: 'nav.myClasses', to: { name: 'dashboard-classes' }, icon: CalendarDays },
  { labelKey: 'nav.managePackages', to: { name: 'dashboard-instructor-packages' }, icon: Layers, permission: 'instructor:packages' },
  { labelKey: 'nav.students', to: { name: 'dashboard-students' }, icon: Users },
  { labelKey: 'nav.submitHomework', to: { name: 'dashboard-homework-new' }, icon: ClipboardList },
  { labelKey: 'nav.evaluations', to: { name: 'dashboard-evaluations' }, icon: ClipboardCheck },
  { labelKey: 'nav.support', to: { name: 'dashboard-support' }, icon: LifeBuoy },
  { labelKey: 'nav.myProfile', to: { name: 'profile' }, icon: UserRound },
]

const adminMenu: MenuItem[] = [
  { labelKey: 'nav.manageInstructors', to: { name: 'dashboard-manage-instructors' }, icon: GraduationCap, permission: 'admin:instructors:manage' },
  { labelKey: 'nav.manageUsers', to: { name: 'dashboard-admin-users' }, icon: Users, permission: 'admin:users:view' },
  { labelKey: 'nav.manageRoles', to: { name: 'dashboard-admin-roles' }, icon: Shield, permission: 'admin:roles:manage' },
  { labelKey: 'nav.quality', to: { name: 'dashboard-quality' }, icon: ChartNoAxesColumn, permission: 'admin:analytics:view' },
  { labelKey: 'nav.complaints', to: { name: 'dashboard-admin-complaints' }, icon: MessagesSquare, permission: 'admin:complaints:manage' },
  { labelKey: 'nav.settings', to: { name: 'dashboard-admin-settings' }, icon: Settings, permission: 'admin:settings:manage' },
  { labelKey: 'nav.myProfile', to: { name: 'profile' }, icon: UserRound },
]

const dashboardItem = computed<MenuItem>(() => ({
  labelKey: 'nav.dashboard',
  to: { name: dashboardRouteNameForUser(auth.user) },
  icon: LayoutDashboard,
}))

const menuItems = computed<MenuItem[]>(() => {
  const roles = auth.userRoles
  if (roles.length === 0) return []

  const perms = auth.userPermissions
  const filterItem = (item: MenuItem): boolean => {
    if (!item.permission || perms.length === 0) return true
    return perms.includes(item.permission)
  }

  const collected: MenuItem[] = []
  const seen = new Set<string>()
  const pushMenu = (items: MenuItem[]) => {
    for (const item of items) {
      if (item.labelKey === 'nav.myProfile' || !filterItem(item)) continue
      if (!seen.has(item.labelKey)) {
        seen.add(item.labelKey)
        collected.push(item)
      }
    }
  }

  if (roles.includes('admin') || roles.includes('academic_manager') || perms.includes('admin:dashboard')) {
    pushMenu(adminMenu)
  }
  if (roles.includes('instructor') || perms.includes('instructor:dashboard')) {
    pushMenu(instructorMenu)
  }
  if (roles.includes('student') || perms.includes('student:dashboard')) {
    pushMenu(studentMenu)
  }

  const profileItem = { labelKey: 'nav.myProfile', to: { name: 'profile' }, icon: UserRound }
  return [dashboardItem.value, ...collected, profileItem]
})

const KNOWN_ROLE_KEYS = new Set(['student', 'instructor', 'admin', 'academic_manager'])

const roleLabel = computed(() => {
  const roles = auth.userRoles
  if (roles.length === 0) return '—'
  const separator = locale.value === 'en' ? ', ' : '، '
  return roles
    .map((roleCode) => (KNOWN_ROLE_KEYS.has(roleCode) ? t(`roles.${roleCode}`) : roleCode))
    .join(separator)
})

const displayName = computed(() => {
  const fullName = auth.user?.full_name?.trim()
  if (fullName) return fullName

  const email = auth.user?.email
  return email ? email.split('@')[0] : '—'
})

const avatarInitial = computed(() => displayName.value.charAt(0).toUpperCase())
const avatarSrc = computed(() => resolveMediaUrl(auth.user?.avatar_url))

const settingsRouteName = computed(() =>
  auth.hasRole('admin') || auth.hasPermission('admin:settings:manage')
    ? 'dashboard-admin-settings'
    : 'profile',
)

const topbarSettingsTarget = computed(() =>
  auth.hasRole('admin') || auth.hasPermission('admin:settings:manage')
    ? { name: 'dashboard-admin-settings' }
    : { name: 'profile' },
)

const pageTitle = computed(() => {
  const key = route.meta.title
  return typeof key === 'string' && key.length > 0 ? t(key) : t('layout.defaultTitle')
})

const languages = computed(() =>
  SUPPORTED_LOCALES.map((value) => ({ value, label: t(`layout.languages.${value}`) })),
)

const unreadCount = computed(() => notifications.value.filter((n) => !n.is_read).length)

const searchResults = computed(() => {
  const term = searchQuery.value.trim().toLowerCase()
  const items = menuItems.value.map((item) => ({
    label: t(item.labelKey),
    to: item.to,
    icon: item.icon,
  }))
  if (!term) return items
  return items.filter((item) => item.label.toLowerCase().includes(term))
})

function changeLocale(event: Event): void {
  const next = (event.target as HTMLSelectElement).value as AppLocale
  setAppLocale(next)
}

async function logout(): Promise<void> {
  userMenuOpen.value = false
  auth.logout()
  await router.push('/login')
}

function goToSettings(): void {
  userMenuOpen.value = false
  notificationsOpen.value = false
  void router.push(topbarSettingsTarget.value)
}

function selectSearchResult(to: RouteLocationRaw): void {
  searchOpen.value = false
  searchQuery.value = ''
  void router.push(to)
}

function handleSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && searchResults.value.length > 0) {
    event.preventDefault()
    selectSearchResult(searchResults.value[0]!.to)
  } else if (event.key === 'Escape') {
    searchOpen.value = false
  }
}

function toggleNotifications(): void {
  userMenuOpen.value = false
  searchOpen.value = false
  notificationsOpen.value = !notificationsOpen.value
  if (notificationsOpen.value) {
    void loadNotifications()
  }
}

function toggleUserMenu(): void {
  notificationsOpen.value = false
  searchOpen.value = false
  userMenuOpen.value = !userMenuOpen.value
}

async function loadNotifications(): Promise<void> {
  if (!auth.token) return
  try {
    const data = await fetchNotifications()
    if (Array.isArray(data)) {
      notifications.value = data
    }
  } catch {
    // Keep layout clean in isolated test environments or offline states
  }
}

async function handleNotificationClick(item: NotificationItem): Promise<void> {
  notificationsOpen.value = false
  if (!item.is_read) {
    item.is_read = true
    try {
      await markNotificationRead(item.id)
    } catch {
      // ignore
    }
  }
  if (item.link) {
    void router.push(item.link)
  }
}

async function handleMarkAllRead(): Promise<void> {
  notifications.value = notifications.value.map((n) => ({ ...n, is_read: true }))
  try {
    await markAllNotificationsRead()
  } catch {
    // ignore
  }
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    searchInputRef.value?.focus()
    searchOpen.value = true
  }
}

function handleDocumentClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (!target) return
  if (!target.closest('.search-wrapper')) searchOpen.value = false
  if (!target.closest('.notifications-wrapper')) notificationsOpen.value = false
  if (!target.closest('.user-menu-wrapper')) userMenuOpen.value = false
}

onMounted(() => {
  void loadNotifications()
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleGlobalKeydown)
    document.addEventListener('click', handleDocumentClick)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleGlobalKeydown)
    document.removeEventListener('click', handleDocumentClick)
  }
})
</script>

<template>
  <div class="dashboard-layout">
    <aside class="sidebar" data-test="sidebar">
      <div class="sidebar-brand">
        <svg class="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
          <path
            d="M16 3C9 7 6 13 8 19c2 6 8 9 8 9s6-3 8-9c2-6-1-12-8-16Z"
            fill="currentColor"
          />
          <path d="M16 27V12" stroke="var(--card-bg)" stroke-width="2" stroke-linecap="round" />
        </svg>
        <div>
          <strong>{{ t('layout.brand') }}</strong>
          <span>{{ t('layout.panel', { role: roleLabel }) }}</span>
        </div>
      </div>

      <nav class="sidebar-nav" :aria-label="t('layout.menuAria')">
        <RouterLink
          v-for="item in menuItems"
          :key="item.labelKey"
          :to="item.to"
          class="sidebar-link"
          exact-active-class="is-active"
          data-test="sidebar-link"
        >
          <component :is="item.icon" :size="18" :stroke-width="1.9" />
          <span>{{ t(item.labelKey) }}</span>
        </RouterLink>
      </nav>

      <div class="sidebar-footer">
        <RouterLink :to="{ name: settingsRouteName }" class="footer-link">
          <Settings :size="17" />
          <span>{{ t('nav.settings') }}</span>
        </RouterLink>
      </div>
    </aside>

    <div class="dashboard-shell">
      <header class="topbar">
        <div class="topbar-title">
          <span class="topbar-logo" aria-hidden="true">
            <svg class="logo-mark" viewBox="0 0 32 32">
              <path
                d="M16 3C9 7 6 13 8 19c2 6 8 9 8 9s6-3 8-9c2-6-1-12-8-16Z"
                fill="currentColor"
              />
              <path d="M16 27V12" stroke="var(--card-bg)" stroke-width="2" stroke-linecap="round" />
            </svg>
          </span>
          <div>
            <span class="eyebrow">{{ t('layout.brand') }}</span>
            <h1>{{ pageTitle }}</h1>
          </div>
        </div>

        <div class="topbar-actions">
          <div class="search-wrapper">
            <label class="global-search">
              <Search :size="17" aria-hidden="true" />
              <input
                ref="searchInputRef"
                v-model="searchQuery"
                type="search"
                :aria-label="t('layout.searchAria')"
                :placeholder="t('layout.searchPlaceholder')"
                data-test="topbar-search"
                @focus="searchOpen = true"
                @keydown="handleSearchKeydown"
              />
              <kbd>⌘K</kbd>
            </label>

            <div v-if="searchOpen" class="popover search-popover" data-test="search-popover">
              <p class="popover-hint">{{ t('topbar.searchHint') }}</p>
              <ul v-if="searchResults.length > 0" class="search-list">
                <li v-for="item in searchResults" :key="item.label">
                  <button
                    type="button"
                    class="search-item"
                    @click="selectSearchResult(item.to)"
                  >
                    <component :is="item.icon" :size="15" />
                    <span>{{ item.label }}</span>
                  </button>
                </li>
              </ul>
              <p v-else class="popover-empty">{{ t('topbar.searchResultsEmpty') }}</p>
            </div>
          </div>

          <button
            type="button"
            class="icon-button"
            :aria-label="t('layout.settingsAria')"
            data-test="topbar-settings"
            @click="goToSettings"
          >
            <Settings :size="19" />
          </button>

          <div class="notifications-wrapper">
            <button
              type="button"
              class="icon-button"
              :aria-label="t('layout.notificationsAria')"
              data-test="topbar-notifications"
              @click="toggleNotifications"
            >
              <Bell :size="19" />
              <span v-if="unreadCount > 0" class="notif-badge" data-test="notifications-badge">
                {{ unreadCount }}
              </span>
            </button>

            <div
              v-if="notificationsOpen"
              class="popover notifications-popover"
              data-test="notifications-popover"
            >
              <div class="popover-head">
                <strong>{{ t('topbar.notificationsTitle') }}</strong>
                <button
                  v-if="unreadCount > 0"
                  type="button"
                  class="mark-all-btn"
                  @click="handleMarkAllRead"
                >
                  <CheckCheck :size="14" />
                  {{ t('topbar.markAllRead') }}
                </button>
              </div>
              <div v-if="notifications.length === 0" class="popover-empty">
                {{ t('topbar.notificationsEmpty') }}
              </div>
              <ul v-else class="notif-list">
                <li
                  v-for="item in notifications"
                  :key="item.id"
                  class="notif-item"
                  :class="{ 'is-unread': !item.is_read }"
                >
                  <button
                    type="button"
                    class="notif-button"
                    @click="handleNotificationClick(item)"
                  >
                    <span class="notif-title">{{ item.title }}</span>
                    <span class="notif-body">{{ item.message }}</span>
                    <span class="notif-time">{{ formatDate(item.created_at, locale) }}</span>
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <label class="language-switcher" data-test="language-switcher">
            <Globe :size="16" aria-hidden="true" />
            <select
              :value="locale"
              :aria-label="t('layout.languageAria')"
              data-test="language-select"
              @change="changeLocale"
            >
              <option v-for="language in languages" :key="language.value" :value="language.value">
                {{ language.label }}
              </option>
            </select>
          </label>

          <div class="user-menu-wrapper">
            <button
              type="button"
              class="user-menu"
              data-test="topbar-user"
              @click="toggleUserMenu"
            >
              <span class="avatar" data-test="topbar-avatar">
                <img v-if="avatarSrc" :src="avatarSrc" alt="" />
                <template v-else>{{ avatarInitial }}</template>
              </span>
              <div class="user-meta">
                <span class="user-name">{{ displayName }}</span>
                <span class="user-role">{{ roleLabel }}</span>
              </div>
              <ChevronDown :size="16" class="chevron" aria-hidden="true" />
            </button>

            <div v-if="userMenuOpen" class="popover user-popover" data-test="user-popover">
              <RouterLink
                :to="{ name: 'profile' }"
                class="dropdown-link"
                @click="userMenuOpen = false"
              >
                <UserRound :size="15" />
                <span>{{ t('topbar.profileMenu.profile') }}</span>
              </RouterLink>
              <button type="button" class="dropdown-link" @click="goToSettings">
                <Settings :size="15" />
                <span>{{ t('topbar.profileMenu.settings') }}</span>
              </button>
              <button type="button" class="dropdown-link is-danger" @click="logout">
                <LogOut :size="15" />
                <span>{{ t('topbar.profileMenu.logout') }}</span>
              </button>
            </div>
          </div>

          <button type="button" class="logout-button" data-test="logout" @click="logout">
            {{ t('layout.logout') }}
          </button>
        </div>
      </header>

      <main class="dashboard-content">
        <RouterView />
      </main>
    </div>

    <ToastContainer />
  </div>
</template>

<style scoped>
.dashboard-layout {
  min-height: 100vh;
  overflow-x: clip;
  background:
    radial-gradient(circle at top left, rgba(31, 111, 92, 0.06), transparent 44%),
    linear-gradient(180deg, var(--bg) 0%, #edf2ef 100%);
}

.sidebar {
  position: fixed;
  top: 0;
  inset-inline-start: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 268px;
  height: 100vh;
  overflow-y: auto;
  padding: 24px 18px;
  background: var(--card-bg);
  border-inline-end: 1px solid var(--primary-border);
  box-shadow: var(--shadow);
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: 1px solid rgba(31, 111, 92, 0.14);
  border-radius: var(--radius);
  background: linear-gradient(135deg, var(--primary-light) 0%, rgba(255, 255, 255, 0.9) 100%);
}

.logo-mark {
  flex: none;
  width: 32px;
  height: 32px;
  color: var(--primary);
}

.sidebar-brand strong {
  display: block;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.sidebar-brand span {
  display: block;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sidebar-link {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  overflow: hidden;
  border-radius: var(--radius);
  color: var(--text);
  font-size: var(--font-size-sm);
  font-weight: 500;
  transition:
    background 0.2s ease,
    color 0.2s ease,
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

.sidebar-link:hover {
  background: var(--primary-light);
  color: var(--primary);
  transform: translateX(-2px);
}

html[dir='ltr'] .sidebar-link:hover {
  transform: translateX(2px);
}

.sidebar-link::before {
  position: absolute;
  top: 50%;
  inset-inline-start: 5px;
  width: 4px;
  height: 22px;
  border-radius: 4px;
  background: var(--primary);
  content: '';
  opacity: 0;
  transform: translateY(-50%) scaleY(0.4);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.sidebar-link.is-active,
.sidebar-link.is-active:hover {
  background: linear-gradient(135deg, var(--primary) 0%, var(--primary-hover) 100%);
  color: #fff;
  font-weight: 700;
  box-shadow: 0 8px 18px -6px rgba(31, 111, 92, 0.45);
  transform: none;
}

.sidebar-link.is-active::before {
  background: var(--card-bg);
  opacity: 1;
  transform: translateY(-50%) scaleY(1);
}

.sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: auto;
  padding-top: 18px;
  border-top: 1px solid var(--border);
}

.footer-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  transition:
    background 0.2s ease,
    color 0.2s ease;
}

.footer-link:hover {
  background: var(--primary-light);
  color: var(--primary);
}

.dashboard-shell {
  min-height: 100vh;
  min-width: 0;
  margin-inline-start: 268px;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 14px 32px;
  background: linear-gradient(
    135deg,
    var(--primary-light) 0%,
    color-mix(in srgb, var(--primary-light) 62%, var(--card-bg)) 54%,
    rgba(255, 255, 255, 0.94) 100%
  );
  border-bottom: 1px solid var(--primary-border);
  box-shadow: 0 8px 24px -10px var(--primary-glow);
  backdrop-filter: blur(14px);
}

@supports not (background: color-mix(in srgb, red 50%, blue)) {
  .topbar {
    background: linear-gradient(135deg, var(--primary-light) 0%, #f5faf8 100%);
  }
}

.topbar-title {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.topbar-logo {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border: 1px solid var(--primary-border);
  border-radius: var(--radius);
  background: var(--card-bg);
  box-shadow: 0 6px 14px -6px rgba(31, 111, 92, 0.25);
}

.topbar-logo .logo-mark {
  width: 22px;
  height: 22px;
}

.eyebrow {
  display: block;
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--primary);
}

h1 {
  margin: 0;
  color: var(--text);
  font-size: var(--font-size-title);
  font-weight: 700;
}

.topbar-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  max-width: 100%;
  gap: 10px;
}

.search-wrapper,
.notifications-wrapper,
.user-menu-wrapper {
  position: relative;
}

.global-search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: min(260px, 26vw);
  padding: 8px 12px;
  border: 1px solid var(--primary-border);
  border-radius: 10px;
  background: var(--card-bg);
  color: var(--text-muted);
  box-shadow: 0 4px 12px -6px rgba(31, 111, 92, 0.16);
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.global-search:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-light);
}

.global-search input {
  min-width: 0;
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-size: var(--font-size-body);
}

.global-search input::placeholder {
  color: var(--text-muted);
}

.global-search kbd {
  padding: 2px 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  font-size: var(--font-size-xs);
}

.icon-button {
  position: relative;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--primary-border);
  border-radius: 50%;
  background: var(--card-bg);
  color: var(--primary);
  box-shadow: 0 4px 12px -6px rgba(31, 111, 92, 0.16);
  cursor: pointer;
  transition:
    background 0.2s ease,
    color 0.2s ease,
    border-color 0.2s ease;
}

.icon-button:hover {
  border-color: var(--primary);
  background: var(--primary-light);
  color: var(--primary);
}

.notif-badge {
  position: absolute;
  top: -3px;
  inset-inline-end: -3px;
  display: grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 6px;
  background: var(--error);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
}

.popover {
  position: absolute;
  top: calc(100% + 8px);
  inset-inline-end: 0;
  z-index: 40;
  min-width: 240px;
  max-width: calc(100vw - 24px);
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.12);
}

.search-popover {
  width: 280px;
}

.notifications-popover {
  width: 330px;
  max-height: 380px;
  overflow-y: auto;
}

.user-popover {
  width: 200px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 6px 8px;
  border-bottom: 1px solid var(--border);
  font-size: var(--font-size-xs);
}

.mark-all-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: 0;
  border-radius: 6px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.popover-hint {
  margin: 0 0 6px;
  padding: 0 6px;
  color: var(--text-muted);
  font-size: 11px;
}

.popover-empty {
  margin: 0;
  padding: 16px 8px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
}

.search-list,
.notif-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.search-item,
.dropdown-link {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font-size: var(--font-size-xs);
  font-weight: 600;
  text-align: inherit;
  text-decoration: none;
  cursor: pointer;
}

.search-item:hover,
.dropdown-link:hover {
  background: var(--primary-light);
  color: var(--primary);
}

.dropdown-link.is-danger:hover {
  background: rgba(185, 28, 28, 0.08);
  color: var(--error);
}

.notif-item {
  border-radius: 8px;
  transition: background 0.15s ease;
}

.notif-item.is-unread {
  background: var(--primary-light);
}

.notif-button {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 9px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  text-align: start;
  cursor: pointer;
}

.notif-button:hover {
  background: rgba(31, 111, 92, 0.08);
}

.notif-title {
  color: var(--text);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.notif-body {
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.5;
}

.notif-time {
  color: var(--text-muted);
  font-size: 10px;
}

.language-switcher {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--primary-border);
  border-radius: 10px;
  background: var(--card-bg);
  color: var(--primary);
  box-shadow: 0 4px 12px -6px rgba(31, 111, 92, 0.14);
}

.language-switcher select {
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
}

.user-menu {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-block: 5px;
  padding-inline: 12px 6px;
  border: 1px solid var(--primary-border);
  border-radius: 12px;
  background: var(--card-bg);
  color: var(--text);
  box-shadow: 0 6px 16px -6px rgba(31, 111, 92, 0.22);
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.user-menu:hover {
  border-color: var(--primary);
  box-shadow: 0 8px 20px -6px rgba(31, 111, 92, 0.3);
}

.avatar {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  overflow: hidden;
  border: 2px solid var(--card-bg);
  border-radius: 50%;
  background: linear-gradient(135deg, var(--primary), var(--primary-hover));
  color: #fff;
  font-weight: 700;
  box-shadow: 0 4px 10px rgba(31, 111, 92, 0.28);
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
  text-align: start;
}

.user-name {
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.user-role {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.chevron {
  color: var(--text-muted);
}

.logout-button {
  padding: 9px 16px;
  border: 1px solid var(--primary);
  border-radius: var(--radius);
  background: transparent;
  color: var(--primary);
  font-size: var(--font-size-sm);
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.2s ease,
    color 0.2s ease;
}

.logout-button:hover {
  background: var(--primary);
  color: #fff;
}

.dashboard-content {
  max-width: 1240px;
  margin: 0 auto;
  padding: 32px;
  animation: content-enter 0.45s ease-out both;
}

@keyframes content-enter {
  from {
    opacity: 0;
    transform: translateY(16px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 1100px) {
  .global-search {
    width: 190px;
  }

  .global-search kbd {
    display: none;
  }
}

@media (max-width: 900px) {
  .sidebar {
    position: static;
    width: 100%;
    height: auto;
    padding: 18px;
    border-inline-end: 0;
    border-block-end: 1px solid var(--border);
  }

  .sidebar-nav {
    flex-direction: row;
    overflow-x: auto;
  }

  .sidebar-link {
    white-space: nowrap;
  }

  .sidebar-footer {
    flex-direction: row;
    margin-top: 0;
  }

  .dashboard-shell {
    margin-inline-start: 0;
    min-width: 0;
  }

  .topbar {
    flex-wrap: wrap;
    padding: 16px 18px;
  }

  .topbar-actions {
    width: 100%;
    justify-content: flex-end;
  }

  .search-wrapper {
    order: 3;
    width: 100%;
  }

  .global-search {
    width: 100%;
  }

  .sidebar-link,
  .logout-button {
    min-height: 44px;
  }

  .icon-button {
    width: 44px;
    height: 44px;
  }

  .dashboard-content {
    padding: 16px;
    min-width: 0;
  }
}

@media (max-width: 600px) {
  .language-switcher {
    min-height: 44px;
    padding: 6px 10px;
  }

  .user-meta,
  .chevron {
    display: none;
  }

  .logout-button {
    padding: 8px 12px;
    font-size: var(--font-size-xs);
  }
}
</style>
