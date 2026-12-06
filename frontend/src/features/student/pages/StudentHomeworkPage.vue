<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  LoaderCircle,
  Paperclip,
  Send,
  Star,
  X,
} from 'lucide-vue-next'

import { formatDate, formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import {
  fetchStudentHomework,
  submitHomework,
  type HomeworkStatus,
  type StudentHomework,
} from '../api/student'

type FilterTab = 'all' | 'pending' | 'submitted' | 'graded' | 'overdue'

const { t, locale } = useI18n()
const toast = useToast()

const items = ref<StudentHomework[]>([])
const loading = ref(true)
const error = ref('')
const activeTab = ref<FilterTab>('all')
const selectedHomework = ref<StudentHomework | null>(null)
const answerText = ref('')
const attachedFileName = ref<string | null>(null)
const submitting = ref(false)

const counts = computed(() => ({
  all: items.value.length,
  pending: items.value.filter(
    (i) => i.status === 'published' || i.status === 'returned_for_revision',
  ).length,
  submitted: items.value.filter((i) => i.status === 'submitted' || i.status === 'late_submitted')
    .length,
  graded: items.value.filter((i) => i.status === 'graded').length,
  overdue: items.value.filter((i) => i.status === 'overdue').length,
}))

const filteredItems = computed(() => {
  if (activeTab.value === 'all') return items.value
  if (activeTab.value === 'pending') {
    return items.value.filter(
      (i) => i.status === 'published' || i.status === 'returned_for_revision',
    )
  }
  if (activeTab.value === 'submitted') {
    return items.value.filter((i) => i.status === 'submitted' || i.status === 'late_submitted')
  }
  if (activeTab.value === 'graded') return items.value.filter((i) => i.status === 'graded')
  return items.value.filter((i) => i.status === 'overdue')
})

function statusClass(status: HomeworkStatus): string {
  if (status === 'graded') return 'is-graded'
  if (status === 'submitted' || status === 'late_submitted') return 'is-submitted'
  if (status === 'overdue') return 'is-overdue'
  return 'is-pending'
}

function openHomework(item: StudentHomework): void {
  selectedHomework.value = item
  answerText.value = item.submission_text || ''
  attachedFileName.value = item.submission_file_name
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  attachedFileName.value = file ? file.name : null
}

async function handleSubmit(): Promise<void> {
  if (!selectedHomework.value || !answerText.value.trim()) return
  submitting.value = true
  try {
    const updated = await submitHomework(selectedHomework.value.id, {
      submission_text: answerText.value.trim(),
      file_name: attachedFileName.value,
    })
    items.value = items.value.map((i) => (i.id === updated.id ? updated : i))
    selectedHomework.value = updated
    toast.success(t('student.homework.submittedSuccess'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    submitting.value = false
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    items.value = await fetchStudentHomework()
  } catch {
    error.value = t('errors.action')
  } finally {
    loading.value = false
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape' && selectedHomework.value) {
    selectedHomework.value = null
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
  <section class="homework-page" data-test="student-homework-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('student.homework.eyebrow') }}</p>
        <h2>{{ t('student.homework.title') }}</h2>
        <p class="subtitle">{{ t('student.homework.subtitle') }}</p>
      </div>
    </header>

    <div class="tabs-bar" role="tablist">
      <button
        v-for="tab in (['all', 'pending', 'submitted', 'graded', 'overdue'] as FilterTab[])"
        :key="tab"
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === tab }"
        :data-test="`hw-tab-${tab}`"
        @click="activeTab = tab"
      >
        {{ t(`student.homework.tabs.${tab}`) }}
        <span class="tab-count">{{ formatNumber(counts[tab], locale) }}</span>
      </button>
    </div>

    <p v-if="loading" class="state">
      <LoaderCircle :size="16" class="spin" />
      {{ t('common.loading') }}
    </p>

    <p v-else-if="error" class="banner" role="alert">{{ error }}</p>

    <div v-else-if="filteredItems.length === 0" class="empty-card" data-test="homework-empty">
      <BookOpen :size="24" />
      <p>{{ t('student.homework.empty') }}</p>
    </div>

    <div v-else class="homework-list">
      <article
        v-for="hw in filteredItems"
        :key="hw.id"
        class="hw-card"
        data-test="homework-card"
      >
        <div class="hw-main">
          <div class="hw-title-row">
            <strong>{{ hw.title }}</strong>
            <span class="status-pill" :class="statusClass(hw.status)">
              {{ t(`student.homework.status.${hw.status}`) }}
            </span>
          </div>
          <div class="hw-meta">
            <span>{{ hw.instructor_name }}</span>
            <span>{{ hw.language }}</span>
            <span>
              <Clock :size="13" />
              {{ t('student.homework.dueAt', { date: formatDate(hw.due_at, locale) }) }}
            </span>
          </div>
          <p class="hw-desc">{{ hw.instructions }}</p>
        </div>

        <div class="hw-side">
          <span v-if="hw.grade !== null" class="grade-pill">
            <Star :size="14" />
            {{
              t('student.homework.gradeLabel', {
                grade: formatNumber(hw.grade, locale),
                max: formatNumber(hw.max_grade, locale),
              })
            }}
          </span>
          <button
            type="button"
            class="primary-btn"
            data-test="open-homework-btn"
            @click="openHomework(hw)"
          >
            {{ t('student.homework.openDetail') }}
          </button>
        </div>
      </article>
    </div>

    <!-- Detail & Submission Modal -->
    <div v-if="selectedHomework" class="modal-backdrop" @click.self="selectedHomework = null">
      <div
        class="modal-card"
        role="dialog"
        aria-modal="true"
        :aria-label="selectedHomework.title"
        data-test="homework-modal"
      >
        <header class="modal-header">
          <h3>{{ selectedHomework.title }}</h3>
          <button
            type="button"
            class="icon-close"
            :aria-label="t('common.close')"
            @click="selectedHomework = null"
          >
            <X :size="18" />
          </button>
        </header>

        <div class="detail-box">
          <strong>{{ t('student.homework.instructionsTitle') }}</strong>
          <p>{{ selectedHomework.instructions }}</p>
          <span v-if="selectedHomework.attachment_name" class="attachment-chip">
            <FileText :size="14" />
            {{ t('student.homework.attachmentLabel') }}: {{ selectedHomework.attachment_name }}
          </span>
        </div>

        <div
          v-if="
            selectedHomework.status === 'graded' ||
            selectedHomework.status === 'returned_for_revision'
          "
          class="feedback-box"
          :class="{ 'is-revision': selectedHomework.status === 'returned_for_revision' }"
          data-test="homework-feedback-box"
        >
          <div class="feedback-head">
            <AlertTriangle v-if="selectedHomework.status === 'returned_for_revision'" :size="18" />
            <CheckCircle2 v-else :size="18" />
            <strong>
              {{
                selectedHomework.status === 'returned_for_revision'
                  ? t('student.homework.status.returned_for_revision')
                  : t('student.homework.gradeLabel', {
                      grade: formatNumber(selectedHomework.grade ?? 0, locale),
                      max: formatNumber(selectedHomework.max_grade, locale),
                    })
              }}
            </strong>
          </div>
          <p class="feedback-label">
            {{
              selectedHomework.status === 'returned_for_revision'
                ? t('student.homework.revisionFeedbackTitle')
                : t('student.homework.feedbackTitle')
            }}
          </p>
          <p>{{ selectedHomework.feedback }}</p>
        </div>

        <p v-if="selectedHomework.status === 'overdue'" class="late-banner">
          <AlertTriangle :size="15" />
          {{ t('student.homework.lateNotice') }}
        </p>

        <form class="submit-form" @submit.prevent="handleSubmit">
          <label class="field-col">
            <span>{{ t('student.homework.answerLabel') }}</span>
            <textarea
              v-model="answerText"
              rows="5"
              :readonly="selectedHomework.status === 'graded'"
              :placeholder="t('student.homework.answerPlaceholder')"
              data-test="homework-answer-input"
            ></textarea>
          </label>

          <label v-if="selectedHomework.status !== 'graded'" class="file-row">
            <Paperclip :size="15" />
            <span>{{ attachedFileName || t('student.homework.fileLabel') }}</span>
            <input type="file" @change="onFileChange" />
          </label>

          <div v-if="selectedHomework.status !== 'graded'" class="modal-footer">
            <button
              type="submit"
              class="primary-btn"
              :disabled="submitting || answerText.trim().length === 0"
              data-test="submit-homework-btn"
            >
              <Send :size="15" />
              {{ t('student.homework.submitBtn') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>

<style scoped>
.homework-page {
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
  gap: 8px;
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--card-bg);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.tab-btn.is-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.tab-count {
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.08);
  font-size: 11px;
}

.tab-btn.is-active .tab-count {
  background: rgba(255, 255, 255, 0.22);
}

.homework-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hw-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  flex-wrap: wrap;
  padding: 20px 22px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.hw-main {
  flex: 1 1 360px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.hw-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.status-pill {
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.status-pill.is-pending {
  background: #fef3c7;
  color: #92400e;
}

.status-pill.is-submitted {
  background: var(--primary-light);
  color: var(--primary);
}

.status-pill.is-graded {
  background: #dcfce7;
  color: #166534;
}

.status-pill.is-overdue {
  background: #fee2e2;
  color: #991b1b;
}

.hw-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.hw-meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.hw-desc {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  line-height: 1.8;
}

.hw-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.grade-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  background: #dcfce7;
  color: #166534;
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.primary-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
  border: 1px solid var(--primary);
  border-radius: var(--radius);
  background: var(--primary);
  color: #fff;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.primary-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 36px;
  background: var(--card-bg);
  border: 1px dashed var(--border);
  border-radius: var(--radius-lg);
  color: var(--text-muted);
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

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.52);
}

.modal-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(620px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  padding: 24px;
  border-radius: var(--radius-lg);
  background: var(--card-bg);
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.24);
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.modal-header h3 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.icon-close {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--bg);
  cursor: pointer;
}

.detail-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: var(--radius);
  background: var(--bg);
  font-size: var(--font-size-xs);
  line-height: 1.8;
}

.detail-box p {
  margin: 0;
  color: var(--text-muted);
}

.attachment-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-weight: 600;
}

.feedback-box {
  padding: 14px 16px;
  border: 1px solid rgba(22, 163, 74, 0.35);
  border-radius: var(--radius);
  background: #f0fdf4;
  color: #166534;
  font-size: var(--font-size-xs);
}

.feedback-box.is-revision {
  border-color: rgba(217, 119, 6, 0.35);
  background: #fffbeb;
  color: #92400e;
}

.feedback-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.feedback-label {
  margin: 0 0 2px;
  font-weight: 700;
}

.feedback-box p:last-child {
  margin: 0;
  line-height: 1.7;
}

.late-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: #fef3c7;
  color: #92400e;
  font-size: var(--font-size-xs);
}

.submit-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.field-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.field-col textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  line-height: 1.8;
}

.file-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  padding: 8px 14px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.file-row input {
  display: none;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
}
</style>
