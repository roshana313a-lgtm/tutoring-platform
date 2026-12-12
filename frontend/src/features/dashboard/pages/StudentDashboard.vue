<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  BookOpen,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  Circle,
  ClipboardList,
  Clock,
  LoaderCircle,
  Sparkles,
  Star,
  TrendingUp,
  UserRoundSearch,
  Video,
} from 'lucide-vue-next'

import { useAuthStore } from '../../auth/stores/useAuthStore'
import { resolveMediaUrl } from '../../../shared/api/media'
import { formatDate, formatNumber, localizeLanguage } from '../../../i18n/format'
import { fetchStudentStats, type StudentStats } from '../api/stats'
import { fetchInstructors, type InstructorListItem } from '../../instructors/api/instructors'
import ProfileCompletionBanner from '../components/ProfileCompletionBanner.vue'
import SaasChart from '../components/SaasChart.vue'

const auth = useAuthStore()
const { t, locale } = useI18n()

const stats = ref<StudentStats | null>(null)
const statsError = ref('')
const instructors = ref<InstructorListItem[]>([])
const instructorsLoading = ref(true)
const instructorsError = ref('')
const nowMs = ref(Date.now())
let countdownTimer: ReturnType<typeof setInterval> | null = null

const displayName = computed(() => {
  const fullName = auth.user?.full_name?.trim()
  if (fullName) return fullName

  const email = auth.user?.email
  return email ? email.split('@')[0] : '—'
})

const studentAvatarSrc = computed(() => resolveMediaUrl(auth.user?.avatar_url))
const studentInitial = computed(() => displayName.value.charAt(0).toUpperCase())

const completionSteps = computed(() => {
  const user = auth.user
  return [
    { key: 'name', done: Boolean(user?.full_name?.trim()), label: t('student.dashboard.steps.name') },
    { key: 'phone', done: Boolean(user?.phone_number?.trim()), label: t('student.dashboard.steps.phone') },
    { key: 'avatar', done: Boolean(user?.avatar_url?.trim()), label: t('student.dashboard.steps.avatar') },
    {
      key: 'learning',
      done: Boolean(user?.current_level?.trim() && user?.learning_goal?.trim()),
      label: t('student.dashboard.steps.learning'),
    },
  ]
})

const profileCompletionPercent = computed(() => {
  const doneCount = completionSteps.value.filter((s) => s.done).length
  return Math.round((doneCount / completionSteps.value.length) * 100)
})

const courseProgressPercent = computed(() => {
  if (typeof stats.value?.course_progress_percent === 'number') {
    return Math.max(0, Math.min(100, stats.value.course_progress_percent))
  }
  const completed = stats.value?.completed_classes ?? 0
  return Math.min(100, Math.round((completed / 12) * 100))
})

const currentLevelNumber = computed(() => {
  const completed = stats.value?.completed_classes ?? 0
  return Math.max(1, Math.floor(courseProgressPercent.value / 25) + 1, Math.floor(completed / 4) + 1)
})

const cards = computed(() => {
  const grade = stats.value?.average_grade ?? 0
  const value = (count: number | undefined) =>
    count === undefined ? '—' : formatNumber(count, locale.value)

  return [
    {
      key: 'upcoming' as const,
      title: t('dashboard.student.cards.upcoming'),
      value: value(stats.value?.upcoming_classes),
      hint: t('dashboard.student.cards.upcomingHint'),
      trend: t('student.dashboard.trendActive'),
      tone: 'emerald' as const,
      icon: CalendarClock,
      to: { name: 'dashboard-classes' },
    },
    {
      key: 'homework' as const,
      title: t('dashboard.student.cards.homework'),
      value: value(stats.value?.pending_homework),
      hint: t('dashboard.student.cards.homeworkHint'),
      trend: t('student.dashboard.trendPending'),
      tone: 'amber' as const,
      icon: ClipboardList,
      to: { name: 'dashboard-homework' },
    },
    {
      key: 'grade' as const,
      title: t('dashboard.student.cards.grade'),
      value: grade > 0 ? grade.toFixed(1) : '—',
      hint: grade > 0 ? t('dashboard.student.cards.gradeHint') : t('dashboard.student.cards.noGrade'),
      trend: t('student.dashboard.trendScore'),
      tone: 'indigo' as const,
      icon: Star,
      to: { name: 'dashboard-progress' },
    },
  ]
})

const weeklyStudySeries = computed(() => {
  const raw = stats.value?.weekly_study_hours
  if (raw && raw.length > 0) return raw
  const days: Array<{ date: string; hours: number }> = []
  for (let offset = 6; offset >= 0; offset -= 1) {
    days.push({
      date: new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10),
      hours: 0,
    })
  }
  return days
})

const weeklyTotalHours = computed(() =>
  Number(weeklyStudySeries.value.reduce((sum, item) => sum + item.hours, 0).toFixed(1)),
)

const studyChartData = computed(() => ({
  labels: weeklyStudySeries.value.map((day) =>
    formatDate(day.date, locale.value, { weekday: 'short' }),
  ),
  datasets: [
    {
      label: t('student.dashboard.studyHoursUnit'),
      data: weeklyStudySeries.value.map((day) => day.hours),
      borderColor: '#1f6f5c',
      backgroundColor: 'rgba(31, 111, 92, 0.14)',
      pointBackgroundColor: '#ffffff',
      pointBorderColor: '#1f6f5c',
      pointBorderWidth: 2,
      pointRadius: 4,
      pointHoverRadius: 6,
      borderWidth: 2.5,
      tension: 0.38,
      fill: true,
    },
  ],
}))

const studyChartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
  },
  scales: {
    y: {
      beginAtZero: true,
      suggestedMax: 3,
      ticks: { stepSize: 0.5 },
      grid: { color: 'rgba(148, 163, 184, 0.18)' },
    },
    x: {
      grid: { display: false },
    },
  },
}))

const nextClassCountdown = computed(() => {
  const next = stats.value?.next_class
  if (!next) return ''
  const target = Date.parse(next.start_at)
  if (!Number.isFinite(target)) return ''
  const diffSec = Math.max(0, Math.floor((target - nowMs.value) / 1000))
  if (diffSec === 0) return t('student.dashboard.countdownNow')

  const days = Math.floor(diffSec / 86400)
  const hours = Math.floor((diffSec % 86400) / 3600)
  const minutes = Math.floor((diffSec % 3600) / 60)
  const seconds = diffSec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  const hms = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  if (days > 0) {
    return t('student.dashboard.countdownDays', { days: formatNumber(days, locale.value), time: hms })
  }
  return hms
})

function instructorName(instructor: InstructorListItem): string {
  const fullName = instructor.full_name?.trim()
  if (fullName) return fullName
  return instructor.email?.split('@')[0] ?? '—'
}

function instructorLanguages(instructor: InstructorListItem): string {
  const languages = instructor.teaching_languages ?? []
  if (languages.length === 0) return t('dashboard.student.instructors.noLanguage')
  return languages
    .map((l) => localizeLanguage(l, t))
    .join(locale.value === 'fa' ? '، ' : ', ')
}

function instructorRate(instructor: InstructorListItem): string {
  if (!instructor.hourly_rate) return t('common.negotiable')
  return `${formatNumber(instructor.hourly_rate, locale.value)} ${t('common.perHour')}`
}

function formatSessionTime(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: auth.user?.timezone || undefined,
  }).format(parsed)
}

async function loadStats(): Promise<void> {
  statsError.value = ''

  try {
    stats.value = await fetchStudentStats()
  } catch {
    statsError.value = t('errors.stats')
  }
}

async function loadInstructors(): Promise<void> {
  instructorsLoading.value = true
  instructorsError.value = ''

  try {
    instructors.value = await fetchInstructors()
  } catch {
    instructorsError.value = t('errors.instructors')
  } finally {
    instructorsLoading.value = false
  }
}

onMounted(() => {
  void loadStats()
  void loadInstructors()
  countdownTimer = setInterval(() => {
    nowMs.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => {
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
})
</script>

<template>
  <section class="dashboard-page" data-test="student-dashboard">
    <header class="hero-card">
      <div class="hero-top">
        <div class="hero-identity">
          <span class="hero-avatar" data-test="student-hero-avatar">
            <img v-if="studentAvatarSrc" :src="studentAvatarSrc" :alt="displayName" />
            <template v-else>{{ studentInitial }}</template>
          </span>
          <div class="hero-copy">
            <p class="eyebrow">{{ t('dashboard.student.eyebrow') }}</p>
            <h2>{{ t('dashboard.welcome', { name: displayName }) }}</h2>
            <p class="subtitle">{{ t('dashboard.student.subtitle') }}</p>
          </div>
        </div>
        <div class="welcome-actions">
          <RouterLink :to="{ name: 'dashboard-student-discover' }" class="cta-button">
            <CalendarPlus :size="16" />
            {{ t('student.dashboard.bookAction') }}
          </RouterLink>
        </div>
      </div>

      <div class="level-up-box" data-test="level-up-progress">
        <div class="level-up-meta">
          <span class="level-title">
            <Award :size="16" aria-hidden="true" />
            {{ t('student.dashboard.levelUpTitle') }}
          </span>
          <span class="level-badge">
            {{ t('student.dashboard.levelBadge', { level: formatNumber(currentLevelNumber, locale) }) }}
          </span>
        </div>
        <div
          class="level-track"
          role="progressbar"
          :aria-valuenow="courseProgressPercent"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div class="level-fill" :style="{ width: `${courseProgressPercent}%` }"></div>
        </div>
        <div class="level-foot">
          <span>
            {{ t('student.dashboard.levelProgressHint', { percent: formatNumber(courseProgressPercent, locale) }) }}
          </span>
          <strong class="tabular">{{ formatNumber(courseProgressPercent, locale) }}{{ locale === 'en' ? '%' : '٪' }}</strong>
        </div>
      </div>
    </header>

    <ProfileCompletionBanner />

    <section
      v-if="profileCompletionPercent < 100"
      class="progress-stepper"
      data-test="profile-progress-card"
    >
      <div class="stepper-head">
        <div>
          <strong>{{ t('student.dashboard.completionTitle') }}</strong>
          <span class="stepper-percent tabular">
            {{ t('student.dashboard.completionPercent', { percent: formatNumber(profileCompletionPercent, locale) }) }}
          </span>
        </div>
        <RouterLink :to="{ name: 'profile' }" class="panel-link">
          {{ t('student.dashboard.completionCta') }}
          <ChevronLeft :size="15" />
        </RouterLink>
      </div>
      <div
        class="progress-track"
        role="progressbar"
        :aria-valuenow="profileCompletionPercent"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="progress-fill" :style="{ width: `${profileCompletionPercent}%` }"></div>
      </div>
      <ul class="stepper-list">
        <li v-for="step in completionSteps" :key="step.key" :class="{ 'is-done': step.done }">
          <CheckCircle2 v-if="step.done" :size="15" />
          <Circle v-else :size="15" />
          <span>{{ step.label }}</span>
        </li>
      </ul>
    </section>

    <p v-if="statsError" class="banner" role="alert" data-test="student-stats-error">
      {{ statsError }}
    </p>

    <div class="stat-grid" data-test="student-stats">
      <RouterLink
        v-for="card in cards"
        :key="card.key"
        :to="card.to"
        class="stat-card"
        data-test="student-stat"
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
        <div class="stat-footer">
          <span class="stat-hint">{{ card.hint }}</span>
          <ArrowUpRight :size="15" class="stat-arrow" aria-hidden="true" />
        </div>
      </RouterLink>
    </div>

    <div class="featured-grid">
      <section class="panel spotlight-panel" data-test="next-class-card">
        <header class="panel-header">
          <div>
            <h3>{{ t('student.dashboard.nextClassTitle') }}</h3>
          </div>
          <RouterLink :to="{ name: 'dashboard-classes' }" class="panel-link">
            {{ t('student.dashboard.viewClasses') }}
            <ChevronLeft :size="15" />
          </RouterLink>
        </header>

        <div v-if="stats?.next_class" class="next-class-box">
          <div class="next-class-top">
            <div class="next-class-meta">
              <span class="instructor-avatar large" aria-hidden="true">
                <img
                  v-if="stats.next_class.instructor_avatar_url"
                  :src="resolveMediaUrl(stats.next_class.instructor_avatar_url)!"
                  :alt="stats.next_class.instructor_name"
                />
                <template v-else>{{ stats.next_class.instructor_name.charAt(0) }}</template>
              </span>
              <div class="next-class-info">
                <div class="next-name-row">
                  <strong>{{ stats.next_class.instructor_name }}</strong>
                  <span v-if="stats.next_class.is_trial" class="trial-tag">
                    {{ t('student.dashboard.trialTag') }}
                  </span>
                </div>
                <p class="next-time">{{ formatSessionTime(stats.next_class.start_at) }}</p>
              </div>
            </div>

            <div class="countdown-box" data-test="next-class-countdown">
              <span class="countdown-label">
                <Clock :size="13" aria-hidden="true" />
                {{ t('student.dashboard.countdownLabel') }}
              </span>
              <strong class="countdown-clock tabular">{{ nextClassCountdown }}</strong>
            </div>
          </div>

          <div class="next-class-actions">
            <RouterLink :to="{ name: 'dashboard-classes' }" class="cta-button join-cta">
              <Video :size="17" />
              {{ t('student.dashboard.joinClassBtn') }}
            </RouterLink>
          </div>
        </div>

        <div v-else class="actionable-empty" data-test="next-class-empty">
          <Sparkles :size="22" class="empty-accent" />
          <div>
            <strong>{{ t('student.dashboard.nextClassEmptyTitle') }}</strong>
            <p>{{ t('student.dashboard.nextClassEmptyHint') }}</p>
          </div>
          <RouterLink :to="{ name: 'dashboard-student-discover' }" class="cta-button">
            {{ t('student.dashboard.nextClassEmptyCta') }}
          </RouterLink>
        </div>
      </section>

      <section class="panel chart-panel" data-test="study-hours-chart">
        <header class="panel-header">
          <div>
            <h3>{{ t('student.dashboard.studyChartTitle') }}</h3>
            <p>{{ t('student.dashboard.studyChartSubtitle') }}</p>
          </div>
          <span class="chart-summary tabular">
            {{ t('student.dashboard.weeklyTotalHours', { hours: formatNumber(weeklyTotalHours, locale) }) }}
          </span>
        </header>
        <div class="chart-canvas-wrap">
          <SaasChart type="line" :data="studyChartData" :options="studyChartOptions" />
        </div>
      </section>
    </div>

    <div class="bottom-grid">
      <section class="panel" data-test="homework-quick-card">
        <header class="panel-header">
          <div>
            <h3>{{ t('student.dashboard.homeworkQuickTitle') }}</h3>
          </div>
          <RouterLink :to="{ name: 'dashboard-homework' }" class="panel-link">
            {{ t('student.dashboard.viewHomework') }}
            <ChevronLeft :size="15" />
          </RouterLink>
        </header>

        <div v-if="(stats?.weak_areas_count ?? 0) > 0" class="weak-strip" data-test="weak-areas-alert">
          <AlertCircle :size="16" />
          <span>
            {{ t('student.dashboard.weakAreasAlert', { count: formatNumber(stats?.weak_areas_count ?? 0, locale) }) }}
          </span>
          <RouterLink :to="{ name: 'dashboard-progress' }" class="weak-link">
            {{ t('student.dashboard.viewProgress') }}
          </RouterLink>
        </div>

        <ul v-if="(stats?.recent_homework?.length ?? 0) > 0" class="hw-mini-list">
          <li v-for="hw in stats?.recent_homework" :key="hw.id" class="hw-mini-item">
            <span class="hw-icon-box" aria-hidden="true">
              <BookOpen :size="16" />
            </span>
            <div class="hw-meta">
              <strong>{{ hw.title }}</strong>
              <span>{{ hw.instructor_name }} — {{ formatDate(hw.due_at, locale) }}</span>
            </div>
            <RouterLink :to="{ name: 'dashboard-homework' }" class="instructor-action">
              {{ t('student.homework.openDetail') }}
            </RouterLink>
          </li>
        </ul>
        <p v-else class="empty-inline">{{ t('student.dashboard.homeworkQuickEmpty') }}</p>
      </section>

      <section class="panel" data-test="suggested-instructors">
        <header class="panel-header">
          <div>
            <h3>{{ t('dashboard.student.instructors.title') }}</h3>
            <p>{{ t('dashboard.student.instructors.subtitle') }}</p>
          </div>
          <RouterLink :to="{ name: 'dashboard-student-discover' }" class="panel-link">
            {{ t('dashboard.student.instructors.search') }}
            <ChevronLeft :size="15" />
          </RouterLink>
        </header>

        <div v-if="instructorsLoading" class="skeleton-wrap" data-test="instructors-loading">
          <p class="state">
            <LoaderCircle :size="16" class="spin" />
            {{ t('dashboard.loading') }}
          </p>
          <div class="skeleton-list" aria-hidden="true">
            <div v-for="n in 3" :key="n" class="skeleton-row"></div>
          </div>
        </div>

        <p v-else-if="instructorsError" class="banner" role="alert" data-test="instructors-error">
          {{ instructorsError }}
        </p>

        <p v-else-if="instructors.length === 0" class="empty-state" data-test="instructors-empty">
          <UserRoundSearch :size="18" />
          {{ t('dashboard.student.instructors.empty') }}
        </p>

        <ul v-else class="instructor-list">
          <li
            v-for="instructor in instructors"
            :key="instructor.id"
            class="instructor-card"
            data-test="suggested-instructor"
          >
            <span class="instructor-avatar" aria-hidden="true">
              <img
                v-if="instructor.avatar_url"
                :src="resolveMediaUrl(instructor.avatar_url)!"
                :alt="instructorName(instructor)"
              />
              <template v-else>{{ instructorName(instructor).charAt(0) }}</template>
            </span>
            <div class="instructor-meta">
              <span class="instructor-name">{{ instructorName(instructor) }}</span>
              <span class="instructor-field">{{ instructorLanguages(instructor) }}</span>
            </div>
            <span v-if="instructor.average_rating" class="rating-tag tabular">
              <Star :size="13" />
              {{ formatNumber(instructor.average_rating, locale) }}
            </span>
            <span class="instructor-rate tabular">{{ instructorRate(instructor) }}</span>
            <RouterLink
              :to="{ name: 'dashboard-student-discover-detail', params: { id: instructor.id } }"
              class="instructor-action"
            >
              {{ t('dashboard.student.instructors.viewProfile') }}
            </RouterLink>
          </li>
        </ul>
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
  gap: 18px;
  flex-wrap: wrap;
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

.hero-copy {
  min-width: 0;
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
  gap: 12px;
}

.level-up-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--primary-border);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.94);
}

.level-up-meta,
.level-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: var(--font-size-xs);
}

.level-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text);
  font-weight: 700;
}

.level-title svg {
  color: var(--primary);
}

.level-badge {
  padding: 2px 10px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-weight: 700;
}

.level-track,
.progress-track {
  width: 100%;
  height: 9px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--bg-muted);
}

.level-fill,
.progress-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--primary) 0%, #10b981 100%);
  transition: width 0.35s ease;
}

.level-foot {
  color: var(--text-muted);
}

.level-foot strong {
  color: var(--primary);
}

.cta-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 11px 20px;
  border-radius: 12px;
  background: var(--primary);
  color: #fff;
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  transition:
    background 0.18s ease,
    transform 0.18s ease;
}

.cta-button:hover {
  background: var(--primary-hover);
  color: #fff;
  transform: translateY(-1px);
}

.join-cta {
  padding: 12px 24px;
  font-size: var(--font-size-sm);
}

.progress-stepper {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 22px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.stepper-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.stepper-head strong {
  color: var(--text);
  font-size: var(--font-size-sm);
  margin-inline-end: 10px;
}

.stepper-percent {
  padding: 2px 10px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.stepper-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.stepper-list li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.stepper-list li.is-done {
  color: var(--success);
  font-weight: 600;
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
  box-shadow: var(--shadow);
  text-decoration: none;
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
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
}

.stat-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 6px;
  border-top: 1px solid var(--bg-muted);
}

.stat-hint {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.stat-arrow {
  color: var(--primary);
}

.featured-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 20px;
}

.bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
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
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}

.spotlight-panel {
  background: linear-gradient(145deg, #ffffff 0%, #f0fdf9 140%);
  border-color: rgba(31, 111, 92, 0.2);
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

.chart-summary {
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
  height: 215px;
}

.next-class-box {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 18px;
  flex: 1;
  padding: 20px;
  border: 1px solid rgba(31, 111, 92, 0.18);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.9);
}

.next-class-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.next-class-meta {
  display: flex;
  align-items: center;
  gap: 14px;
}

.next-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.next-class-info strong {
  color: var(--text);
  font-size: 1.05rem;
}

.next-time {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.trial-tag {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 6px;
  background: #fef3c7;
  color: #92400e;
  font-size: 11px;
  font-weight: 700;
}

.countdown-box {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
}

html[dir='ltr'] .countdown-box {
  align-items: flex-start;
}

.countdown-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
}

.countdown-clock {
  color: var(--primary);
  font-size: 1.15rem;
  font-weight: 700;
  direction: ltr;
}

.next-class-actions {
  display: flex;
  justify-content: flex-end;
}

.actionable-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  flex: 1;
  justify-content: center;
  padding: 22px;
  border: 1px dashed var(--border);
  border-radius: 14px;
  background: var(--bg);
}

.empty-accent {
  color: var(--primary);
}

.actionable-empty strong {
  display: block;
  color: var(--text);
  font-size: var(--font-size-sm);
}

.actionable-empty p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.weak-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 10px 14px;
  border-radius: var(--radius);
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.weak-link {
  margin-inline-start: auto;
  color: #92400e;
  font-weight: 700;
  text-decoration: underline;
}

.hw-mini-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hw-mini-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
}

.hw-icon-box {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--primary-light);
  color: var(--primary);
}

.hw-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.hw-meta strong {
  font-size: var(--font-size-xs);
  color: var(--text);
}

.hw-meta span {
  font-size: 11px;
  color: var(--text-muted);
}

.empty-inline {
  margin: 0;
  padding: 24px 14px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
}

.skeleton-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.skeleton-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.skeleton-row {
  height: 62px;
  border-radius: var(--radius);
  background: linear-gradient(90deg, var(--bg) 25%, #e2e8f0 50%, var(--bg) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite;
}

@keyframes shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}

.state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  padding: 10px 0 4px;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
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

.instructor-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.instructor-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  transition:
    border-color 0.18s ease,
    background 0.18s ease;
}

.instructor-card:hover {
  border-color: var(--primary);
  background: var(--bg);
}

.instructor-avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 42px;
  height: 42px;
  overflow: hidden;
  border-radius: 12px;
  background: var(--primary-light);
  color: var(--primary);
  font-weight: 700;
}

.instructor-avatar.large {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  font-size: 1.25rem;
}

.instructor-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.instructor-meta {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.instructor-name {
  font-size: var(--font-size-sm);
  font-weight: 700;
  color: var(--text);
}

.instructor-field,
.instructor-rate {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.rating-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 8px;
  background: #fef3c7;
  color: #b45309;
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.instructor-rate {
  white-space: nowrap;
}

.instructor-action {
  flex: none;
  padding: 7px 12px;
  border: 1px solid var(--primary);
  border-radius: 10px;
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  transition:
    background 0.18s ease,
    color 0.18s ease;
}

.instructor-action:hover {
  background: var(--primary);
  color: #fff;
}

@media (max-width: 1050px) {
  .featured-grid,
  .bottom-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 780px) {
  .stat-grid {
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

  .countdown-box {
    width: 100%;
    align-items: flex-start;
  }

  .hw-mini-item,
  .instructor-card,
  .weak-strip {
    flex-wrap: wrap;
  }

  .cta-button,
  .instructor-action,
  .panel-link,
  .weak-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stat-card,
  .cta-button,
  .panel {
    transition: none;
  }
}
</style>
