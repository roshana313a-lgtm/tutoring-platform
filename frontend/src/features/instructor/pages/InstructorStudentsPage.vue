<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import {
  AlertCircle,
  BookOpen,
  CalendarCheck,
  LoaderCircle,
  MessageSquare,
  Save,
  Search,
  Send,
  Users,
  X,
} from 'lucide-vue-next'

import { formatDate, formatNumber } from '../../../i18n/format'
import { resolveMediaUrl } from '../../../shared/api/media'
import { useToast } from '../../../shared/ui/useToast'
import {
  fetchInstructorStudents,
  fetchStudentMessages,
  saveStudentPrivateNote,
  sendStudentMessage,
  type ClassMessage,
  type InstructorStudentRosterItem,
} from '../api/instructor'

const { t, locale } = useI18n()
const router = useRouter()
const toast = useToast()

const students = ref<InstructorStudentRosterItem[]>([])
const loading = ref(true)
const error = ref('')
const searchQuery = ref('')

// Selected Student Dossier
const selectedStudent = ref<InstructorStudentRosterItem | null>(null)
const privateNoteDraft = ref('')
const noteSaving = ref(false)
const messages = ref<ClassMessage[]>([])
const messagesLoading = ref(false)
const messageDraft = ref('')
const messageSending = ref(false)

const filteredStudents = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return students.value
  return students.value.filter(
    (s) =>
      s.full_name.toLowerCase().includes(q) ||
      s.learning_goal.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q),
  )
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    students.value = await fetchInstructorStudents()
  } catch {
    error.value = t('errors.action')
  } finally {
    loading.value = false
  }
}

async function openDossier(student: InstructorStudentRosterItem): Promise<void> {
  selectedStudent.value = student
  privateNoteDraft.value = student.private_note
  messageDraft.value = ''
  messagesLoading.value = true
  try {
    messages.value = await fetchStudentMessages(student.id)
  } catch {
    messages.value = []
  } finally {
    messagesLoading.value = false
  }
}

async function handleSaveNote(): Promise<void> {
  if (!selectedStudent.value) return
  noteSaving.value = true
  try {
    const res = await saveStudentPrivateNote(selectedStudent.value.id, privateNoteDraft.value)
    students.value = students.value.map((s) =>
      s.id === res.student_id ? { ...s, private_note: res.private_note } : s,
    )
    selectedStudent.value = { ...selectedStudent.value, private_note: res.private_note }
    toast.success(t('instructor.students.dossier.noteSaved'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    noteSaving.value = false
  }
}

async function handleSendMessage(): Promise<void> {
  if (!selectedStudent.value || !messageDraft.value.trim()) return
  messageSending.value = true
  try {
    const msg = await sendStudentMessage(selectedStudent.value.id, messageDraft.value.trim())
    messages.value = [...messages.value, msg]
    messageDraft.value = ''
    toast.success(t('instructor.students.dossier.messageSent'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    messageSending.value = false
  }
}

function goAssignHomework(studentId: string): void {
  selectedStudent.value = null
  void router.push({ name: 'dashboard-homework-new', query: { studentId, mode: 'create' } })
}

function goEvaluate(studentId: string): void {
  selectedStudent.value = null
  void router.push({ name: 'dashboard-evaluations', query: { studentId } })
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape' && selectedStudent.value) {
    selectedStudent.value = null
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
  <section class="students-page" data-test="instructor-students-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('instructor.students.eyebrow') }}</p>
        <h2>{{ t('instructor.students.title') }}</h2>
        <p class="subtitle">{{ t('instructor.students.subtitle') }}</p>
      </div>
      <div class="search-box">
        <Search :size="16" class="search-ico" />
        <input
          v-model="searchQuery"
          data-test="student-search-input"
          type="search"
          :placeholder="t('instructor.students.searchPlaceholder')"
        />
      </div>
    </header>

    <p v-if="loading" class="state">
      <LoaderCircle :size="16" class="spin" />
      {{ t('common.loading') }}
    </p>
    <p v-else-if="error" class="banner" role="alert">{{ error }}</p>

    <div v-else-if="filteredStudents.length === 0" class="empty-card" data-test="students-empty">
      <Users :size="26" />
      <p>{{ t('instructor.students.empty') }}</p>
    </div>

    <div v-else class="roster-grid">
      <article
        v-for="student in filteredStudents"
        :key="student.id"
        class="student-card"
        data-test="student-roster-card"
      >
        <div class="card-top">
          <span class="avatar">
            <img v-if="student.avatar_url" :src="resolveMediaUrl(student.avatar_url)" :alt="student.full_name" />
            <span v-else>{{ student.full_name.charAt(0) }}</span>
          </span>
          <div class="card-head">
            <strong>{{ student.full_name }}</strong>
            <span class="email">{{ student.email }}</span>
          </div>
          <span class="cefr-badge">{{ student.cefr_level }}</span>
        </div>

        <p v-if="student.learning_goal" class="goal">{{ student.learning_goal }}</p>

        <div class="metrics-row">
          <span>
            <CalendarCheck :size="14" />
            {{ t('instructor.students.completedCount', { count: formatNumber(student.completed_classes, locale) }) }}
          </span>
          <span>
            {{ t('instructor.students.upcomingCount', { count: formatNumber(student.upcoming_classes, locale) }) }}
          </span>
          <span>
            {{
              student.average_score !== null
                ? t('instructor.students.avgScore', { score: formatNumber(student.average_score, locale) })
                : t('instructor.students.noScore')
            }}
          </span>
        </div>

        <div class="card-foot">
          <span v-if="student.active_weak_areas > 0" class="weak-pill">
            <AlertCircle :size="13" />
            {{ t('instructor.students.weakAreasBadge', { count: formatNumber(student.active_weak_areas, locale) }) }}
          </span>
          <button
            type="button"
            class="open-btn"
            data-test="open-dossier-btn"
            @click="openDossier(student)"
          >
            <MessageSquare :size="14" />
            {{ t('instructor.students.openDossier') }}
          </button>
        </div>
      </article>
    </div>

    <!-- Student Dossier & Messaging Modal -->
    <div v-if="selectedStudent" class="modal-backdrop" @click.self="selectedStudent = null">
      <div
        class="dossier-modal"
        role="dialog"
        aria-modal="true"
        :aria-label="t('instructor.students.dossier.title', { name: selectedStudent.full_name })"
        data-test="student-dossier-modal"
      >
        <header class="modal-header">
          <div>
            <h3>{{ t('instructor.students.dossier.title', { name: selectedStudent.full_name }) }}</h3>
            <p class="modal-sub">
              {{ t('instructor.students.dossier.level') }}:
              {{ t(`profile.levels.${selectedStudent.current_level}`) }} ({{ selectedStudent.cefr_level }})
            </p>
          </div>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="selectedStudent = null"
          >
            <X :size="18" />
          </button>
        </header>

        <div class="quick-actions-row">
          <button type="button" class="btn secondary" @click="goAssignHomework(selectedStudent.id)">
            <BookOpen :size="15" />
            {{ t('instructor.students.dossier.quickHw') }}
          </button>
          <button type="button" class="btn secondary" @click="goEvaluate(selectedStudent.id)">
            {{ t('instructor.students.dossier.quickEval') }}
          </button>
        </div>

        <section class="dossier-section">
          <label class="field">
            <span class="section-label">{{ t('instructor.students.dossier.privateNoteTitle') }}</span>
            <textarea
              v-model="privateNoteDraft"
              data-test="private-note-input"
              rows="3"
              :placeholder="t('instructor.students.dossier.privateNotePlaceholder')"
            ></textarea>
          </label>
          <button
            type="button"
            class="btn primary"
            data-test="save-note-btn"
            :disabled="noteSaving"
            @click="handleSaveNote"
          >
            <Save :size="15" />
            {{ t('instructor.students.dossier.saveNote') }}
          </button>
        </section>

        <section class="dossier-section">
          <span class="section-label">{{ t('instructor.students.dossier.messagesTitle') }}</span>
          <div class="messages-box" data-test="messages-thread">
            <p v-if="messagesLoading" class="empty-inline">{{ t('common.loading') }}</p>
            <p v-else-if="messages.length === 0" class="empty-inline">
              {{ t('instructor.students.dossier.messagesEmpty') }}
            </p>
            <div
              v-for="msg in messages"
              :key="msg.id"
              class="msg-bubble"
              :class="msg.sender_role === 'instructor' ? 'is-mine' : 'is-student'"
            >
              <p>{{ msg.body }}</p>
              <span>{{ formatDate(msg.created_at, locale) }}</span>
            </div>
          </div>

          <form class="msg-form" @submit.prevent="handleSendMessage">
            <input
              v-model="messageDraft"
              data-test="message-input"
              type="text"
              :placeholder="t('instructor.students.dossier.messagePlaceholder')"
            />
            <button
              type="submit"
              class="btn primary"
              data-test="send-message-btn"
              :disabled="messageSending || !messageDraft.trim()"
            >
              <Send :size="15" />
              {{ t('instructor.students.dossier.sendMessage') }}
            </button>
          </form>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.students-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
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

.search-box {
  position: relative;
  min-width: 240px;
}

.search-ico {
  position: absolute;
  top: 50%;
  right: 12px;
  transform: translateY(-50%);
  color: var(--text-muted);
}

html[dir='ltr'] .search-ico {
  right: auto;
  left: 12px;
}

.search-box input {
  width: 100%;
  padding: 10px 36px 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

html[dir='ltr'] .search-box input {
  padding: 10px 12px 10px 36px;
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

.roster-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 18px;
}

.student-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px 22px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.card-top {
  display: flex;
  align-items: center;
  gap: 12px;
}

.avatar {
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

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.card-head {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.email {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.cefr-badge {
  margin-inline-start: auto;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.goal {
  margin: 0;
  color: var(--text);
  font-size: var(--font-size-xs);
}

.metrics-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.metrics-row span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

.weak-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(185, 28, 28, 0.08);
  color: var(--error);
  font-size: 0.72rem;
  font-weight: 700;
}

.open-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-inline-start: auto;
  padding: 8px 14px;
  border: 0;
  border-radius: var(--radius);
  background: var(--primary);
  color: #fff;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.55);
}

.dossier-modal {
  width: 100%;
  max-width: 640px;
  max-height: 90vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px;
  border-radius: var(--radius-lg);
  background: var(--card-bg);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.modal-header h3 {
  margin: 0;
  color: var(--primary);
}

.modal-sub {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.close-btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--bg);
  cursor: pointer;
}

.quick-actions-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.dossier-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.section-label {
  display: block;
  font-size: var(--font-size-xs);
  font-weight: 700;
  color: var(--text);
}

.field textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  font-size: var(--font-size-sm);
}

.messages-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 220px;
  overflow-y: auto;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.msg-bubble {
  max-width: 85%;
  padding: 9px 12px;
  border-radius: var(--radius);
  font-size: var(--font-size-xs);
}

.msg-bubble p {
  margin: 0 0 4px;
}

.msg-bubble span {
  font-size: 0.68rem;
  opacity: 0.75;
}

.msg-bubble.is-mine {
  align-self: flex-start;
  background: var(--primary);
  color: #fff;
}

.msg-bubble.is-student {
  align-self: flex-end;
  background: var(--card-bg);
  border: 1px solid var(--border);
  color: var(--text);
}

.msg-form {
  display: flex;
  gap: 8px;
}

.msg-form input {
  flex: 1;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 14px;
  border-radius: var(--radius);
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
  border: 1px solid transparent;
}

.btn.primary {
  background: var(--primary);
  color: #fff;
  align-self: flex-start;
}

.btn.secondary {
  border-color: var(--border);
  background: var(--bg);
  color: var(--text);
}

.empty-inline {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}
</style>
