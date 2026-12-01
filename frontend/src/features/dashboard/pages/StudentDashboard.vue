<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  Circle,
  ClipboardList,
  LoaderCircle,
  Sparkles,
  Star,
  UserRoundSearch,
  Video,
} from 'lucide-vue-next'

import { useAuthStore } from '../../auth/stores/useAuthStore'
import { resolveMediaUrl } from '../../../shared/api/media'
import { formatDate, formatNumber } from '../../../i18n/format'
import { fetchStudentStats, type StudentStats } from '../api/stats'
import { fetchInstructors, type InstructorListItem } from '../../instructors/api/instructors'
import ProfileCompletionBanner from '../components/ProfileCompletionBanner.vue'

const auth = useAuthStore()
const { t, locale } = useI18n()

const stats = ref<StudentStats | null>(null)
const statsError = ref('')
const instructors = ref<InstructorListItem[]>([])
const instructorsLoading = ref(true)
const instructorsError = ref('')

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

const completionPercent = computed(() => {
  const doneCount = completionSteps.value.filter((s) => s.done).length
  return Math.round((doneCount / completionSteps.value.length) * 100)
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
      icon: CalendarClock,
      to: { name: 'dashboard-classes' },
    },
    {
      key: 'homework' as const,
      title: t('dashboard.student.cards.homework'),
      value: value(stats.value?.pending_homework),
      hint: t('dashboard.student.cards.homeworkHint'),
      icon: ClipboardList,
      to: { name: 'dashboard-homework' },
    },
    {
      key: 'grade' as const,
      title: t('dashboard.student.cards.grade'),
      value: grade > 0 ? grade.toFixed(1) : '—',
      hint: grade > 0 ? t('dashboard.student.cards.gradeHint') : t('dashboard.student.cards.noGrade'),
      icon: Star,
      to: { name: 'dashboard-progress' },
    },
  ]
})

function instructorName(instructor: InstructorListItem): string {
  const fullName = instructor.full_name?.trim()
  if (fullName) return fullName
  return instructor.email?.split('@')[0] ?? '—'
}

function instructorLanguages(instructor: InstructorListItem): string {
  const languages = instructor.teaching_languages ?? []
  if (languages.length === 0) return t('dashboard.student.instructors.noLanguage')
  return languages.join(locale.value === 'fa' ? '، ' : ', ')
}

function instructorRate(instructor: InstructorListItem): string {
  if (!instructor.hourly_rate) return t('common.negotiable')
  return `${formatNumber(instructor.hourly_rate, locale.value)} ${t('common.perHour')}`
}

const displayName = computed(() => {
  const fullName = auth.user?.full_name?.trim()
  if (fullName) return fullName

  const email = auth.user?.email
  return email ? email.split('@')[0] : '—'
})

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
})
</script>

<template>
  <section class="dashboard-page" data-test="student-dashboard">
    <header class="welcome">
      <div>
        <p class="eyebrow">{{ t('dashboard.student.eyebrow') }}</p>
        <h2>{{ t('dashboard.welcome', { name: displayName }) }}</h2>
        <p class="subtitle">{{ t('dashboard.student.subtitle') }}</p>
      </div>
      <div class="welcome-actions">
        <RouterLink :to="{ name: 'dashboard-student-discover' }" class="cta-button">
          <CalendarPlus :size="16" />
          {{ t('student.dashboard.bookAction') }}
        </RouterLink>
        <span class="role-chip">{{ t('roles.student') }}</span>
      </div>
    </header>

    <ProfileCompletionBanner />

    <section
      v-if="completionPercent < 100"
      class="progress-stepper"
      data-test="profile-progress-card"
    >
      <div class="stepper-head">
        <div>
          <strong>{{ t('student.dashboard.completionTitle') }}</strong>
          <span class="stepper-percent">
            {{ t('student.dashboard.completionPercent', { percent: formatNumber(completionPercent, locale) }) }}
          </span>
        </div>
        <RouterLink :to="{ name: 'profile' }" class="panel-link">
          {{ t('student.dashboard.completionCta') }}
          <ChevronLeft :size="15" />
        </RouterLink>
      </div>
      <div class="progress-track" role="progressbar" :aria-valuenow="completionPercent" aria-valuemin="0" aria-valuemax="100">
        <div class="progress-fill" :style="{ width: `${completionPercent}%` }"></div>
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
        <span class="stat-icon" aria-hidden="true">
          <component :is="card.icon" :size="19" :stroke-width="1.9" />
        </span>
        <span class="stat-label">{{ card.title }}</span>
        <strong class="stat-value" data-test="stat-value">{{ card.value }}</strong>
        <span class="stat-hint">{{ card.hint }}</span>
      </RouterLink>
    </div>

    <div class="highlight-grid">
      <section class="panel spotlight" data-test="next-class-card">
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
          <div class="next-class-meta">
            <span class="instructor-avatar" aria-hidden="true">
              <img
                v-if="stats.next_class.instructor_avatar_url"
                :src="resolveMediaUrl(stats.next_class.instructor_avatar_url)!"
                :alt="stats.next_class.instructor_name"
              />
              <template v-else>{{ stats.next_class.instructor_name.charAt(0) }}</template>
            </span>
            <div>
              <strong>{{ stats.next_class.instructor_name }}</strong>
              <p class="next-time">{{ formatSessionTime(stats.next_class.start_at) }}</p>
              <span v-if="stats.next_class.is_trial" class="trial-tag">
                {{ t('student.dashboard.trialTag') }}
              </span>
            </div>
          </div>
          <RouterLink :to="{ name: 'dashboard-classes' }" class="cta-button">
            <Video :size="16" />
            {{ t('student.dashboard.joinLobby') }}
          </RouterLink>
        </div>

        <div v-else class="actionable-empty" data-test="next-class-empty">
          <Sparkles :size="20" class="empty-accent" />
          <div>
            <strong>{{ t('student.dashboard.nextClassEmptyTitle') }}</strong>
            <p>{{ t('student.dashboard.nextClassEmptyHint') }}</p>
          </div>
          <RouterLink :to="{ name: 'dashboard-student-discover' }" class="cta-button">
            {{ t('student.dashboard.nextClassEmptyCta') }}
          </RouterLink>
        </div>
      </section>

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
            <BookOpen :size="16" class="hw-icon" />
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
    </div>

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
          <span v-if="instructor.average_rating" class="rating-pill">
            <Star :size="13" />
            {{ formatNumber(instructor.average_rating, locale) }}
          </span>
          <span class="instructor-rate">{{ instructorRate(instructor) }}</span>
          <RouterLink
            :to="{ name: 'dashboard-student-discover-detail', params: { id: instructor.id } }"
            class="instructor-action"
          >
            {{ t('dashboard.student.instructors.viewProfile') }}
          </RouterLink>
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.dashboard-page {
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.welcome {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 24px 28px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.welcome-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.cta-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: var(--radius);
  background: var(--primary);
  color: #fff;
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  transition: background 0.2s ease;
}

.cta-button:hover {
  background: var(--primary-hover);
  color: #fff;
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
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.progress-track {
  width: 100%;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--bg);
}

.progress-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--primary), var(--primary-hover));
  transition: width 0.3s ease;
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
  text-decoration: none;
  transition:
    transform 0.2s ease,
    border-color 0.2s ease;
}

.stat-card:hover {
  transform: translateY(-2px);
  border-color: var(--primary);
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

.stat-label {
  padding-left: 48px;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  font-weight: 600;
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

.highlight-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 20px;
}

.next-class-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 16px;
  border: 1px solid rgba(31, 111, 92, 0.18);
  border-radius: var(--radius);
  background: var(--primary-light);
}

.next-class-meta {
  display: flex;
  align-items: center;
  gap: 12px;
}

.next-time {
  margin: 2px 0 4px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.trial-tag {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--card-bg);
  color: var(--primary);
  font-size: 11px;
  font-weight: 700;
}

.actionable-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  padding: 18px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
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
  background: #fef3c7;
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
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hw-mini-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.hw-icon {
  flex: none;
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
  padding: 20px 14px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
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
  background: linear-gradient(90deg, var(--bg) 25%, #edeae0 50%, var(--bg) 75%);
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
  gap: 14px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  transition:
    border-color 0.2s ease,
    background 0.2s ease;
}

.instructor-card:hover {
  border-color: var(--primary);
  background: var(--bg);
}

.instructor-avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 40px;
  height: 40px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--primary-light);
  color: var(--primary);
  font-weight: 700;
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
}

.instructor-field,
.instructor-rate {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.rating-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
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
  padding: 8px 14px;
  border: 1px solid var(--primary);
  border-radius: var(--radius);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  transition:
    background 0.2s ease,
    color 0.2s ease;
}

.instructor-action:hover {
  background: var(--primary);
  color: #fff;
}

@media (max-width: 600px) {
  .welcome {
    align-items: flex-start;
    flex-direction: column;
  }

  .instructor-card {
    flex-wrap: wrap;
  }
}
</style>
