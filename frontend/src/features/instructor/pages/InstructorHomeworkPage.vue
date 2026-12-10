<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileText,
  Layers,
  LoaderCircle,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-vue-next'

import { formatDate, formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import {
  createHomeworkTemplate,
  createInstructorHomework,
  deleteHomeworkTemplate,
  fetchHomeworkTemplates,
  fetchInstructorHomework,
  fetchInstructorStudents,
  gradeInstructorHomework,
  publishDraftHomework,
  type HomeworkTemplate,
  type InstructorHomeworkItem,
  type InstructorStudentRosterItem,
} from '../api/instructor'

type HomeworkMode = 'inbox' | 'create' | 'templates'
type InboxTab = 'all' | 'needs_grading' | 'published' | 'graded' | 'draft'

const { t, locale } = useI18n()
const route = useRoute()
const toast = useToast()

const activeMode = ref<HomeworkMode>(
  route.query.mode === 'create'
    ? 'create'
    : route.query.mode === 'templates'
      ? 'templates'
      : 'inbox',
)
const inboxTab = ref<InboxTab>('needs_grading')

const homeworkList = ref<InstructorHomeworkItem[]>([])
const students = ref<InstructorStudentRosterItem[]>([])
const templates = ref<HomeworkTemplate[]>([])
const loading = ref(true)
const error = ref('')

// Selected item in split-pane grading inbox
const selectedId = ref<string>('')
const gradeValue = ref<number>(18)
const feedbackDraft = ref('')
const gradingSaving = ref(false)

// Create Homework Form
const defaultDue = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16)
const selectedTemplateId = ref('')
const formStudentId = ref(typeof route.query.studentId === 'string' ? route.query.studentId : '')
const formTitle = ref('')
const formLanguage = ref('english')
const formDueAt = ref(defaultDue)
const formMaxGrade = ref(20)
const formAttachmentName = ref('')
const formInstructions = ref('')
const createSaving = ref(false)

// Template Form
const tplTitle = ref('')
const tplLanguage = ref('english')
const tplMaxGrade = ref(20)
const tplRubric = ref('')
const tplInstructions = ref('')
const tplSaving = ref(false)

const languageChoices = ['english', 'german', 'french', 'arabic', 'turkish', 'spanish', 'italian']

const LEGACY_LANGUAGE_MAP: Record<string, string> = {
  انگلیسی: 'english',
  آلمانی: 'german',
  فرانسوی: 'french',
  عربی: 'arabic',
  'ترکی استانبولی': 'turkish',
  ترکی: 'turkish',
  اسپانیایی: 'spanish',
  ایتالیایی: 'italian',
}

function normalizeLanguageCode(raw?: string | null): string {
  if (!raw) return 'english'
  const trimmed = raw.trim()
  const lower = trimmed.toLowerCase()
  if (languageChoices.includes(lower)) return lower
  return LEGACY_LANGUAGE_MAP[trimmed] ?? trimmed
}

function formatLanguage(raw?: string | null): string {
  const code = normalizeLanguageCode(raw)
  return languageChoices.includes(code) ? t(`profile.languageOptions.${code}`) : raw || '—'
}

const filteredHomework = computed(() => {
  if (inboxTab.value === 'all') return homeworkList.value
  if (inboxTab.value === 'needs_grading') {
    return homeworkList.value.filter(
      (h) => h.status === 'submitted' || h.status === 'late_submitted',
    )
  }
  if (inboxTab.value === 'published') {
    return homeworkList.value.filter((h) => h.status === 'published' || h.status === 'overdue')
  }
  if (inboxTab.value === 'graded') {
    return homeworkList.value.filter(
      (h) => h.status === 'graded' || h.status === 'returned_for_revision',
    )
  }
  return homeworkList.value.filter((h) => h.status === 'draft')
})

const selectedHomework = computed(
  () => homeworkList.value.find((h) => h.id === selectedId.value) ?? null,
)

function selectHomework(item: InstructorHomeworkItem): void {
  selectedId.value = item.id
  gradeValue.value = item.grade ?? Math.round(item.max_grade * 0.9)
  feedbackDraft.value = item.feedback || ''
}

function syncSelection(): void {
  const visible = filteredHomework.value
  if (visible.length === 0) {
    selectedId.value = ''
    return
  }
  if (!visible.some((h) => h.id === selectedId.value)) {
    selectHomework(visible[0])
  }
}

watch(inboxTab, () => {
  syncSelection()
})

watch(
  () => route.query,
  (q) => {
    if (q.mode === 'create' || q.mode === 'templates' || q.mode === 'inbox') {
      activeMode.value = q.mode
    }
    if (typeof q.studentId === 'string' && q.studentId) {
      formStudentId.value = q.studentId
    }
  },
)

async function loadAll(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [hw, roster, tpls] = await Promise.all([
      fetchInstructorHomework(),
      fetchInstructorStudents(),
      fetchHomeworkTemplates(),
    ])
    homeworkList.value = hw
    students.value = roster
    templates.value = tpls
    if (!formStudentId.value && roster.length > 0) {
      formStudentId.value = roster[0].id
    }
    syncSelection()
  } catch {
    error.value = t('errors.action')
  } finally {
    loading.value = false
  }
}

function applyTemplate(templateId: string): void {
  const tpl = templates.value.find((item) => item.id === templateId)
  if (!tpl) return
  formTitle.value = tpl.title
  formLanguage.value = normalizeLanguageCode(tpl.language)
  formMaxGrade.value = tpl.max_grade
  formInstructions.value = tpl.rubric_notes
    ? `${tpl.instructions}\n\n${tpl.rubric_notes}`
    : tpl.instructions
}

function useTemplateInCreator(tpl: HomeworkTemplate): void {
  selectedTemplateId.value = tpl.id
  applyTemplate(tpl.id)
  activeMode.value = 'create'
}

async function handleGrade(action: 'grade' | 'return_for_revision'): Promise<void> {
  const hw = selectedHomework.value
  if (!hw) return
  gradingSaving.value = true
  try {
    const updated = await gradeInstructorHomework(hw.id, {
      grade: Number(gradeValue.value),
      feedback: feedbackDraft.value.trim(),
      action,
    })
    homeworkList.value = homeworkList.value.map((item) =>
      item.id === updated.id ? updated : item,
    )
    selectHomework(updated)
    toast.success(
      action === 'return_for_revision'
        ? t('instructor.homework.messages.returned')
        : t('instructor.homework.messages.graded'),
    )
  } catch {
    toast.error(t('errors.action'))
  } finally {
    gradingSaving.value = false
  }
}

async function handlePublishDraft(homeworkId: string): Promise<void> {
  gradingSaving.value = true
  try {
    const updated = await publishDraftHomework(homeworkId)
    homeworkList.value = homeworkList.value.map((item) =>
      item.id === updated.id ? updated : item,
    )
    selectHomework(updated)
    toast.success(t('instructor.homework.messages.published'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    gradingSaving.value = false
  }
}

async function handleCreateHomework(status: 'draft' | 'published'): Promise<void> {
  if (!formStudentId.value || !formTitle.value.trim() || !formInstructions.value.trim()) {
    toast.error(t('errors.formErrors'))
    return
  }
  createSaving.value = true
  try {
    const created = await createInstructorHomework({
      student_id: formStudentId.value,
      title: formTitle.value.trim(),
      instructions: formInstructions.value.trim(),
      language: formLanguage.value,
      due_at: new Date(formDueAt.value).toISOString(),
      max_grade: Number(formMaxGrade.value) || 20,
      status,
      attachment_name: formAttachmentName.value.trim() || null,
    })
    homeworkList.value = [created, ...homeworkList.value]
    toast.success(t('instructor.homework.messages.created'))
    formTitle.value = ''
    formInstructions.value = ''
    formAttachmentName.value = ''
    selectedTemplateId.value = ''
    activeMode.value = 'inbox'
    inboxTab.value = status === 'draft' ? 'draft' : 'published'
    selectHomework(created)
  } catch {
    toast.error(t('errors.action'))
  } finally {
    createSaving.value = false
  }
}

async function handleCreateTemplate(): Promise<void> {
  if (!tplTitle.value.trim() || !tplInstructions.value.trim()) {
    toast.error(t('errors.formErrors'))
    return
  }
  tplSaving.value = true
  try {
    const created = await createHomeworkTemplate({
      title: tplTitle.value.trim(),
      instructions: tplInstructions.value.trim(),
      language: tplLanguage.value,
      max_grade: Number(tplMaxGrade.value) || 20,
      rubric_notes: tplRubric.value.trim(),
    })
    templates.value = [created, ...templates.value]
    tplTitle.value = ''
    tplInstructions.value = ''
    tplRubric.value = ''
    toast.success(t('instructor.homework.messages.templateSaved'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    tplSaving.value = false
  }
}

async function handleDeleteTemplate(templateId: string): Promise<void> {
  try {
    await deleteHomeworkTemplate(templateId)
    templates.value = templates.value.filter((item) => item.id !== templateId)
    toast.success(t('instructor.homework.messages.templateDeleted'))
  } catch {
    toast.error(t('errors.action'))
  }
}

onMounted(() => {
  void loadAll()
})
</script>

<template>
  <section class="hw-page" data-test="instructor-homework-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('instructor.homework.eyebrow') }}</p>
        <h2>{{ t('instructor.homework.title') }}</h2>
        <p class="subtitle">{{ t('instructor.homework.subtitle') }}</p>
      </div>
    </header>

    <div class="mode-bar" role="tablist">
      <button
        type="button"
        class="mode-btn"
        :class="{ active: activeMode === 'inbox' }"
        data-test="mode-inbox"
        @click="activeMode = 'inbox'"
      >
        <ClipboardList :size="16" />
        {{ t('instructor.homework.modes.inbox') }}
      </button>
      <button
        type="button"
        class="mode-btn"
        :class="{ active: activeMode === 'create' }"
        data-test="mode-create"
        @click="activeMode = 'create'"
      >
        <Plus :size="16" />
        {{ t('instructor.homework.modes.create') }}
      </button>
      <button
        type="button"
        class="mode-btn"
        :class="{ active: activeMode === 'templates' }"
        data-test="mode-templates"
        @click="activeMode = 'templates'"
      >
        <Layers :size="16" />
        {{ t('instructor.homework.modes.templates') }}
      </button>
    </div>

    <p v-if="loading" class="state">
      <LoaderCircle :size="16" class="spin" />
      {{ t('common.loading') }}
    </p>
    <p v-else-if="error" class="banner" role="alert">{{ error }}</p>

    <!-- Mode 1: Split-Pane Grading Inbox -->
    <template v-else-if="activeMode === 'inbox'">
      <div class="tabs-bar">
        <button
          v-for="tabKey in ['needs_grading', 'published', 'graded', 'draft', 'all'] as InboxTab[]"
          :key="tabKey"
          type="button"
          class="tab-btn"
          :class="{ active: inboxTab === tabKey }"
          :data-test="`hw-tab-${tabKey}`"
          @click="inboxTab = tabKey"
        >
          {{ t(`instructor.homework.tabs.${tabKey}`) }}
        </button>
      </div>

      <div v-if="filteredHomework.length === 0" class="empty-card" data-test="hw-inbox-empty">
        <BookOpen :size="26" />
        <p>{{ t('instructor.homework.inboxEmpty') }}</p>
      </div>

      <div v-else class="split-inbox">
        <div class="hw-list">
          <button
            v-for="hw in filteredHomework"
            :key="hw.id"
            type="button"
            class="hw-list-card"
            :class="{ selected: hw.id === selectedId }"
            data-test="hw-list-item"
            @click="selectHomework(hw)"
          >
            <div class="hw-list-top">
              <strong>{{ hw.title }}</strong>
              <span class="status-badge" :class="hw.status">
                {{ t(`instructor.homework.status.${hw.status}`) }}
              </span>
            </div>
            <p class="hw-list-meta">
              {{ hw.student_name }} · {{ formatLanguage(hw.language) }}
            </p>
            <p class="hw-list-due">
              {{ t('student.homework.dueAt', { date: formatDate(hw.due_at, locale) }) }}
            </p>
          </button>
        </div>

        <div class="hw-detail-pane" data-test="hw-detail-pane">
          <p v-if="!selectedHomework" class="empty-inline">
            {{ t('instructor.homework.selectPrompt') }}
          </p>

          <template v-else>
            <div class="detail-head">
              <div>
                <h3>{{ selectedHomework.title }}</h3>
                <p class="detail-sub">
                  {{ selectedHomework.student_name }} ·
                  {{ t(`instructor.homework.status.${selectedHomework.status}`) }}
                </p>
              </div>
              <span v-if="selectedHomework.grade !== null" class="grade-pill">
                {{
                  t('student.homework.gradeLabel', {
                    grade: formatNumber(selectedHomework.grade, locale),
                    max: formatNumber(selectedHomework.max_grade, locale),
                  })
                }}
              </span>
            </div>

            <div class="instruction-box">
              <strong>{{ t('student.homework.instructionsTitle') }}</strong>
              <p>{{ selectedHomework.instructions }}</p>
              <span v-if="selectedHomework.attachment_name" class="file-chip">
                <FileText :size="14" />
                {{ selectedHomework.attachment_name }}
              </span>
            </div>

            <div class="submission-box">
              <strong>{{ t('instructor.homework.submissionBox') }}</strong>
              <p v-if="selectedHomework.submission_text">
                {{ selectedHomework.submission_text }}
              </p>
              <p v-else class="empty-inline">
                {{ t('instructor.homework.noSubmissionYet') }}
              </p>
              <span v-if="selectedHomework.submission_file_name" class="file-chip">
                <FileText :size="14" />
                {{
                  t('instructor.homework.attachedFile', {
                    name: selectedHomework.submission_file_name,
                  })
                }}
              </span>
            </div>

            <div v-if="selectedHomework.status === 'draft'" class="detail-actions">
              <button
                type="button"
                class="btn primary"
                data-test="publish-draft-btn"
                :disabled="gradingSaving"
                @click="handlePublishDraft(selectedHomework.id)"
              >
                <Send :size="15" />
                {{ t('instructor.homework.publishDraft') }}
              </button>
            </div>

            <form
              v-else-if="
                selectedHomework.status === 'submitted' ||
                selectedHomework.status === 'late_submitted' ||
                selectedHomework.status === 'graded' ||
                selectedHomework.status === 'returned_for_revision'
              "
              class="grading-form"
              @submit.prevent="handleGrade('grade')"
            >
              <label class="field">
                <span>
                  {{
                    t('instructor.homework.gradeLabel', {
                      max: formatNumber(selectedHomework.max_grade, locale),
                    })
                  }}
                </span>
                <input
                  v-model.number="gradeValue"
                  data-test="grade-input"
                  type="number"
                  min="0"
                  :max="selectedHomework.max_grade"
                  step="0.5"
                />
              </label>

              <label class="field">
                <span>{{ t('instructor.homework.feedbackLabel') }}</span>
                <textarea
                  v-model="feedbackDraft"
                  data-test="feedback-input"
                  rows="4"
                  :placeholder="t('instructor.homework.feedbackPlaceholder')"
                ></textarea>
              </label>

              <div class="detail-actions">
                <button
                  type="submit"
                  class="btn primary"
                  data-test="save-grade-btn"
                  :disabled="gradingSaving"
                >
                  <CheckCircle2 :size="15" />
                  {{ t('instructor.homework.saveGrade') }}
                </button>
                <button
                  type="button"
                  class="btn secondary"
                  data-test="return-revision-btn"
                  :disabled="gradingSaving"
                  @click="handleGrade('return_for_revision')"
                >
                  <RotateCcw :size="15" />
                  {{ t('instructor.homework.returnRevision') }}
                </button>
              </div>
            </form>
          </template>
        </div>
      </div>
    </template>

    <!-- Mode 2: Create New Homework -->
    <section v-else-if="activeMode === 'create'" class="card-panel" data-test="hw-create-form">
      <h3>{{ t('instructor.homework.createForm.title') }}</h3>

      <div class="form-grid">
        <label v-if="templates.length > 0" class="field span-2">
          <span>{{ t('instructor.homework.createForm.applyTemplate') }}</span>
          <select
            v-model="selectedTemplateId"
            data-test="apply-template-select"
            @change="applyTemplate(selectedTemplateId)"
          >
            <option value="">{{ t('common.emptyValue') }}</option>
            <option v-for="tpl in templates" :key="tpl.id" :value="tpl.id">
              {{ tpl.title }}
            </option>
          </select>
        </label>

        <label class="field">
          <span>{{ t('instructor.homework.createForm.selectStudent') }}</span>
          <select v-model="formStudentId" data-test="hw-student-select">
            <option v-for="s in students" :key="s.id" :value="s.id">
              {{ s.full_name }}
            </option>
          </select>
        </label>

        <label class="field">
          <span>{{ t('instructor.homework.createForm.hwTitle') }}</span>
          <input
            v-model="formTitle"
            data-test="hw-title-input"
            type="text"
            :placeholder="t('instructor.homework.createForm.hwTitlePlaceholder')"
          />
        </label>

        <label class="field">
          <span>{{ t('instructor.homework.createForm.language') }}</span>
          <select v-model="formLanguage">
            <option v-for="lang in languageChoices" :key="lang" :value="lang">
              {{ t(`profile.languageOptions.${lang}`) }}
            </option>
          </select>
        </label>

        <label class="field">
          <span>{{ t('instructor.homework.createForm.dueAt') }}</span>
          <input v-model="formDueAt" type="datetime-local" />
        </label>

        <label class="field">
          <span>{{ t('instructor.homework.createForm.maxGrade') }}</span>
          <input v-model.number="formMaxGrade" type="number" min="1" max="100" />
        </label>

        <label class="field">
          <span>{{ t('instructor.homework.createForm.attachment') }}</span>
          <input v-model="formAttachmentName" type="text" placeholder="worksheet.pdf" />
        </label>

        <label class="field span-2">
          <span>{{ t('instructor.homework.createForm.instructions') }}</span>
          <textarea
            v-model="formInstructions"
            data-test="hw-instructions-input"
            rows="4"
            :placeholder="t('instructor.homework.createForm.instructionsPlaceholder')"
          ></textarea>
        </label>
      </div>

      <div class="detail-actions">
        <button
          type="button"
          class="btn secondary"
          data-test="save-hw-draft-btn"
          :disabled="createSaving"
          @click="handleCreateHomework('draft')"
        >
          {{ t('instructor.homework.createForm.saveAsDraft') }}
        </button>
        <button
          type="button"
          class="btn primary"
          data-test="publish-hw-btn"
          :disabled="createSaving"
          @click="handleCreateHomework('published')"
        >
          <Send :size="15" />
          {{ t('instructor.homework.createForm.publishNow') }}
        </button>
      </div>
    </section>

    <!-- Mode 3: Homework Templates & Rubrics -->
    <section v-else class="templates-layout" data-test="hw-templates-panel">
      <div class="card-panel">
        <h3>{{ t('instructor.homework.templatesPanel.newTitle') }}</h3>
        <form class="form-grid" @submit.prevent="handleCreateTemplate">
          <label class="field">
            <span>{{ t('instructor.homework.createForm.hwTitle') }}</span>
            <input
              v-model="tplTitle"
              data-test="tpl-title-input"
              type="text"
              :placeholder="t('instructor.homework.createForm.hwTitlePlaceholder')"
            />
          </label>
          <label class="field">
            <span>{{ t('instructor.homework.createForm.language') }}</span>
            <select v-model="tplLanguage">
              <option v-for="lang in languageChoices" :key="lang" :value="lang">
                {{ t(`profile.languageOptions.${lang}`) }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>{{ t('instructor.homework.createForm.maxGrade') }}</span>
            <input v-model.number="tplMaxGrade" type="number" min="1" max="100" />
          </label>
          <label class="field">
            <span>{{ t('instructor.homework.templatesPanel.rubricLabel') }}</span>
            <input
              v-model="tplRubric"
              data-test="tpl-rubric-input"
              type="text"
              :placeholder="t('instructor.homework.templatesPanel.rubricPlaceholder')"
            />
          </label>
          <label class="field span-2">
            <span>{{ t('instructor.homework.createForm.instructions') }}</span>
            <textarea
              v-model="tplInstructions"
              data-test="tpl-instructions-input"
              rows="3"
              :placeholder="t('instructor.homework.createForm.instructionsPlaceholder')"
            ></textarea>
          </label>
          <div class="span-2">
            <button
              type="submit"
              class="btn primary"
              data-test="save-template-btn"
              :disabled="tplSaving"
            >
              <Plus :size="15" />
              {{ t('instructor.homework.templatesPanel.saveTemplate') }}
            </button>
          </div>
        </form>
      </div>

      <div v-if="templates.length === 0" class="empty-card">
        <p>{{ t('instructor.homework.templatesPanel.empty') }}</p>
      </div>
      <div v-else class="tpl-grid">
        <article v-for="tpl in templates" :key="tpl.id" class="tpl-card" data-test="template-card">
          <div class="tpl-head">
            <strong>{{ tpl.title }}</strong>
            <span class="status-badge">{{ formatLanguage(tpl.language) }}</span>
          </div>
          <p class="tpl-body">{{ tpl.instructions }}</p>
          <p v-if="tpl.rubric_notes" class="tpl-rubric">{{ tpl.rubric_notes }}</p>
          <div class="detail-actions">
            <button
              type="button"
              class="btn primary"
              data-test="use-template-btn"
              @click="useTemplateInCreator(tpl)"
            >
              {{ t('instructor.homework.templatesPanel.useTemplate') }}
            </button>
            <button
              type="button"
              class="btn danger-outline"
              data-test="delete-template-btn"
              @click="handleDeleteTemplate(tpl.id)"
            >
              <Trash2 :size="14" />
              {{ t('instructor.homework.templatesPanel.deleteTemplate') }}
            </button>
          </div>
        </article>
      </div>
    </section>
  </section>
</template>

<style scoped>
.hw-page {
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

.mode-bar,
.tabs-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.mode-btn,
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

.mode-btn.active,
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

.empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 40px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  color: var(--text-muted);
}

.split-inbox {
  display: grid;
  grid-template-columns: minmax(260px, 360px) 1fr;
  gap: 18px;
  align-items: start;
}

.hw-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hw-list-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card-bg);
  text-align: start;
  cursor: pointer;
}

.hw-list-card.selected {
  border-color: var(--primary);
  box-shadow: 0 0 0 2px rgba(31, 111, 92, 0.16);
}

.hw-list-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.hw-list-meta,
.hw-list-due {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.status-badge {
  padding: 2px 8px;
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-muted);
  font-size: 0.72rem;
  font-weight: 700;
  white-space: nowrap;
}

.status-badge.submitted,
.status-badge.late_submitted {
  background: rgba(217, 119, 6, 0.14);
  color: #b45309;
}

.status-badge.graded {
  background: rgba(22, 163, 74, 0.12);
  color: var(--success);
}

.hw-detail-pane,
.card-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.card-panel h3,
.detail-head h3 {
  margin: 0;
  color: var(--primary);
}

.detail-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.detail-sub {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.grade-pill {
  padding: 5px 12px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.instruction-box,
.submission-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: var(--radius);
  background: var(--bg);
  border: 1px solid var(--border);
}

.instruction-box p,
.submission-box p {
  margin: 0;
  font-size: var(--font-size-sm);
  white-space: pre-line;
}

.file-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  font-size: var(--font-size-xs);
}

.grading-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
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

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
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
  background: var(--bg);
  color: var(--text);
}

.btn.danger-outline {
  border-color: rgba(185, 28, 28, 0.35);
  background: transparent;
  color: var(--error);
}

.templates-layout {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.tpl-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 14px;
}

.tpl-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.tpl-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.tpl-body,
.tpl-rubric,
.empty-inline {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.tpl-rubric {
  color: var(--primary);
  font-weight: 600;
}

@media (max-width: 900px) {
  .split-inbox,
  .form-grid {
    grid-template-columns: 1fr;
  }

  .span-2 {
    grid-column: span 1;
  }
}
</style>
