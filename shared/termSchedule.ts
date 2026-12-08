export type DayOfWeek =
  | 'Sunday'
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'

export const DAYS_OF_WEEK: readonly DayOfWeek[] = [
  'Saturday',
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
] as const

const DAY_INDEX_BY_NAME: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
}

export interface GeneratedTermSession {
  session_number: number
  start_at: string
  end_at: string
}

export interface ScheduleInterval {
  id?: string
  start_at: string
  end_at: string
  status?: string
  session_status?: string
}

export interface ScheduleConflict {
  session_number: number
  start_at: string
  end_at: string
  conflicting_with_start: string
  conflicting_with_end: string
}

export function normalizeDayOfWeek(day: string): DayOfWeek {
  const key = day.trim().toLowerCase()
  const idx = DAY_INDEX_BY_NAME[key]
  if (idx === undefined) {
    throw new Error(`Invalid day_of_week: ${day}`)
  }
  const canonical: DayOfWeek[] = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ]
  return canonical[idx]!
}

export function dayOfWeekToIndex(day: string): number {
  const idx = DAY_INDEX_BY_NAME[day.trim().toLowerCase()]
  if (idx === undefined) {
    throw new Error(`Invalid day_of_week: ${day}`)
  }
  return idx
}

export function parseStartTime(startTime: string): { hour: number; minute: number } {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(startTime.trim())
  if (!match) {
    throw new Error(`Invalid start_time format (expected HH:MM): ${startTime}`)
  }
  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
  }
}

/**
 * Generates `total_sessions` weekly class intervals matching `day_of_week` and `start_time`
 * starting from the next upcoming occurrence strictly after `fromDate`.
 * `timezoneOffsetMinutes` defaults to 210 (Asia/Tehran, UTC+03:30) so wall-clock times remain
 * consistent regardless of host OS timezone.
 */
export function generateTermClassDates(params: {
  day_of_week: string
  start_time: string
  total_sessions: number
  duration_minutes: number
  fromDate?: Date
  timezoneOffsetMinutes?: number
}): GeneratedTermSession[] {
  const targetDow = dayOfWeekToIndex(params.day_of_week)
  const { hour, minute } = parseStartTime(params.start_time)
  const totalSessions = Math.trunc(params.total_sessions)
  const durationMinutes = Math.trunc(params.duration_minutes)

  if (!Number.isFinite(totalSessions) || totalSessions < 1 || totalSessions > 52) {
    throw new Error('total_sessions must be an integer between 1 and 52')
  }
  if (!Number.isFinite(durationMinutes) || durationMinutes < 15 || durationMinutes > 240) {
    throw new Error('duration_minutes must be an integer between 15 and 240')
  }

  const offsetMs = (params.timezoneOffsetMinutes ?? 210) * 60_000
  const baseUtcMs = (params.fromDate ?? new Date()).getTime()
  const localRef = new Date(baseUtcMs + offsetMs)

  const currentDow = localRef.getUTCDay()
  let daysUntil = (targetDow - currentDow + 7) % 7

  const firstLocalMs = Date.UTC(
    localRef.getUTCFullYear(),
    localRef.getUTCMonth(),
    localRef.getUTCDate() + daysUntil,
    hour,
    minute,
    0,
    0,
  )

  if (firstLocalMs <= localRef.getTime()) {
    daysUntil += 7
  }

  const sessions: GeneratedTermSession[] = []
  for (let i = 0; i < totalSessions; i += 1) {
    const sessionLocalMs = Date.UTC(
      localRef.getUTCFullYear(),
      localRef.getUTCMonth(),
      localRef.getUTCDate() + daysUntil + i * 7,
      hour,
      minute,
      0,
      0,
    )
    const startUtcMs = sessionLocalMs - offsetMs
    const endUtcMs = startUtcMs + durationMinutes * 60_000
    sessions.push({
      session_number: i + 1,
      start_at: new Date(startUtcMs).toISOString(),
      end_at: new Date(endUtcMs).toISOString(),
    })
  }

  return sessions
}

export function intervalsOverlap(
  aStartIso: string,
  aEndIso: string,
  bStartIso: string,
  bEndIso: string,
): boolean {
  const aStart = Date.parse(aStartIso)
  const aEnd = Date.parse(aEndIso)
  const bStart = Date.parse(bStartIso)
  const bEnd = Date.parse(bEndIso)
  if (![aStart, aEnd, bStart, bEnd].every(Number.isFinite)) return false
  return aStart < bEnd && aEnd > bStart
}

function isActiveScheduleInterval(item: ScheduleInterval): boolean {
  if (item.session_status === 'cancelled') return false
  if (
    item.status &&
    (item.status.startsWith('cancelled_') || item.status.startsWith('no_show_'))
  ) {
    return false
  }
  return true
}

export function findScheduleConflicts(
  candidates: GeneratedTermSession[],
  existingIntervals: ScheduleInterval[],
): ScheduleConflict[] {
  const activeExisting = existingIntervals.filter(isActiveScheduleInterval)
  const conflicts: ScheduleConflict[] = []

  for (const candidate of candidates) {
    for (const existing of activeExisting) {
      if (intervalsOverlap(candidate.start_at, candidate.end_at, existing.start_at, existing.end_at)) {
        conflicts.push({
          session_number: candidate.session_number,
          start_at: candidate.start_at,
          end_at: candidate.end_at,
          conflicting_with_start: existing.start_at,
          conflicting_with_end: existing.end_at,
        })
        break
      }
    }
  }

  return conflicts
}
