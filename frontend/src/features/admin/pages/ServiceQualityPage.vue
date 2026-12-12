<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Activity,
  BarChart3,
  CalendarDays,
  Download,
  History,
  LoaderCircle,
  MessageSquareWarning,
  ShieldBan,
  Star,
  X,
} from 'lucide-vue-next'

import { formatDate, formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import {
  cancelBookingByAdmin,
  correctBookingAttendance,
  downloadAdminCsv,
  fetchAdminBookings,
  fetchAdminHealth,
  fetchAdminReviews,
  fetchAnalyticsSummary,
  moderateReview,
  type AdminAnalyticsSummary,
  type AdminBookingItem,
  type AdminHealthDiagnostics,
  type AdminReviewItem,
} from '../api/governance'
import { fetchServiceQuality, type ServiceQuality } from '../api/quality'

type QualityTab = 'bookings' | 'reviews' | 'analytics' | 'health'

const { t, locale } = useI18n()
const toast = useToast()

const quality = ref<ServiceQuality | null>(null)
const loading = ref(true)
const loadError = ref('')

const activeTab = ref<QualityTab>('bookings')
const tabLoaded = reactive<Record<QualityTab, boolean>>({
  bookings: false,
  reviews: false,
  analytics: false,
  health: false,
})
const tabLoading = ref(false)
const tabError = ref('')

const bookings = ref<AdminBookingItem[]>([])
const bookingFilter = ref<'all' | 'disputed' | 'completed' | 'upcoming'>('all')
const historyModalBooking = ref<AdminBookingItem | null>(null)
const attendanceModalBooking = ref<AdminBookingItem | null>(null)
const attendanceForm = reactive<{
  attendance: 'present' | 'late' | 'absent' | 'excused'
  reason: string
}>({ attendance: 'present', reason: '' })
const cancelModalBooking = ref<AdminBookingItem | null>(null)
const cancelReason = ref('')
const bookingBusy = ref(false)

const reviews = ref<AdminReviewItem[]>([])
const moderatingReview = ref<AdminReviewItem | null>(null)
const moderationForm = reactive<{
  moderation_status: 'published' | 'hidden' | 'rejected'
  reason: string
}>({ moderation_status: 'hidden', reason: '' })
const reviewBusy = ref(false)

const analyticsSummary = ref<AdminAnalyticsSummary | null>(null)
const healthDiagnostics = ref<AdminHealthDiagnostics | null>(null)

const metrics = computed(() => {
  const hasRatings = (quality.value?.average_rating ?? 0) > 0

  return [
    {
      key: 'classes' as const,
      title: t('admin.quality.metrics.classes'),
      value: quality.value ? formatNumber(quality.value.total_classes, locale.value) : '—',
      hint: t('admin.quality.metrics.classesHint'),
      icon: CalendarDays,
    },
    {
      key: 'rating' as const,
      title: t('admin.quality.metrics.rating'),
      value: quality.value
        ? hasRatings
          ? t('admin.quality.metrics.ratingValue', {
              value: (quality.value.average_rating as number).toFixed(1),
            })
          : '—'
        : '—',
      hint: hasRatings ? t('admin.quality.metrics.ratingHint') : t('admin.quality.metrics.noRating'),
      icon: Star,
    },
    {
      key: 'suspended' as const,
      title: t('admin.quality.metrics.suspended'),
      value: quality.value ? formatNumber(quality.value.suspended_users, locale.value) : '—',
      hint: t('admin.quality.metrics.suspendedHint'),
      icon: ShieldBan,
    },
  ]
})

const filteredBookings = computed(() => {
  return bookings.value.filter((b) => {
    if (bookingFilter.value === 'disputed') return Boolean(b.attendance_dispute_reason)
    if (bookingFilter.value === 'completed') return b.status === 'completed'
    if (bookingFilter.value === 'upcoming') {
      return b.status === 'confirmed' || b.status === 'rescheduled'
    }
    return true
  })
})

async function load(): Promise<void> {
  loading.value = true
  loadError.value = ''

  try {
    quality.value = await fetchServiceQuality()
  } catch {
    loadError.value = t('errors.quality')
  } finally {
    loading.value = false
  }

  try {
    const rows = await fetchAdminBookings()
    if (Array.isArray(rows)) {
      bookings.value = rows
      tabLoaded.bookings = true
    }
  } catch {
    // Non-blocking preload; explicit tab selection surfaces tabError if needed.
  }
}

async function selectTab(tab: QualityTab): Promise<void> {
  activeTab.value = tab
  tabError.value = ''
  tabLoading.value = true
  try {
    if (tab === 'bookings') {
      bookings.value = await fetchAdminBookings()
    } else if (tab === 'reviews') {
      reviews.value = await fetchAdminReviews()
    } else if (tab === 'analytics') {
      analyticsSummary.value = await fetchAnalyticsSummary()
    } else if (tab === 'health') {
      healthDiagnostics.value = await fetchAdminHealth()
    }
    tabLoaded[tab] = true
  } catch {
    tabError.value = t('admin.quality.loadTabError')
  } finally {
    tabLoading.value = false
  }
}

function openAttendanceModal(booking: AdminBookingItem): void {
  attendanceModalBooking.value = booking
  attendanceForm.attendance =
    booking.attendance === 'pending' ? 'present' : booking.attendance
  attendanceForm.reason = booking.attendance_dispute_reason
    ? t('admin.quality.attendanceCorrectionPrefix', { reason: booking.attendance_dispute_reason })
    : ''
}

async function submitAttendanceCorrection(): Promise<void> {
  if (!attendanceModalBooking.value || attendanceForm.reason.trim().length < 3) return
  bookingBusy.value = true
  try {
    const updated = await correctBookingAttendance(
      attendanceModalBooking.value.id,
      attendanceForm.attendance,
      attendanceForm.reason.trim(),
    )
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    attendanceModalBooking.value = null
    toast.success(t('admin.quality.attendanceUpdatedToast'))
  } catch {
    toast.error(t('admin.quality.attendanceUpdateErrorToast'))
  } finally {
    bookingBusy.value = false
  }
}

function openCancelModal(booking: AdminBookingItem): void {
  cancelModalBooking.value = booking
  cancelReason.value = ''
}

async function submitAdminCancel(): Promise<void> {
  if (!cancelModalBooking.value || cancelReason.value.trim().length < 3) return
  bookingBusy.value = true
  try {
    const updated = await cancelBookingByAdmin(cancelModalBooking.value.id, cancelReason.value.trim())
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    cancelModalBooking.value = null
    toast.success(t('admin.quality.adminCancelledToast'))
  } catch {
    toast.error(t('admin.quality.adminCancelErrorToast'))
  } finally {
    bookingBusy.value = false
  }
}

function openModerationModal(
  review: AdminReviewItem,
  targetStatus: 'published' | 'hidden' | 'rejected',
): void {
  moderatingReview.value = review
  moderationForm.moderation_status = targetStatus
  moderationForm.reason =
    review.moderation_request?.reason
      ? t('admin.quality.reviewRequestPrefix', { reason: review.moderation_request.reason })
      : ''
}

async function submitReviewModeration(): Promise<void> {
  if (!moderatingReview.value || moderationForm.reason.trim().length < 2) return
  reviewBusy.value = true
  try {
    await moderateReview(
      moderatingReview.value.id,
      moderationForm.moderation_status,
      moderationForm.reason.trim(),
    )
    reviews.value = await fetchAdminReviews()
    quality.value = await fetchServiceQuality()
    moderatingReview.value = null
    toast.success(t('admin.quality.moderationSavedToast'))
  } catch {
    toast.error(t('admin.quality.moderationErrorToast'))
  } finally {
    reviewBusy.value = false
  }
}

async function handleCsvExport(kind: 'users' | 'bookings' | 'audit' | 'revenue'): Promise<void> {
  try {
    await downloadAdminCsv(kind)
    toast.success(t('admin.quality.csvExportedToast'))
  } catch {
    toast.error(t('admin.quality.csvExportErrorToast'))
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (moderatingReview.value) moderatingReview.value = null
  else if (historyModalBooking.value) historyModalBooking.value = null
  else if (cancelModalBooking.value) cancelModalBooking.value = null
  else if (attendanceModalBooking.value) attendanceModalBooking.value = null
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
  <section class="quality-page" data-test="quality-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('admin.quality.eyebrow') }}</p>
        <h2>{{ t('admin.quality.title') }}</h2>
        <p class="subtitle">{{ t('admin.quality.subtitle') }}</p>
      </div>
      <span class="counter" data-test="quality-counter">
        {{ t('admin.quality.classCount', { count: quality ? formatNumber(quality.total_classes, locale) : '—' }) }}
      </span>
    </header>

    <p v-if="loadError" class="banner" role="alert" data-test="quality-error">{{ loadError }}</p>

    <div class="metric-grid" data-test="quality-metrics">
      <article v-for="metric in metrics" :key="metric.key" class="metric-card" data-test="quality-metric">
        <span class="metric-icon" aria-hidden="true">
          <component :is="metric.icon" :size="19" :stroke-width="1.9" />
        </span>
        <span class="metric-label">{{ metric.title }}</span>
        <strong class="metric-value" data-test="metric-value">{{ metric.value }}</strong>
        <span class="metric-hint">{{ metric.hint }}</span>
      </article>
    </div>

    <p v-if="loading" class="loading-note" data-test="quality-loading">
      {{ t('common.refreshing') }}
    </p>

    <p class="note" data-test="quality-note">
      {{ t('admin.quality.note') }}
    </p>

    <!-- Operational Oversight Workspace -->
    <section class="panel oversight-panel" data-test="quality-oversight">
      <div class="oversight-tabs" role="tablist">
        <button
          type="button"
          class="tab-btn"
          :class="{ 'tab-active': activeTab === 'bookings' }"
          data-test="quality-tab-bookings"
          @click="selectTab('bookings')"
        >
          <CalendarDays :size="15" />
          {{ t('admin.quality.tabs.bookings') }}
        </button>
        <button
          type="button"
          class="tab-btn"
          :class="{ 'tab-active': activeTab === 'reviews' }"
          data-test="quality-tab-reviews"
          @click="selectTab('reviews')"
        >
          <MessageSquareWarning :size="15" />
          {{ t('admin.quality.tabs.reviews') }}
        </button>
        <button
          type="button"
          class="tab-btn"
          :class="{ 'tab-active': activeTab === 'analytics' }"
          data-test="quality-tab-analytics"
          @click="selectTab('analytics')"
        >
          <BarChart3 :size="15" />
          {{ t('admin.quality.tabs.analytics') }}
        </button>
        <button
          type="button"
          class="tab-btn"
          :class="{ 'tab-active': activeTab === 'health' }"
          data-test="quality-tab-health"
          @click="selectTab('health')"
        >
          <Activity :size="15" />
          {{ t('admin.quality.tabs.health') }}
        </button>
      </div>

      <p v-if="tabLoading" class="state">
        <LoaderCircle :size="16" class="spin" />
        {{ t('common.loading') }}
      </p>
      <p v-else-if="tabError" class="state state-error">{{ tabError }}</p>

      <!-- Tab: Bookings & Attendance -->
      <div v-else-if="activeTab === 'bookings'" class="tab-content" data-test="bookings-oversight-panel">
        <div class="subbar">
          <div class="subbar-left">
            <select v-model="bookingFilter" class="select-control" data-test="bookings-filter">
              <option value="all">{{ t('admin.quality.bookingsPanel.filterAll') }}</option>
              <option value="disputed">{{ t('admin.quality.bookingsPanel.filterDisputed') }}</option>
              <option value="completed">{{ t('admin.quality.bookingsPanel.filterCompleted') }}</option>
              <option value="upcoming">{{ t('admin.quality.bookingsPanel.filterUpcoming') }}</option>
            </select>
          </div>
          <button type="button" class="action" data-test="load-bookings-btn" @click="selectTab('bookings')">
            {{ t('admin.quality.bookingsPanel.refreshBtn') }}
          </button>
        </div>

        <p v-if="!tabLoaded.bookings" class="muted-prompt">
          {{ t('admin.quality.bookingsPanel.promptLoad') }}
        </p>
        <p v-else-if="filteredBookings.length === 0" class="muted-prompt">
          {{ t('admin.quality.bookingsPanel.empty') }}
        </p>
        <div v-else class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>{{ t('admin.quality.bookingsPanel.colStudent') }}</th>
                <th>{{ t('admin.quality.bookingsPanel.colInstructor') }}</th>
                <th>{{ t('admin.quality.bookingsPanel.colTime') }}</th>
                <th>{{ t('admin.quality.bookingsPanel.colStatus') }}</th>
                <th>{{ t('admin.quality.bookingsPanel.colAttendance') }}</th>
                <th>{{ t('admin.quality.bookingsPanel.colAction') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in filteredBookings" :key="b.id" data-test="admin-booking-row">
                <td>{{ b.student_name }}</td>
                <td>{{ b.instructor_name }}</td>
                <td class="tabular">{{ formatDate(b.start_at, locale) }}</td>
                <td>{{ t(`admin.quality.bookingStatus.${b.status}`) }}</td>
                <td>
                  <span class="att-badge">{{ t(`student.classes.attendance.${b.attendance}`) }}</span>
                  <div v-if="b.attendance_dispute_reason" class="dispute-note">
                    {{ t('admin.quality.bookingsPanel.disputePrefix', { reason: b.attendance_dispute_reason }) }}
                  </div>
                </td>
                <td>
                  <div class="row-actions">
                    <button
                      type="button"
                      class="action"
                      data-test="correct-attendance-btn"
                      @click="openAttendanceModal(b)"
                    >
                      {{ t('admin.quality.bookingsPanel.correctBtn') }}
                    </button>
                    <button
                      v-if="b.status === 'confirmed' || b.status === 'rescheduled'"
                      type="button"
                      class="action danger"
                      data-test="admin-cancel-booking-btn"
                      @click="openCancelModal(b)"
                    >
                      {{ t('admin.quality.bookingsPanel.cancelBtn') }}
                    </button>
                    <button
                      type="button"
                      class="action"
                      data-test="booking-history-btn"
                      @click="historyModalBooking = b"
                    >
                      <History :size="13" />
                      {{ t('admin.quality.bookingsPanel.historyBtn', { count: formatNumber(b.history.length, locale) }) }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Tab: Review Moderation -->
      <div v-else-if="activeTab === 'reviews'" class="tab-content" data-test="reviews-moderation-panel">
        <p v-if="reviews.length === 0" class="muted-prompt">{{ t('admin.quality.reviewsPanel.empty') }}</p>
        <div v-else class="review-list">
          <article v-for="rev in reviews" :key="rev.id" class="review-card" data-test="admin-review-row">
            <div class="review-head">
              <div>
                <strong>{{ rev.student_name }}</strong>
                {{ t('admin.quality.reviewsPanel.aboutConnector') }}
                <strong>{{ rev.instructor_name }}</strong>
                <span class="rating-pill tabular">
                  ★ {{ formatNumber(rev.rating, locale) }} / {{ formatNumber(5, locale) }}
                </span>
              </div>
              <span class="mod-chip" :class="`mod-${rev.moderation_status}`">
                {{ t(`admin.quality.modStatus.${rev.moderation_status}`) }}
              </span>
            </div>
            <p class="review-comment">{{ rev.comment }}</p>
            <p v-if="rev.moderation_request" class="dispute-note">
              {{
                t('admin.quality.reviewsPanel.moderationRequestLabel', {
                  status: t(`admin.quality.modStatus.${rev.moderation_request.status}`),
                  reason: rev.moderation_request.reason,
                })
              }}
            </p>
            <p v-if="rev.moderation_reason" class="muted-small">
              {{ t('admin.quality.reviewsPanel.adminReasonLabel', { reason: rev.moderation_reason }) }}
            </p>
            <div class="row-actions">
              <button
                type="button"
                class="action approve"
                data-test="moderate-publish"
                @click="openModerationModal(rev, 'published')"
              >
                {{ t('admin.quality.reviewsPanel.publishBtn') }}
              </button>
              <button
                type="button"
                class="action"
                data-test="moderate-hide"
                @click="openModerationModal(rev, 'hidden')"
              >
                {{ t('admin.quality.reviewsPanel.hideBtn') }}
              </button>
              <button
                type="button"
                class="action danger"
                data-test="moderate-reject"
                @click="openModerationModal(rev, 'rejected')"
              >
                {{ t('admin.quality.reviewsPanel.rejectBtn') }}
              </button>
            </div>
          </article>
        </div>
      </div>

      <!-- Tab: Analytics & CSV Exports -->
      <div v-else-if="activeTab === 'analytics' && analyticsSummary" class="tab-content" data-test="analytics-summary-panel">
        <div class="summary-grid">
          <div class="summary-box">
            <span>{{ t('admin.quality.analyticsPanel.grossRevenue') }}</span>
            <strong class="tabular">
              {{ formatNumber(analyticsSummary.revenue.gross_revenue, locale) }} {{ analyticsSummary.revenue.currency }}
            </strong>
          </div>
          <div class="summary-box">
            <span>
              {{
                t('admin.quality.analyticsPanel.commissionShare', {
                  rate: formatNumber(analyticsSummary.revenue.commission_rate, locale),
                })
              }}
            </span>
            <strong class="tabular">
              {{ formatNumber(analyticsSummary.revenue.commission_revenue, locale) }} {{ analyticsSummary.revenue.currency }}
            </strong>
          </div>
          <div class="summary-box">
            <span>{{ t('admin.quality.analyticsPanel.netPayouts') }}</span>
            <strong class="tabular">
              {{ formatNumber(analyticsSummary.revenue.net_instructor_payouts, locale) }} {{ analyticsSummary.revenue.currency }}
            </strong>
          </div>
          <div class="summary-box">
            <span>{{ t('admin.quality.analyticsPanel.disputedSessions') }}</span>
            <strong class="tabular">{{ formatNumber(analyticsSummary.bookings.disputed_attendance, locale) }}</strong>
          </div>
        </div>

        <div class="export-bar">
          <span class="export-title">{{ t('admin.quality.analyticsPanel.exportTitle') }}</span>
          <button type="button" class="action" data-test="export-users-csv" @click="handleCsvExport('users')">
            <Download :size="14" />
            {{ t('admin.quality.analyticsPanel.exportUsers') }}
          </button>
          <button type="button" class="action" data-test="export-bookings-csv" @click="handleCsvExport('bookings')">
            <Download :size="14" />
            {{ t('admin.quality.analyticsPanel.exportBookings') }}
          </button>
          <button type="button" class="action" data-test="export-revenue-csv" @click="handleCsvExport('revenue')">
            <Download :size="14" />
            {{ t('admin.quality.analyticsPanel.exportRevenue') }}
          </button>
          <button type="button" class="action" data-test="export-audit-csv" @click="handleCsvExport('audit')">
            <Download :size="14" />
            {{ t('admin.quality.analyticsPanel.exportAudit') }}
          </button>
        </div>
      </div>

      <!-- Tab: System Health -->
      <div v-else-if="activeTab === 'health' && healthDiagnostics" class="tab-content" data-test="health-diagnostics-panel">
        <div class="summary-grid">
          <div class="summary-box">
            <span>{{ t('admin.quality.healthPanel.serviceStatus') }}</span>
            <strong>
              {{ t(`admin.quality.healthStatus.${healthDiagnostics.status === 'ok' ? 'ok' : 'degraded'}`) }}
              ({{ formatNumber(healthDiagnostics.uptime_seconds, locale) }}s)
            </strong>
          </div>
          <div class="summary-box">
            <span>{{ t('admin.quality.healthPanel.smtpConfig') }}</span>
            <strong>
              {{
                healthDiagnostics.smtp_configured
                  ? t('admin.quality.healthPanel.smtpConfigured')
                  : t('admin.quality.healthPanel.smtpIncomplete')
              }}
            </strong>
          </div>
          <div class="summary-box">
            <span>{{ t('admin.quality.healthPanel.paymentGateway') }}</span>
            <strong>
              {{ healthDiagnostics.payment_provider }}
              ({{ t(healthDiagnostics.payment_sandbox_mode ? 'admin.quality.healthStatus.sandbox' : 'admin.quality.healthStatus.live') }})
            </strong>
          </div>
          <div class="summary-box">
            <span>{{ t('admin.quality.healthPanel.openQueues') }}</span>
            <strong class="tabular">
              {{
                t('admin.quality.healthPanel.queueSummary', {
                  instructors: formatNumber(healthDiagnostics.pending_instructors, locale),
                  complaints: formatNumber(healthDiagnostics.open_complaints, locale),
                  moderation: formatNumber(healthDiagnostics.pending_moderation, locale),
                })
              }}
            </strong>
          </div>
        </div>
      </div>
    </section>

    <!-- Attendance Correction Modal -->
    <div v-if="attendanceModalBooking" class="modal-backdrop" role="dialog" aria-modal="true" data-test="attendance-modal">
      <form class="modal-card" @submit.prevent="submitAttendanceCorrection">
        <header class="modal-head">
          <h3>{{ t('admin.quality.modals.attendanceTitle') }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="attendanceModalBooking = null"
          >
            <X :size="16" />
          </button>
        </header>
        <p class="muted-small">
          {{ attendanceModalBooking.student_name }} — {{ attendanceModalBooking.instructor_name }}
        </p>
        <label class="field">
          <span>{{ t('admin.quality.modals.newStatus') }}</span>
          <select v-model="attendanceForm.attendance" data-test="attendance-select">
            <option value="present">{{ t('student.classes.attendance.present') }}</option>
            <option value="late">{{ t('student.classes.attendance.late') }}</option>
            <option value="absent">{{ t('student.classes.attendance.absent') }}</option>
            <option value="excused">{{ t('student.classes.attendance.excused') }}</option>
          </select>
        </label>
        <label class="field">
          <span>{{ t('admin.quality.modals.correctionReason') }}</span>
          <textarea v-model="attendanceForm.reason" required minlength="3" rows="3" data-test="attendance-reason" />
        </label>
        <div class="modal-actions">
          <button type="button" class="action" @click="attendanceModalBooking = null">{{ t('common.cancel') }}</button>
          <button type="submit" class="action approve" :disabled="bookingBusy" data-test="attendance-submit">
            {{ t('admin.quality.modals.submitCorrection') }}
          </button>
        </div>
      </form>
    </div>

    <!-- Admin Cancel Booking Modal -->
    <div v-if="cancelModalBooking" class="modal-backdrop" role="dialog" aria-modal="true" data-test="admin-cancel-modal">
      <form class="modal-card" @submit.prevent="submitAdminCancel">
        <header class="modal-head">
          <h3>{{ t('admin.quality.modals.cancelTitle') }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="cancelModalBooking = null"
          >
            <X :size="16" />
          </button>
        </header>
        <label class="field">
          <span>{{ t('admin.quality.modals.cancelReasonLabel') }}</span>
          <textarea v-model="cancelReason" required minlength="3" rows="3" data-test="admin-cancel-reason" />
        </label>
        <div class="modal-actions">
          <button type="button" class="action" @click="cancelModalBooking = null">{{ t('common.cancel') }}</button>
          <button type="submit" class="action danger" :disabled="bookingBusy" data-test="admin-cancel-submit">
            {{ t('admin.quality.modals.confirmCancel') }}
          </button>
        </div>
      </form>
    </div>

    <!-- Booking History Modal -->
    <div v-if="historyModalBooking" class="modal-backdrop" role="dialog" aria-modal="true" data-test="booking-history-modal">
      <div class="modal-card">
        <header class="modal-head">
          <h3>{{ t('admin.quality.modals.historyTitle') }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="historyModalBooking = null"
          >
            <X :size="16" />
          </button>
        </header>
        <p v-if="!historyModalBooking.history.length" class="muted-small">{{ t('admin.quality.modals.historyEmpty') }}</p>
        <ul v-else class="history-ul">
          <li v-for="entry in historyModalBooking.history" :key="entry.id">
            <strong>{{ entry.action }}</strong>: {{ entry.previous_value }} -> {{ entry.new_value }}
            <div class="muted-small">{{ entry.actor_email }} | {{ entry.reason }}</div>
          </li>
        </ul>
      </div>
    </div>

    <!-- Review Moderation Modal -->
    <div v-if="moderatingReview" class="modal-backdrop" role="dialog" aria-modal="true" data-test="review-moderate-modal">
      <form class="modal-card" @submit.prevent="submitReviewModeration">
        <header class="modal-head">
          <h3>{{ t('admin.quality.modals.moderateTitle') }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="moderatingReview = null"
          >
            <X :size="16" />
          </button>
        </header>
        <label class="field">
          <span>{{ t('admin.quality.modals.statusLabel') }}</span>
          <select v-model="moderationForm.moderation_status" data-test="moderate-status-select">
            <option value="published">{{ t('admin.quality.modals.publishedOpt') }}</option>
            <option value="hidden">{{ t('admin.quality.modals.hiddenOpt') }}</option>
            <option value="rejected">{{ t('admin.quality.modals.rejectedOpt') }}</option>
          </select>
        </label>
        <label class="field">
          <span>{{ t('admin.quality.modals.decisionReasonLabel') }}</span>
          <textarea v-model="moderationForm.reason" required minlength="2" rows="3" data-test="moderate-reason" />
        </label>
        <div class="modal-actions">
          <button type="button" class="action" @click="moderatingReview = null">{{ t('common.cancel') }}</button>
          <button type="submit" class="action approve" :disabled="reviewBusy" data-test="moderate-submit">
            {{ t('admin.quality.modals.submitDecision') }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<style scoped>
.quality-page {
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
  border: 1px solid var(--error);
  border-radius: var(--radius);
  background: rgba(185, 28, 28, 0.08);
  color: var(--error);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 20px;
}

.metric-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 148px;
  padding: 26px 26px 22px;
  border: 1px solid rgba(31, 111, 92, 0.08);
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, var(--card-bg) 0%, var(--primary-light) 160%);
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05);
}

.metric-icon {
  position: absolute;
  top: 22px;
  inset-inline-end: 24px;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: var(--primary);
  color: #fff;
}

.metric-label {
  padding-inline-end: 48px;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.metric-value {
  color: var(--primary);
  font-size: var(--font-size-title);
  line-height: 1.1;
}

.metric-hint {
  margin-top: auto;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.loading-note {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.note {
  margin: 0;
  padding: 14px 18px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  line-height: 1.9;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.oversight-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 12px;
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.tab-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.subbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 10px;
}

.select-control {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
}

.muted-prompt {
  margin: 0;
  padding: 20px;
  text-align: center;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.muted-small {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.table-scroll {
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.data-table th,
.data-table td {
  padding: 12px 10px;
  border-bottom: 1px solid var(--border);
  font-size: var(--font-size-xs);
  white-space: nowrap;
}

.data-table th {
  color: var(--text-muted);
}

.tabular {
  font-variant-numeric: tabular-nums;
}

.att-badge {
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--bg);
  font-weight: 700;
}

.dispute-note {
  margin-top: 4px;
  color: #b45309;
  font-size: 11px;
  white-space: normal;
}

.row-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.approve {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.danger {
  border-color: rgba(185, 28, 28, 0.45);
  color: var(--error);
}

.review-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.review-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.review-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.rating-pill {
  margin-inline-start: 8px;
  color: #b45309;
  font-weight: 700;
}

.mod-chip {
  padding: 2px 10px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 700;
}

.mod-published {
  background: rgba(22, 163, 74, 0.14);
  color: var(--success);
}

.mod-hidden {
  background: rgba(217, 119, 6, 0.14);
  color: #b45309;
}

.mod-rejected {
  background: rgba(185, 28, 28, 0.12);
  color: var(--error);
}

.review-comment {
  margin: 0;
  font-size: var(--font-size-sm);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
}

.summary-box {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.summary-box span {
  display: block;
  margin-bottom: 6px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.summary-box strong {
  color: var(--primary);
  font-size: 1.15rem;
}

.export-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

.export-title {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  padding: 24px 0;
  color: var(--text-muted);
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
  gap: 12px;
  width: min(460px, 100%);
  padding: 22px;
  border-radius: var(--radius-lg);
  background: var(--card-bg);
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border);
  padding-bottom: 10px;
}

.modal-head h3 {
  margin: 0;
  color: var(--primary);
}

.close-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  cursor: pointer;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.field select,
.field textarea {
  padding: 10px;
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
}

.history-ul {
  margin: 0;
  padding-inline-start: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: var(--font-size-xs);
}

@media (max-width: 600px) {
  .panel {
    padding: 18px 16px;
  }

  .tab-btn,
  .action,
  .select-control {
    min-height: 44px;
  }

  .close-btn {
    min-width: 44px;
    min-height: 44px;
  }

  .modal-actions {
    flex-wrap: wrap;
  }
}
</style>
