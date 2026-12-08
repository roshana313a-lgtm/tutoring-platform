<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  CalendarClock,
  CheckCircle2,
  Layers,
  LoaderCircle,
  PlusCircle,
  Users,
} from 'lucide-vue-next'

import { formatDate, formatNumber } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import {
  createInstructorPackage,
  fetchInstructorPackages,
  type DayOfWeek,
  type InstructorPackageEnrollment,
  type TermPackage,
} from '../../packages/api/packages'

const DAYS: DayOfWeek[] = [
  'Saturday',
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
]

const { t, locale } = useI18n()
const toast = useToast()

const loading = ref(true)
const error = ref('')
const submitting = ref(false)
const formError = ref('')
const packages = ref<TermPackage[]>([])
const enrollments = ref<InstructorPackageEnrollment[]>([])

const form = reactive<{
  title: string
  total_sessions: number
  price: number
  duration_minutes: number
  day_of_week: DayOfWeek
  start_time: string
}>({
  title: '',
  total_sessions: 8,
  price: 3200000,
  duration_minutes: 60,
  day_of_week: 'Monday',
  start_time: '18:00',
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const data = await fetchInstructorPackages()
    packages.value = data.packages
    enrollments.value = data.enrollments
  } catch {
    error.value = t('errors.action')
  } finally {
    loading.value = false
  }
}

async function handleCreate(): Promise<void> {
  formError.value = ''
  const title = form.title.trim()
  const totalSessions = Number(form.total_sessions)
  const price = Number(form.price)
  const durationMinutes = Number(form.duration_minutes)

  if (
    title.length < 3 ||
    !Number.isInteger(totalSessions) ||
    totalSessions < 1 ||
    totalSessions > 52 ||
    !Number.isInteger(price) ||
    price < 0 ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 15 ||
    durationMinutes > 240 ||
    !/^([01]\d|2[0-3]):([0-5]\d)$/.test(form.start_time)
  ) {
    formError.value = t('instructor.packages.validationError')
    return
  }

  submitting.value = true
  try {
    const created = await createInstructorPackage({
      title,
      total_sessions: totalSessions,
      price,
      duration_minutes: durationMinutes,
      day_of_week: form.day_of_week,
      start_time: form.start_time,
    })
    packages.value = [created, ...packages.value]
    form.title = ''
    toast.success(t('instructor.packages.createdSuccess'))
  } catch {
    formError.value = t('errors.action')
    toast.error(t('errors.action'))
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  void load()
})
</script>

<template>
  <section class="packages-page" data-test="instructor-packages-page">
    <header class="page-banner">
      <div>
        <p class="eyebrow">{{ t('instructor.packages.eyebrow') }}</p>
        <h2>{{ t('instructor.packages.title') }}</h2>
        <p class="subtitle">{{ t('instructor.packages.subtitle') }}</p>
      </div>
      <div class="banner-stat">
        <Layers :size="20" aria-hidden="true" />
        <div>
          <strong>{{ formatNumber(packages.length, locale) }}</strong>
          <span>{{ t('instructor.packages.activeTermsTitle') }}</span>
        </div>
      </div>
    </header>

    <div class="workspace-grid">
      <section class="panel form-panel">
        <h3>
          <PlusCircle :size="18" aria-hidden="true" />
          {{ t('instructor.packages.formTitle') }}
        </h3>

        <form class="pkg-form" data-test="create-package-form" @submit.prevent="handleCreate">
          <label class="field">
            <span>{{ t('instructor.packages.titleLabel') }}</span>
            <input
              v-model="form.title"
              type="text"
              required
              minlength="3"
              maxlength="160"
              :placeholder="t('instructor.packages.titlePlaceholder')"
              data-test="pkg-title"
            />
          </label>

          <div class="field-row">
            <label class="field">
              <span>{{ t('instructor.packages.totalSessionsLabel') }}</span>
              <input
                v-model.number="form.total_sessions"
                type="number"
                required
                min="1"
                max="52"
                data-test="pkg-sessions"
              />
            </label>

            <label class="field">
              <span>{{ t('instructor.packages.durationLabel') }}</span>
              <input
                v-model.number="form.duration_minutes"
                type="number"
                required
                min="15"
                max="240"
                step="15"
                data-test="pkg-duration"
              />
            </label>
          </div>

          <div class="field-row">
            <label class="field">
              <span>{{ t('instructor.packages.dayOfWeekLabel') }}</span>
              <select v-model="form.day_of_week" data-test="pkg-day">
                <option v-for="day in DAYS" :key="day" :value="day">
                  {{ t(`student.packages.days.${day}`) }}
                </option>
              </select>
            </label>

            <label class="field">
              <span>{{ t('instructor.packages.startTimeLabel') }}</span>
              <input v-model="form.start_time" type="time" required data-test="pkg-time" />
            </label>
          </div>

          <label class="field">
            <span>{{ t('instructor.packages.priceLabel') }}</span>
            <input
              v-model.number="form.price"
              type="number"
              required
              min="0"
              step="50000"
              data-test="pkg-price"
            />
          </label>

          <p v-if="formError" class="inline-error" role="alert" data-test="pkg-form-error">
            {{ formError }}
          </p>

          <button
            type="submit"
            class="primary-btn"
            :disabled="submitting"
            data-test="pkg-submit"
          >
            <PlusCircle :size="16" aria-hidden="true" />
            {{
              submitting
                ? t('instructor.packages.creatingBtn')
                : t('instructor.packages.createBtn')
            }}
          </button>
        </form>
      </section>

      <div class="lists-col">
        <section class="panel">
          <h3>
            <CalendarClock :size="18" aria-hidden="true" />
            {{ t('instructor.packages.activeTermsTitle') }}
          </h3>

          <p v-if="loading" class="state">
            <LoaderCircle :size="16" class="spin" />
            {{ t('common.loading') }}
          </p>

          <p v-else-if="error" class="inline-error" role="alert">{{ error }}</p>

          <div v-else-if="packages.length === 0" class="empty-box" data-test="packages-empty">
            {{ t('instructor.packages.activeTermsEmpty') }}
          </div>

          <div v-else class="package-cards" data-test="instructor-packages-list">
            <article
              v-for="pkg in packages"
              :key="pkg.id"
              class="package-card"
              data-test="instructor-package-card"
            >
              <div class="pkg-card-head">
                <strong>{{ pkg.title }}</strong>
                <span class="active-badge">
                  <CheckCircle2 :size="13" />
                  {{ t('instructor.packages.statusActive') }}
                </span>
              </div>

              <p class="pkg-schedule">
                {{
                  t('student.packages.weeklySchedule', {
                    day: t(`student.packages.days.${pkg.day_of_week}`),
                    time: pkg.start_time,
                  })
                }}
              </p>

              <div class="pkg-meta">
                <span>
                  {{ formatNumber(pkg.total_sessions, locale) }}
                  {{ t('instructor.packages.sessionsUnit') }}
                </span>
                <span>
                  {{ formatNumber(pkg.duration_minutes, locale) }}
                  {{ t('instructor.packages.minutesUnit') }}
                </span>
                <span>
                  {{ formatNumber(pkg.enrolled_count ?? 0, locale) }}
                  {{ t('instructor.packages.studentsUnit') }}
                </span>
              </div>

              <div class="pkg-price">
                {{ formatNumber(pkg.price, locale) }} {{ t('common.currency') }}
              </div>
            </article>
          </div>
        </section>

        <section class="panel">
          <h3>
            <Users :size="18" aria-hidden="true" />
            {{ t('instructor.packages.enrolledListTitle') }}
          </h3>

          <div
            v-if="!loading && enrollments.length === 0"
            class="empty-box"
            data-test="enrollments-empty"
          >
            {{ t('instructor.packages.enrolledListEmpty') }}
          </div>

          <div v-else-if="enrollments.length > 0" class="enrollment-list" data-test="instructor-enrollments-list">
            <article
              v-for="item in enrollments"
              :key="item.id"
              class="enrollment-row"
              data-test="instructor-enrollment-row"
            >
              <div class="enrollment-main">
                <strong>{{ item.student_name }}</strong>
                <span class="muted">{{ item.student_email }}</span>
                <p class="enrollment-pkg">{{ item.package_title }}</p>
              </div>

              <div class="enrollment-meta">
                <span class="paid-badge">{{ t('instructor.packages.paidStatus') }}</span>
                <strong>
                  {{ formatNumber(item.amount_paid, locale) }} {{ t('common.currency') }}
                </strong>
                <span class="muted">
                  {{ formatDate(item.created_at, locale) }} · {{ item.payment_reference }}
                </span>
              </div>
            </article>
          </div>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.packages-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 26px;
  background: linear-gradient(135deg, var(--primary-light) 0%, var(--card-bg) 90%);
  border: 1px solid rgba(31, 111, 92, 0.16);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.page-banner h2 {
  margin: 0 0 6px;
  color: var(--text);
  font-size: var(--font-size-title);
}

.subtitle {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.banner-stat {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  border-radius: var(--radius);
  background: var(--card-bg);
  border-top: 3px solid var(--primary);
  color: var(--primary);
}

.banner-stat strong {
  display: block;
  font-size: var(--font-size-title);
  line-height: 1.1;
}

.banner-stat span {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.workspace-grid {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.lists-col {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.panel {
  padding: 22px 24px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  border-top: 2px solid var(--primary);
}

.panel h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 16px;
  color: var(--primary);
  font-size: var(--font-size-body);
}

.pkg-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--text);
}

.field input,
.field select {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-sm);
}

.field input:focus,
.field select:focus {
  outline: none;
  border-color: var(--primary);
}

.primary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 11px 18px;
  border: 1px solid var(--primary);
  border-radius: var(--radius);
  background: var(--primary);
  color: #fff;
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 700;
  cursor: pointer;
}

.primary-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.primary-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  padding: 24px 0;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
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

.empty-box {
  padding: 20px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
}

.package-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 14px;
}

.package-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--border);
  border-top: 3px solid var(--primary);
  border-radius: var(--radius);
  background: var(--bg);
}

.pkg-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.pkg-card-head strong {
  color: var(--text);
  font-size: var(--font-size-sm);
}

.active-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.pkg-schedule {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.pkg-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-size: 11px;
}

.pkg-price {
  margin-top: auto;
  color: var(--primary);
  font-size: var(--font-size-body);
  font-weight: 800;
}

.enrollment-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.enrollment-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.enrollment-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.enrollment-pkg {
  margin: 4px 0 0;
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.enrollment-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  font-size: var(--font-size-xs);
}

.paid-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: #dcfce7;
  color: #166534;
  font-size: 11px;
  font-weight: 700;
}

.muted {
  color: var(--text-muted);
  font-size: 11px;
}

@media (max-width: 960px) {
  .workspace-grid {
    grid-template-columns: 1fr;
  }

  .enrollment-meta {
    align-items: flex-start;
  }
}
</style>
