<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Award,
  BookOpenCheck,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  Circle,
  ClipboardCheck,
  ClipboardX,
  Eye,
  ShieldAlert,
  Star,
  Users,
  Wallet,
} from 'lucide-vue-next'

import { useAuthStore } from '../../auth/stores/useAuthStore'
import { formatDate, formatNumber } from '../../../i18n/format'
import { resolveMediaUrl } from '../../../shared/api/media'
import { fetchInstructorStats, type InstructorStats } from '../api/stats'
import ProfileCompletionBanner from '../components/ProfileCompletionBanner.vue'

const auth = useAuthStore()
const { t, locale } = useI18n()

const stats = ref<InstructorStats | null>(null)
const loadError = ref('')

const cards = computed(() => {
  const value = (count: number | undefined) =>
    count === undefined ? '—' : formatNumber(count, locale.value)

  return [
    {
      key: 'today' as const,
      title: t('dashboard.instructor.cards.today'),
      value: value(stats.value?.today_classes),
      hint: t('dashboard.instructor.cards.todayHint'),
      icon: CalendarCheck,
    },
    {
      key: 'grading' as const,
      title: t('dashboard.instructor.cards.grading'),
      value: value(stats.value?.pending_grading),
      hint: t('dashboard.instructor.cards.gradingHint'),
      icon: ClipboardCheck,
    },
    {
      key: 'students' as const,
      title: t('dashboard.instructor.cards.students'),
      value: value(stats.value?.total_students),
      hint: t('dashboard.instructor.cards.studentsHint'),
      icon: Users,
    },
  ]
})

const isApproved = computed(() => auth.user?.is_approved !== false)

const displayName = computed(() => {
  const fullName = auth.user?.full_name?.trim()
  if (fullName) return fullName

  const email = auth.user?.email
  return email ? email.split('@')[0] : '—'
})

const upcomingBookings = computed(() => stats.value?.upcoming_bookings ?? [])
const pendingHomeworkList = computed(() => stats.value?.pending_homework_list ?? [])
const recentReviews = computed(() => stats.value?.recent_reviews ?? [])

const checklistItems = computed(() => {
  const c = stats.value?.approval_checklist
  return [
    {
      key: 'profileInfo',
      done: c ? c.has_profile_info : Boolean(auth.user?.full_name?.trim() && auth.user?.bio?.trim()),
      label: t('instructor.dashboard.checklistSteps.profileInfo'),
      to: { name: 'profile' },
    },
    {
      key: 'resume',
      done: c ? c.has_resume : Boolean(auth.user?.resume_file_name || auth.user?.short_summary),
      label: t('instructor.dashboard.checklistSteps.resume'),
      to: { name: 'profile' },
    },
    {
      key: 'rateAndLanguages',
      done: c
        ? c.has_rate_and_languages
        : Boolean((auth.user?.hourly_rate ?? 0) > 0 && (auth.user?.teaching_languages?.length ?? 0) > 0),
      label: t('instructor.dashboard.checklistSteps.rateAndLanguages'),
      to: { name: 'profile' },
    },
    {
      key: 'openSlots',
      done: c ? c.has_open_slots : (stats.value?.open_slots_count ?? 0) > 0,
      label: t('instructor.dashboard.checklistSteps.openSlots'),
      to: { name: 'dashboard-classes', query: { tab: 'availability' } },
    },
  ]
})

const showOnboardingGrid = computed(
  () => !isApproved.value || checklistItems.value.some((item) => !item.done),
)

function formatSessionTime(iso: string): string {
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: auth.user?.timezone || 'Asia/Tehran',
  }).format(dt)
}

async function load(): Promise<void> {
  loadError.value = ''

  try {
    stats.value = await fetchInstructorStats()
  } catch {
    loadError.value = t('errors.stats')
  }
}

onMounted(load)
</script>

<template>
  <section class="dashboard-page" data-test="instructor-dashboard">
    <ProfileCompletionBanner />

    <div v-if="!isApproved" class="approval-banner" data-test="approval-banner">
      <ShieldAlert :size="20" :stroke-width="2" class="approval-icon" aria-hidden="true" />
      <div>
        <strong>{{ t('dashboard.instructor.approvalTitle') }}</strong>
        <p>{{ t('dashboard.instructor.approvalText') }}</p>
        <p v-if="stats?.rejection_reason" class="rejection-line">
          {{ t('instructor.dashboard.rejectionReason', { reason: stats.rejection_reason }) }}
        </p>
      </div>
    </div>

    <header class="welcome">
      <div>
        <p class="eyebrow">{{ t('dashboard.instructor.eyebrow') }}</p>
        <h2>{{ t('dashboard.welcome', { name: displayName }) }}</h2>
        <p class="subtitle">{{ t('dashboard.instructor.subtitle') }}</p>
      </div>
      <div class="welcome-actions">
        <RouterLink
          :to="{ name: 'dashboard-classes', query: { tab: 'availability' } }"
          class="action-btn secondary"
        >
          <CalendarClock :size="16" />
          {{ t('instructor.dashboard.manageAvailability') }}
        </RouterLink>
        <RouterLink :to="{ name: 'dashboard-homework-new' }" class="action-btn primary">
          <BookOpenCheck :size="16" />
          {{ t('instructor.dashboard.openGradingInbox') }}
        </RouterLink>
        <span class="role-chip">{{ t('roles.instructor') }}</span>
      </div>
    </header>

    <p v-if="loadError" class="banner" role="alert" data-test="instructor-stats-error">
      {{ loadError }}
    </p>

    <div class="stat-grid" data-test="instructor-stats">
      <article
        v-for="card in cards"
        :key="card.key"
        class="stat-card"
        data-test="instructor-stat"
      >
        <span class="stat-icon" aria-hidden="true">
          <component :is="card.icon" :size="19" :stroke-width="1.9" />
        </span>
        <span class="stat-label">{{ card.title }}</span>
        <strong class="stat-value" data-test="stat-value">{{ card.value }}</strong>
        <span class="stat-hint">{{ card.hint }}</span>
      </article>
    </div>

    <!-- Secondary Operational Strip (no data-test="stat-value" to preserve KPI test count) -->
    <div v-if="stats && stats.net_earnings !== undefined" class="insight-strip">
      <article class="insight-card">
        <div class="insight-head">
          <Star :size="16" class="insight-ico" />
          <span>{{ t('instructor.dashboard.ratingSummary') }}</span>
        </div>
        <strong class="insight-val">
          {{
            stats.average_rating != null
              ? `${formatNumber(stats.average_rating, locale)} / ${formatNumber(5, locale)}`
              : t('instructors.profile.noRating')
          }}
        </strong>
        <span class="insight-sub">
          {{ t('instructor.dashboard.reviewsCount', { count: formatNumber(stats.review_count ?? 0, locale) }) }}
        </span>
      </article>

      <article class="insight-card">
        <div class="insight-head">
          <Wallet :size="16" class="insight-ico" />
          <span>{{ t('instructor.dashboard.netEarnings') }}</span>
        </div>
        <strong class="insight-val">
          {{ formatNumber(stats.net_earnings ?? 0, locale) }} {{ stats.currency || t('common.currency') }}
        </strong>
        <span class="insight-sub">
          {{ t('instructor.dashboard.earningsHint', { rate: formatNumber(stats.commission_rate ?? 10, locale) }) }}
        </span>
      </article>

      <article class="insight-card">
        <div class="insight-head">
          <CalendarCheck :size="16" class="insight-ico" />
          <span>{{ t('instructor.dashboard.openSlots') }}</span>
        </div>
        <strong class="insight-val">
          {{ formatNumber(stats.open_slots_count ?? 0, locale) }}
        </strong>
        <RouterLink
          :to="{ name: 'dashboard-classes', query: { tab: 'availability' } }"
          class="insight-link"
        >
          {{ t('instructor.dashboard.manageAvailability') }}
        </RouterLink>
      </article>
    </div>

    <!-- Onboarding Checklist & Live Student Card Preview -->
    <div v-if="showOnboardingGrid" class="dual-grid">
      <section class="panel" data-test="onboarding-checklist">
        <header class="panel-header">
          <div>
            <h3>{{ t('instructor.dashboard.checklistTitle') }}</h3>
          </div>
        </header>
        <ul class="checklist">
          <li v-for="step in checklistItems" :key="step.key" class="checklist-row" :class="{ 'is-done': step.done }">
            <CheckCircle2 v-if="step.done" :size="18" class="step-done" />
            <Circle v-else :size="18" class="step-todo" />
            <RouterLink :to="step.to" class="step-link">{{ step.label }}</RouterLink>
          </li>
        </ul>
      </section>

      <section class="panel" data-test="live-card-preview">
        <header class="panel-header">
          <div>
            <h3>{{ t('instructor.dashboard.livePreviewTitle') }}</h3>
            <p>{{ t('instructor.dashboard.livePreviewHint') }}</p>
          </div>
          <Eye :size="18" class="preview-eye" />
        </header>
        <div class="preview-card">
          <div class="preview-top">
            <span class="preview-avatar">
              <img v-if="auth.user?.avatar_url" :src="resolveMediaUrl(auth.user.avatar_url)" :alt="displayName" />
              <span v-else>{{ displayName.charAt(0) }}</span>
            </span>
            <div>
              <strong>{{ displayName }}</strong>
              <p class="preview-langs">
                {{
                  auth.user?.teaching_languages?.length
                    ? auth.user.teaching_languages.join('، ')
                    : t('dashboard.student.instructors.noLanguage')
                }}
              </p>
            </div>
            <span class="preview-rate">
              {{
                (auth.user?.hourly_rate ?? 0) > 0
                  ? `${formatNumber(auth.user?.hourly_rate ?? 0, locale)} ${t('common.perHour')}`
                  : t('common.negotiable')
              }}
            </span>
          </div>
          <p class="preview-summary">
            {{ auth.user?.short_summary || t('profile.summaryPlaceholder') }}
          </p>
          <div v-if="auth.user?.certifications?.length" class="cert-row">
            <span v-for="cert in auth.user.certifications" :key="cert" class="cert-badge">
              <Award :size="12" />
              {{ cert }}
            </span>
          </div>
        </div>
      </section>
    </div>

    <!-- Upcoming Bookings / Requests -->
    <section class="panel" data-test="booking-requests">
      <header class="panel-header">
        <div>
          <h3>{{ t('dashboard.instructor.bookings.title') }}</h3>
          <p>{{ t('dashboard.instructor.bookings.subtitle') }}</p>
        </div>
        <RouterLink :to="{ name: 'dashboard-classes' }" class="panel-link">
          {{ t('dashboard.instructor.bookings.viewClasses') }}
          <ChevronLeft :size="15" />
        </RouterLink>
      </header>

      <ul v-if="upcomingBookings.length > 0" class="booking-list">
        <li
          v-for="booking in upcomingBookings"
          :key="booking.id"
          class="booking-row"
          data-test="booking-request"
        >
          <div class="booking-main">
            <div class="booking-title-row">
              <strong>{{ booking.student_name }}</strong>
              <span v-if="booking.is_trial" class="trial-badge">{{ t('instructor.dashboard.trialTag') }}</span>
              <span class="level-badge">{{ t(`profile.levels.${booking.student_level || 'beginner'}`) }}</span>
            </div>
            <span class="booking-time">{{ formatSessionTime(booking.start_at) }}</span>
            <p v-if="booking.note" class="booking-note">{{ booking.note }}</p>
          </div>
          <RouterLink :to="{ name: 'dashboard-classes' }" class="mini-cta">
            {{ t('instructor.dashboard.startClass') }}
          </RouterLink>
        </li>
      </ul>

      <p v-else class="empty-state" data-test="booking-empty">
        <ClipboardX :size="18" />
        {{ t('dashboard.instructor.bookings.empty') }}
      </p>
    </section>

    <!-- Bottom Dual Grid: Grading Queue + Recent Reviews -->
    <div class="dual-grid">
      <section class="panel" data-test="grading-queue-panel">
        <header class="panel-header">
          <div>
            <h3>{{ t('instructor.dashboard.gradingQueueTitle') }}</h3>
          </div>
          <RouterLink :to="{ name: 'dashboard-homework-new' }" class="panel-link">
            {{ t('instructor.dashboard.openGradingInbox') }}
            <ChevronLeft :size="15" />
          </RouterLink>
        </header>

        <ul v-if="pendingHomeworkList.length > 0" class="compact-list">
          <li v-for="hw in pendingHomeworkList" :key="hw.id" class="compact-row">
            <div>
              <strong>{{ hw.title }}</strong>
              <span class="compact-sub">{{ hw.student_name }}</span>
            </div>
            <RouterLink :to="{ name: 'dashboard-homework-new' }" class="mini-cta">
              {{ t('instructor.homework.tabs.needs_grading') }}
            </RouterLink>
          </li>
        </ul>
        <p v-else class="empty-inline">{{ t('instructor.dashboard.gradingQueueEmpty') }}</p>
      </section>

      <section class="panel" data-test="recent-reviews-panel">
        <header class="panel-header">
          <div>
            <h3>{{ t('instructor.dashboard.recentReviewsTitle') }}</h3>
          </div>
          <RouterLink :to="{ name: 'dashboard-evaluations', query: { tab: 'reviews' } }" class="panel-link">
            {{ t('instructor.dashboard.allReviewsLink') }}
            <ChevronLeft :size="15" />
          </RouterLink>
        </header>

        <ul v-if="recentReviews.length > 0" class="compact-list">
          <li v-for="rev in recentReviews" :key="rev.id" class="review-row">
            <div class="review-top">
              <strong>{{ rev.student_name }}</strong>
              <span class="rating-pill">
                <Star :size="13" />
                {{ formatNumber(rev.rating, locale) }} / {{ formatNumber(5, locale) }}
              </span>
            </div>
            <p class="review-comment">{{ rev.comment }}</p>
            <span class="compact-sub">{{ formatDate(rev.created_at, locale) }}</span>
          </li>
        </ul>
        <p v-else class="empty-inline">{{ t('instructor.dashboard.recentReviewsEmpty') }}</p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.dashboard-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.welcome {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 20px;
  padding: 24px 28px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.welcome-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.action-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 16px;
  border-radius: var(--radius);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
}

.action-btn.primary {
  background: var(--primary);
  color: #fff;
}

.action-btn.primary:hover {
  background: var(--primary-hover);
  color: #fff;
}

.action-btn.secondary {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--primary);
}

.approval-banner {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 20px;
  border: 1px solid #fcd34d;
  border-radius: var(--radius-lg);
  background: #fef3c7;
  color: #92400e;
}

.approval-icon {
  flex: none;
  margin-top: 2px;
}

.approval-banner strong {
  display: block;
  font-size: var(--font-size-sm);
  font-weight: 700;
}

.approval-banner p {
  margin: 4px 0 0;
  font-size: var(--font-size-xs);
  line-height: 1.7;
}

.rejection-line {
  font-weight: 700;
  color: var(--error);
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.welcome h2 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-title);
}

.subtitle {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.role-chip {
  padding: 6px 14px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-sm);
  font-weight: 600;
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

.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 20px;
}

.stat-card {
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

.stat-icon {
  position: absolute;
  top: 22px;
  left: 24px;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: var(--primary);
  color: #fff;
}

html[dir='ltr'] .stat-icon {
  left: auto;
  right: 24px;
}

.stat-label {
  padding-left: 48px;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

html[dir='ltr'] .stat-label {
  padding-left: 0;
  padding-right: 48px;
}

.stat-value {
  color: var(--primary);
  font-size: var(--font-size-title);
  line-height: 1.1;
}

.stat-hint {
  margin-top: auto;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.insight-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
}

.insight-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 18px 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card-bg);
}

.insight-head {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.insight-ico {
  color: var(--primary);
}

.insight-val {
  color: var(--text);
  font-size: var(--font-size-body);
  font-weight: 700;
}

.insight-sub {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.insight-link {
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.dual-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
  gap: 20px;
}

.panel {
  padding: 24px 26px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.panel-header h3 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.panel-header p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.panel-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--primary);
  font-size: var(--font-size-sm);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.panel-link:hover {
  color: var(--primary-hover);
}

.checklist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.checklist-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: var(--bg);
}

.step-done {
  color: var(--success);
  flex: none;
}

.step-todo {
  color: var(--text-muted);
  flex: none;
}

.step-link {
  color: var(--text);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.checklist-row.is-done .step-link {
  color: var(--primary);
}

.preview-eye {
  color: var(--text-muted);
}

.preview-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.preview-top {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.preview-avatar {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  font-weight: 700;
  overflow: hidden;
  flex: none;
}

.preview-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.preview-langs {
  margin: 2px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.preview-rate {
  margin-inline-start: auto;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.preview-summary {
  margin: 0;
  color: var(--text);
  font-size: var(--font-size-xs);
  line-height: 1.7;
}

.cert-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.cert-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  color: var(--primary);
  font-size: var(--font-size-xs);
}

.booking-list,
.compact-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.booking-row,
.compact-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.booking-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.booking-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.trial-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  font-size: 0.7rem;
  font-weight: 700;
}

.level-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: 0.7rem;
  font-weight: 600;
}

.booking-time,
.compact-sub {
  display: block;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.booking-note {
  margin: 2px 0 0;
  color: var(--text);
  font-size: var(--font-size-xs);
}

.mini-cta {
  padding: 7px 14px;
  border-radius: var(--radius);
  background: var(--primary);
  color: #fff;
  font-size: var(--font-size-xs);
  font-weight: 700;
  white-space: nowrap;
}

.mini-cta:hover {
  background: var(--primary-hover);
  color: #fff;
}

.review-row {
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.review-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.rating-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #b45309;
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.review-comment {
  margin: 6px 0;
  font-size: var(--font-size-xs);
  color: var(--text);
}

.empty-state {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 26px 18px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  line-height: 1.8;
}

.empty-inline {
  margin: 0;
  padding: 16px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

@media (max-width: 600px) {
  .welcome {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
