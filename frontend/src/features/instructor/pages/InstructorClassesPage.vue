<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FileText,
  FolderPlus,
  LoaderCircle,
  Mic,
  MicOff,
  Trash2,
  UserCheck,
  Video,
  VideoOff,
  Wifi,
  X,
} from 'lucide-vue-next'

import { formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import { useAuthStore } from '../../auth/stores/useAuthStore'
import type { AvailabilitySlot } from '../../instructors/api/instructors'
import {
  cancelInstructorBooking,
  completeInstructorSession,
  createInstructorSlot,
  createInstructorTimeOff,
  deleteInstructorSlot,
  deleteInstructorTimeOff,
  fetchInstructorBookings,
  fetchInstructorSlots,
  fetchInstructorTimeOff,
  publishBookingMaterial,
  updateBookingAttendance,
  type InstructorBooking,
  type TimeOffBlock,
} from '../api/instructor'

type ClassesTab = 'upcoming' | 'completed' | 'cancelled' | 'availability'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()

const activeTab = ref<ClassesTab>(
  route.query.tab === 'availability' ? 'availability' : 'upcoming',
)
const bookings = ref<InstructorBooking[]>([])
const slots = ref<AvailabilitySlot[]>([])
const timeOffBlocks = ref<TimeOffBlock[]>([])
const loading = ref(true)
const error = ref('')

// Pre-join + Live classroom modal
const preJoinTarget = ref<InstructorBooking | null>(null)
const deviceCheckState = ref<'checking' | 'ready' | 'fallback'>('checking')
const liveTarget = ref<InstructorBooking | null>(null)
const micEnabled = ref(true)
const camEnabled = ref(true)
const sessionPrivateNote = ref('')

// Post-session quick flow (Attendance + Dispute Resolution + Complete)
const postModalTarget = ref<InstructorBooking | null>(null)
const attendanceValue = ref<'present' | 'late' | 'absent' | 'excused'>('present')
const postSaving = ref(false)

// Materials & Recording modal
const materialsTarget = ref<InstructorBooking | null>(null)
const materialTitle = ref('')
const materialKind = ref<'pdf' | 'slides' | 'audio'>('pdf')
const materialSummary = ref('')
const recordingUrlInput = ref('')
const materialSaving = ref(false)

// Availability slot builder
const todayDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
const newSlotDate = ref(todayDate)
const newSlotTime = ref('10:00')
const newSlotDuration = ref(60)
const newSlotRepeatWeeks = ref(1)
const slotSaving = ref(false)

// Time-off builder + conflict confirmation
const timeOffStart = ref(`${todayDate}T08:00`)
const timeOffEnd = ref(`${todayDate}T18:00`)
const timeOffReason = ref('')
const timeOffSaving = ref(false)
const conflictCount = ref(0)

const userTimezone = computed(
  () =>
    auth.user?.timezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Asia/Tehran') ||
    'Asia/Tehran',
)

const upcomingBookings = computed(() =>
  bookings.value.filter((b) => b.status === 'confirmed' || b.status === 'rescheduled'),
)
const completedBookings = computed(() => bookings.value.filter((b) => b.status === 'completed'))
const cancelledBookings = computed(() =>
  bookings.value.filter(
    (b) =>
      b.status === 'cancelled_by_student' ||
      b.status === 'cancelled_by_instructor' ||
      b.status === 'no_show_student' ||
      b.status === 'no_show_instructor',
  ),
)

const visibleBookings = computed(() => {
  if (activeTab.value === 'upcoming') return upcomingBookings.value
  if (activeTab.value === 'completed') return completedBookings.value
  if (activeTab.value === 'cancelled') return cancelledBookings.value
  return []
})

function formatDateTime(iso: string): string {
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: userTimezone.value,
  }).format(dt)
}

watch(
  () => route.query.tab,
  (tab) => {
    if (tab === 'availability') activeTab.value = 'availability'
  },
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [bData, sData, tData] = await Promise.all([
      fetchInstructorBookings(),
      fetchInstructorSlots(),
      fetchInstructorTimeOff(),
    ])
    bookings.value = bData
    slots.value = sData
    timeOffBlocks.value = tData
  } catch {
    error.value = t('errors.action')
  } finally {
    loading.value = false
  }
}

async function openPreJoin(booking: InstructorBooking): Promise<void> {
  preJoinTarget.value = booking
  deviceCheckState.value = 'checking'
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      deviceCheckState.value = devices.length > 0 ? 'ready' : 'fallback'
    } catch {
      deviceCheckState.value = 'fallback'
    }
  } else {
    deviceCheckState.value = 'fallback'
  }
}

function enterClassroom(): void {
  if (!preJoinTarget.value) return
  liveTarget.value = preJoinTarget.value
  preJoinTarget.value = null
  sessionPrivateNote.value = ''
}

function openPostSessionModal(booking: InstructorBooking): void {
  postModalTarget.value = booking
  attendanceValue.value =
    booking.attendance === 'pending' ? 'present' : booking.attendance
}

function finishLiveAndOpenWrapUp(): void {
  if (!liveTarget.value) return
  const target = liveTarget.value
  liveTarget.value = null
  openPostSessionModal(target)
}

async function submitPostSession(completeSession: boolean): Promise<void> {
  if (!postModalTarget.value) return
  postSaving.value = true
  try {
    let updated: InstructorBooking
    if (completeSession && postModalTarget.value.status !== 'completed') {
      updated = await completeInstructorSession(postModalTarget.value.id, attendanceValue.value)
      toast.success(t('instructor.classes.messages.sessionCompleted'))
    } else {
      updated = await updateBookingAttendance(postModalTarget.value.id, {
        attendance: attendanceValue.value,
        resolve_dispute: Boolean(postModalTarget.value.attendance_dispute_reason),
      })
      toast.success(t('instructor.classes.messages.attendanceUpdated'))
    }
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    postModalTarget.value = updated
  } catch {
    toast.error(t('errors.action'))
  } finally {
    postSaving.value = false
  }
}

function goEvaluateStudent(studentId: string): void {
  postModalTarget.value = null
  void router.push({ name: 'dashboard-evaluations', query: { studentId } })
}

async function handleCancelBooking(booking: InstructorBooking): Promise<void> {
  try {
    const updated = await cancelInstructorBooking(booking.id)
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    slots.value = await fetchInstructorSlots()
    toast.info(t('instructor.classes.messages.cancelled'))
  } catch {
    toast.error(t('errors.action'))
  }
}

function openMaterialsModal(booking: InstructorBooking): void {
  materialsTarget.value = booking
  materialTitle.value = ''
  materialKind.value = 'pdf'
  materialSummary.value = ''
  recordingUrlInput.value = booking.recording_url ?? ''
}

async function submitMaterial(): Promise<void> {
  if (!materialsTarget.value || !materialTitle.value.trim()) return
  materialSaving.value = true
  try {
    const updated = await publishBookingMaterial(materialsTarget.value.id, {
      title: materialTitle.value.trim(),
      kind: materialKind.value,
      summary: materialSummary.value.trim(),
      recording_url: recordingUrlInput.value.trim() || null,
    })
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    materialsTarget.value = updated
    materialTitle.value = ''
    materialSummary.value = ''
    toast.success(t('instructor.classes.messages.materialPublished'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    materialSaving.value = false
  }
}

async function handleAddSlot(): Promise<void> {
  if (!newSlotDate.value || !newSlotTime.value) return
  slotSaving.value = true
  try {
    const startDt = new Date(`${newSlotDate.value}T${newSlotTime.value}:00`)
    const endDt = new Date(startDt.getTime() + Number(newSlotDuration.value) * 60_000)
    const created = await createInstructorSlot({
      start_at: startDt.toISOString(),
      end_at: endDt.toISOString(),
      repeat_weeks: Number(newSlotRepeatWeeks.value),
    })
    slots.value = [...slots.value, ...created].sort((a, b) => a.start_at.localeCompare(b.start_at))
    toast.success(t('instructor.classes.messages.slotAdded'))
  } catch {
    toast.error(t('instructor.classes.messages.slotOverlap'))
  } finally {
    slotSaving.value = false
  }
}

async function handleDeleteSlot(slotId: string): Promise<void> {
  try {
    await deleteInstructorSlot(slotId)
    slots.value = slots.value.filter((s) => s.id !== slotId)
    toast.info(t('instructor.classes.messages.slotDeleted'))
  } catch {
    toast.error(t('errors.action'))
  }
}

async function handleCreateTimeOff(resolveConflicts = false): Promise<void> {
  if (!timeOffStart.value || !timeOffEnd.value || !timeOffReason.value.trim()) return
  timeOffSaving.value = true
  try {
    const startIso = new Date(timeOffStart.value).toISOString()
    const endIso = new Date(timeOffEnd.value).toISOString()
    const res = await createInstructorTimeOff({
      start_at: startIso,
      end_at: endIso,
      reason: timeOffReason.value.trim(),
      resolve_conflicts: resolveConflicts,
    })
    timeOffBlocks.value = [...timeOffBlocks.value, res.block].sort((a, b) =>
      a.start_at.localeCompare(b.start_at),
    )
    slots.value = await fetchInstructorSlots()
    timeOffReason.value = ''
    conflictCount.value = 0
    toast.success(t('instructor.classes.messages.timeOffAdded'))
  } catch (err: unknown) {
    const maybeErr = err as { status?: number; details?: { conflicts?: unknown[] } }
    if (maybeErr?.status === 409 && Array.isArray(maybeErr.details?.conflicts)) {
      conflictCount.value = maybeErr.details.conflicts.length
    } else {
      toast.error(t('errors.action'))
    }
  } finally {
    timeOffSaving.value = false
  }
}

async function handleDeleteTimeOff(blockId: string): Promise<void> {
  try {
    await deleteInstructorTimeOff(blockId)
    timeOffBlocks.value = timeOffBlocks.value.filter((b) => b.id !== blockId)
  } catch {
    toast.error(t('errors.action'))
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (materialsTarget.value) materialsTarget.value = null
  else if (postModalTarget.value) postModalTarget.value = null
  else if (preJoinTarget.value) preJoinTarget.value = null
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
  <section class="classes-page" data-test="instructor-classes-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('instructor.classes.eyebrow') }}</p>
        <h2>{{ t('instructor.classes.title') }}</h2>
        <p class="subtitle">{{ t('instructor.classes.subtitle') }}</p>
      </div>
    </header>

    <div class="tabs-bar" role="tablist">
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'upcoming' }"
        data-test="tab-upcoming"
        @click="activeTab = 'upcoming'"
      >
        {{ t('instructor.classes.tabs.upcoming') }}
        <span class="tab-count">{{ formatNumber(upcomingBookings.length, locale) }}</span>
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'completed' }"
        data-test="tab-completed"
        @click="activeTab = 'completed'"
      >
        {{ t('instructor.classes.tabs.completed') }}
        <span class="tab-count">{{ formatNumber(completedBookings.length, locale) }}</span>
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'cancelled' }"
        data-test="tab-cancelled"
        @click="activeTab = 'cancelled'"
      >
        {{ t('instructor.classes.tabs.cancelled') }}
        <span class="tab-count">{{ formatNumber(cancelledBookings.length, locale) }}</span>
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'availability' }"
        data-test="tab-availability"
        @click="activeTab = 'availability'"
      >
        <CalendarClock :size="15" />
        {{ t('instructor.classes.tabs.availability') }}
        <span class="tab-count">{{ formatNumber(slots.length, locale) }}</span>
      </button>
    </div>

    <p v-if="loading" class="state">
      <LoaderCircle :size="16" class="spin" />
      {{ t('common.loading') }}
    </p>
    <p v-else-if="error" class="banner" role="alert">{{ error }}</p>

    <!-- Sessions Views -->
    <template v-else-if="activeTab !== 'availability'">
      <div v-if="visibleBookings.length === 0" class="empty-card" data-test="classes-empty">
        <CalendarCheck :size="24" />
        <p>
          {{
            activeTab === 'upcoming'
              ? t('instructor.classes.emptyUpcoming')
              : activeTab === 'completed'
                ? t('instructor.classes.emptyCompleted')
                : t('instructor.classes.emptyCancelled')
          }}
        </p>
      </div>

      <div v-else class="sessions-list">
        <article
          v-for="booking in visibleBookings"
          :key="booking.id"
          class="session-card"
          data-test="instructor-booking-card"
        >
          <div class="session-main">
            <div class="session-top">
              <strong>{{ booking.student_name }}</strong>
              <span class="status-pill">{{ t(`instructor.classes.status.${booking.status}`) }}</span>
              <span v-if="booking.is_trial" class="trial-pill">{{ t('student.dashboard.trialTag') }}</span>
              <span class="attendance-pill">
                {{ t(`student.classes.attendance.${booking.attendance}`) }}
              </span>
            </div>

            <div class="session-meta">
              <span>
                <Clock :size="14" />
                {{ formatDateTime(booking.start_at) }}
              </span>
              <span v-if="booking.student_goal">
                {{ t('instructor.classes.studentGoal', { goal: booking.student_goal }) }}
              </span>
            </div>

            <p v-if="booking.note" class="session-note">
              {{ t('instructor.classes.studentNote', { note: booking.note }) }}
            </p>

            <p v-if="booking.attendance_dispute_reason" class="dispute-box">
              <AlertTriangle :size="15" />
              {{ t('instructor.classes.disputeAlert', { reason: booking.attendance_dispute_reason }) }}
            </p>
          </div>

          <div class="session-actions">
            <button
              v-if="activeTab === 'upcoming'"
              type="button"
              class="btn primary"
              data-test="start-class-btn"
              @click="openPreJoin(booking)"
            >
              <Video :size="15" />
              {{ t('instructor.classes.actions.join') }}
            </button>

            <button
              v-if="activeTab === 'upcoming' || activeTab === 'completed'"
              type="button"
              class="btn secondary"
              data-test="post-session-btn"
              @click="openPostSessionModal(booking)"
            >
              <UserCheck :size="15" />
              {{
                booking.attendance_dispute_reason
                  ? t('instructor.classes.actions.resolveDispute')
                  : t('instructor.classes.actions.postSession')
              }}
            </button>

            <button
              v-if="activeTab === 'upcoming' || activeTab === 'completed'"
              type="button"
              class="btn secondary"
              data-test="materials-btn"
              @click="openMaterialsModal(booking)"
            >
              <FolderPlus :size="15" />
              {{ t('instructor.classes.actions.materials') }}
            </button>

            <button
              v-if="activeTab === 'upcoming'"
              type="button"
              class="btn danger"
              data-test="cancel-session-btn"
              @click="handleCancelBooking(booking)"
            >
              {{ t('instructor.classes.actions.cancel') }}
            </button>
          </div>
        </article>
      </div>
    </template>

    <!-- Availability & Time-off Calendar Tab (FR-P-04 & FR-P-16) -->
    <template v-else>
      <div class="calendar-grid" data-test="availability-manager">
        <section class="panel">
          <h3>
            <CalendarPlus :size="18" />
            {{ t('instructor.classes.calendar.addSlotTitle') }}
          </h3>
          <form class="form-stack" @submit.prevent="handleAddSlot">
            <div class="field-row">
              <label class="field">
                <span>{{ t('instructor.classes.calendar.date') }}</span>
                <input v-model="newSlotDate" data-test="slot-date" type="date" required />
              </label>
              <label class="field">
                <span>{{ t('instructor.classes.calendar.startTime') }}</span>
                <input v-model="newSlotTime" data-test="slot-time" type="time" required />
              </label>
            </div>
            <div class="field-row">
              <label class="field">
                <span>{{ t('instructor.classes.calendar.duration') }}</span>
                <select v-model="newSlotDuration" data-test="slot-duration">
                  <option :value="45">{{ formatNumber(45, locale) }}</option>
                  <option :value="60">{{ formatNumber(60, locale) }}</option>
                  <option :value="90">{{ formatNumber(90, locale) }}</option>
                </select>
              </label>
              <label class="field">
                <span>{{ t('instructor.classes.calendar.repeatWeeks') }}</span>
                <select v-model="newSlotRepeatWeeks" data-test="slot-repeat">
                  <option :value="1">{{ t('instructor.classes.calendar.weekSingle') }}</option>
                  <option :value="2">{{ t('instructor.classes.calendar.weeksMulti', { count: 2 }) }}</option>
                  <option :value="4">{{ t('instructor.classes.calendar.weeksMulti', { count: 4 }) }}</option>
                </select>
              </label>
            </div>
            <button type="submit" class="btn primary" data-test="add-slot-btn" :disabled="slotSaving">
              {{ t('instructor.classes.calendar.addSlotBtn') }}
            </button>
          </form>

          <h4 class="subhead">
            {{ t('instructor.classes.calendar.openSlotsTitle', { count: formatNumber(slots.length, locale) }) }}
          </h4>
          <ul class="slots-list">
            <li v-for="slot in slots" :key="slot.id" class="slot-row" data-test="availability-slot-item">
              <span>{{ formatDateTime(slot.start_at) }}</span>
              <div class="slot-right">
                <span class="slot-tag" :class="slot.is_booked ? 'is-booked' : 'is-open'">
                  {{
                    slot.is_booked
                      ? t('instructor.classes.calendar.bookedBadge')
                      : t('instructor.classes.calendar.openBadge')
                  }}
                </span>
                <button
                  v-if="!slot.is_booked"
                  type="button"
                  class="icon-del"
                  :title="t('instructor.classes.calendar.deleteSlot')"
                  data-test="delete-slot-btn"
                  @click="handleDeleteSlot(slot.id)"
                >
                  <Trash2 :size="14" />
                </button>
              </div>
            </li>
          </ul>
        </section>

        <section class="panel">
          <h3>
            <CalendarClock :size="18" />
            {{ t('instructor.classes.calendar.timeOffTitle') }}
          </h3>
          <form class="form-stack" @submit.prevent="handleCreateTimeOff(false)">
            <label class="field">
              <span>{{ t('instructor.classes.calendar.timeOffStart') }}</span>
              <input v-model="timeOffStart" data-test="timeoff-start" type="datetime-local" required />
            </label>
            <label class="field">
              <span>{{ t('instructor.classes.calendar.timeOffEnd') }}</span>
              <input v-model="timeOffEnd" data-test="timeoff-end" type="datetime-local" required />
            </label>
            <label class="field">
              <span>{{ t('instructor.classes.calendar.timeOffReason') }}</span>
              <input
                v-model="timeOffReason"
                data-test="timeoff-reason"
                type="text"
                :placeholder="t('instructor.classes.calendar.timeOffReasonPlaceholder')"
                required
              />
            </label>

            <div v-if="conflictCount > 0" class="conflict-alert" data-test="timeoff-conflict-box">
              <strong>{{ t('instructor.classes.calendar.conflictTitle') }}</strong>
              <p>{{ t('instructor.classes.calendar.conflictMessage', { count: conflictCount }) }}</p>
              <button
                type="button"
                class="btn danger"
                data-test="timeoff-confirm-conflict-btn"
                @click="handleCreateTimeOff(true)"
              >
                {{ t('instructor.classes.calendar.conflictConfirm') }}
              </button>
            </div>

            <button
              type="submit"
              class="btn secondary"
              data-test="add-timeoff-btn"
              :disabled="timeOffSaving"
            >
              {{ t('instructor.classes.calendar.timeOffBtn') }}
            </button>
          </form>

          <ul v-if="timeOffBlocks.length > 0" class="slots-list">
            <li v-for="block in timeOffBlocks" :key="block.id" class="slot-row" data-test="timeoff-item">
              <div>
                <strong>{{ block.reason }}</strong>
                <span class="timeoff-dates">
                  {{ formatDateTime(block.start_at) }} — {{ formatDateTime(block.end_at) }}
                </span>
              </div>
              <button type="button" class="icon-del" @click="handleDeleteTimeOff(block.id)">
                <Trash2 :size="14" />
              </button>
            </li>
          </ul>
          <p v-else class="empty-inline">{{ t('instructor.classes.calendar.timeOffEmpty') }}</p>
        </section>
      </div>
    </template>

    <!-- Pre-join Check Modal -->
    <div v-if="preJoinTarget" class="modal-backdrop" @click.self="preJoinTarget = null">
      <div
        class="modal-card"
        role="dialog"
        aria-modal="true"
        :aria-label="t('student.classes.preJoinModal.title')"
        data-test="instructor-prejoin-modal"
      >
        <header class="modal-header">
          <h3>{{ t('student.classes.preJoinModal.title') }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="preJoinTarget = null"
          >
            <X :size="18" />
          </button>
        </header>
        <p class="modal-sub">{{ t('student.classes.preJoinModal.subtitle') }}</p>
        <ul class="check-list">
          <li>
            <span><Mic :size="15" /> {{ t('student.classes.preJoinModal.micLabel') }}</span>
            <strong class="ok">
              {{
                deviceCheckState === 'ready'
                  ? t('student.classes.preJoinModal.ready')
                  : t('student.classes.preJoinModal.fallback')
              }}
            </strong>
          </li>
          <li>
            <span><Video :size="15" /> {{ t('student.classes.preJoinModal.camLabel') }}</span>
            <strong class="ok">
              {{
                deviceCheckState === 'ready'
                  ? t('student.classes.preJoinModal.ready')
                  : t('student.classes.preJoinModal.fallback')
              }}
            </strong>
          </li>
          <li>
            <span><Wifi :size="15" /> {{ t('student.classes.preJoinModal.netLabel') }}</span>
            <strong class="ok">{{ t('student.classes.preJoinModal.ready') }}</strong>
          </li>
        </ul>
        <footer class="modal-footer">
          <button type="button" class="btn primary" data-test="enter-room-btn" @click="enterClassroom">
            {{ t('student.classes.preJoinModal.enterRoom') }}
          </button>
        </footer>
      </div>
    </div>

    <!-- Live Classroom Modal -->
    <div v-if="liveTarget" class="modal-backdrop">
      <div class="modal-card wide" data-test="instructor-classroom-modal">
        <header class="modal-header">
          <div>
            <span class="live-badge">{{ t('student.classes.classroomModal.liveBadge') }}</span>
            <h3>{{ liveTarget.student_name }}</h3>
          </div>
          <button type="button" class="close-btn" @click="liveTarget = null">
            <X :size="18" />
          </button>
        </header>

        <div class="room-stage">
          <div class="stage-center">
            <Video :size="36" />
            <p>{{ liveTarget.join_url }}</p>
          </div>
          <div class="stage-controls">
            <button type="button" class="ctrl-btn" @click="micEnabled = !micEnabled">
              <Mic v-if="micEnabled" :size="16" />
              <MicOff v-else :size="16" />
              {{ t('student.classes.classroomModal.micToggle') }}
            </button>
            <button type="button" class="ctrl-btn" @click="camEnabled = !camEnabled">
              <Video v-if="camEnabled" :size="16" />
              <VideoOff v-else :size="16" />
              {{ t('student.classes.classroomModal.camToggle') }}
            </button>
          </div>
        </div>

        <label class="field">
          <span>{{ t('student.classes.classroomModal.notesLabel') }}</span>
          <textarea
            v-model="sessionPrivateNote"
            rows="3"
            :placeholder="t('student.classes.classroomModal.notesPlaceholder')"
          ></textarea>
        </label>

        <footer class="modal-footer">
          <button
            type="button"
            class="btn primary"
            data-test="finish-live-btn"
            @click="finishLiveAndOpenWrapUp"
          >
            <CheckCircle2 :size="16" />
            {{ t('instructor.classes.actions.postSession') }}
          </button>
        </footer>
      </div>
    </div>

    <!-- Post-Session Attendance & Quick Flow Modal (FR-P-20 + UX Rec #4) -->
    <div v-if="postModalTarget" class="modal-backdrop" @click.self="postModalTarget = null">
      <div
        class="modal-card"
        role="dialog"
        aria-modal="true"
        :aria-label="t('instructor.classes.postModal.title')"
        data-test="post-session-modal"
      >
        <header class="modal-header">
          <h3>{{ t('instructor.classes.postModal.title') }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="postModalTarget = null"
          >
            <X :size="18" />
          </button>
        </header>
        <p class="modal-sub">{{ t('instructor.classes.postModal.subtitle') }}</p>

        <div v-if="postModalTarget.attendance_dispute_reason" class="dispute-box">
          <AlertTriangle :size="15" />
          {{ t('instructor.classes.disputeAlert', { reason: postModalTarget.attendance_dispute_reason }) }}
        </div>

        <label class="field">
          <span>{{ t('instructor.classes.postModal.attendanceLabel') }}</span>
          <select v-model="attendanceValue" data-test="attendance-select">
            <option value="present">{{ t('student.classes.attendance.present') }}</option>
            <option value="late">{{ t('student.classes.attendance.late') }}</option>
            <option value="absent">{{ t('student.classes.attendance.absent') }}</option>
            <option value="excused">{{ t('student.classes.attendance.excused') }}</option>
          </select>
        </label>

        <footer class="modal-footer">
          <button
            v-if="postModalTarget.status !== 'completed'"
            type="button"
            class="btn primary"
            data-test="complete-session-save-btn"
            :disabled="postSaving"
            @click="submitPostSession(true)"
          >
            {{ t('instructor.classes.postModal.completeAndSave') }}
          </button>
          <button
            type="button"
            class="btn secondary"
            data-test="update-attendance-btn"
            :disabled="postSaving"
            @click="submitPostSession(false)"
          >
            {{ t('instructor.classes.postModal.updateAttendanceOnly') }}
          </button>
          <button
            type="button"
            class="btn secondary"
            @click="goEvaluateStudent(postModalTarget.student_id)"
          >
            {{ t('instructor.classes.postModal.goEvaluate') }}
          </button>
        </footer>
      </div>
    </div>

    <!-- Publish Materials & Recording Modal (FR-P-14) -->
    <div v-if="materialsTarget" class="modal-backdrop" @click.self="materialsTarget = null">
      <div
        class="modal-card"
        role="dialog"
        aria-modal="true"
        :aria-label="t('instructor.classes.materialsModal.title')"
        data-test="instructor-materials-modal"
      >
        <header class="modal-header">
          <h3>{{ t('instructor.classes.materialsModal.title') }}</h3>
          <button
            type="button"
            class="close-btn"
            :aria-label="t('common.close')"
            @click="materialsTarget = null"
          >
            <X :size="18" />
          </button>
        </header>

        <form class="form-stack" @submit.prevent="submitMaterial">
          <label class="field">
            <span>{{ t('instructor.classes.materialsModal.materialTitle') }}</span>
            <input
              v-model="materialTitle"
              data-test="material-title"
              type="text"
              :placeholder="t('instructor.classes.materialsModal.materialTitlePlaceholder')"
              required
            />
          </label>
          <label class="field">
            <span>{{ t('instructor.classes.materialsModal.kind') }}</span>
            <select v-model="materialKind" data-test="material-kind">
              <option value="pdf">{{ t('instructor.classes.materialsModal.kinds.pdf') }}</option>
              <option value="slides">{{ t('instructor.classes.materialsModal.kinds.slides') }}</option>
              <option value="audio">{{ t('instructor.classes.materialsModal.kinds.audio') }}</option>
            </select>
          </label>
          <label class="field">
            <span>{{ t('instructor.classes.materialsModal.summary') }}</span>
            <textarea
              v-model="materialSummary"
              data-test="material-summary"
              rows="2"
              :placeholder="t('instructor.classes.materialsModal.summaryPlaceholder')"
            ></textarea>
          </label>
          <label class="field">
            <span>{{ t('instructor.classes.materialsModal.recordingUrl') }}</span>
            <input
              v-model="recordingUrlInput"
              data-test="material-recording-url"
              type="text"
              placeholder="/media/recordings/session-video.mp4"
            />
          </label>
          <button type="submit" class="btn primary" data-test="publish-material-btn" :disabled="materialSaving">
            {{ t('instructor.classes.materialsModal.publish') }}
          </button>
        </form>

        <div v-if="materialsTarget.materials.length > 0" class="existing-materials">
          <h4>{{ t('instructor.classes.materialsModal.existing') }}</h4>
          <ul>
            <li v-for="mat in materialsTarget.materials" :key="mat.id">
              <FileText :size="14" />
              <span>{{ mat.title }} ({{ mat.kind.toUpperCase() }})</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.classes-page {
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
  padding: 10px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
  color: var(--text);
  font-size: var(--font-size-sm);
  font-weight: 600;
  cursor: pointer;
}

.tab-btn.is-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.tab-count {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.08);
  font-size: var(--font-size-xs);
}

.tab-btn.is-active .tab-count {
  background: rgba(255, 255, 255, 0.22);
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
  border: 1px solid var(--error);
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
  text-align: center;
}

.sessions-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.session-card {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 16px;
  padding: 20px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.session-main {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1 1 320px;
}

.session-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.status-pill,
.trial-pill,
.attendance-pill {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
}

.status-pill {
  background: var(--primary-light);
  color: var(--primary);
}

.trial-pill {
  background: #fef3c7;
  color: #92400e;
}

.attendance-pill {
  background: var(--bg);
  border: 1px solid var(--border);
  color: var(--text-muted);
}

.session-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.session-meta span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.session-note {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--text);
}

.dispute-box {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 4px 0 0;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: #fef3c7;
  color: #92400e;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.session-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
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
}

.btn.primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.btn.secondary {
  border-color: var(--border);
  background: var(--bg);
  color: var(--text);
}

.btn.danger {
  border-color: rgba(185, 28, 28, 0.35);
  background: rgba(185, 28, 28, 0.08);
  color: var(--error);
}

.calendar-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 20px;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.panel h3 {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.subhead {
  margin: 8px 0 0;
  font-size: var(--font-size-sm);
  color: var(--text);
}

.form-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.field-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field span {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--text);
}

.field input,
.field select,
.field textarea {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-size: var(--font-size-sm);
}

.slots-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 320px;
  overflow-y: auto;
}

.slot-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  font-size: var(--font-size-xs);
}

.slot-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.slot-tag {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
}

.slot-tag.is-open {
  background: var(--primary-light);
  color: var(--primary);
}

.slot-tag.is-booked {
  background: #fef3c7;
  color: #92400e;
}

.icon-del {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card-bg);
  color: var(--error);
  cursor: pointer;
}

.timeoff-dates {
  display: block;
  color: var(--text-muted);
  margin-top: 2px;
}

.conflict-alert {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid #f59e0b;
  border-radius: var(--radius);
  background: #fef3c7;
  color: #92400e;
  font-size: var(--font-size-xs);
}

.conflict-alert p {
  margin: 0;
}

.empty-inline {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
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

.modal-card {
  width: 100%;
  max-width: 520px;
  max-height: 90vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 24px;
  border-radius: var(--radius-lg);
  background: var(--card-bg);
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.22);
}

.modal-card.wide {
  max-width: 680px;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.modal-header h3 {
  margin: 0;
  color: var(--primary);
}

.modal-sub {
  margin: 0;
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

.check-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.check-list li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: var(--bg);
  font-size: var(--font-size-xs);
}

.check-list li span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.ok {
  color: var(--success);
}

.room-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 28px;
  border-radius: var(--radius);
  background: #0f2922;
  color: #fff;
}

.stage-center {
  text-align: center;
}

.stage-center p {
  margin: 8px 0 0;
  font-size: var(--font-size-xs);
  opacity: 0.85;
}

.stage-controls {
  display: flex;
  gap: 10px;
}

.ctrl-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  cursor: pointer;
}

.live-badge {
  display: inline-block;
  margin-bottom: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(22, 163, 74, 0.14);
  color: var(--success);
  font-size: 0.7rem;
  font-weight: 700;
}

.modal-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.existing-materials {
  border-top: 1px solid var(--border);
  padding-top: 12px;
}

.existing-materials h4 {
  margin: 0 0 8px;
  font-size: var(--font-size-xs);
}

.existing-materials ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.existing-materials li {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
</style>
