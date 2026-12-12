<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertTriangle,
  CalendarClock,
  CalendarX,
  CheckCircle2,
  Clock,
  FileText,
  FolderOpen,
  LoaderCircle,
  MessageSquare,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Star,
  Video,
  VideoOff,
  Wifi,
  X,
} from 'lucide-vue-next'

import { formatNumber } from '../../../i18n/format'
import { ApiError } from '../../../shared/api/http'
import { resolveMediaUrl } from '../../../shared/api/media'
import { useToast } from '../../../shared/ui/useToast'
import { useAuthStore } from '../../auth/stores/useAuthStore'
import { fetchInstructor, type AvailabilitySlot } from '../../instructors/api/instructors'
import {
  cancelBooking,
  completeBookingSession,
  disputeAttendance,
  fetchStudentBookings,
  fetchStudentInstructorMessages,
  rescheduleBooking,
  sendStudentInstructorMessage,
  submitBookingReview,
  type StudentBooking,
  type StudentClassMessage,
} from '../api/student'

type TabKey = 'upcoming' | 'past' | 'cancelled'

const { t, locale } = useI18n()
const auth = useAuthStore()
const toast = useToast()

const bookings = ref<StudentBooking[]>([])
const loading = ref(true)
const error = ref('')
const activeTab = ref<TabKey>('upcoming')

// Pre-join device check + classroom modal
const preJoinBooking = ref<StudentBooking | null>(null)
const deviceCheckState = ref<'checking' | 'ready' | 'fallback'>('checking')
const liveBooking = ref<StudentBooking | null>(null)
const micEnabled = ref(true)
const camEnabled = ref(true)
const classroomNotes = ref('')

// Reschedule modal
const rescheduleTarget = ref<StudentBooking | null>(null)
const rescheduleSlots = ref<AvailabilitySlot[]>([])
const rescheduleLoading = ref(false)
const selectedNewSlotId = ref('')
const rescheduleSubmitting = ref(false)

// Materials modal
const materialsTarget = ref<StudentBooking | null>(null)

// Review modal
const reviewTarget = ref<StudentBooking | null>(null)
const reviewRating = ref(5)
const reviewComment = ref('')
const reviewSubmitting = ref(false)

// Attendance dispute modal
const disputeTarget = ref<StudentBooking | null>(null)
const disputeReason = ref('')
const disputeSubmitting = ref(false)

// Direct instructor message modal
const messageTarget = ref<StudentBooking | null>(null)
const messages = ref<StudentClassMessage[]>([])
const messagesLoading = ref(false)
const newMessageBody = ref('')
const messageSending = ref(false)

const userTimezone = computed(
  () =>
    auth.user?.timezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Asia/Tehran') ||
    'Asia/Tehran',
)

const upcomingBookings = computed(() =>
  bookings.value.filter((b) => b.status === 'confirmed' || b.status === 'rescheduled'),
)
const pastBookings = computed(() => bookings.value.filter((b) => b.status === 'completed'))
const cancelledBookings = computed(() =>
  bookings.value.filter(
    (b) => b.status.startsWith('cancelled_') || b.status.startsWith('no_show_'),
  ),
)

const filteredBookings = computed(() => {
  if (activeTab.value === 'upcoming') return upcomingBookings.value
  if (activeTab.value === 'past') return pastBookings.value
  return cancelledBookings.value
})

function isCancelledStatus(status: StudentBooking['status']): boolean {
  return status.startsWith('cancelled_') || status.startsWith('no_show_')
}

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

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    bookings.value = await fetchStudentBookings()
  } catch {
    error.value = t('errors.action')
  } finally {
    loading.value = false
  }
}

async function openPreJoin(booking: StudentBooking): Promise<void> {
  preJoinBooking.value = booking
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
  if (!preJoinBooking.value) return
  liveBooking.value = preJoinBooking.value
  preJoinBooking.value = null
  classroomNotes.value = ''
}

async function finishLiveSession(): Promise<void> {
  if (!liveBooking.value) return
  try {
    const updated = await completeBookingSession(liveBooking.value.id)
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    liveBooking.value = null
    activeTab.value = 'past'
    toast.success(t('student.classes.messages.completed'))
  } catch {
    toast.error(t('errors.action'))
  }
}

async function handleCancel(booking: StudentBooking): Promise<void> {
  try {
    const updated = await cancelBooking(booking.id)
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    toast.info(t('student.classes.messages.cancelled'))
  } catch (err) {
    if (err instanceof ApiError && err.code === 'CANCELLATION_WINDOW_PASSED') {
      toast.error(t('student.booking.cancellationWindowError'))
    } else {
      toast.error(t('errors.action'))
    }
  }
}

async function openReschedule(booking: StudentBooking): Promise<void> {
  rescheduleTarget.value = booking
  rescheduleSlots.value = []
  selectedNewSlotId.value = ''
  rescheduleLoading.value = true
  try {
    const instructor = await fetchInstructor(booking.instructor_id)
    const now = Date.now()
    rescheduleSlots.value = (instructor.availability_slots ?? []).filter(
      (s) => !s.is_booked && Date.parse(s.start_at) > now,
    )
    if (rescheduleSlots.value[0]) {
      selectedNewSlotId.value = rescheduleSlots.value[0].id
    }
  } catch {
    toast.error(t('errors.action'))
  } finally {
    rescheduleLoading.value = false
  }
}

async function confirmReschedule(): Promise<void> {
  if (!rescheduleTarget.value || !selectedNewSlotId.value) return
  rescheduleSubmitting.value = true
  try {
    const updated = await rescheduleBooking(rescheduleTarget.value.id, {
      new_slot_id: selectedNewSlotId.value,
    })
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    rescheduleTarget.value = null
    toast.success(t('student.classes.messages.rescheduled'))
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.code === 'CANCELLATION_WINDOW_PASSED') {
        toast.error(t('student.booking.cancellationWindowError'))
      } else if (err.code === 'SLOT_UNAVAILABLE') {
        toast.error(t('student.booking.slotUnavailableError'))
      } else if (err.code === 'SLOT_EXPIRED') {
        toast.error(t('student.booking.slotExpiredError'))
      } else if (err.code === 'BOOKING_HORIZON_EXCEEDED') {
        toast.error(t('student.booking.horizonExceededError'))
      } else if (err.code === 'TIME_OFF_CONFLICT') {
        toast.error(t('student.booking.timeOffConflictError'))
      } else {
        toast.error(t('student.booking.conflict'))
      }
    } else {
      toast.error(t('student.booking.conflict'))
    }
  } finally {
    rescheduleSubmitting.value = false
  }
}

function openReview(booking: StudentBooking): void {
  reviewTarget.value = booking
  reviewRating.value = 5
  reviewComment.value = ''
}

async function submitReview(): Promise<void> {
  if (!reviewTarget.value || !reviewComment.value.trim()) return
  reviewSubmitting.value = true
  try {
    const review = await submitBookingReview(reviewTarget.value.id, {
      rating: reviewRating.value,
      comment: reviewComment.value.trim(),
    })
    bookings.value = bookings.value.map((b) =>
      b.id === reviewTarget.value?.id ? { ...b, review } : b,
    )
    reviewTarget.value = null
    toast.success(t('student.classes.messages.reviewed'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    reviewSubmitting.value = false
  }
}

function openDispute(booking: StudentBooking): void {
  disputeTarget.value = booking
  disputeReason.value = ''
}

async function submitDispute(): Promise<void> {
  if (!disputeTarget.value || disputeReason.value.trim().length < 3) return
  disputeSubmitting.value = true
  try {
    const updated = await disputeAttendance(disputeTarget.value.id, disputeReason.value.trim())
    bookings.value = bookings.value.map((b) => (b.id === updated.id ? updated : b))
    disputeTarget.value = null
    toast.success(t('student.classes.messages.disputed'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    disputeSubmitting.value = false
  }
}

async function openMessageModal(booking: StudentBooking): Promise<void> {
  messageTarget.value = booking
  messages.value = []
  newMessageBody.value = ''
  messagesLoading.value = true
  try {
    messages.value = await fetchStudentInstructorMessages(booking.instructor_id)
  } catch {
    toast.error(t('errors.action'))
  } finally {
    messagesLoading.value = false
  }
}

async function handleSendMessage(): Promise<void> {
  if (!messageTarget.value || !newMessageBody.value.trim()) return
  messageSending.value = true
  try {
    const created = await sendStudentInstructorMessage(
      messageTarget.value.instructor_id,
      newMessageBody.value.trim(),
    )
    messages.value = [...messages.value, created]
    newMessageBody.value = ''
    toast.success(t('student.classes.messageModal.sent'))
  } catch {
    toast.error(t('errors.action'))
  } finally {
    messageSending.value = false
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (messageTarget.value) messageTarget.value = null
  else if (disputeTarget.value) disputeTarget.value = null
  else if (reviewTarget.value) reviewTarget.value = null
  else if (materialsTarget.value) materialsTarget.value = null
  else if (rescheduleTarget.value) rescheduleTarget.value = null
  else if (preJoinBooking.value) preJoinBooking.value = null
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
  <section class="classes-page" data-test="student-classes-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('student.classes.eyebrow') }}</p>
        <h2>{{ t('student.classes.title') }}</h2>
        <p class="subtitle">{{ t('student.classes.subtitle') }}</p>
      </div>
      <RouterLink :to="{ name: 'dashboard-student-discover' }" class="primary-btn">
        {{ t('student.classes.discoverCta') }}
      </RouterLink>
    </header>

    <div class="tabs-bar" role="tablist">
      <button
        type="button"
        role="tab"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'upcoming' }"
        data-test="classes-tab-upcoming"
        @click="activeTab = 'upcoming'"
      >
        {{ t('student.classes.tabs.upcoming') }}
        <span class="tab-count">{{ formatNumber(upcomingBookings.length, locale) }}</span>
      </button>
      <button
        type="button"
        role="tab"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'past' }"
        data-test="classes-tab-past"
        @click="activeTab = 'past'"
      >
        {{ t('student.classes.tabs.past') }}
        <span class="tab-count">{{ formatNumber(pastBookings.length, locale) }}</span>
      </button>
      <button
        type="button"
        role="tab"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'cancelled' }"
        data-test="classes-tab-cancelled"
        @click="activeTab = 'cancelled'"
      >
        {{ t('student.classes.tabs.cancelled') }}
        <span class="tab-count">{{ formatNumber(cancelledBookings.length, locale) }}</span>
      </button>
    </div>

    <p v-if="loading" class="state">
      <LoaderCircle :size="16" class="spin" />
      {{ t('common.loading') }}
    </p>

    <p v-else-if="error" class="banner" role="alert">{{ error }}</p>

    <div v-else-if="filteredBookings.length === 0" class="empty-card" data-test="classes-empty">
      <CalendarClock :size="24" />
      <p v-if="activeTab === 'upcoming'">{{ t('student.classes.emptyUpcoming') }}</p>
      <p v-else-if="activeTab === 'past'">{{ t('student.classes.emptyPast') }}</p>
      <p v-else>{{ t('student.classes.emptyCancelled') }}</p>
      <RouterLink
        v-if="activeTab === 'upcoming'"
        :to="{ name: 'dashboard-student-discover' }"
        class="primary-btn"
      >
        {{ t('student.classes.discoverCta') }}
      </RouterLink>
    </div>

    <div v-else class="booking-list">
      <article
        v-for="booking in filteredBookings"
        :key="booking.id"
        class="booking-card"
        data-test="class-card"
      >
        <div class="booking-main">
          <span class="avatar" aria-hidden="true">
            <img
              v-if="booking.instructor_avatar_url"
              :src="resolveMediaUrl(booking.instructor_avatar_url)!"
              :alt="booking.instructor_name"
            />
            <template v-else>{{ booking.instructor_name.charAt(0) }}</template>
          </span>

          <div class="booking-info">
            <div class="booking-title-row">
              <strong>{{ booking.instructor_name }}</strong>
              <span
                class="status-pill"
                :class="isCancelledStatus(booking.status) ? 'is-cancelled' : `is-${booking.session_status}`"
              >
                {{
                  isCancelledStatus(booking.status)
                    ? t(`student.classes.status.${booking.status}`)
                    : t(`student.classes.status.${booking.session_status}`)
                }}
              </span>
              <span v-if="booking.is_trial" class="trial-pill">
                {{ t('student.dashboard.trialTag') }}
              </span>
              <span v-if="booking.package_title" class="term-pill" data-test="term-badge">
                {{ t('student.packages.termBadge', { title: booking.package_title }) }}
              </span>
            </div>

            <div class="booking-meta">
              <span>
                <Clock :size="14" />
                {{ formatDateTime(booking.start_at) }}
              </span>
              <span>
                {{ t(`student.classes.attendance.${booking.attendance}`) }}
              </span>
            </div>

            <p v-if="booking.note" class="booking-note">{{ booking.note }}</p>
            <p v-if="booking.review" class="posted-review">
              <Star :size="13" fill="currentColor" />
              {{ formatNumber(booking.review.rating, locale) }}/5 — {{ booking.review.comment }}
            </p>
          </div>
        </div>

        <div class="booking-actions">
          <button
            v-if="booking.status === 'confirmed' || booking.status === 'rescheduled'"
            type="button"
            class="primary-btn"
            data-test="prejoin-btn"
            @click="openPreJoin(booking)"
          >
            <Video :size="15" />
            {{ t('student.classes.actions.preJoin') }}
          </button>

          <button
            type="button"
            class="ghost-btn"
            data-test="materials-btn"
            @click="materialsTarget = booking"
          >
            <FolderOpen :size="15" />
            {{ t('student.classes.actions.materials') }}
          </button>

          <button
            v-if="booking.status === 'confirmed' || booking.status === 'rescheduled'"
            type="button"
            class="ghost-btn"
            data-test="reschedule-btn"
            @click="openReschedule(booking)"
          >
            <RefreshCw :size="15" />
            {{ t('student.classes.actions.reschedule') }}
          </button>

          <button
            v-if="booking.status === 'confirmed' || booking.status === 'rescheduled'"
            type="button"
            class="danger-btn"
            data-test="cancel-booking-btn"
            @click="handleCancel(booking)"
          >
            <CalendarX :size="15" />
            {{ t('student.classes.actions.cancel') }}
          </button>

          <button
            v-if="booking.status === 'confirmed' || booking.status === 'rescheduled' || booking.status === 'completed'"
            type="button"
            class="ghost-btn"
            data-test="message-instructor-btn"
            @click="openMessageModal(booking)"
          >
            <MessageSquare :size="15" />
            {{ t('student.classes.actions.messageInstructor') }}
          </button>

          <button
            v-if="booking.status === 'completed' && !booking.review"
            type="button"
            class="primary-btn"
            data-test="review-btn"
            @click="openReview(booking)"
          >
            <Star :size="15" />
            {{ t('student.classes.actions.review') }}
          </button>

          <button
            v-if="booking.status === 'completed' && !booking.attendance_dispute_reason"
            type="button"
            class="ghost-btn"
            @click="openDispute(booking)"
          >
            <AlertTriangle :size="15" />
            {{ t('student.classes.actions.dispute') }}
          </button>
        </div>
      </article>
    </div>

    <!-- Pre-join check modal -->
    <div v-if="preJoinBooking" class="modal-backdrop" @click.self="preJoinBooking = null">
      <div
        class="modal-card"
        role="dialog"
        aria-modal="true"
        :aria-label="t('student.classes.preJoinModal.title')"
        data-test="prejoin-modal"
      >
        <header class="modal-header">
          <h3>{{ t('student.classes.preJoinModal.title') }}</h3>
          <button
            type="button"
            class="icon-close"
            :aria-label="t('common.close')"
            @click="preJoinBooking = null"
          >
            <X :size="18" />
          </button>
        </header>
        <p class="modal-sub">{{ t('student.classes.preJoinModal.subtitle') }}</p>
        <ul class="check-list">
          <li>
            <Mic :size="16" />
            <span>{{ t('student.classes.preJoinModal.micLabel') }}</span>
            <strong>
              {{
                deviceCheckState === 'ready'
                  ? t('student.classes.preJoinModal.ready')
                  : t('student.classes.preJoinModal.fallback')
              }}
            </strong>
          </li>
          <li>
            <Video :size="16" />
            <span>{{ t('student.classes.preJoinModal.camLabel') }}</span>
            <strong>
              {{
                deviceCheckState === 'ready'
                  ? t('student.classes.preJoinModal.ready')
                  : t('student.classes.preJoinModal.fallback')
              }}
            </strong>
          </li>
          <li>
            <Wifi :size="16" />
            <span>{{ t('student.classes.preJoinModal.netLabel') }}</span>
            <strong>{{ t('student.classes.preJoinModal.ready') }}</strong>
          </li>
        </ul>
        <div class="modal-footer">
          <button type="button" class="primary-btn" data-test="enter-room-btn" @click="enterClassroom">
            {{ t('student.classes.preJoinModal.enterRoom') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Live Classroom modal -->
    <div v-if="liveBooking" class="modal-backdrop">
      <div class="modal-card classroom-card" data-test="classroom-modal">
        <header class="modal-header">
          <div>
            <span class="live-badge">{{ t('student.classes.classroomModal.liveBadge') }}</span>
            <h3>
              {{ t('student.classes.classroomModal.withInstructor', { name: liveBooking.instructor_name }) }}
            </h3>
          </div>
          <button type="button" class="icon-close" @click="liveBooking = null">
            <X :size="18" />
          </button>
        </header>

        <div class="classroom-stage">
          <div class="stage-avatar">{{ liveBooking.instructor_name.charAt(0) }}</div>
          <strong>{{ liveBooking.instructor_name }}</strong>
          <div class="av-controls">
            <button type="button" class="ghost-btn" @click="micEnabled = !micEnabled">
              <Mic v-if="micEnabled" :size="16" />
              <MicOff v-else :size="16" />
              {{ t('student.classes.classroomModal.micToggle') }}
            </button>
            <button type="button" class="ghost-btn" @click="camEnabled = !camEnabled">
              <Video v-if="camEnabled" :size="16" />
              <VideoOff v-else :size="16" />
              {{ t('student.classes.classroomModal.camToggle') }}
            </button>
          </div>
        </div>

        <label class="field-col">
          <span>{{ t('student.classes.classroomModal.notesLabel') }}</span>
          <textarea
            v-model="classroomNotes"
            rows="3"
            :placeholder="t('student.classes.classroomModal.notesPlaceholder')"
          ></textarea>
        </label>

        <div class="modal-footer">
          <button
            type="button"
            class="primary-btn"
            data-test="complete-session-btn"
            @click="finishLiveSession"
          >
            <CheckCircle2 :size="16" />
            {{ t('student.classes.classroomModal.completeSession') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Reschedule modal -->
    <div v-if="rescheduleTarget" class="modal-backdrop" @click.self="rescheduleTarget = null">
      <div class="modal-card">
        <header class="modal-header">
          <h3>{{ t('student.classes.rescheduleModal.title') }}</h3>
          <button type="button" class="icon-close" @click="rescheduleTarget = null">
            <X :size="18" />
          </button>
        </header>
        <p class="modal-sub">{{ t('student.classes.rescheduleModal.subtitle') }}</p>
        <p v-if="rescheduleLoading" class="state">{{ t('common.loading') }}</p>
        <p v-else-if="rescheduleSlots.length === 0" class="modal-sub">
          {{ t('student.classes.rescheduleModal.noSlots') }}
        </p>
        <div v-else class="slot-picker">
          <button
            v-for="slot in rescheduleSlots"
            :key="slot.id"
            type="button"
            class="slot-choice"
            :class="{ 'is-selected': selectedNewSlotId === slot.id }"
            @click="selectedNewSlotId = slot.id"
          >
            {{ formatDateTime(slot.start_at) }}
          </button>
        </div>
        <div class="modal-footer">
          <button
            type="button"
            class="primary-btn"
            :disabled="!selectedNewSlotId || rescheduleSubmitting"
            @click="confirmReschedule"
          >
            {{ t('student.classes.rescheduleModal.confirm') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Materials modal -->
    <div v-if="materialsTarget" class="modal-backdrop" @click.self="materialsTarget = null">
      <div class="modal-card">
        <header class="modal-header">
          <h3>{{ t('student.classes.materialsModal.title') }}</h3>
          <button type="button" class="icon-close" @click="materialsTarget = null">
            <X :size="18" />
          </button>
        </header>

        <div class="recording-box">
          <strong>{{ t('student.classes.materialsModal.recording') }}</strong>
          <p v-if="materialsTarget.recording_url" class="rec-ready">
            {{ t('student.classes.materialsModal.recordingReady') }}
          </p>
          <p v-else class="modal-sub">{{ t('student.classes.materialsModal.noRecording') }}</p>
        </div>

        <ul v-if="materialsTarget.materials.length > 0" class="materials-list">
          <li v-for="mat in materialsTarget.materials" :key="mat.id" class="material-item">
            <FileText :size="18" />
            <div>
              <strong>{{ mat.title }}</strong>
              <p>{{ mat.summary }}</p>
            </div>
          </li>
        </ul>
        <p v-else class="modal-sub">{{ t('student.classes.materialsModal.empty') }}</p>
      </div>
    </div>

    <!-- Review modal -->
    <div v-if="reviewTarget" class="modal-backdrop" @click.self="reviewTarget = null">
      <div class="modal-card" data-test="review-modal">
        <header class="modal-header">
          <h3>{{ t('student.classes.reviewModal.title') }}</h3>
          <button type="button" class="icon-close" @click="reviewTarget = null">
            <X :size="18" />
          </button>
        </header>
        <div class="stars-picker">
          <span>{{ t('student.classes.reviewModal.ratingLabel') }}</span>
          <div class="star-buttons">
            <button
              v-for="n in 5"
              :key="n"
              type="button"
              class="star-btn"
              :class="{ 'is-active': n <= reviewRating }"
              @click="reviewRating = n"
            >
              <Star :size="20" :fill="n <= reviewRating ? 'currentColor' : 'none'" />
            </button>
          </div>
        </div>
        <label class="field-col">
          <span>{{ t('student.classes.reviewModal.commentLabel') }}</span>
          <textarea
            v-model="reviewComment"
            rows="4"
            :placeholder="t('student.classes.reviewModal.commentPlaceholder')"
            data-test="review-comment"
          ></textarea>
        </label>
        <div class="modal-footer">
          <button
            type="button"
            class="primary-btn"
            :disabled="reviewSubmitting || reviewComment.trim().length < 2"
            data-test="review-submit"
            @click="submitReview"
          >
            {{ t('student.classes.reviewModal.submit') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Attendance Dispute modal -->
    <div v-if="disputeTarget" class="modal-backdrop" @click.self="disputeTarget = null">
      <div
        class="modal-card"
        role="dialog"
        aria-modal="true"
        :aria-label="t('student.classes.disputeModal.title')"
      >
        <header class="modal-header">
          <h3>{{ t('student.classes.disputeModal.title') }}</h3>
          <button
            type="button"
            class="icon-close"
            :aria-label="t('common.close')"
            @click="disputeTarget = null"
          >
            <X :size="18" />
          </button>
        </header>
        <label class="field-col">
          <textarea
            v-model="disputeReason"
            rows="4"
            :placeholder="t('student.classes.disputeModal.reasonPlaceholder')"
          ></textarea>
        </label>
        <div class="modal-footer">
          <button
            type="button"
            class="primary-btn"
            :disabled="disputeSubmitting || disputeReason.trim().length < 3"
            @click="submitDispute"
          >
            {{ t('student.classes.disputeModal.submit') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Direct Instructor Message modal -->
    <div v-if="messageTarget" class="modal-backdrop" @click.self="messageTarget = null">
      <div
        class="modal-card"
        role="dialog"
        aria-modal="true"
        :aria-label="t('student.classes.messageModal.title', { name: messageTarget.instructor_name })"
        data-test="student-message-modal"
      >
        <header class="modal-header">
          <h3>{{ t('student.classes.messageModal.title', { name: messageTarget.instructor_name }) }}</h3>
          <button
            type="button"
            class="icon-close"
            :aria-label="t('common.close')"
            @click="messageTarget = null"
          >
            <X :size="18" />
          </button>
        </header>

        <p v-if="messagesLoading" class="state">
          <LoaderCircle :size="16" class="spin" />
          {{ t('common.loading') }}
        </p>

        <div v-else class="chat-thread" data-test="student-message-thread">
          <p v-if="messages.length === 0" class="modal-sub">
            {{ t('student.classes.messageModal.empty') }}
          </p>
          <div
            v-for="msg in messages"
            :key="msg.id"
            class="chat-bubble"
            :class="msg.sender_role === 'student' ? 'is-mine' : 'is-theirs'"
          >
            <p>{{ msg.body }}</p>
            <span>{{ formatDateTime(msg.created_at) }}</span>
          </div>
        </div>

        <form class="chat-form" @submit.prevent="handleSendMessage">
          <textarea
            v-model="newMessageBody"
            rows="2"
            :placeholder="t('student.classes.messageModal.placeholder')"
            data-test="student-message-input"
          ></textarea>
          <div class="modal-footer">
            <button
              type="submit"
              class="primary-btn"
              :disabled="messageSending || newMessageBody.trim().length === 0"
              data-test="student-message-send"
            >
              <Send :size="15" />
              {{ t('student.classes.messageModal.send') }}
            </button>
          </div>
        </form>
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
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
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
  padding: 9px 16px;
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

.booking-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.booking-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 20px 22px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.booking-main {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  flex: 1 1 320px;
}

.avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 48px;
  height: 48px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--primary-light);
  color: var(--primary);
  font-weight: 700;
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.booking-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.booking-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.status-pill,
.trial-pill {
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.status-pill.is-ready,
.status-pill.is-scheduled {
  background: var(--primary-light);
  color: var(--primary);
}

.status-pill.is-completed {
  background: #dcfce7;
  color: #166534;
}

.status-pill.is-cancelled {
  background: #fee2e2;
  color: #991b1b;
}

.trial-pill {
  background: #fef3c7;
  color: #92400e;
}

.term-pill {
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  border: 1px solid rgba(31, 111, 92, 0.25);
  font-size: 11px;
  font-weight: 700;
}

.booking-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.booking-meta span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.booking-note,
.posted-review {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.posted-review {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #b45309;
  font-weight: 600;
}

.booking-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.primary-btn,
.ghost-btn,
.danger-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: var(--radius);
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}

.primary-btn {
  border: 1px solid var(--primary);
  background: var(--primary);
  color: #fff;
}

.primary-btn:hover:not(:disabled) {
  background: var(--primary-hover);
  color: #fff;
}

.primary-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.ghost-btn {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
}

.ghost-btn:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.danger-btn {
  border: 1px solid rgba(185, 28, 28, 0.3);
  background: rgba(185, 28, 28, 0.06);
  color: var(--error);
}

.empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 40px 24px;
  background: var(--card-bg);
  border: 1px dashed var(--border);
  border-radius: var(--radius-lg);
  color: var(--text-muted);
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
  width: min(560px, 100%);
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

.modal-sub {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.check-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.check-list li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--radius);
  background: var(--bg);
  font-size: var(--font-size-xs);
}

.check-list li strong {
  margin-inline-start: auto;
  color: var(--success);
}

.classroom-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 28px 18px;
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, #123c32, var(--primary));
  color: #fff;
}

.stage-avatar {
  display: grid;
  place-items: center;
  width: 68px;
  height: 68px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.2);
  font-size: 26px;
  font-weight: 700;
}

.av-controls {
  display: flex;
  gap: 10px;
}

.live-badge {
  display: inline-block;
  margin-bottom: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #dcfce7;
  color: #166534;
  font-size: 11px;
  font-weight: 700;
}

.slot-picker {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: 8px;
}

.slot-choice {
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
}

.slot-choice.is-selected {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.recording-box {
  padding: 12px 14px;
  border-radius: var(--radius);
  background: var(--bg);
}

.rec-ready {
  margin: 4px 0 0;
  color: var(--success);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.materials-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.material-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--primary);
}

.material-item strong {
  display: block;
  color: var(--text);
  font-size: var(--font-size-xs);
}

.material-item p {
  margin: 3px 0 0;
  color: var(--text-muted);
  font-size: 11px;
}

.stars-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.star-buttons {
  display: flex;
  gap: 6px;
}

.star-btn {
  border: 0;
  background: transparent;
  color: var(--border);
  cursor: pointer;
}

.star-btn.is-active {
  color: #f59e0b;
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
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.chat-thread {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 260px;
  overflow-y: auto;
  padding: 12px;
  border-radius: var(--radius);
  background: var(--bg);
}

.chat-bubble {
  max-width: 82%;
  padding: 10px 12px;
  border-radius: var(--radius);
  font-size: var(--font-size-xs);
  line-height: 1.7;
}

.chat-bubble p {
  margin: 0 0 4px;
}

.chat-bubble span {
  display: block;
  font-size: 10px;
  opacity: 0.75;
}

.chat-bubble.is-mine {
  align-self: flex-start;
  background: var(--primary);
  color: #fff;
}

.chat-bubble.is-theirs {
  align-self: flex-end;
  background: var(--card-bg);
  border: 1px solid var(--border);
  color: var(--text);
}

.chat-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.chat-form textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-size: var(--font-size-xs);
}

@media (max-width: 600px) {
  .tab-btn,
  .primary-btn,
  .ghost-btn,
  .danger-btn,
  .slot-choice {
    min-height: 44px;
  }

  .icon-close,
  .star-btn {
    min-width: 44px;
    min-height: 44px;
  }

  .modal-card {
    padding: 18px 16px;
  }
}
</style>
