<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  GraduationCap,
  Heart,
  LoaderCircle,
  MessageSquareQuote,
  Star,
  UserRoundSearch,
} from 'lucide-vue-next'

import { resolveMediaUrl } from '../../../shared/api/media'
import { formatDate, formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import { useAuthStore } from '../../auth/stores/useAuthStore'
import { createBooking, toggleFavoriteInstructor } from '../../student/api/student'
import {
  fetchInstructor,
  type AvailabilitySlot,
  type InstructorProfile,
} from '../api/instructors'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()
const { t, locale } = useI18n()

const profile = ref<InstructorProfile | null>(null)
const loading = ref(true)
const error = ref('')

const selectedSlotId = ref<string>('')
const isTrial = ref(false)
const bookingNote = ref('')
const bookingSubmitting = ref(false)
const bookingError = ref('')
const bookingSuccess = ref(false)

const instructorId = computed(() => String(route.params.id ?? ''))

const userTimezone = computed(
  () =>
    auth.user?.timezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Asia/Tehran') ||
    'Asia/Tehran',
)

const displayName = computed(() => {
  const fullName = profile.value?.full_name?.trim()
  return fullName ? fullName : '—'
})

const avatarSrc = computed(() => resolveMediaUrl(profile.value?.avatar_url))

const rateLabel = computed(() => {
  const hourlyRate = profile.value?.hourly_rate ?? 0
  if (!hourlyRate) return t('common.negotiable')
  return `${formatNumber(hourlyRate, locale.value)} ${t('common.perHour')}`
})

const ratingLabel = computed(() => {
  const rating = profile.value?.average_rating
  if (rating === null || rating === undefined) return t('instructors.profile.noRating')
  return formatNumber(rating, locale.value)
})

const experienceLabel = computed(() =>
  t('instructors.profile.years', {
    count: formatNumber(profile.value?.years_of_experience ?? 0, locale.value),
  }),
)

const slotsByDay = computed(() => {
  const slots = profile.value?.availability_slots ?? []
  const now = Date.now()
  const groups = new Map<string, { dayLabel: string; slots: AvailabilitySlot[] }>()
  for (const slot of slots) {
    const dt = new Date(slot.start_at)
    if (Number.isNaN(dt.getTime()) || dt.getTime() <= now) continue
    const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: userTimezone.value }).format(dt)
    const dayLabel = new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      timeZone: userTimezone.value,
    }).format(dt)
    const existing = groups.get(dayKey)
    if (existing) {
      existing.slots.push(slot)
    } else {
      groups.set(dayKey, { dayLabel, slots: [slot] })
    }
  }
  return Array.from(groups.entries()).map(([key, val]) => ({ key, ...val }))
})

const selectedSlot = computed(
  () => (profile.value?.availability_slots ?? []).find((s) => s.id === selectedSlotId.value) ?? null,
)

function formatSlotHour(iso: string): string {
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: userTimezone.value,
  }).format(dt)
}

function formatFullSlot(slot: AvailabilitySlot): string {
  const dt = new Date(slot.start_at)
  if (Number.isNaN(dt.getTime())) return slot.start_at
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: userTimezone.value,
  }).format(dt)
}

async function handleToggleFavorite(): Promise<void> {
  if (!profile.value) return
  const next = !profile.value.is_favorite
  profile.value.is_favorite = next
  try {
    await toggleFavoriteInstructor(profile.value.id, next)
    toast.success(
      next ? t('student.discovery.favoriteAdded') : t('student.discovery.favoriteRemoved'),
    )
  } catch {
    profile.value.is_favorite = !next
    toast.error(t('errors.action'))
  }
}

async function handleBook(): Promise<void> {
  if (!profile.value) return
  bookingError.value = ''
  bookingSuccess.value = false

  if (!selectedSlot.value) {
    const now = Date.now()
    const firstAvailable = (profile.value.availability_slots ?? []).find(
      (s) => !s.is_booked && Date.parse(s.start_at) > now,
    )
    if (firstAvailable) {
      selectedSlotId.value = firstAvailable.id
    } else {
      bookingError.value = t('student.booking.selectSlotPrompt')
      return
    }
  }

  bookingSubmitting.value = true
  try {
    await createBooking({
      instructor_id: profile.value.id,
      slot_id: selectedSlotId.value,
      is_trial: isTrial.value,
      note: bookingNote.value.trim(),
    })
    const slot = (profile.value.availability_slots ?? []).find((s) => s.id === selectedSlotId.value)
    if (slot) slot.is_booked = true
    selectedSlotId.value = ''
    bookingNote.value = ''
    bookingSuccess.value = true
    toast.success(t('student.booking.success'))
  } catch {
    bookingError.value = t('student.booking.conflict')
    toast.error(t('student.booking.conflict'))
  } finally {
    bookingSubmitting.value = false
  }
}

async function load(): Promise<void> {
  if (!instructorId.value) {
    error.value = t('instructors.profile.notFound')
    loading.value = false
    return
  }

  loading.value = true
  error.value = ''
  selectedSlotId.value = ''
  bookingSuccess.value = false
  bookingError.value = ''

  try {
    profile.value = await fetchInstructor(instructorId.value)
    const now = Date.now()
    const firstFree = (profile.value.availability_slots ?? []).find(
      (s) => !s.is_booked && Date.parse(s.start_at) > now,
    )
    if (firstFree) {
      selectedSlotId.value = firstFree.id
    }
  } catch {
    profile.value = null
    error.value = t('instructors.profile.error')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
})

watch(instructorId, () => {
  void load()
})
</script>

<template>
  <section class="detail-page" data-test="instructor-detail">
    <RouterLink :to="{ name: 'dashboard-student-discover' }" class="back-link">
      <ArrowRight :size="16" aria-hidden="true" />
      {{ t('instructors.profile.back') }}
    </RouterLink>

    <p v-if="loading" class="state" data-test="profile-loading">
      <LoaderCircle :size="16" class="spin" aria-hidden="true" />
      {{ t('common.loading') }}
    </p>

    <p v-else-if="error" class="banner" role="alert" data-test="profile-error">{{ error }}</p>

    <template v-else-if="profile">
      <header class="profile-header">
        <span class="avatar" aria-hidden="true">
          <img v-if="avatarSrc" :src="avatarSrc" :alt="displayName" />
          <template v-else>{{ displayName.charAt(0) }}</template>
        </span>
        <div class="identity">
          <p class="eyebrow">{{ t('instructors.profile.eyebrow') }}</p>
          <div class="name-row">
            <h2 data-test="profile-name">{{ displayName }}</h2>
            <button
              type="button"
              class="fav-pill"
              :class="{ 'is-fav': profile.is_favorite }"
              data-test="detail-favorite"
              @click="handleToggleFavorite"
            >
              <Heart :size="15" :fill="profile.is_favorite ? 'currentColor' : 'none'" />
              <span>
                {{
                  profile.is_favorite
                    ? t('student.discovery.favoriteRemove')
                    : t('student.discovery.favoriteAdd')
                }}
              </span>
            </button>
          </div>
          <p class="summary">{{ profile.short_summary }}</p>
        </div>
        <div class="highlight">
          <span class="highlight-label">{{ t('instructors.profile.rate') }}</span>
          <strong data-test="profile-rate">{{ rateLabel }}</strong>
        </div>
      </header>

      <div class="workspace-grid">
        <div class="main-col">
          <div class="facts">
            <div class="fact">
              <Star :size="16" aria-hidden="true" />
              <span>{{ t('instructors.profile.rating') }}</span>
              <strong data-test="profile-rating">{{ ratingLabel }}</strong>
            </div>
            <div class="fact">
              <GraduationCap :size="16" aria-hidden="true" />
              <span>{{ t('instructors.profile.experience') }}</span>
              <strong data-test="profile-experience">{{ experienceLabel }}</strong>
            </div>
            <div class="fact">
              <UserRoundSearch :size="16" aria-hidden="true" />
              <span>{{ t('instructors.profile.education') }}</span>
              <strong>{{ profile.education_level || t('common.notSet') }}</strong>
            </div>
          </div>

          <section class="panel">
            <h3>{{ t('instructors.profile.languages') }}</h3>
            <ul class="chips">
              <li
                v-for="language in profile.teaching_languages"
                :key="language"
                class="chip"
                data-test="profile-language"
              >
                {{ language }}
              </li>
              <li v-if="profile.teaching_languages.length === 0" class="chip chip-muted">
                {{ t('instructors.discovery.noLanguage') }}
              </li>
            </ul>
          </section>

          <section class="panel">
            <h3>{{ t('instructors.profile.bio') }}</h3>
            <p class="bio" data-test="profile-bio">{{ profile.bio || t('instructors.profile.noBio') }}</p>
          </section>

          <section class="panel" data-test="availability-calendar">
            <div class="panel-head">
              <div>
                <h3>
                  <CalendarDays :size="18" class="inline-icon" />
                  {{ t('student.booking.calendarTitle') }}
                </h3>
                <p class="tz-note">
                  <Clock :size="13" />
                  {{ t('student.booking.timezoneLabel', { tz: userTimezone }) }}
                </p>
              </div>
            </div>

            <div v-if="slotsByDay.length === 0" class="empty-box">
              {{ t('student.booking.noSlots') }}
            </div>

            <div v-else class="week-grid">
              <div v-for="day in slotsByDay" :key="day.key" class="day-column">
                <strong class="day-title">{{ day.dayLabel }}</strong>
                <div class="slot-list">
                  <button
                    v-for="slot in day.slots"
                    :key="slot.id"
                    type="button"
                    class="slot-btn"
                    :class="{
                      'is-selected': selectedSlotId === slot.id,
                      'is-booked': slot.is_booked,
                    }"
                    :disabled="slot.is_booked"
                    data-test="availability-slot"
                    @click="selectedSlotId = slot.id"
                  >
                    <span>{{ formatSlotHour(slot.start_at) }}</span>
                    <em v-if="slot.is_booked">{{ t('student.booking.slotBooked') }}</em>
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section class="panel" data-test="instructor-reviews">
            <h3>
              <MessageSquareQuote :size="18" class="inline-icon" />
              {{ t('student.booking.reviewsTitle') }}
            </h3>
            <div v-if="(profile.reviews?.length ?? 0) === 0" class="empty-box">
              {{ t('student.booking.reviewsEmpty') }}
            </div>
            <ul v-else class="reviews-list">
              <li v-for="rev in profile.reviews" :key="rev.id" class="review-card">
                <div class="review-head">
                  <strong>{{ rev.student_name }}</strong>
                  <span class="review-stars">
                    <Star :size="13" fill="currentColor" />
                    {{ formatNumber(rev.rating, locale) }} / {{ formatNumber(5, locale) }}
                  </span>
                </div>
                <p>{{ rev.comment }}</p>
                <span class="review-date">{{ formatDate(rev.created_at, locale) }}</span>
              </li>
            </ul>
          </section>
        </div>

        <aside class="booking-aside">
          <div class="sticky-drawer" data-test="booking-drawer">
            <h3>{{ t('student.booking.drawerTitle') }}</h3>

            <div v-if="selectedSlot" class="selected-box">
              <span class="selected-label">{{ t('student.booking.selectedSlot') }}</span>
              <strong>{{ formatFullSlot(selectedSlot) }}</strong>
            </div>
            <p v-else class="booking-hint">{{ t('student.booking.selectSlotPrompt') }}</p>

            <label class="trial-check">
              <input v-model="isTrial" type="checkbox" data-test="trial-checkbox" />
              <span>{{ t('student.booking.trialOption') }}</span>
            </label>

            <label class="note-field">
              <span>{{ t('student.booking.noteLabel') }}</span>
              <textarea
                v-model="bookingNote"
                rows="3"
                :placeholder="t('student.booking.notePlaceholder')"
                data-test="booking-note"
              ></textarea>
            </label>

            <p class="policy-note">{{ t('student.booking.policyNotice') }}</p>

            <p v-if="bookingError" class="inline-error" role="alert">{{ bookingError }}</p>

            <div v-if="bookingSuccess" class="inline-success" role="status" data-test="booking-success">
              <CheckCircle2 :size="16" />
              <span>{{ t('student.booking.success') }}</span>
              <button
                type="button"
                class="go-classes-btn"
                @click="router.push({ name: 'dashboard-classes' })"
              >
                {{ t('student.booking.goToClasses') }}
              </button>
            </div>

            <button
              type="button"
              class="book-button"
              :disabled="bookingSubmitting"
              data-test="book-class"
              @click="handleBook"
            >
              <CalendarPlus :size="17" aria-hidden="true" />
              {{ bookingSubmitting ? t('student.booking.submitting') : t('instructors.profile.book') }}
            </button>
          </div>
        </aside>
      </div>
    </template>
  </section>
</template>

<style scoped>
.detail-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  font-weight: 600;
  text-decoration: none;
}

.back-link:hover {
  color: var(--primary);
}

.state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  padding: 32px 0;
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

.profile-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 20px;
  padding: 26px 28px;
  background: linear-gradient(135deg, var(--card-bg) 0%, var(--primary-light) 180%);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 84px;
  height: 84px;
  overflow: hidden;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--primary), var(--primary-hover));
  color: #fff;
  font-size: 34px;
  font-weight: 700;
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.identity {
  flex: 1 1 240px;
  min-width: 0;
}

.name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.identity h2 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-title);
}

.fav-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--card-bg);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
}

.fav-pill.is-fav {
  border-color: #e11d48;
  color: #e11d48;
}

.summary {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  line-height: 1.8;
}

.highlight {
  flex: none;
  padding: 12px 18px;
  border-radius: var(--radius);
  background: var(--card-bg);
  text-align: center;
}

.highlight-label {
  display: block;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.highlight strong {
  display: block;
  margin-top: 2px;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.workspace-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 20px;
  align-items: start;
}

.main-col {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 14px;
}

.fact {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 18px;
  background: var(--card-bg);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.fact strong {
  margin-inline-start: auto;
  color: var(--text);
  font-size: var(--font-size-sm);
}

.panel {
  padding: 20px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.panel h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.inline-icon {
  flex: none;
}

.panel-head {
  margin-bottom: 14px;
}

.tz-note {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.chip {
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.chip-muted {
  background: var(--bg);
  color: var(--text-muted);
}

.bio {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  line-height: 2;
  white-space: pre-line;
}

.week-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
  gap: 12px;
}

.day-column {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.day-title {
  color: var(--text);
  font-size: var(--font-size-xs);
  text-align: center;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--border);
}

.slot-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.slot-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 7px 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card-bg);
  color: var(--text);
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    color 0.15s ease;
}

.slot-btn:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}

.slot-btn.is-selected {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.slot-btn.is-booked {
  background: var(--bg);
  color: var(--text-muted);
  opacity: 0.55;
  cursor: not-allowed;
}

.slot-btn em {
  font-style: normal;
  font-size: 10px;
}

.empty-box {
  padding: 18px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
}

.reviews-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.review-card {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.review-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: var(--font-size-sm);
}

.review-stars {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #d97706;
  font-weight: 700;
  font-size: var(--font-size-xs);
}

.review-card p {
  margin: 0 0 6px;
  color: var(--text);
  font-size: var(--font-size-xs);
  line-height: 1.8;
}

.review-date {
  color: var(--text-muted);
  font-size: 11px;
}

.sticky-drawer {
  position: sticky;
  top: 86px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 22px;
  background: var(--card-bg);
  border: 1px solid rgba(31, 111, 92, 0.16);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.sticky-drawer h3 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.selected-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border-radius: var(--radius);
  background: var(--primary-light);
  color: var(--primary);
}

.selected-label {
  font-size: 11px;
  opacity: 0.85;
}

.selected-box strong {
  font-size: var(--font-size-sm);
}

.booking-hint {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.trial-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
}

.trial-check input {
  accent-color: var(--primary);
}

.note-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.note-field textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-size: var(--font-size-xs);
  resize: vertical;
}

.note-field textarea:focus {
  outline: none;
  border-color: var(--primary);
}

.policy-note {
  margin: 0;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.6;
}

.inline-error {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: rgba(185, 28, 28, 0.08);
  color: var(--error);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.inline-success {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: var(--radius);
  background: #f0fdf4;
  color: #166534;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.go-classes-btn {
  align-self: flex-start;
  padding: 6px 12px;
  border: 1px solid #166534;
  border-radius: 8px;
  background: #fff;
  color: #166534;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.book-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 12px 20px;
  border: 1px solid var(--primary);
  border-radius: var(--radius);
  background: var(--primary);
  color: #fff;
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 700;
  cursor: pointer;
  transition: background 0.2s ease;
}

.book-button:hover:not(:disabled) {
  background: var(--primary-hover);
}

.book-button:disabled {
  cursor: not-allowed;
  opacity: 0.7;
}

@media (max-width: 960px) {
  .workspace-grid {
    grid-template-columns: 1fr;
  }

  .sticky-drawer {
    position: static;
  }
}
</style>
