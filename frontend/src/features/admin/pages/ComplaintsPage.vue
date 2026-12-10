<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  CheckCheck,
  LifeBuoy,
  LoaderCircle,
  Lock,
  MessageSquare,
  MessageSquareText,
  Search,
  X,
} from 'lucide-vue-next'

import {
  fetchComplaints,
  updateComplaint,
  updateComplaintStatus,
  type AdminComplaint,
  type ComplaintStatus,
  type ComplaintTransition,
} from '../../support/api/complaints'
import { formatDate, formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'

const PAGE_SIZE = 10

const { t, locale } = useI18n()
const toast = useToast()

const complaints = ref<AdminComplaint[]>([])
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const successMessage = ref('')
const busyId = ref<string | null>(null)

const searchQuery = ref('')
const statusFilter = ref<'all' | ComplaintStatus>('all')
const currentPage = ref(1)

const selectedComplaint = ref<AdminComplaint | null>(null)
const savingDrawer = ref(false)
const drawerForm = reactive<{
  status: ComplaintStatus
  assigned_to: string
  admin_reply: string
  internal_note: string
}>({
  status: 'open',
  assigned_to: '',
  admin_reply: '',
  internal_note: '',
})

const filteredComplaints = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return complaints.value.filter((item) => {
    if (statusFilter.value !== 'all' && item.status !== statusFilter.value) return false
    if (!q) return true
    return (
      item.subject.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.user_name.toLowerCase().includes(q) ||
      item.user_email.toLowerCase().includes(q)
    )
  })
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredComplaints.value.length / PAGE_SIZE)))

const pagedComplaints = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE
  return filteredComplaints.value.slice(start, start + PAGE_SIZE)
})

watch([searchQuery, statusFilter], () => {
  currentPage.value = 1
})

function statusLabel(status: ComplaintStatus): string {
  return t(`admin.complaints.status.${status}`)
}

function dateLabel(value: string): string {
  return formatDate(value, locale.value)
}

function openDrawer(item: AdminComplaint): void {
  selectedComplaint.value = item
  drawerForm.status = item.status
  drawerForm.assigned_to = item.assigned_to ?? ''
  drawerForm.admin_reply = item.admin_reply ?? ''
  drawerForm.internal_note = item.internal_note ?? ''
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = ''

  try {
    complaints.value = await fetchComplaints()
  } catch {
    loadError.value = t('errors.complaints')
  } finally {
    loading.value = false
  }
}

async function changeStatus(item: AdminComplaint, status: ComplaintTransition): Promise<void> {
  busyId.value = item.id
  actionError.value = ''
  successMessage.value = ''

  try {
    const updated = await updateComplaintStatus(item.id, status)
    complaints.value = complaints.value.map((row) =>
      row.id === updated.id ? { ...row, status: updated.status } : row,
    )
    const msg = t(
      status === 'resolved' ? 'admin.complaints.resolvedMessage' : 'admin.complaints.startedMessage',
      { subject: item.subject },
    )
    successMessage.value = msg
    toast.success(msg)
  } catch {
    actionError.value = t('errors.complaintStatus')
    toast.error(t('errors.complaintStatus'))
  } finally {
    busyId.value = null
  }
}

async function saveDrawer(): Promise<void> {
  if (!selectedComplaint.value) return
  savingDrawer.value = true
  actionError.value = ''
  successMessage.value = ''

  try {
    const updated = await updateComplaint(selectedComplaint.value.id, {
      status: drawerForm.status,
      assigned_to: drawerForm.assigned_to.trim() || null,
      admin_reply: drawerForm.admin_reply,
      internal_note: drawerForm.internal_note,
    })
    complaints.value = complaints.value.map((row) =>
      row.id === updated.id ? updated : row,
    )
    const msg = t('admin.complaints.savedMessage', { subject: updated.subject })
    selectedComplaint.value = null
    successMessage.value = msg
    toast.success(msg)
  } catch {
    actionError.value = t('errors.complaintStatus')
    toast.error(t('errors.complaintStatus'))
  } finally {
    savingDrawer.value = false
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape' && selectedComplaint.value) {
    selectedComplaint.value = null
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
  <section class="complaints-page" data-test="complaints-page">
    <header class="page-header">
      <div class="header-copy">
        <p class="eyebrow">{{ t('admin.complaints.eyebrow') }}</p>
        <h2>{{ t('admin.complaints.title') }}</h2>
        <p class="subtitle">{{ t('admin.complaints.subtitle') }}</p>
      </div>
      <span class="counter">
        <MessageSquare :size="15" />
        {{ t('admin.complaints.count', { count: complaints.length }) }}
      </span>
    </header>

    <p v-if="successMessage" class="banner banner-success" data-test="complaints-success">
      {{ successMessage }}
    </p>
    <p v-if="actionError" class="banner banner-error" role="alert" data-test="complaints-action-error">
      {{ actionError }}
    </p>

    <div class="toolbar-row">
      <label class="search-box">
        <Search :size="15" aria-hidden="true" />
        <input
          v-model="searchQuery"
          type="search"
          :placeholder="t('admin.complaints.searchPlaceholder')"
          data-test="complaints-search"
        />
      </label>

      <select v-model="statusFilter" class="select-control" data-test="complaints-status-filter">
        <option value="all">{{ t('admin.complaints.allStatuses') }}</option>
        <option value="open">{{ t('admin.complaints.status.open') }}</option>
        <option value="in_progress">{{ t('admin.complaints.status.in_progress') }}</option>
        <option value="resolved">{{ t('admin.complaints.status.resolved') }}</option>
      </select>
    </div>

    <div class="panel">
      <p v-if="loading" class="state" data-test="complaints-loading">
        <LoaderCircle :size="16" class="spin" />
        {{ t('common.loading') }}
      </p>

      <p v-else-if="loadError" class="state state-error" role="alert" data-test="complaints-error">
        {{ loadError }}
      </p>

      <p v-else-if="filteredComplaints.length === 0" class="state" data-test="complaints-empty">
        <LifeBuoy :size="18" />
        {{ t('admin.complaints.empty') }}
      </p>

      <div v-else class="table-scroll">
        <table class="complaints-table">
          <thead>
            <tr>
              <th scope="col">{{ t('admin.complaints.columns.subject') }}</th>
              <th scope="col">{{ t('admin.complaints.columns.user') }}</th>
              <th scope="col">{{ t('admin.complaints.columns.status') }}</th>
              <th scope="col">{{ t('admin.complaints.columns.date') }}</th>
              <th scope="col">{{ t('admin.complaints.columns.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in pagedComplaints" :key="item.id" data-test="complaint-row">
              <td class="subject">
                <strong data-test="complaint-subject">{{ item.subject }}</strong>
                <span class="description">{{ item.description }}</span>
                <span v-if="item.admin_reply" class="reply-badge">{{ t('admin.complaints.officialReplyRecorded') }}</span>
              </td>
              <td>
                <span class="user" data-test="complaint-user">
                  <span class="user-name">{{ item.user_name }}</span>
                  <span class="user-email">{{ item.user_email }}</span>
                </span>
              </td>
              <td>
                <span
                  class="status-chip"
                  :class="`status-${item.status}`"
                  data-test="complaint-status"
                >
                  {{ statusLabel(item.status) }}
                </span>
              </td>
              <td class="date" data-test="complaint-date">{{ dateLabel(item.created_at) }}</td>
              <td>
                <span class="row-actions">
                  <button
                    type="button"
                    class="action"
                    data-test="complaint-drawer-btn"
                    @click="openDrawer(item)"
                  >
                    <MessageSquareText :size="14" />
                    {{ t('admin.complaints.openDrawer') }}
                  </button>
                  <button
                    v-if="item.status === 'open'"
                    type="button"
                    class="action action-start"
                    data-test="complaint-start"
                    :disabled="busyId === item.id"
                    @click="changeStatus(item, 'in_progress')"
                  >
                    {{ t('admin.complaints.actions.start') }}
                  </button>
                  <button
                    v-if="item.status !== 'resolved'"
                    type="button"
                    class="action action-resolve"
                    data-test="complaint-resolve"
                    :disabled="busyId === item.id"
                    @click="changeStatus(item, 'resolved')"
                  >
                    <CheckCheck :size="15" />
                    {{ t('admin.complaints.actions.resolve') }}
                  </button>
                  <span v-if="item.status === 'resolved'" class="done">
                    {{ t('admin.complaints.actions.done') }}
                  </span>
                </span>
              </td>
            </tr>
          </tbody>
        </table>

        <div v-if="totalPages > 1" class="pager" data-test="complaints-pager">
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

    <div
      v-if="selectedComplaint"
      class="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      data-test="complaint-drawer"
      @click.self="selectedComplaint = null"
    >
      <form class="drawer-panel" @submit.prevent="saveDrawer">
        <header class="drawer-head">
          <div>
            <p class="eyebrow">{{ t('admin.complaints.drawerTitle') }}</p>
            <h3>{{ selectedComplaint.subject }}</h3>
            <p class="user-email">{{ selectedComplaint.user_name }} — {{ selectedComplaint.user_email }}</p>
          </div>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="selectedComplaint = null"
          >
            <X :size="16" />
          </button>
        </header>

        <div class="ticket-message">
          <strong>{{ t('admin.complaints.userReportLabel') }}</strong>
          <p>{{ selectedComplaint.description }}</p>
        </div>

        <label class="field">
          <span>{{ t('admin.complaints.columns.status') }}</span>
          <select v-model="drawerForm.status" data-test="drawer-status-select">
            <option value="open">{{ t('admin.complaints.status.open') }}</option>
            <option value="in_progress">{{ t('admin.complaints.status.in_progress') }}</option>
            <option value="resolved">{{ t('admin.complaints.status.resolved') }}</option>
          </select>
        </label>

        <label class="field">
          <span>{{ t('admin.complaints.assignedTo') }}</span>
          <input
            v-model="drawerForm.assigned_to"
            type="text"
            :placeholder="t('admin.complaints.assignedToPlaceholder')"
            data-test="drawer-assigned-to"
          />
        </label>

        <label class="field">
          <span>{{ t('admin.complaints.officialReply') }}</span>
          <textarea
            v-model="drawerForm.admin_reply"
            rows="4"
            :placeholder="t('admin.complaints.officialReplyPlaceholder')"
            data-test="drawer-admin-reply"
          />
        </label>

        <label class="field internal-box">
          <span class="internal-label">
            <Lock :size="13" />
            {{ t('admin.complaints.internalNote') }}
          </span>
          <textarea
            v-model="drawerForm.internal_note"
            rows="3"
            :placeholder="t('admin.complaints.internalNotePlaceholder')"
            data-test="drawer-internal-note"
          />
        </label>

        <div class="drawer-actions">
          <button type="button" class="action" @click="selectedComplaint = null">{{ t('common.close') }}</button>
          <button
            type="submit"
            class="action action-resolve"
            :disabled="savingDrawer"
            data-test="drawer-save"
          >
            {{ savingDrawer ? t('common.saving') : t('admin.complaints.saveDrawerBtn') }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<style scoped>
.complaints-page {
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

.complaints-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.complaints-table th,
.complaints-table td {
  padding: 14px 10px;
  border-bottom: 1px solid var(--border);
  font-size: var(--font-size-sm);
  vertical-align: middle;
}

.complaints-table th {
  color: var(--text-muted);
  font-weight: 600;
  white-space: nowrap;
}

.complaints-table tbody tr:last-child td {
  border-bottom: 0;
}

.complaints-table tbody tr:hover {
  background: var(--bg);
}

.subject {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 220px;
}

.subject strong {
  font-weight: 700;
}

.description {
  display: -webkit-box;
  overflow: hidden;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  line-height: 1.7;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.reply-badge {
  align-self: flex-start;
  padding: 2px 8px;
  border-radius: var(--radius);
  background: var(--primary-light);
  color: var(--primary);
  font-size: 11px;
  font-weight: 700;
}

.user {
  display: flex;
  flex-direction: column;
  gap: 2px;
  white-space: nowrap;
}

.user-name {
  font-weight: 600;
}

.user-email {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.status-chip {
  padding: 4px 11px;
  border-radius: 8px;
  font-size: var(--font-size-xs);
  font-weight: 700;
  white-space: nowrap;
}

.status-open {
  background: rgba(217, 119, 6, 0.14);
  color: #b45309;
}

.status-in_progress {
  background: rgba(37, 99, 235, 0.12);
  color: #1d4ed8;
}

.status-resolved {
  background: rgba(22, 163, 74, 0.12);
  color: var(--success);
}

.date {
  color: var(--text-muted);
  white-space: nowrap;
}

.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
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

.action-start {
  color: #1d4ed8;
}

.action-start:hover:not(:disabled) {
  border-color: #1d4ed8;
  background: rgba(37, 99, 235, 0.08);
}

.action-resolve {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.action-resolve:hover:not(:disabled) {
  background: var(--primary-hover);
  border-color: var(--primary-hover);
}

.action:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.done {
  color: var(--success);
  font-size: var(--font-size-xs);
  font-weight: 700;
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
  gap: 14px;
  width: min(480px, 100vw);
  height: 100%;
  overflow-y: auto;
  padding: 24px;
  background: var(--card-bg);
}

.drawer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
}

.drawer-head h3 {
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

.ticket-message {
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  font-size: var(--font-size-xs);
  line-height: 1.8;
}

.ticket-message p {
  margin: 6px 0 0;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.field input,
.field select,
.field textarea {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-sm);
}

.internal-box {
  padding: 12px;
  border: 1px dashed rgba(180, 83, 9, 0.4);
  border-radius: var(--radius);
  background: rgba(254, 243, 199, 0.35);
}

.internal-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #92400e;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 8px;
}
</style>
