import type { AppLocale } from '.'

/** Persian digits for `fa`, plain Latin digits for `en`. */
export function numberLocale(locale: string): string {
  return locale === 'fa' ? 'fa-IR' : 'en-US'
}

export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(numberLocale(locale)).format(value)
}

export function formatCurrency(value: number, locale: string): string {
  return formatNumber(value, locale)
}

export function formatDate(
  value: string,
  locale: string,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' },
): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(numberLocale(locale), options).format(date)
}

export function formatToday(locale: AppLocale | string): string {
  return new Intl.DateTimeFormat(numberLocale(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date())
}

const KNOWN_LANGUAGE_CODES = [
  'english',
  'german',
  'french',
  'arabic',
  'turkish',
  'spanish',
  'italian',
] as const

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

export function normalizeLanguageCode(raw?: string | null): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  const lower = trimmed.toLowerCase()
  if ((KNOWN_LANGUAGE_CODES as readonly string[]).includes(lower)) return lower
  return LEGACY_LANGUAGE_MAP[trimmed] ?? trimmed
}

export function localizeLanguage(raw: string, t: (key: string) => string): string {
  const code = normalizeLanguageCode(raw)
  if ((KNOWN_LANGUAGE_CODES as readonly string[]).includes(code)) {
    return t(`profile.languageOptions.${code}`)
  }
  return raw
}

