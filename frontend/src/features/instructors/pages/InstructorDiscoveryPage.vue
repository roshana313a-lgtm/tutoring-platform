<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  CalendarCheck,
  Columns2,
  Heart,
  LoaderCircle,
  RotateCcw,
  Search,
  Star,
  UserRoundSearch,
  X,
} from 'lucide-vue-next'

import { resolveMediaUrl } from '../../../shared/api/media'
import { formatNumber, localizeLanguage } from '../../../i18n/format'
import { useToast } from '../../../shared/ui/useToast'
import { toggleFavoriteInstructor } from '../../student/api/student'
import { fetchInstructors, type InstructorListItem } from '../api/instructors'

const { t, locale } = useI18n()
const toast = useToast()

const LANGUAGE_CHIPS = [
  'انگلیسی',
  'آلمانی',
  'فرانسوی',
  'اسپانیایی',
  'عربی',
  'ترکی استانبولی',
]

const instructors = ref<InstructorListItem[]>([])
const loading = ref(true)
const error = ref('')
const search = ref('')
// A number input may hand back a number instead of a string, so keep both.
const maxPrice = ref<string | number>('')
const selectedLanguage = ref('')
const sortBy = ref('default')
const favoritesOnly = ref(false)
const compareIds = ref<string[]>([])
const compareModalOpen = ref(false)

const visibleInstructors = computed(() => {
  if (!favoritesOnly.value) return instructors.value
  return instructors.value.filter((item) => item.is_favorite)
})

const comparedInstructors = computed(() =>
  instructors.value.filter((item) => compareIds.value.includes(item.id)),
)

function instructorName(instructor: InstructorListItem): string {
  const fullName = instructor.full_name?.trim()
  if (fullName) return fullName
  return instructor.email.split('@')[0] ?? '—'
}

function avatarSrc(instructor: InstructorListItem): string | null {
  return resolveMediaUrl(instructor.avatar_url)
}

function languages(instructor: InstructorListItem): string[] {
  return instructor.teaching_languages ?? []
}

function rate(instructor: InstructorListItem): string {
  if (!instructor.hourly_rate) return t('common.negotiable')
  return `${formatNumber(instructor.hourly_rate, locale.value)} ${t('common.perHour')}`
}

function formatSlotPreview(iso?: string | null): string {
  if (!iso) return t('student.discovery.noSlot')
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-US', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed)
}

function priceQuery(): number | undefined {
  const raw = maxPrice.value
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : undefined
  }

  const trimmed = raw.trim()
  if (trimmed === '') return undefined

  const parsed = Number(trimmed)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''

  try {
    instructors.value = await fetchInstructors({
      search: search.value.trim() || undefined,
      max_price: priceQuery(),
      language: selectedLanguage.value || undefined,
      sort: sortBy.value !== 'default' ? sortBy.value : undefined,
    })
  } catch {
    error.value = t('errors.instructors')
  } finally {
    loading.value = false
  }
}

function selectLanguageChip(lang: string): void {
  selectedLanguage.value = selectedLanguage.value === lang ? '' : lang
  void load()
}

function onSortChange(): void {
  void load()
}

async function handleToggleFavorite(instructor: InstructorListItem): Promise<void> {
  const next = !instructor.is_favorite
  instructor.is_favorite = next
  try {
    await toggleFavoriteInstructor(instructor.id, next)
    toast.success(
      next ? t('student.discovery.favoriteAdded') : t('student.discovery.favoriteRemoved'),
    )
  } catch {
    instructor.is_favorite = !next
    toast.error(t('errors.action'))
  }
}

function toggleCompare(id: string): void {
  const idx = compareIds.value.indexOf(id)
  if (idx >= 0) {
    compareIds.value.splice(idx, 1)
    return
  }
  if (compareIds.value.length >= 3) {
    toast.info(t('student.discovery.compareLimit'))
    return
  }
  compareIds.value.push(id)
}

function clearCompare(): void {
  compareIds.value = []
  compareModalOpen.value = false
}

function reset(): void {
  search.value = ''
  maxPrice.value = ''
  selectedLanguage.value = ''
  sortBy.value = 'default'
  favoritesOnly.value = false
  void load()
}

onMounted(() => {
  void load()
})
</script>

<template>
  <section class="discovery-page" data-test="instructor-discovery">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('instructors.discovery.eyebrow') }}</p>
        <h2>{{ t('instructors.discovery.title') }}</h2>
        <p class="subtitle">{{ t('instructors.discovery.subtitle') }}</p>
      </div>
    </header>

    <form class="filters" data-test="discovery-filters" @submit.prevent="load">
      <label class="field field-search">
        <span>{{ t('instructors.discovery.search') }}</span>
        <span class="input-shell">
          <Search :size="16" aria-hidden="true" />
          <input
            v-model="search"
            type="search"
            data-test="discovery-search"
            :placeholder="t('instructors.discovery.searchPlaceholder')"
          />
        </span>
      </label>

      <label class="field field-price">
        <span>{{ t('instructors.discovery.maxPrice') }}</span>
        <span class="input-shell">
          <input
            v-model="maxPrice"
            type="number"
            min="0"
            step="10000"
            data-test="max-price"
            :placeholder="t('instructors.discovery.maxPricePlaceholder')"
          />
          <em>{{ t('common.currency') }}</em>
        </span>
      </label>

      <label class="field field-sort">
        <span>{{ t('student.discovery.sortLabel') }}</span>
        <span class="input-shell">
          <select v-model="sortBy" data-test="discovery-sort" @change="onSortChange">
            <option value="default">{{ t('student.discovery.sortDefault') }}</option>
            <option value="rating">{{ t('student.discovery.sortRating') }}</option>
            <option value="price_asc">{{ t('student.discovery.sortPriceAsc') }}</option>
            <option value="price_desc">{{ t('student.discovery.sortPriceDesc') }}</option>
            <option value="experience">{{ t('student.discovery.sortExperience') }}</option>
          </select>
        </span>
      </label>

      <div class="filter-actions">
        <button type="submit" class="primary-button" data-test="discovery-submit">
          {{ t('instructors.discovery.submit') }}
        </button>
        <button type="button" class="ghost-button" data-test="discovery-reset" @click="reset">
          <RotateCcw :size="15" aria-hidden="true" />
          {{ t('instructors.discovery.reset') }}
        </button>
      </div>
    </form>

    <div class="chip-toolbar" data-test="discovery-chip-toolbar">
      <button
        type="button"
        class="filter-chip"
        :class="{ 'is-active': selectedLanguage === '' }"
        @click="selectLanguageChip('')"
      >
        {{ t('student.discovery.allLanguages') }}
      </button>
      <button
        v-for="lang in LANGUAGE_CHIPS"
        :key="lang"
        type="button"
        class="filter-chip"
        :class="{ 'is-active': selectedLanguage === lang }"
        @click="selectLanguageChip(lang)"
      >
        {{ localizeLanguage(lang, t) }}
      </button>
      <button
        type="button"
        class="filter-chip fav-chip"
        :class="{ 'is-active': favoritesOnly }"
        data-test="favorites-only-toggle"
        @click="favoritesOnly = !favoritesOnly"
      >
        <Heart :size="13" />
        {{ t('student.discovery.favoritesOnly') }}
      </button>
    </div>

    <div v-if="loading" class="skeleton-wrap" data-test="discovery-loading">
      <p class="state">
        <LoaderCircle :size="16" class="spin" aria-hidden="true" />
        {{ t('common.loading') }}
      </p>
      <div class="card-grid" aria-hidden="true">
        <div v-for="n in 3" :key="n" class="skeleton-card"></div>
      </div>
    </div>

    <p v-else-if="error" class="banner" role="alert" data-test="discovery-error">{{ error }}</p>

    <div v-else-if="visibleInstructors.length === 0" class="empty" data-test="discovery-empty">
      <UserRoundSearch :size="22" aria-hidden="true" />
      <div>
        <strong>{{ t('instructors.discovery.empty') }}</strong>
        <p>{{ t('instructors.discovery.emptyHint') }}</p>
      </div>
    </div>

    <div v-else class="card-grid">
      <article
        v-for="instructor in visibleInstructors"
        :key="instructor.id"
        class="instructor-card"
        data-test="instructor-card"
      >
        <div class="card-top-bar">
          <label class="compare-check">
            <input
              type="checkbox"
              :checked="compareIds.includes(instructor.id)"
              data-test="compare-checkbox"
              @change="toggleCompare(instructor.id)"
            />
            <span>{{ t('student.discovery.compare') }}</span>
          </label>
          <button
            type="button"
            class="fav-btn"
            :class="{ 'is-fav': instructor.is_favorite }"
            :aria-label="
              instructor.is_favorite
                ? t('student.discovery.favoriteRemove')
                : t('student.discovery.favoriteAdd')
            "
            data-test="favorite-toggle"
            @click="handleToggleFavorite(instructor)"
          >
            <Heart :size="16" :fill="instructor.is_favorite ? 'currentColor' : 'none'" />
          </button>
        </div>

        <div class="card-head">
          <span class="avatar" data-test="instructor-avatar" aria-hidden="true">
            <img
              v-if="avatarSrc(instructor)"
              :src="avatarSrc(instructor)!"
              :alt="instructorName(instructor)"
            />
            <template v-else>{{ instructorName(instructor).charAt(0) }}</template>
          </span>
          <div class="card-identity">
            <h3 data-test="instructor-name">{{ instructorName(instructor) }}</h3>
            <span class="rate" data-test="instructor-rate">{{ rate(instructor) }}</span>
          </div>
        </div>

        <div v-if="instructor.average_rating || instructor.years_of_experience" class="meta-badges">
          <span v-if="instructor.average_rating" class="rating-pill">
            <Star :size="12" />
            {{ formatNumber(instructor.average_rating, locale) }}
            <em v-if="instructor.review_count">
              {{ t('student.discovery.reviewsCount', { count: formatNumber(instructor.review_count, locale) }) }}
            </em>
          </span>
          <span v-if="instructor.years_of_experience" class="exp-pill">
            {{ t('instructors.profile.years', { count: formatNumber(instructor.years_of_experience, locale) }) }}
          </span>
        </div>

        <ul class="chips" :aria-label="t('instructors.profile.languages')">
          <li
            v-for="language in languages(instructor)"
            :key="language"
            class="chip"
            data-test="instructor-language"
          >
            {{ localizeLanguage(language, t) }}
          </li>
        </ul>

        <p class="summary" data-test="instructor-summary">{{ instructor.short_summary }}</p>

        <div v-if="instructor.next_available_slot" class="slot-preview">
          <CalendarCheck :size="14" />
          <span>{{ t('student.discovery.nextSlot') }}: {{ formatSlotPreview(instructor.next_available_slot) }}</span>
        </div>

        <RouterLink
          :to="{ name: 'dashboard-student-discover-detail', params: { id: instructor.id } }"
          class="profile-link"
          data-test="instructor-profile-link"
        >
          {{ t('instructors.discovery.viewProfile') }}
        </RouterLink>
      </article>
    </div>

    <div v-if="compareIds.length > 0" class="compare-tray" data-test="compare-tray">
      <div class="compare-tray-info">
        <Columns2 :size="18" />
        <strong>
          {{ t('student.discovery.compareTrayTitle', { count: formatNumber(compareIds.length, locale) }) }}
        </strong>
        <div class="tray-names">
          <span v-for="item in comparedInstructors" :key="item.id" class="tray-pill">
            {{ instructorName(item) }}
          </span>
        </div>
      </div>
      <div class="compare-tray-actions">
        <button
          type="button"
          class="primary-button"
          :disabled="compareIds.length < 2"
          data-test="open-compare-modal"
          @click="compareModalOpen = true"
        >
          {{ t('student.discovery.compareOpen') }}
        </button>
        <button type="button" class="ghost-button" @click="clearCompare">
          {{ t('student.discovery.compareClear') }}
        </button>
      </div>
    </div>

    <div
      v-if="compareModalOpen"
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      data-test="compare-modal"
      @click.self="compareModalOpen = false"
    >
      <div class="modal-card">
        <header class="modal-header">
          <h3>{{ t('student.discovery.compareModalTitle') }}</h3>
          <button type="button" class="icon-close" :aria-label="t('common.close')" @click="compareModalOpen = false">
            <X :size="18" />
          </button>
        </header>

        <div class="compare-table-wrap">
          <table class="compare-table">
            <thead>
              <tr>
                <th></th>
                <th v-for="item in comparedInstructors" :key="item.id">
                  {{ instructorName(item) }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>{{ t('instructors.profile.rate') }}</th>
                <td v-for="item in comparedInstructors" :key="item.id">{{ rate(item) }}</td>
              </tr>
              <tr>
                <th>{{ t('instructors.profile.rating') }}</th>
                <td v-for="item in comparedInstructors" :key="item.id">
                  {{
                    item.average_rating
                      ? formatNumber(item.average_rating, locale)
                      : t('instructors.profile.noRating')
                  }}
                </td>
              </tr>
              <tr>
                <th>{{ t('instructors.profile.experience') }}</th>
                <td v-for="item in comparedInstructors" :key="item.id">
                  {{ t('instructors.profile.years', { count: formatNumber(item.years_of_experience ?? 0, locale) }) }}
                </td>
              </tr>
              <tr>
                <th>{{ t('instructors.profile.education') }}</th>
                <td v-for="item in comparedInstructors" :key="item.id">
                  {{ item.education_level || t('common.notSet') }}
                </td>
              </tr>
              <tr>
                <th>{{ t('instructors.profile.languages') }}</th>
                <td v-for="item in comparedInstructors" :key="item.id">
                  {{
                    languages(item)
                      .map((l) => localizeLanguage(l, t))
                      .join(locale === 'en' ? ', ' : '، ') || t('instructors.discovery.noLanguage')
                  }}
                </td>
              </tr>
              <tr>
                <th>{{ t('student.discovery.nextSlot') }}</th>
                <td v-for="item in comparedInstructors" :key="item.id">
                  {{ formatSlotPreview(item.next_available_slot) }}
                </td>
              </tr>
              <tr>
                <th></th>
                <td v-for="item in comparedInstructors" :key="item.id">
                  <RouterLink
                    :to="{ name: 'dashboard-student-discover-detail', params: { id: item.id } }"
                    class="profile-link compare-cta"
                    @click="compareModalOpen = false"
                  >
                    {{ t('instructors.discovery.viewProfile') }}
                  </RouterLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.discovery-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding-bottom: 64px;
}

.page-header {
  padding: 24px 28px;
  background: var(--primary-surface);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.page-header h2 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-title);
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.subtitle {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 14px;
  padding: 18px 20px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.field {
  display: flex;
  flex: 1 1 200px;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field > span {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.field-price,
.field-sort {
  flex: 0 1 200px;
}

.input-shell {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text-muted);
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.input-shell:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-light);
}

.input-shell input,
.input-shell select {
  min-width: 0;
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-sm);
}

.input-shell em {
  font-size: var(--font-size-xs);
  font-style: normal;
  white-space: nowrap;
}

.filter-actions {
  display: flex;
  gap: 8px;
}

.chip-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card-bg);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease,
    border-color 0.15s ease;
}

.filter-chip:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.filter-chip.is-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.fav-chip {
  margin-inline-start: auto;
}

.primary-button,
.ghost-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 18px;
  border-radius: var(--radius);
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 700;
  cursor: pointer;
  transition:
    background 0.2s ease,
    color 0.2s ease;
}

.primary-button {
  border: 1px solid var(--primary);
  background: var(--primary);
  color: #fff;
}

.primary-button:hover:not(:disabled) {
  background: var(--primary-hover);
}

.primary-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ghost-button {
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-muted);
}

.ghost-button:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.skeleton-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.skeleton-card {
  height: 240px;
  border-radius: var(--radius-lg);
  background: linear-gradient(90deg, var(--card-bg) 25%, #edeae0 50%, var(--card-bg) 75%);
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
  padding: 12px 0;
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

.empty {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 26px 22px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-lg);
  color: var(--text-muted);
}

.empty strong {
  display: block;
  color: var(--text);
  font-size: var(--font-size-sm);
}

.empty p {
  margin: 4px 0 0;
  font-size: var(--font-size-xs);
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 20px;
}

.instructor-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px 20px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  transition:
    border-color 0.2s ease,
    transform 0.2s ease;
}

.instructor-card:hover {
  border-color: var(--primary);
  transform: translateY(-2px);
}

.card-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.compare-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.compare-check input {
  accent-color: var(--primary);
}

.fav-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--bg);
  color: var(--text-muted);
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease;
}

.fav-btn:hover,
.fav-btn.is-fav {
  border-color: #e11d48;
  color: #e11d48;
}

.card-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 52px;
  height: 52px;
  overflow: hidden;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--primary), var(--primary-hover));
  color: #fff;
  font-size: var(--font-size-title);
  font-weight: 700;
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.card-identity {
  min-width: 0;
}

.card-identity h3 {
  margin: 0;
  color: var(--text);
  font-size: var(--font-size-body);
}

.rate {
  display: block;
  margin-top: 2px;
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 700;
}

.meta-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.rating-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 8px;
  background: #fef3c7;
  color: #b45309;
  font-size: 11px;
  font-weight: 700;
}

.rating-pill em {
  font-style: normal;
  font-weight: 500;
}

.exp-pill {
  padding: 2px 8px;
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.chip {
  padding: 3px 10px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.summary {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  line-height: 1.8;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}

.slot-preview {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--bg);
  color: var(--primary);
  font-size: 11px;
  font-weight: 600;
}

.profile-link {
  display: block;
  margin-top: auto;
  padding: 9px 14px;
  border: 1px solid var(--primary);
  border-radius: var(--radius);
  color: var(--primary);
  font-size: var(--font-size-sm);
  font-weight: 700;
  text-align: center;
  text-decoration: none;
  transition:
    background 0.2s ease,
    color 0.2s ease;
}

.profile-link:hover {
  background: var(--primary);
  color: #fff;
}

.compare-tray {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  width: min(820px, calc(100vw - 32px));
  padding: 14px 20px;
  border: 1px solid var(--primary);
  border-radius: var(--radius-lg);
  background: var(--card-bg);
  box-shadow: 0 18px 38px rgba(0, 0, 0, 0.16);
}

.compare-tray-info {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  color: var(--primary);
  font-size: var(--font-size-sm);
}

.tray-names {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tray-pill {
  padding: 3px 10px;
  border-radius: 8px;
  background: var(--primary-light);
  color: var(--primary);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.compare-tray-actions {
  display: flex;
  gap: 8px;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.5);
}

.modal-card {
  width: min(880px, 100%);
  max-height: 85vh;
  overflow-y: auto;
  padding: 24px;
  border-radius: var(--radius-lg);
  background: var(--card-bg);
  box-shadow: 0 24px 50px rgba(0, 0, 0, 0.24);
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.modal-header h3 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-title);
}

.icon-close {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--bg);
  cursor: pointer;
}

.compare-table-wrap {
  overflow-x: auto;
}

.compare-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-size-sm);
}

.compare-table th,
.compare-table td {
  padding: 12px 14px;
  border-bottom: 1px solid var(--border);
  text-align: start;
  vertical-align: top;
}

.compare-table thead th {
  color: var(--primary);
  font-size: var(--font-size-body);
}

.compare-table tbody th {
  color: var(--text-muted);
  font-weight: 600;
  white-space: nowrap;
}

.compare-cta {
  padding: 7px 12px;
  font-size: var(--font-size-xs);
}

@media (max-width: 600px) {
  .filter-actions {
    width: 100%;
  }

  .primary-button,
  .ghost-button {
    flex: 1;
    justify-content: center;
  }
}
</style>
