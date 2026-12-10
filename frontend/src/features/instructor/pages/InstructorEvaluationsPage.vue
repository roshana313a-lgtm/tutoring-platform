<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Download,
  Flag,
  LoaderCircle,
  Star,
  Trash2,
  Wallet,
} from 'lucide-vue-next'

import { formatDate, formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import type { SkillKey } from '../../student/api/student'
import {
  createInstructorEvaluation,
  createInstructorWeakArea,
  deleteInstructorWeakArea,
  downloadInstructorRecordsCsv,
  fetchInstructorEvaluations,
  fetchInstructorReviews,
  fetchInstructorStudents,
  fetchInstructorWeakAreas,
  submitReviewModerationRequest,
  type InstructorEvaluationItem,
  type InstructorReviewsPayload,
  type InstructorStudentRosterItem,
  type InstructorWeakAreaItem,
} from '../api/instructor'

type EvalTab = 'assessments' | 'weakAreas' | 'reviews'

const { t, locale } = useI18n()
const route = useRoute()
const toast = useToast()

const activeTab = ref<EvalTab>(route.query.tab === 'reviews' ? 'reviews' : 'assessments')
const loading = ref(true)
const error = ref('')

const students = ref<InstructorStudentRosterItem[]>([])
const evaluations = ref<InstructorEvaluationItem[]>([])
const weakAreas = ref<InstructorWeakAreaItem[]>([])
const reviewsPayload = ref<InstructorReviewsPayload | null>(null)

const skillKeys: SkillKey[] = [
  'speaking',
  'listening',
  'reading',
  'writing',
  'grammar',
  'vocabulary',
]
const cefrOptions = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const

// Evaluation Form
const evalStudentId = ref(typeof route.query.studentId === 'string' ? route.query.studentId : '')
const evalTitle = ref('')
const evalCefr = ref<'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'>('B1')
const evalScore = ref(16)
const evalTopics = ref('')
const evalSummary = ref('')
const evalSkills = reactive<Record<SkillKey, number>>({
  speaking: 72,
  listening: 75,
  reading: 70,
  writing: 68,
  grammar: 74,
  vocabulary: 76,
})
const evalSaving = ref(false)

// Weak Area Form
const weakStudentId = ref(typeof route.query.studentId === 'string' ? route.query.studentId : '')
const weakTitle = ref('')
const weakSkill = ref<SkillKey>('speaking')
const weakSeverity = ref<'high' | 'medium' | 'low'>('medium')
const weakNote = ref('')
const weakPractice = ref('')
const weakSaving = ref(false)

// Moderation Modal/Inline
const moderationTargetId = ref('')
const moderationReason = ref('')
const moderationSaving = ref(false)
const exporting = ref(false)

watch(
  () => route.query,
  (q) => {
    if (q.tab === 'reviews' || q.tab === 'weakAreas' || q.tab === 'assessments') {
      activeTab.value = q.tab
    }
    if (typeof q.studentId === 'string' && q.studentId) {
      evalStudentId.value = q.studentId
      weakStudentId.value = q.studentId
    }
  },
)

async function loadAll(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [roster, evals, weak, revs] = await Promise.all([
      fetchInstructorStudents(),
      fetchInstructorEvaluations(),
      fetchInstructorWeakAreas(),
      fetchInstructorReviews(),
    ])
    students.value = roster
    evaluations.value = evals
    weakAreas.value = weak
    reviewsPayload.value = revs
    if (roster.length > 0) {
      if (!evalStudentId.value) evalStudentId.value = roster[0].id
      if (!weakStudentId.value) weakStudentId.value = roster[0].id
    }
  } catch {
    error.value = t('errors.action')
  } finally {
    loading.value = false
  }
}

async function handleCreateEvaluation(): Promise<void> {
  if (!evalStudentId.value || !evalTitle.value.trim()) {
    toast.error(t('errors.formErrors'))
    return
  }
  evalSaving.value = true
  try {
    const created = await createInstructorEvaluation({
      student_id: evalStudentId.value,
      title: evalTitle.value.trim(),
      cefr_level: evalCefr.value,
      score: Number(evalScore.value),
      completed_topics: evalTopics.value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      skills: { ...evalSkills },
      summary: evalSummary.value.trim(),
    })
    evaluations.value = [created, ...evaluations.value]
    evalTitle.value = ''
    evalTopics.value = ''
    evalSummary.value = ''
    toast.success(t('instructor.evaluations.messages.evalCreated'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    evalSaving.value = false
  }
}

async function handleCreateWeakArea(): Promise<void> {
  if (!weakStudentId.value || !weakTitle.value.trim()) {
    toast.error(t('errors.formErrors'))
    return
  }
  weakSaving.value = true
  try {
    const created = await createInstructorWeakArea({
      student_id: weakStudentId.value,
      title: weakTitle.value.trim(),
      skill: weakSkill.value,
      severity: weakSeverity.value,
      instructor_note: weakNote.value.trim(),
      recommended_practice: weakPractice.value.trim(),
    })
    weakAreas.value = [created, ...weakAreas.value]
    weakTitle.value = ''
    weakNote.value = ''
    weakPractice.value = ''
    toast.success(t('instructor.evaluations.messages.weakCreated'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    weakSaving.value = false
  }
}

async function handleDeleteWeakArea(areaId: string): Promise<void> {
  try {
    await deleteInstructorWeakArea(areaId)
    weakAreas.value = weakAreas.value.filter((item) => item.id !== areaId)
    toast.success(t('instructor.evaluations.messages.weakDeleted'))
  } catch {
    toast.error(t('errors.action'))
  }
}

async function handleModerationSubmit(reviewId: string): Promise<void> {
  if (!moderationReason.value.trim()) {
    toast.error(t('errors.formErrors'))
    return
  }
  moderationSaving.value = true
  try {
    const req = await submitReviewModerationRequest(reviewId, moderationReason.value.trim())
    if (reviewsPayload.value) {
      reviewsPayload.value = {
        ...reviewsPayload.value,
        reviews: reviewsPayload.value.reviews.map((rev) =>
          rev.id === reviewId
            ? {
                ...rev,
                moderation_request: {
                  id: req.id,
                  review_id: req.review_id,
                  reason: req.reason,
                  status: 'pending',
                  created_at: new Date().toISOString(),
                },
              }
            : rev,
        ),
      }
    }
    moderationTargetId.value = ''
    moderationReason.value = ''
    toast.success(t('instructor.evaluations.messages.moderationSent'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    moderationSaving.value = false
  }
}

async function handleExportCsv(): Promise<void> {
  exporting.value = true
  try {
    await downloadInstructorRecordsCsv()
    toast.success(t('instructor.evaluations.messages.exported'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    exporting.value = false
  }
}

onMounted(() => {
  void loadAll()
})
</script>

<template>
  <section class="eval-page" data-test="instructor-evaluations-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('instructor.evaluations.eyebrow') }}</p>
        <h2>{{ t('instructor.evaluations.title') }}</h2>
        <p class="subtitle">{{ t('instructor.evaluations.subtitle') }}</p>
      </div>
    </header>

    <div class="tabs-bar" role="tablist">
      <button
        type="button"
        class="tab-btn"
        :class="{ active: activeTab === 'assessments' }"
        data-test="tab-assessments"
        @click="activeTab = 'assessments'"
      >
        <Award :size="16" />
        {{ t('instructor.evaluations.tabs.assessments') }}
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ active: activeTab === 'weakAreas' }"
        data-test="tab-weakAreas"
        @click="activeTab = 'weakAreas'"
      >
        <AlertCircle :size="16" />
        {{ t('instructor.evaluations.tabs.weakAreas') }}
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ active: activeTab === 'reviews' }"
        data-test="tab-reviews"
        @click="activeTab = 'reviews'"
      >
        <Star :size="16" />
        {{ t('instructor.evaluations.tabs.reviews') }}
      </button>
    </div>

    <p v-if="loading" class="state">
      <LoaderCircle :size="16" class="spin" />
      {{ t('common.loading') }}
    </p>
    <p v-else-if="error" class="banner" role="alert">{{ error }}</p>

    <!-- Tab 1: Assessments -->
    <template v-else-if="activeTab === 'assessments'">
      <section class="panel-card">
        <h3>{{ t('instructor.evaluations.newEvalTitle') }}</h3>
        <div v-if="students.length === 0" class="empty-roster-banner" data-test="eval-no-students">
          <AlertCircle :size="16" />
          <span>{{ t('instructor.evaluations.noStudentsBanner') }}</span>
          <RouterLink :to="{ name: 'dashboard-classes' }" class="btn secondary">
            {{ t('instructor.evaluations.noStudentsCta') }}
          </RouterLink>
        </div>
        <form class="form-grid" @submit.prevent="handleCreateEvaluation">
          <label class="field">
            <span>{{ t('instructor.evaluations.studentLabel') }}</span>
            <select v-model="evalStudentId" :disabled="students.length === 0" data-test="eval-student-select">
              <option v-for="s in students" :key="s.id" :value="s.id">
                {{ s.full_name }}
              </option>
            </select>
          </label>

          <label class="field">
            <span>{{ t('instructor.evaluations.evalTitle') }}</span>
            <input
              v-model="evalTitle"
              data-test="eval-title-input"
              type="text"
              :placeholder="t('instructor.evaluations.evalTitlePlaceholder')"
            />
          </label>

          <label class="field">
            <span>{{ t('instructor.evaluations.cefrLabel') }}</span>
            <select v-model="evalCefr" data-test="eval-cefr-select">
              <option v-for="lvl in cefrOptions" :key="lvl" :value="lvl">
                {{ lvl }}
              </option>
            </select>
          </label>

          <label class="field">
            <span>{{ t('instructor.evaluations.overallScore') }}</span>
            <input
              v-model.number="evalScore"
              data-test="eval-score-input"
              type="number"
              min="0"
              max="20"
              step="0.5"
            />
          </label>

          <label class="field span-2">
            <span>{{ t('instructor.evaluations.topicsLabel') }}</span>
            <input
              v-model="evalTopics"
              type="text"
              :placeholder="t('instructor.evaluations.topicsPlaceholder')"
            />
          </label>

          <div class="skills-box span-2">
            <span class="skills-title">{{ t('instructor.evaluations.skillsTitle') }}</span>
            <div class="skills-grid">
              <label v-for="skill in skillKeys" :key="skill" class="skill-field">
                <span>{{ t(`student.progress.skills.${skill}`) }}</span>
                <input v-model.number="evalSkills[skill]" type="number" min="0" max="100" />
              </label>
            </div>
          </div>

          <label class="field span-2">
            <span>{{ t('instructor.evaluations.summaryLabel') }}</span>
            <textarea
              v-model="evalSummary"
              data-test="eval-summary-input"
              rows="3"
              :placeholder="t('instructor.evaluations.summaryPlaceholder')"
            ></textarea>
          </label>

          <div class="span-2">
            <button
              type="submit"
              class="btn primary"
              data-test="submit-eval-btn"
              :disabled="evalSaving || students.length === 0"
            >
              <CheckCircle2 :size="15" />
              {{ t('instructor.evaluations.submitEval') }}
            </button>
          </div>
        </form>
      </section>

      <section class="panel-card">
        <h3>{{ t('instructor.evaluations.evalListTitle') }}</h3>
        <p v-if="evaluations.length === 0" class="empty-inline">
          {{ t('instructor.evaluations.evalEmpty') }}
        </p>
        <div v-else class="records-list">
          <article v-for="ev in evaluations" :key="ev.id" class="record-item" data-test="eval-record">
            <div class="record-top">
              <div>
                <strong>{{ ev.title }}</strong>
                <span class="record-sub">
                  {{ ev.student_name }} · {{ formatDate(ev.created_at, locale) }}
                </span>
              </div>
              <span class="score-pill">
                {{ ev.cefr_level }} · {{ formatNumber(ev.score, locale) }} / {{ formatNumber(20, locale) }}
              </span>
            </div>
            <p v-if="ev.summary" class="record-body">{{ ev.summary }}</p>
            <div v-if="ev.completed_topics.length > 0" class="topic-tags">
              <span v-for="topic in ev.completed_topics" :key="topic" class="topic-tag">
                {{ topic }}
              </span>
            </div>
          </article>
        </div>
      </section>
    </template>

    <!-- Tab 2: Weak Areas -->
    <template v-else-if="activeTab === 'weakAreas'">
      <section class="panel-card">
        <h3>{{ t('instructor.evaluations.weakFormTitle') }}</h3>
        <div v-if="students.length === 0" class="empty-roster-banner" data-test="weak-no-students">
          <AlertCircle :size="16" />
          <span>{{ t('instructor.evaluations.noStudentsBanner') }}</span>
          <RouterLink :to="{ name: 'dashboard-classes' }" class="btn secondary">
            {{ t('instructor.evaluations.noStudentsCta') }}
          </RouterLink>
        </div>
        <form class="form-grid" @submit.prevent="handleCreateWeakArea">
          <label class="field">
            <span>{{ t('instructor.evaluations.studentLabel') }}</span>
            <select v-model="weakStudentId" :disabled="students.length === 0" data-test="weak-student-select">
              <option v-for="s in students" :key="s.id" :value="s.id">
                {{ s.full_name }}
              </option>
            </select>
          </label>

          <label class="field">
            <span>{{ t('instructor.evaluations.weakTitle') }}</span>
            <input
              v-model="weakTitle"
              data-test="weak-title-input"
              type="text"
              :placeholder="t('instructor.evaluations.weakTitlePlaceholder')"
            />
          </label>

          <label class="field">
            <span>{{ t('instructor.evaluations.weakSkill') }}</span>
            <select v-model="weakSkill">
              <option v-for="skill in skillKeys" :key="skill" :value="skill">
                {{ t(`student.progress.skills.${skill}`) }}
              </option>
            </select>
          </label>

          <label class="field">
            <span>{{ t('instructor.evaluations.weakSeverity') }}</span>
            <select v-model="weakSeverity">
              <option value="high">{{ t('student.progress.severity.high') }}</option>
              <option value="medium">{{ t('student.progress.severity.medium') }}</option>
              <option value="low">{{ t('student.progress.severity.low') }}</option>
            </select>
          </label>

          <label class="field">
            <span>{{ t('instructor.evaluations.weakNote') }}</span>
            <textarea
              v-model="weakNote"
              rows="2"
              :placeholder="t('instructor.evaluations.weakNotePlaceholder')"
            ></textarea>
          </label>

          <label class="field">
            <span>{{ t('instructor.evaluations.weakPractice') }}</span>
            <textarea
              v-model="weakPractice"
              rows="2"
              :placeholder="t('instructor.evaluations.weakPracticePlaceholder')"
            ></textarea>
          </label>

          <div class="span-2">
            <button
              type="submit"
              class="btn primary"
              data-test="submit-weak-btn"
              :disabled="weakSaving || students.length === 0"
            >
              {{ t('instructor.evaluations.submitWeak') }}
            </button>
          </div>
        </form>
      </section>

      <section class="panel-card">
        <h3>{{ t('instructor.evaluations.weakListTitle') }}</h3>
        <p v-if="weakAreas.length === 0" class="empty-inline">
          {{ t('instructor.evaluations.weakEmpty') }}
        </p>
        <div v-else class="records-list">
          <article v-for="area in weakAreas" :key="area.id" class="record-item" data-test="weak-record">
            <div class="record-top">
              <div>
                <strong>{{ area.title }}</strong>
                <span class="record-sub">
                  {{ area.student_name }} · {{ t(`student.progress.skills.${area.skill}`) }} ·
                  {{ t(`student.progress.severity.${area.severity}`) }}
                </span>
              </div>
              <button
                type="button"
                class="btn danger-outline"
                data-test="delete-weak-btn"
                @click="handleDeleteWeakArea(area.id)"
              >
                <Trash2 :size="14" />
                {{ t('instructor.evaluations.deleteWeak') }}
              </button>
            </div>
            <p v-if="area.instructor_note" class="record-body">{{ area.instructor_note }}</p>
            <p v-if="area.recommended_practice" class="practice-note">
              {{ area.recommended_practice }}
            </p>
          </article>
        </div>
      </section>
    </template>

    <!-- Tab 3: Reviews, Earnings & CSV Export -->
    <template v-else>
      <section v-if="reviewsPayload" class="panel-card" data-test="earnings-summary-card">
        <div class="earnings-head">
          <div>
            <h3>
              <Wallet :size="18" />
              {{ t('instructor.evaluations.earningsTitle') }}
            </h3>
          </div>
          <button
            type="button"
            class="btn secondary"
            data-test="export-csv-btn"
            :disabled="exporting"
            @click="handleExportCsv"
          >
            <Download :size="15" />
            {{ t('instructor.evaluations.exportBtn') }}
          </button>
        </div>

        <div class="earnings-grid">
          <div class="earn-tile">
            <span>
              {{
                t('instructor.evaluations.grossLabel', {
                  count: formatNumber(reviewsPayload.earnings.completed_sessions, locale),
                })
              }}
            </span>
            <strong>
              {{ formatNumber(reviewsPayload.earnings.gross_amount, locale) }}
              {{ reviewsPayload.earnings.currency }}
            </strong>
          </div>
          <div class="earn-tile">
            <span>
              {{
                t('instructor.evaluations.commissionLabel', {
                  rate: formatNumber(reviewsPayload.earnings.commission_rate, locale),
                })
              }}
            </span>
            <strong>
              {{ formatNumber(reviewsPayload.earnings.commission_amount, locale) }}
              {{ reviewsPayload.earnings.currency }}
            </strong>
          </div>
          <div class="earn-tile highlight">
            <span>{{ t('instructor.evaluations.netLabel') }}</span>
            <strong>
              {{ formatNumber(reviewsPayload.earnings.net_amount, locale) }}
              {{ reviewsPayload.earnings.currency }}
            </strong>
          </div>
        </div>
      </section>

      <section class="panel-card">
        <h3>{{ t('instructor.evaluations.reviewsTitle') }}</h3>
        <p v-if="!reviewsPayload || reviewsPayload.reviews.length === 0" class="empty-inline">
          {{ t('instructor.evaluations.reviewsEmpty') }}
        </p>
        <div v-else class="records-list">
          <article
            v-for="rev in reviewsPayload.reviews"
            :key="rev.id"
            class="record-item"
            data-test="instructor-review-item"
          >
            <div class="record-top">
              <div>
                <strong>{{ rev.student_name }}</strong>
                <span class="record-sub">{{ formatDate(rev.created_at, locale) }}</span>
              </div>
              <span class="score-pill">
                <Star :size="13" />
                {{ formatNumber(rev.rating, locale) }} / {{ formatNumber(5, locale) }}
              </span>
            </div>
            <p class="record-body">{{ rev.comment }}</p>

            <div v-if="rev.moderation_request" class="mod-pending" data-test="moderation-pending">
              <Flag :size="14" />
              {{ t('instructor.evaluations.moderationPending') }}
            </div>
            <div v-else-if="moderationTargetId === rev.id" class="mod-form">
              <input
                v-model="moderationReason"
                data-test="moderation-reason-input"
                type="text"
                :placeholder="t('instructor.evaluations.moderationReasonPlaceholder')"
              />
              <button
                type="button"
                class="btn primary"
                data-test="submit-moderation-btn"
                :disabled="moderationSaving"
                @click="handleModerationSubmit(rev.id)"
              >
                {{ t('instructor.evaluations.moderationSubmit') }}
              </button>
              <button type="button" class="btn secondary" @click="moderationTargetId = ''">
                {{ t('common.cancel') }}
              </button>
            </div>
            <button
              v-else
              type="button"
              class="btn secondary"
              data-test="request-moderation-btn"
              @click="moderationTargetId = rev.id"
            >
              <Flag :size="14" />
              {{ t('instructor.evaluations.requestModeration') }}
            </button>
          </article>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.eval-page {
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

.tabs-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.tab-btn.active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.state,
.banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 20px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
}

.banner {
  color: var(--error);
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.panel-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.panel-card h3 {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--primary);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.span-2 {
  grid-column: span 2;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.field input,
.field select,
.field textarea {
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  font-size: var(--font-size-sm);
}

.skills-box {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: var(--radius);
  background: var(--bg);
  border: 1px solid var(--border);
}

.skills-title {
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.skills-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}

.skill-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--font-size-xs);
}

.skill-field input {
  padding: 7px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
}

.records-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.record-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.record-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.record-sub {
  display: block;
  margin-top: 2px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.score-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
  white-space: nowrap;
}

.record-body,
.practice-note,
.empty-inline {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.practice-note {
  color: var(--primary);
  font-weight: 600;
}

.topic-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.topic-tag {
  padding: 3px 9px;
  border-radius: 8px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  font-size: 0.72rem;
}

.earnings-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.earnings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 14px;
}

.earn-tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.earn-tile span {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.earn-tile strong {
  font-size: 1.15rem;
  color: var(--text);
}

.earn-tile.highlight {
  border-color: var(--primary);
  background: var(--primary-light);
}

.earn-tile.highlight strong {
  color: var(--primary);
}

.mod-pending {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #b45309;
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.mod-form {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.mod-form input {
  flex: 1;
  min-width: 220px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  padding: 9px 14px;
  border-radius: var(--radius);
  border: 1px solid transparent;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.btn.primary {
  background: var(--primary);
  color: #fff;
}

.btn.secondary {
  border-color: var(--border);
  background: var(--card-bg);
  color: var(--text);
}

.btn.danger-outline {
  border-color: rgba(185, 28, 28, 0.35);
  background: transparent;
  color: var(--error);
}

@media (max-width: 760px) {
  .form-grid {
    grid-template-columns: 1fr;
  }

  .span-2 {
    grid-column: span 1;
  }
}

.empty-roster-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.empty-roster-banner .btn {
  margin-inline-start: auto;
  text-decoration: none;
}
</style>
