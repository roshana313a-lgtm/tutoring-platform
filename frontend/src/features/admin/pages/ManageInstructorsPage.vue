<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  CheckCircle2,
  Eye,
  FileText,
  GraduationCap,
  LoaderCircle,
  Search,
  ShieldBan,
  ShieldCheck,
  UserRoundX,
  X,
} from 'lucide-vue-next'

import type { User } from '../../auth/api/auth'
import {
  approveInstructor,
  fetchAllInstructors,
  rejectInstructor,
} from '../api/instructors'
import { formatNumber, localizeLanguage } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import { toggleUserSuspension } from '../api/users'

type StatusFilter = 'all' | 'pending' | 'approved' | 'suspended'

const STATUS_FILTERS: StatusFilter[] = ['all', 'pending', 'approved', 'suspended']
const PAGE_SIZE = 10

const route = useRoute()
const { t, locale } = useI18n()
const toast = useToast()

function filterFromQuery(): StatusFilter {
  const status = route.query.status
  return typeof status === 'string' && STATUS_FILTERS.includes(status as StatusFilter)
    ? (status as StatusFilter)
    : 'all'
}

const instructors = ref<User[]>([])
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const successMessage = ref('')
const busyId = ref<string | null>(null)
const confirmRejectId = ref<string | null>(null)
const filter = ref<StatusFilter>(filterFromQuery())
const searchQuery = ref('')
const currentPage = ref(1)

const inspectedInstructor = ref<User | null>(null)
const rejectReason = ref('')

function displayName(instructor: User): string {
  const fullName = instructor.full_name?.trim()
  if (fullName) return fullName
  return instructor.email.split('@')[0] ?? '—'
}

function statusOf(instructor: User): Exclude<StatusFilter, 'all'> {
  if (instructor.is_active === false) return 'suspended'
  return instructor.is_approved ? 'approved' : 'pending'
}

const counts = computed(() => {
  const result: Record<StatusFilter, number> = {
    all: instructors.value.length,
    pending: 0,
    approved: 0,
    suspended: 0,
  }
  for (const instructor of instructors.value) {
    result[statusOf(instructor)] += 1
  }
  return result
})

const filters = computed(() => [
  { key: 'all' as const, label: t('admin.instructors.filters.all'), count: counts.value.all },
  { key: 'pending' as const, label: t('admin.instructors.filters.pending'), count: counts.value.pending },
  { key: 'approved' as const, label: t('admin.instructors.filters.approved'), count: counts.value.approved },
  { key: 'suspended' as const, label: t('admin.instructors.filters.suspended'), count: counts.value.suspended },
])

const visibleInstructors = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return instructors.value.filter((instructor) => {
    if (filter.value !== 'all' && statusOf(instructor) !== filter.value) return false
    if (!q) return true
    return (
      displayName(instructor).toLowerCase().includes(q) ||
      instructor.email.toLowerCase().includes(q) ||
      (instructor.teaching_languages ?? []).some((lang) => lang.toLowerCase().includes(q))
    )
  })
})

const totalPages = computed(() => Math.max(1, Math.ceil(visibleInstructors.value.length / PAGE_SIZE)))

const pagedInstructors = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE
  return visibleInstructors.value.slice(start, start + PAGE_SIZE)
})

watch([filter, searchQuery], () => {
  currentPage.value = 1
})

function statusLabel(instructor: User): string {
  switch (statusOf(instructor)) {
    case 'suspended':
      return t('admin.instructors.filters.suspended')
    case 'approved':
      return t('admin.instructors.filters.approved')
    default:
      return t('admin.instructors.filters.pending')
  }
}

function rateLabel(instructor: User): string {
  const rate = instructor.hourly_rate ?? 0
  return rate > 0
    ? `${formatNumber(rate, locale.value)} ${t('common.perHour')}`
    : t('admin.instructors.rateUnset')
}

function openDrawer(instructor: User): void {
  inspectedInstructor.value = instructor
  rejectReason.value = instructor.rejection_reason ?? ''
}

function closeDrawer(): void {
  inspectedInstructor.value = null
  rejectReason.value = ''
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = ''

  try {
    instructors.value = await fetchAllInstructors()
    if (inspectedInstructor.value) {
      inspectedInstructor.value =
        instructors.value.find((i) => i.id === inspectedInstructor.value?.id) ?? null
    }
  } catch {
    loadError.value = t('errors.instructors')
  } finally {
    loading.value = false
  }
}

async function run(
  instructor: User,
  action: () => Promise<unknown>,
  success: string,
): Promise<void> {
  busyId.value = instructor.id
  actionError.value = ''
  successMessage.value = ''

  try {
    await action()
    successMessage.value = success
    toast.success(success)
    await load()
  } catch {
    actionError.value = t('errors.action')
    toast.error(t('errors.action'))
  } finally {
    busyId.value = null
    confirmRejectId.value = null
  }
}

function approve(instructor: User): Promise<void> {
  return run(
    instructor,
    () => approveInstructor(instructor.id),
    t('admin.instructors.approvedMessage', { name: displayName(instructor) }),
  )
}

function reject(instructor: User, reason?: string): Promise<void> {
  return run(
    instructor,
    () => rejectInstructor(instructor.id, reason),
    t('admin.instructors.rejectedMessage', { name: displayName(instructor) }),
  )
}

function toggleSuspension(instructor: User): Promise<void> {
  const suspended = instructor.is_active === false
  return run(
    instructor,
    () => toggleUserSuspension(instructor.id),
    suspended
      ? t('admin.instructors.activatedMessage', { name: displayName(instructor) })
      : t('admin.instructors.suspendedMessage', { name: displayName(instructor) }),
  )
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape' && inspectedInstructor.value) {
    closeDrawer()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleEscape)
  void load()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleEscape)
})
</script>

<template>
  <section class="manage-page" data-test="manage-instructors-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('admin.instructors.eyebrow') }}</p>
        <h2>{{ t('admin.instructors.title') }}</h2>
        <p class="subtitle">{{ t('admin.instructors.subtitle') }}</p>
      </div>
      <span class="counter">
        <GraduationCap :size="15" />
        {{ t('admin.instructors.count', { count: formatNumber(counts.all, locale) }) }}
      </span>
    </header>

    <p v-if="successMessage" class="banner banner-success" data-test="manage-success">
      {{ successMessage }}
    </p>
    <p v-if="actionError" class="banner banner-error" role="alert" data-test="manage-action-error">
      {{ actionError }}
    </p>

    <div class="toolbar-row">
      <div class="toolbar" role="tablist" :aria-label="t('admin.instructors.filtersAria')">
        <button
          v-for="item in filters"
          :key="item.key"
          type="button"
          role="tab"
          class="filter"
          :class="{ 'filter-active': filter === item.key }"
          :aria-selected="filter === item.key"
          :data-test="`filter-${item.key}`"
          @click="filter = item.key"
        >
          {{ item.label }}
          <span class="filter-count">{{ item.count }}</span>
        </button>
      </div>

      <label class="search-box">
        <Search :size="15" aria-hidden="true" />
        <input
          v-model="searchQuery"
          type="search"
          :placeholder="t('admin.instructors.searchPlaceholder')"
          data-test="instructors-search"
        />
      </label>
    </div>

    <div class="panel">
      <p v-if="loading" class="state" data-test="manage-loading">
        <LoaderCircle :size="16" class="spin" />
        {{ t('common.loading') }}
      </p>

      <p v-else-if="loadError" class="state state-error" role="alert" data-test="manage-error">
        {{ loadError }}
      </p>

      <p v-else-if="visibleInstructors.length === 0" class="state" data-test="manage-empty">
        {{ filter === 'all' && !searchQuery ? t('admin.instructors.emptyAll') : t('admin.instructors.emptyFiltered') }}
      </p>

      <div v-else class="table-scroll">
        <table class="instructors-table">
          <thead>
            <tr>
              <th scope="col">{{ t('admin.instructors.columns.name') }}</th>
              <th scope="col">{{ t('admin.instructors.columns.email') }}</th>
              <th scope="col">{{ t('admin.instructors.columns.status') }}</th>
              <th scope="col">{{ t('admin.instructors.columns.rate') }}</th>
              <th scope="col">{{ t('admin.instructors.columns.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="instructor in pagedInstructors" :key="instructor.id" data-test="instructor-row">
              <td class="name">
                <div>{{ displayName(instructor) }}</div>
                <div v-if="instructor.teaching_languages?.length" class="sub-meta">
                  {{
                    instructor.teaching_languages
                      .map((l) => localizeLanguage(l, t))
                      .join(locale === 'en' ? ', ' : '، ')
                  }}
                </div>
              </td>
              <td class="email">{{ instructor.email }}</td>
              <td>
                <span
                  class="status-chip"
                  :class="`status-${statusOf(instructor)}`"
                  data-test="instructor-status"
                >
                  {{ statusLabel(instructor) }}
                </span>
              </td>
              <td class="rate tabular">{{ rateLabel(instructor) }}</td>
              <td>
                <div v-if="confirmRejectId === instructor.id" class="actions">
                  <button
                    type="button"
                    class="action danger-solid"
                    data-test="confirm-reject"
                    :disabled="busyId === instructor.id"
                    @click="reject(instructor)"
                  >
                    {{ t('admin.instructors.confirmReject') }}
                  </button>
                  <button
                    type="button"
                    class="action"
                    data-test="cancel-reject"
                    :disabled="busyId === instructor.id"
                    @click="confirmRejectId = null"
                  >
                    {{ t('common.cancel') }}
                  </button>
                </div>
                <div v-else class="actions">
                  <button
                    type="button"
                    class="action"
                    data-test="inspect-instructor"
                    @click="openDrawer(instructor)"
                  >
                    <Eye :size="15" />
                    {{ t('admin.instructors.inspectBtn') }}
                  </button>
                  <button
                    v-if="!instructor.is_approved && instructor.is_active !== false"
                    type="button"
                    class="action approve"
                    data-test="approve"
                    :disabled="busyId === instructor.id"
                    @click="approve(instructor)"
                  >
                    <CheckCircle2 :size="15" />
                    {{ t('admin.instructors.approve') }}
                  </button>
                  <button
                    v-if="!instructor.is_approved"
                    type="button"
                    class="action danger"
                    data-test="reject"
                    :disabled="busyId === instructor.id"
                    @click="confirmRejectId = instructor.id"
                  >
                    <UserRoundX :size="15" />
                    {{ t('admin.instructors.reject') }}
                  </button>
                  <button
                    type="button"
                    class="action"
                    :class="instructor.is_active === false ? 'approve' : 'danger'"
                    data-test="suspend"
                    :disabled="busyId === instructor.id"
                    @click="toggleSuspension(instructor)"
                  >
                    <ShieldCheck v-if="instructor.is_active === false" :size="15" />
                    <ShieldBan v-else :size="15" />
                    {{ instructor.is_active === false ? t('admin.instructors.activate') : t('admin.instructors.suspend') }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <div v-if="totalPages > 1" class="pager" data-test="instructors-pager">
          <button
            type="button"
            class="action"
            :disabled="currentPage <= 1"
            @click="currentPage -= 1"
          >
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
          <button
            type="button"
            class="action"
            :disabled="currentPage >= totalPages"
            @click="currentPage += 1"
          >
            {{ t('common.nextPage') }}
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="inspectedInstructor"
      class="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      data-test="instructor-drawer"
      @click.self="closeDrawer"
    >
      <aside class="drawer-panel">
        <header class="drawer-head">
          <div>
            <p class="eyebrow">{{ t('admin.instructors.dossier.title') }}</p>
            <h3>{{ displayName(inspectedInstructor) }}</h3>
            <p class="sub-meta">{{ inspectedInstructor.email }}</p>
          </div>
          <button type="button" class="close-btn" :aria-label="t('common.close')" @click="closeDrawer">
            <X :size="18" />
          </button>
        </header>

        <div class="drawer-body">
          <div class="dossier-grid">
            <div class="dossier-item">
              <span>{{ t('admin.instructors.dossier.education') }}</span>
              <strong>{{ inspectedInstructor.education_level || t('common.notSet') }}</strong>
            </div>
            <div class="dossier-item">
              <span>{{ t('admin.instructors.dossier.experience') }}</span>
              <strong class="tabular">
                {{ formatNumber(inspectedInstructor.years_of_experience ?? 0, locale) }}
                {{ t('admin.instructors.yearsUnit') }}
              </strong>
            </div>
            <div class="dossier-item">
              <span>{{ t('admin.instructors.dossier.rate') }}</span>
              <strong class="tabular">{{ rateLabel(inspectedInstructor) }}</strong>
            </div>
            <div class="dossier-item">
              <span>{{ t('admin.instructors.dossier.resume') }}</span>
              <strong>
                <FileText :size="14" style="vertical-align: middle" />
                {{ inspectedInstructor.resume_file_name || t('admin.instructors.dossier.notUploaded') }}
              </strong>
            </div>
          </div>

          <div class="dossier-section">
            <h4>{{ t('admin.instructors.dossier.bioTitle') }}</h4>
            <p>{{ inspectedInstructor.bio || t('admin.instructors.dossier.noBio') }}</p>
          </div>

          <div class="dossier-section">
            <h4>{{ t('admin.instructors.dossier.certsTitle') }}</h4>
            <p v-if="!inspectedInstructor.certifications?.length" class="muted">
              {{ t('admin.instructors.dossier.noCerts') }}
            </p>
            <ul v-else class="plain-list">
              <li v-for="cert in inspectedInstructor.certifications" :key="cert">{{ cert }}</li>
            </ul>
          </div>

          <div class="dossier-section">
            <h4>{{ t('admin.instructors.dossier.historyTitle') }}</h4>
            <p v-if="!inspectedInstructor.teaching_history?.length" class="muted">
              {{ t('admin.instructors.dossier.noHistory') }}
            </p>
            <ul v-else class="history-list">
              <li v-for="item in inspectedInstructor.teaching_history" :key="item.id">
                <strong>{{ item.title }}</strong> — {{ item.institution }} ({{ item.period }})
                <p v-if="item.description" class="muted">{{ item.description }}</p>
              </li>
            </ul>
          </div>

          <div class="preview-card" data-test="instructor-discovery-preview">
            <span class="preview-label">{{ t('admin.instructors.dossier.previewTitle') }}</span>
            <div class="preview-inner">
              <strong>{{ displayName(inspectedInstructor) }}</strong>
              <span class="muted">
                {{ inspectedInstructor.short_summary || inspectedInstructor.bio || t('admin.instructors.dossier.noSummary') }}
              </span>
              <div class="preview-meta">
                <span>
                  {{ t('admin.instructors.dossier.languagesPrefix') }}
                  {{
                    (inspectedInstructor.teaching_languages ?? [])
                      .map((l) => localizeLanguage(l, t))
                      .join(locale === 'en' ? ', ' : '، ') || t('common.emptyValue')
                  }}
                </span>
                <span>{{ rateLabel(inspectedInstructor) }}</span>
              </div>
            </div>
          </div>

          <div v-if="inspectedInstructor.rejection_reason" class="rejection-box">
            <strong>{{ t('admin.instructors.dossier.lastRejection') }}</strong>
            <p>{{ inspectedInstructor.rejection_reason }}</p>
          </div>

          <div class="dossier-actions">
            <button
              v-if="!inspectedInstructor.is_approved"
              type="button"
              class="action approve"
              data-test="drawer-approve"
              :disabled="busyId === inspectedInstructor.id"
              @click="approve(inspectedInstructor)"
            >
              <CheckCircle2 :size="15" />
              {{ t('admin.instructors.approveFinalBtn') }}
            </button>

            <label class="reason-field">
              <span>{{ t('admin.instructors.rejectReasonLabel') }}</span>
              <textarea
                v-model="rejectReason"
                rows="3"
                :placeholder="t('admin.instructors.rejectReasonPlaceholder')"
                data-test="drawer-reject-reason"
              />
            </label>

            <button
              type="button"
              class="action danger-solid"
              data-test="drawer-reject-submit"
              :disabled="busyId === inspectedInstructor.id"
              @click="reject(inspectedInstructor, rejectReason)"
            >
              <UserRoundX :size="15" />
              {{ t('admin.instructors.rejectSubmitBtn') }}
            </button>
          </div>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.manage-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 24px 28px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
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

.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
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

.filter {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 16px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card-bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 600;
  cursor: pointer;
}

.filter:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.filter-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.filter-count {
  padding: 1px 7px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.08);
  font-size: var(--font-size-xs);
}

.filter-active .filter-count {
  background: rgba(255, 255, 255, 0.24);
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

.instructors-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.instructors-table th,
.instructors-table td {
  padding: 13px 10px;
  border-bottom: 1px solid var(--border);
  font-size: var(--font-size-sm);
  white-space: nowrap;
}

.instructors-table th {
  color: var(--text-muted);
  font-weight: 600;
}

.instructors-table tbody tr:hover {
  background: var(--bg);
}

.name {
  font-weight: 600;
}

.sub-meta {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 400;
}

.email,
.rate {
  color: var(--text-muted);
}

.tabular {
  font-variant-numeric: tabular-nums;
}

.status-chip {
  padding: 4px 11px;
  border-radius: 8px;
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.status-approved {
  background: rgba(22, 163, 74, 0.12);
  color: var(--success);
}

.status-pending {
  background: rgba(217, 119, 6, 0.12);
  color: #b45309;
}

.status-suspended {
  background: rgba(185, 28, 28, 0.1);
  color: var(--error);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 13px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-muted);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.action:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.approve {
  border-color: var(--primary);
  color: var(--primary);
}

.approve:hover:not(:disabled) {
  background: var(--primary);
  color: #fff;
}

.danger {
  border-color: rgba(185, 28, 28, 0.4);
  color: var(--error);
}

.danger:hover:not(:disabled) {
  border-color: var(--error);
  background: rgba(185, 28, 28, 0.08);
}

.danger-solid {
  border-color: var(--error);
  background: var(--error);
  color: #fff;
}

.danger-solid:hover:not(:disabled) {
  background: #991b1b;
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

.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  justify-content: flex-end;
  background: rgba(15, 23, 42, 0.45);
}

.drawer-panel {
  display: flex;
  flex-direction: column;
  width: min(520px, 100vw);
  height: 100%;
  overflow-y: auto;
  background: var(--card-bg);
  padding: 24px;
  gap: 18px;
}

.drawer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
}

.drawer-head h3 {
  margin: 0;
  color: var(--primary);
}

.close-btn {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.drawer-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dossier-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.dossier-item {
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.dossier-item span {
  display: block;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  margin-bottom: 4px;
}

.dossier-section h4 {
  margin: 0 0 6px;
  font-size: var(--font-size-sm);
}

.dossier-section p {
  margin: 0;
  font-size: var(--font-size-xs);
  line-height: 1.8;
}

.muted {
  color: var(--text-muted);
}

.plain-list,
.history-list {
  margin: 0;
  padding-inline-start: 18px;
  font-size: var(--font-size-xs);
  line-height: 1.8;
}

.preview-card {
  padding: 14px;
  border: 1px dashed var(--primary);
  border-radius: var(--radius);
  background: var(--primary-light);
}

.preview-label {
  display: block;
  margin-bottom: 8px;
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.preview-inner {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-radius: var(--radius);
  background: var(--card-bg);
}

.preview-meta {
  display: flex;
  justify-content: space-between;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.rejection-box {
  padding: 12px;
  border: 1px solid rgba(185, 28, 28, 0.3);
  border-radius: var(--radius);
  background: rgba(185, 28, 28, 0.06);
  font-size: var(--font-size-xs);
}

.dossier-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.reason-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.reason-field textarea {
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-sm);
}

@media (max-width: 600px) {
  .search-box {
    min-width: 0;
    width: 100%;
  }

  .filter,
  .action {
    min-height: 44px;
  }

  .close-btn {
    min-width: 44px;
    min-height: 44px;
  }

  .panel {
    padding: 18px 16px;
  }

  .dossier-grid {
    grid-template-columns: 1fr;
  }
}
</style>
