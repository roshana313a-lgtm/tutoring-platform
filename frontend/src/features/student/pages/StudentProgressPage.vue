<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js'
import { Bar } from 'vue-chartjs'
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Circle,
  LoaderCircle,
  Target,
  TrendingUp,
} from 'lucide-vue-next'

import { formatDate, formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import {
  fetchStudentProgress,
  toggleWeakAreaPractice,
  type SkillKey,
  type StudentProgress,
} from '../api/student'

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend)

const { t, locale } = useI18n()
const toast = useToast()

const progress = ref<StudentProgress | null>(null)
const loading = ref(true)
const error = ref('')

const skillKeys: SkillKey[] = [
  'speaking',
  'listening',
  'reading',
  'writing',
  'grammar',
  'vocabulary',
]

const chartData = computed(() => {
  const skills = progress.value?.skills
  return {
    labels: skillKeys.map((key) => t(`student.progress.skills.${key}`)),
    datasets: [
      {
        label: t('student.progress.skillsTitle'),
        data: skillKeys.map((key) => skills?.[key] ?? 0),
        backgroundColor: '#1f6f5c',
        borderRadius: 8,
      },
    ],
  }
})

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    y: {
      beginAtZero: true,
      max: 100,
    },
  },
  plugins: {
    legend: {
      display: false,
    },
  },
}

async function handleTogglePractice(areaId: string): Promise<void> {
  if (!progress.value) return
  try {
    const updated = await toggleWeakAreaPractice(areaId)
    progress.value.weak_areas = progress.value.weak_areas.map((item) =>
      item.id === updated.id ? { ...item, completed: updated.completed } : item,
    )
    toast.success(
      updated.completed
        ? t('student.progress.practiceToggleDone')
        : t('student.progress.practiceToggleUndo'),
    )
  } catch {
    toast.error(t('errors.action'))
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    progress.value = await fetchStudentProgress()
  } catch {
    error.value = t('errors.action')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
})
</script>

<template>
  <section class="progress-page" data-test="student-progress-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('student.progress.eyebrow') }}</p>
        <h2>{{ t('student.progress.title') }}</h2>
        <p class="subtitle">{{ t('student.progress.subtitle') }}</p>
      </div>
    </header>

    <p v-if="loading" class="state">
      <LoaderCircle :size="16" class="spin" />
      {{ t('common.loading') }}
    </p>

    <p v-else-if="error" class="banner" role="alert">{{ error }}</p>

    <template v-else-if="progress">
      <div class="kpi-grid">
        <article class="kpi-card">
          <span class="kpi-icon"><Award :size="18" /></span>
          <span class="kpi-label">{{ t('student.progress.cefrCard') }}</span>
          <strong class="kpi-value">{{ progress.cefr_level }}</strong>
          <span class="kpi-sub">{{ t(`profile.levels.${progress.current_level}`) }}</span>
        </article>

        <article class="kpi-card">
          <span class="kpi-icon"><TrendingUp :size="18" /></span>
          <span class="kpi-label">{{ t('student.progress.scoreCard') }}</span>
          <strong class="kpi-value">
            {{ progress.overall_score > 0 ? formatNumber(progress.overall_score, locale) : '—' }}
          </strong>
          <span class="kpi-sub">{{ t('student.progress.sessionsCard') }}: {{ formatNumber(progress.completed_sessions, locale) }}</span>
        </article>

        <article class="kpi-card">
          <span class="kpi-icon"><Target :size="18" /></span>
          <span class="kpi-label">{{ t('student.progress.goalCard') }}</span>
          <strong class="kpi-goal">{{ progress.learning_goal || t('common.notSet') }}</strong>
          <span class="kpi-sub">
            {{ t('student.progress.attendanceCard') }}:
            {{ formatNumber(progress.attendance_summary.present, locale) }} {{ t('student.classes.attendance.present') }}
          </span>
        </article>
      </div>

      <div class="content-grid">
        <section class="panel" data-test="skills-chart-panel">
          <header class="panel-head">
            <h3>{{ t('student.progress.skillsTitle') }}</h3>
            <p>{{ t('student.progress.skillsSubtitle') }}</p>
          </header>
          <div class="chart-wrap">
            <Bar :data="chartData" :options="chartOptions" />
          </div>
        </section>

        <section class="panel" data-test="weak-areas-panel">
          <header class="panel-head">
            <h3>{{ t('student.progress.weakAreasTitle') }}</h3>
            <p>{{ t('student.progress.weakAreasSubtitle') }}</p>
          </header>

          <p v-if="progress.weak_areas.length === 0" class="empty-inline">
            {{ t('student.progress.weakAreasEmpty') }}
          </p>

          <ul v-else class="weak-list">
            <li
              v-for="area in progress.weak_areas"
              :key="area.id"
              class="weak-card"
              :class="{ 'is-done': area.completed }"
              data-test="weak-area-card"
            >
              <div class="weak-top">
                <span class="severity-badge" :class="`is-${area.severity}`">
                  <AlertCircle :size="12" />
                  {{ t(`student.progress.severity.${area.severity}`) }}
                </span>
                <span class="skill-tag">{{ t(`student.progress.skills.${area.skill}`) }}</span>
              </div>
              <strong>{{ area.title }}</strong>
              <p class="weak-note">{{ area.instructor_note }}</p>
              <div class="practice-box">
                <span>{{ area.recommended_practice }}</span>
                <button
                  type="button"
                  class="toggle-practice-btn"
                  data-test="toggle-practice-btn"
                  @click="handleTogglePractice(area.id)"
                >
                  <CheckCircle2 v-if="area.completed" :size="15" />
                  <Circle v-else :size="15" />
                  {{
                    area.completed
                      ? t('student.progress.practiceToggleUndo')
                      : t('student.progress.practiceToggleDone')
                  }}
                </button>
              </div>
            </li>
          </ul>
        </section>
      </div>

      <section class="panel" data-test="evaluations-panel">
        <header class="panel-head">
          <h3>{{ t('student.progress.evaluationsTitle') }}</h3>
        </header>

        <p v-if="progress.evaluations.length === 0" class="empty-inline">
          {{ t('student.progress.evaluationsEmpty') }}
        </p>

        <ul v-else class="eval-list">
          <li v-for="ev in progress.evaluations" :key="ev.id" class="eval-card">
            <div class="eval-head">
              <div>
                <strong>{{ ev.title }}</strong>
                <span class="eval-meta">{{ ev.instructor_name }} — {{ formatDate(ev.created_at, locale) }}</span>
              </div>
              <span class="eval-score">{{ formatNumber(ev.score, locale) }} / {{ formatNumber(20, locale) }}</span>
            </div>
            <p class="eval-summary">{{ ev.summary }}</p>
            <div class="topic-chips">
              <span class="topic-label">{{ t('student.progress.topicsLabel') }}:</span>
              <span v-for="topic in ev.completed_topics" :key="topic" class="chip">{{ topic }}</span>
            </div>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>

<style scoped>
.progress-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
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

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 18px;
}

.kpi-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 22px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.kpi-icon {
  position: absolute;
  top: 20px;
  inset-inline-end: 20px;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--primary-light);
  color: var(--primary);
}

.kpi-label {
  padding-inline-end: 42px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.kpi-value {
  color: var(--primary);
  font-size: 1.5rem;
}

.kpi-goal {
  color: var(--text);
  font-size: var(--font-size-sm);
  line-height: 1.6;
}

.kpi-sub {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.content-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: 20px;
}

.panel {
  padding: 22px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.panel-head {
  margin-bottom: 14px;
}

.panel-head h3 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.panel-head p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.chart-wrap {
  height: 260px;
}

.weak-list,
.eval-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.weak-card,
.eval-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.weak-card.is-done {
  opacity: 0.72;
}

.weak-top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.severity-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 700;
}

.severity-badge.is-high {
  background: #fee2e2;
  color: #991b1b;
}

.severity-badge.is-medium {
  background: #fef3c7;
  color: #92400e;
}

.severity-badge.is-low {
  background: var(--primary-light);
  color: var(--primary);
}

.skill-tag {
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
}

.weak-note {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  line-height: 1.7;
}

.practice-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--card-bg);
  font-size: var(--font-size-xs);
}

.toggle-practice-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--primary);
  border-radius: 8px;
  background: transparent;
  color: var(--primary);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.weak-card.is-done .toggle-practice-btn {
  background: var(--primary);
  color: #fff;
}

.eval-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.eval-meta {
  display: block;
  color: var(--text-muted);
  font-size: 11px;
}

.eval-score {
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.eval-summary {
  margin: 0;
  color: var(--text);
  font-size: var(--font-size-xs);
  line-height: 1.8;
}

.topic-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.topic-label {
  color: var(--text-muted);
  font-size: 11px;
}

.chip {
  padding: 2px 9px;
  border-radius: 8px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  font-size: 11px;
}

.empty-inline {
  margin: 0;
  padding: 22px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
}

.state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 30px;
  color: var(--text-muted);
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.banner {
  padding: 12px 16px;
  border-radius: var(--radius);
  background: rgba(185, 28, 28, 0.08);
  color: var(--error);
}
</style>
