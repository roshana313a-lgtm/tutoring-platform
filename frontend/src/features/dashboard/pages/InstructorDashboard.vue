<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowUpRight,
  Award,
  BookOpenCheck,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  Circle,
  ClipboardCheck,
  ClipboardX,
  Clock,
  Eye,
  Layers,
  ShieldAlert,
  Sparkles,
  Star,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-vue-next'

import { useAuthStore } from '../../auth/stores/useAuthStore'
import { formatDate, formatNumber, localizeLanguage } from '../../../i18n/format'
import { resolveMediaUrl } from '../../../shared/api/media'
import { fetchInstructorStats, type InstructorStats } from '../api/stats'
import ProfileCompletionBanner from '../components/ProfileCompletionBanner.vue'
import SaasChart from '../components/SaasChart.vue'

const auth = useAuthStore()
const { t, locale } = useI18n()

const stats = ref<InstructorStats | null>(null)
const loadError = ref('')

const isApproved = computed(() => auth.user?.is_approved !== false)

const displayName = computed(() => {
  const fullName = auth.user?.full_name?.trim()
  if (fullName) return fullName

  const email = auth.user?.email
  return email ? email.split('@')[0] : '—'
})

const avatarSrc = computed(() => resolveMediaUrl(auth.user?.avatar_url))
const avatarInitial = computed(() => displayName.value.charAt(0).toUpperCase())

const cards = computed(() => {
  const value = (count: number | undefined) =>
    count === undefined ? '—' : formatNumber(count, locale.value)

  const hasMonthlyEarnings = stats.value?.monthly_earnings !== undefined
  const currency = stats.value?.currency || t('common.currency')
  const thirdCard = hasMonthlyEarnings
    ? {
        key: 'earnings' as const,
        title: t('instructor.dashboard.monthlyEarningsCard'),
        value: `${formatNumber(stats.value?.monthly_earnings ?? 0, locale.value)} ${currency}`,
        hint: t('instructor.dashboard.monthlyEarningsHint'),
        trend: t('student.dashboard.trendActive'),
        tone: 'indigo' as const,
        icon: Wallet,
        to: { name: 'dashboard-evaluations', query: { tab: 'reviews' } },
      }
    : {
        key: 'students' as const,
        title: t('dashboard.instructor.cards.students'),
        value: value(stats.value?.total_students),
        hint: t('dashboard.instructor.cards.studentsHint'),
        trend: t('student.dashboard.trendActive'),
        tone: 'indigo' as const,
        icon: Users,
        to: { name: 'dashboard-students' },
      }

  return [
    {
      key: 'today' as const,
      title: t('dashboard.instructor.cards.today'),
      value: value(stats.value?.today_classes),
      hint: t('dashboard.instructor.cards.todayHint'),
      trend: t('student.dashboard.trendActive'),
      tone: 'emerald' as const,
      icon: CalendarCheck,
      to: { name: 'dashboard-classes' },
    },
    {
      key: 'grading' as const,
      title: t('dashboard.instructor.cards.grading'),
      value: value(stats.value?.pending_grading),
      hint: t('dashboard.instructor.cards.gradingHint'),
      trend: t('student.dashboard.trendPending'),
      tone: 'amber' as const,
      icon: ClipboardCheck,
      to: { name: 'dashboard-homework-new' },
    },
    thirdCard,
  ]
})

const heroMetrics = computed(() => {
  const rating = stats.value?.average_rating
  const hoursTaught =
    stats.value?.hours_taught ?? (stats.value?.completed_classes ?? 0)
  return [
    {
      key: 'students',
      label: t('instructor.dashboard.heroTotalStudents'),
      value:
        stats.value?.total_students !== undefined
          ? formatNumber(stats.value.total_students, locale.value)
          : '—',
      icon: Users,
    },
    {
      key: 'rating',
      label: t('instructor.dashboard.heroRating'),
      value:
        rating != null
          ? `${formatNumber(rating, locale.value)} / ${formatNumber(5, locale.value)}`
          : t('instructors.profile.noRating'),
      icon: Star,
    },
    {
      key: 'hours',
      label: t('instructor.dashboard.heroHoursTaught'),
      value: `${formatNumber(hoursTaught, locale.value)} ${t('instructor.dashboard.hoursUnit')}`,
      icon: Clock,
    },
  ]
})

const upcomingBookings = computed(() => stats.value?.upcoming_bookings ?? [])
const pendingHomeworkList = computed(() => stats.value?.pending_homework_list ?? [])
const recentReviews = computed(() => stats.value?.recent_reviews ?? [])

const dailyClassesSeries = computed(() => {
  const raw = stats.value?.daily_classes_7d
  if (raw && raw.length > 0) return raw
  const days: Array<{ date: string; count: number }> = []
  for (let offset = 6; offset >= 0; offset -= 1) {
    days.push({
      date: new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10),
      count: 0,
    })
  }
  return days
})

const barChartData = computed(() => ({
  labels: dailyClassesSeries.value.map((day) =>
    formatDate(day.date, locale.value, { weekday: 'short' }),
  ),
  datasets: [
    {
      label: t('instructor.dashboard.classesChartDataset'),
      data: dailyClassesSeries.value.map((day) => day.count),
      backgroundColor: '#1f6f5c',
      hoverBackgroundColor: '#2f8f76',
      borderRadius: 8,
      borderSkipped: false as const,
      maxBarThickness: 32,
    },
  ],
}))

const barChartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
  },
  scales: {
    y: {
      beginAtZero: true,
      ticks: { precision: 0 },
      grid: { color: 'rgba(148, 163, 184, 0.18)' },
    },
    x: {
      grid: { display: false },
    },
  },
}))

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

const pendingActions = computed(() => {
  const items: Array<{
    key: string
    label: string
    cta: string
    to: { name: string; query?: Record<string, string> }
    tone: 'amber' | 'emerald' | 'indigo'
    icon: typeof ClipboardCheck
  }> = []

  const pendingGradingCount = stats.value?.pending_grading ?? 0
  if (pendingGradingCount > 0) {
    items.push({
      key: 'grade',
      label: t('instructor.dashboard.actionGrade', { count: formatNumber(pendingGradingCount, locale.value) }),
      cta: t('instructor.dashboard.actionGradeCta'),
      to: { name: 'dashboard-homework-new' },
      tone: 'amber',
      icon: BookOpenCheck,
    })
  }

  if (upcomingBookings.value.length > 0) {
    items.push({
      key: 'bookings',
      label: t('instructor.dashboard.actionBookings', { count: formatNumber(upcomingBookings.value.length, locale.value) }),
      cta: t('instructor.dashboard.actionBookingsCta'),
      to: { name: 'dashboard-classes' },
      tone: 'emerald',
      icon: CalendarClock,
    })
  }

  if (checklistItems.value.some((step) => !step.done)) {
    items.push({
      key: 'profile',
      label: t('instructor.dashboard.actionProfile'),
      cta: t('instructor.dashboard.actionProfileCta'),
      to: { name: 'profile' },
      tone: 'indigo',
      icon: Sparkles,
    })
  }

  items.push({
    key: 'packages',
    label: t('instructor.dashboard.actionPackages'),
    cta: t('instructor.dashboard.actionPackagesCta'),
    to: { name: 'dashboard-instructor-packages' },
    tone: 'indigo',
    icon: Layers,
  })

  items.push({
    key: 'evaluate',
    label: t('instructor.dashboard.actionEvaluate'),
    cta: t('instructor.dashboard.actionEvaluateCta'),
    to: { name: 'dashboard-evaluations' },
    tone: 'emerald',
    icon: ClipboardCheck,
  })

  return items
})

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

    <header class="hero-card" data-test="instructor-hero">
      <div class="hero-top">
        <div class="hero-identity">
          <span class="hero-avatar">
            <img v-if="avatarSrc" :src="avatarSrc" :alt="displayName" />
            <template v-else>{{ avatarInitial }}</template>
          </span>
          <div>
            <p class="eyebrow">{{ t('dashboard.instructor.eyebrow') }}</p>
            <h2>{{ t('dashboard.welcome', { name: displayName }) }}</h2>
            <p class="subtitle">{{ t('dashboard.instructor.subtitle') }}</p>
          </div>
        </div>
        <div class="welcome-actions">
          <RouterLink
            :to="{ name: 'dashboard-classes', query: { tab: 'availability' } }"
            class="action-btn secondary"
          >
            <CalendarClock :size="16" />
            {{ t('instructor.dashboard.manageAvailability') }}
          </RouterLink>
          <RouterLink
            :to="{ name: 'dashboard-instructor-packages' }"
            class="action-btn secondary"
            data-test="hero-manage-packages"
          >
            <Layers :size="16" />
            {{ t('instructor.dashboard.managePackages') }}
          </RouterLink>
          <RouterLink :to="{ name: 'dashboard-homework-new' }" class="action-btn primary">
            <BookOpenCheck :size="16" />
            {{ t('instructor.dashboard.openGradingInbox') }}
          </RouterLink>
        </div>
      </div>

      <div class="hero-metrics" data-test="instructor-hero-metrics">
        <div v-for="metric in heroMetrics" :key="metric.key" class="hero-metric">
          <span class="hero-metric-icon" aria-hidden="true">
            <component :is="metric.icon" :size="17" />
          </span>
          <div class="hero-metric-copy">
            <span>{{ metric.label }}</span>
            <strong class="tabular">{{ metric.value }}</strong>
          </div>
        </div>
      </div>
    </header>

    <p v-if="loadError" class="banner" role="alert" data-test="instructor-stats-error">
      {{ loadError }}
    </p>

    <div class="stat-grid" data-test="instructor-stats">
      <RouterLink
        v-for="card in cards"
        :key="card.key"
        :to="card.to"
        class="stat-card"
        data-test="instructor-stat"
        :data-card-key="card.key"
      >
        <div class="stat-head">
          <span class="stat-icon" :class="`tone-${card.tone}`" aria-hidden="true">
            <component :is="card.icon" :size="20" :stroke-width="2" />
          </span>
          <span class="stat-trend">
            <TrendingUp :size="13" aria-hidden="true" />
            {{ card.trend }}
          </span>
        </div>
        <span class="stat-label">{{ card.title }}</span>
        <strong class="stat-value tabular" data-test="stat-value">{{ card.value }}</strong>
        <span class="stat-hint">{{ card.hint }}</span>
      </RouterLink>
    </div>

    <div class="analytics-grid">
      <section class="panel chart-panel" data-test="classes-bar-chart">
        <header class="panel-header">
          <div>
            <h3>{{ t('instructor.dashboard.classesChartTitle') }}</h3>
            <p>{{ t('instructor.dashboard.classesChartSubtitle') }}</p>
          </div>
          <span class="summary-chip tabular">
            {{ formatNumber(stats?.completed_classes ?? 0, locale) }} {{ t('instructor.classes.tabs.completed') }}
          </span>
        </header>
        <div class="chart-canvas-wrap">
          <SaasChart type="bar" :data="barChartData" :options="barChartOptions" />
        </div>
      </section>

      <section class="panel action-center-panel" data-test="instructor-action-center">
        <header class="panel-header">
          <div>
            <h3>{{ t('instructor.dashboard.pendingActionsTitle') }}</h3>
            <p>{{ t('instructor.dashboard.pendingActionsSubtitle') }}</p>
          </div>
        </header>

        <ul v-if="pendingActions.length > 0" class="pending-actions-list">
          <li v-for="action in pendingActions" :key="action.key" class="pending-action-row">
            <span class="pending-icon" :class="`tone-${action.tone}`" aria-hidden="true">
              <component :is="action.icon" :size="17" />
            </span>
            <span class="pending-label">{{ action.label }}</span>
            <RouterLink :to="action.to" class="pending-cta">
              {{ action.cta }}
              <ArrowUpRight :size="14" />
            </RouterLink>
          </li>
        </ul>
        <p v-else class="empty-inline">{{ t('instructor.dashboard.actionsEmpty') }}</p>
      </section>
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
          <li
            v-for="step in checklistItems"
            :key="step.key"
            class="checklist-row"
            :class="{ 'is-done': step.done }"
          >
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
              <img v-if="avatarSrc" :src="avatarSrc" :alt="displayName" />
              <span v-else>{{ avatarInitial }}</span>
            </span>
            <div>
              <strong>{{ displayName }}</strong>
              <p class="preview-langs">
                {{
                  auth.user?.teaching_languages?.length
                    ? auth.user.teaching_languages
                        .map((l) => localizeLanguage(l, t))
                        .join(locale === 'en' ? ', ' : '، ')
                    : t('dashboard.student.instructors.noLanguage')
                }}
              </p>
            </div>
            <span class="preview-rate tabular">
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
            <span class="booking-time tabular">{{ formatSessionTime(booking.start_at) }}</span>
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
              <span class="rating-pill tabular">
                <Star :size="13" />
                {{ formatNumber(rev.rating, locale) }} / {{ formatNumber(5, locale) }}
              </span>
            </div>
            <p class="review-comment">{{ rev.comment }}</p>
            <span class="compact-sub tabular">{{ formatDate(rev.created_at, locale) }}</span>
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
  gap: 22px;
}

.tabular {
  font-variant-numeric: tabular-nums;
}

.hero-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 26px 28px;
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-lg);
  background:
    radial-gradient(circle at top left, rgba(31, 111, 92, 0.15), transparent 50%),
    var(--primary-surface);
  box-shadow: var(--shadow);
  backdrop-filter: blur(10px);
}

.hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 18px;
}

.hero-identity {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.hero-avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 60px;
  height: 60px;
  overflow: hidden;
  border: 2px solid var(--card-bg);
  border-radius: 16px;
  background: linear-gradient(135deg, var(--primary), var(--primary-hover));
  color: #fff;
  font-size: 1.35rem;
  font-weight: 700;
  box-shadow: 0 8px 20px -6px rgba(31, 111, 92, 0.45);
}

.hero-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.hero-card h2 {
  margin: 0;
  color: var(--text);
  font-size: 1.35rem;
  font-weight: 700;
}

.subtitle {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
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
  padding: 10px 16px;
  border-radius: 12px;
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  transition:
    background 0.18s ease,
    transform 0.18s ease,
    border-color 0.18s ease;
}

.action-btn.primary {
  background: var(--primary);
  color: #fff;
}

.action-btn.primary:hover {
  background: var(--primary-hover);
  color: #fff;
  transform: translateY(-1px);
}

.action-btn.secondary {
  border: 1px solid var(--border);
  background: var(--card-bg);
  color: var(--primary);
}

.action-btn.secondary:hover {
  border-color: var(--primary);
  background: var(--primary-light);
}

.hero-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.hero-metric {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--primary-border);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.94);
}

.hero-metric-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--primary-light);
  color: var(--primary);
}

.hero-metric-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.hero-metric-copy span {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.hero-metric-copy strong {
  color: var(--text);
  font-size: 1rem;
  font-weight: 700;
}

.approval-banner {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 20px;
  border: 1px solid #fcd34d;
  border-radius: var(--radius-lg);
  background: #fffbeb;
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

.banner {
  margin: 0;
  padding: 12px 18px;
  border: 1px solid var(--error);
  border-radius: var(--radius);
  background: rgba(220, 38, 38, 0.08);
  color: var(--error);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 22px 24px;
  border: 1px solid var(--border);
  border-top: 2px solid var(--primary);
  border-radius: var(--radius-lg);
  background: var(--card-bg);
  color: inherit;
  text-decoration: none;
  box-shadow: var(--shadow);
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    border-color 0.18s ease;
}

.stat-card:hover {
  transform: translateY(-3px);
  border-color: rgba(31, 111, 92, 0.35);
  border-top-color: var(--primary-hover);
  box-shadow: var(--shadow-hover);
}

.stat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.stat-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba(31, 111, 92, 0.16);
  border-radius: 12px;
  box-shadow:
    0 0 0 4px rgba(31, 111, 92, 0.08),
    0 6px 14px -4px rgba(31, 111, 92, 0.16);
}

.tone-emerald {
  background: var(--primary-light);
  color: var(--primary);
}

.tone-amber {
  background: #fffbeb;
  color: #d97706;
}

.tone-indigo {
  background: #eef2ff;
  color: #4f46e5;
}

.stat-trend {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
}

.stat-label {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.stat-value {
  color: var(--text);
  font-size: 1.9rem;
  font-weight: 700;
  line-height: 1.15;
}

.stat-hint {
  margin-top: auto;
  padding-top: 6px;
  border-top: 1px solid var(--bg-muted);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.analytics-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: 20px;
}

.dual-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.panel {
  display: flex;
  flex-direction: column;
  padding: 22px 24px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card-bg);
  box-shadow: var(--shadow);
}

.panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 16px;
}

.panel-header h3 {
  position: relative;
  margin: 0;
  padding-bottom: 8px;
  color: var(--text);
  font-size: 1rem;
  font-weight: 700;
}

.panel-header h3::after {
  content: '';
  position: absolute;
  bottom: 0;
  inset-inline-start: 0;
  width: 36px;
  height: 2.5px;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--primary) 0%, var(--primary-hover) 100%);
}

.panel-header p {
  margin: 3px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.panel-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
}

.panel-link:hover {
  color: var(--primary-hover);
}

.summary-chip {
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
  white-space: nowrap;
}

.chart-canvas-wrap {
  position: relative;
  height: 220px;
}

.pending-actions-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pending-action-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
}

.pending-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 10px;
}

.pending-label {
  flex: 1;
  min-width: 0;
  color: var(--text);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.pending-cta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 6px 12px;
  border-radius: 10px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  transition: border-color 0.18s ease, background 0.18s ease;
}

.pending-cta:hover {
  border-color: var(--primary);
  background: var(--primary-light);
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
  border-radius: 12px;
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
  border-radius: 12px;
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
  border-radius: 8px;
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
  border-radius: 8px;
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
  border-radius: 12px;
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
  border-radius: 6px;
  background: #fef3c7;
  color: #92400e;
  font-size: 11px;
  font-weight: 700;
}

.level-badge {
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: 11px;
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
  border-radius: 10px;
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
  border-radius: 12px;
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
  padding: 20px 14px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
}

@media (max-width: 1050px) {
  .analytics-grid,
  .dual-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 780px) {
  .stat-grid,
  .hero-metrics {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 600px) {
  .hero-card {
    padding: 20px 18px;
  }

  .hero-top {
    align-items: flex-start;
    flex-direction: column;
  }

  .welcome-actions {
    width: 100%;
  }

  .action-btn {
    min-height: 44px;
    flex: 1 1 auto;
    justify-content: center;
  }

  .pending-cta,
  .mini-cta,
  .panel-link,
  .step-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }

  .pending-action-row,
  .booking-row,
  .compact-row {
    flex-wrap: wrap;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stat-card,
  .action-btn {
    transition: none;
  }
}
</style>
