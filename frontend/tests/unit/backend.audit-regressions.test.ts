import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const TEST_DB_REL = `tmp-audit-backend-${process.pid}.sqlite`
const TEST_DB_ABS = path.resolve(process.cwd(), TEST_DB_REL)
const TEST_MEDIA_ABS = path.resolve(process.cwd(), `tmp-audit-media-${process.pid}`)

process.env.SQLITE_DB_PATH = TEST_DB_REL
process.env.MEDIA_DIR = TEST_MEDIA_ABS

let baseUrl = ''
let serverInstance: ReturnType<typeof import('../../../server.js')['app']['listen']> | null = null
let storeMod: typeof import('../../../server/store.js')
let dbMod: typeof import('../../../backend/db.js')

async function apiJson<T = unknown>(
  method: string,
  route: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { Connection: 'close' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let parsed: unknown = text
  try {
    parsed = JSON.parse(text)
  } catch {
    // keep raw text (e.g., CSV exports)
  }
  return { status: res.status, data: parsed as T }
}

async function login(email: string, password: string): Promise<string> {
  const res = await apiJson<{ access_token?: string; token?: string }>(
    'POST',
    '/api/v1/auth/login',
    undefined,
    {
      email,
      password,
    },
  )
  const token = res.data?.access_token ?? res.data?.token
  if (res.status !== 200 || !token) {
    throw new Error(`Login failed for ${email}: status=${res.status}`)
  }
  return token
}

beforeAll(async () => {
  const serverMod = await import('../../../server.js')
  storeMod = await import('../../../server/store.js')
  dbMod = await import('../../../backend/db.js')

  await new Promise<void>((resolve) => {
    serverInstance = serverMod.app.listen(0, '127.0.0.1', () => {
      const addr = serverInstance!.address() as AddressInfo
      baseUrl = `http://127.0.0.1:${addr.port}`
      resolve()
    })
  })
})

afterAll(async () => {
  if (serverInstance) {
    serverInstance.closeAllConnections?.()
    await new Promise<void>((resolve) => serverInstance!.close(() => resolve()))
  }
  try {
    dbMod.getDb().close()
  } catch {
    // ignore if already closed
  }
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${TEST_DB_ABS}${suffix}`, { force: true })
  }
  fs.rmSync(TEST_MEDIA_ABS, { recursive: true, force: true })
})

describe('Backend P0/P1 audit regressions (SQLite + Express)', () => {
  it('P0-3: prevents double-booking a slot atomically and catches overlapping intervals', async () => {
    const sara = storeMod.getUserByEmail('sara@institute.com')!
    const amir = storeMod.getUserByEmail('amir@institute.com')!
    const student = storeMod.getUserByEmail('student@institute.com')!
    const studentToken = await login('student@institute.com', 'Student@1234')

    const baseMs = Date.now() + 5 * 86_400_000
    const start1 = new Date(baseMs).toISOString()
    const end1 = new Date(baseMs + 60 * 60_000).toISOString()
    const slot1Id = `slot-atomic-${Date.now()}`

    storeMod.insertSlot({
      id: slot1Id,
      instructor_id: amir.id,
      start_at: start1,
      end_at: end1,
      is_booked: false,
      booked_by_booking_id: null,
    })

    const [r1, r2] = await Promise.all([
      apiJson<{ id?: string; error?: { code: string } }>('POST', '/api/v1/student/bookings', studentToken, {
        instructor_id: amir.id,
        slot_id: slot1Id,
        is_trial: false,
        note: 'Concurrent attempt 1',
      }),
      apiJson<{ id?: string; error?: { code: string } }>('POST', '/api/v1/student/bookings', studentToken, {
        instructor_id: amir.id,
        slot_id: slot1Id,
        is_trial: false,
        note: 'Concurrent attempt 2',
      }),
    ])

    const statuses = [r1.status, r2.status].sort((a, b) => a - b)
    expect(statuses).toEqual([201, 409])

    // Partial overlap with another instructor (starts 30 mins into existing 60-min booking)
    const overlapStart = new Date(baseMs + 30 * 60_000).toISOString()
    const overlapEnd = new Date(baseMs + 90 * 60_000).toISOString()
    const overlapSlotId = `slot-overlap-${Date.now()}`
    storeMod.insertSlot({
      id: overlapSlotId,
      instructor_id: sara.id,
      start_at: overlapStart,
      end_at: overlapEnd,
      is_booked: false,
      booked_by_booking_id: null,
    })

    expect(storeMod.hasStudentBookingConflict(student.id, overlapStart, overlapEnd)).toBe(true)

    const overlapRes = await apiJson<{ error?: { code: string } }>(
      'POST',
      '/api/v1/student/bookings',
      studentToken,
      {
        instructor_id: sara.id,
        slot_id: overlapSlotId,
        is_trial: false,
      },
    )
    expect(overlapRes.status).toBe(409)
    expect(overlapRes.data.error?.code).toBe('BOOKING_CONFLICT')
  })

  it('P0-4: enforces min_cancellation_hours, booking_horizon_days, late homework policy, and status guards', async () => {
    const adminToken = await login('admin@institute.com', 'Admin@1234')
    const studentToken = await login('student@institute.com', 'Student@1234')
    const saraToken = await login('sara@institute.com', 'Password123!')
    const sara = storeMod.getUserByEmail('sara@institute.com')!
    const student = storeMod.getUserByEmail('student@institute.com')!

    // Configure policies: min_cancellation_hours=12, booking_horizon_days=30, block_after_deadline
    const origPlatform = storeMod.getPlatformSettings()
    const origPolicy = storeMod.getPolicyRetentionSettings()
    const updateSettingsRes = await apiJson('PUT', '/api/v1/admin/settings', adminToken, {
      ...origPlatform,
      min_cancellation_hours: 12,
    })
    expect(updateSettingsRes.status).toBe(200)
    const updatePoliciesRes = await apiJson('PUT', '/api/v1/admin/policies', adminToken, {
      ...origPolicy,
      booking_horizon_days: 30,
      late_submission_policy: 'block_after_deadline',
    })
    expect(updatePoliciesRes.status).toBe(200)

    // 1. Booking horizon exceeded (>30 days out)
    const farStart = new Date(Date.now() + 45 * 86_400_000).toISOString()
    const farEnd = new Date(Date.now() + 45 * 86_400_000 + 3_600_000).toISOString()
    const farSlotId = `slot-far-${Date.now()}`
    storeMod.insertSlot({
      id: farSlotId,
      instructor_id: sara.id,
      start_at: farStart,
      end_at: farEnd,
      is_booked: false,
      booked_by_booking_id: null,
    })
    const horizonRes = await apiJson<{ error?: { code: string } }>(
      'POST',
      '/api/v1/student/bookings',
      studentToken,
      { instructor_id: sara.id, slot_id: farSlotId, is_trial: false },
    )
    expect(horizonRes.status).toBe(409)
    expect(horizonRes.data.error?.code).toBe('BOOKING_HORIZON_EXCEEDED')

    // 2. Booking within 12h cannot be cancelled or rescheduled when min_cancellation_hours=12
    const existingSoon = [
      ...storeMod.listInstructorScheduleIntervals(sara.id),
      ...storeMod.listBookings({ studentId: student.id }),
    ]
    let soonStart = new Date(Date.now() + 2 * 3_600_000).toISOString()
    let soonEnd = new Date(Date.now() + 3 * 3_600_000).toISOString()
    for (let h = 1; h <= 10; h += 1) {
      const candStart = new Date(Date.now() + h * 3_600_000).toISOString()
      const candEnd = new Date(Date.now() + (h + 1) * 3_600_000).toISOString()
      const collides = existingSoon.some(
        (b) =>
          (!('status' in b) || !String(b.status).startsWith('cancelled_')) &&
          Date.parse(candStart) < Date.parse(b.end_at) &&
          Date.parse(candEnd) > Date.parse(b.start_at),
      )
      if (!collides) {
        soonStart = candStart
        soonEnd = candEnd
        break
      }
    }
    const soonSlotId = `slot-soon-${Date.now()}`
    storeMod.insertSlot({
      id: soonSlotId,
      instructor_id: sara.id,
      start_at: soonStart,
      end_at: soonEnd,
      is_booked: false,
      booked_by_booking_id: null,
    })
    const soonBookRes = await apiJson<{ id: string }>(
      'POST',
      '/api/v1/student/bookings',
      studentToken,
      { instructor_id: sara.id, slot_id: soonSlotId, is_trial: false },
    )
    expect(soonBookRes.status).toBe(201)

    const lateCancelRes = await apiJson<{ error?: { code: string } }>(
      'PATCH',
      `/api/v1/student/bookings/${soonBookRes.data.id}/cancel`,
      studentToken,
    )
    expect(lateCancelRes.status).toBe(409)
    expect(lateCancelRes.data.error?.code).toBe('CANCELLATION_WINDOW_PASSED')

    // 3. Far-enough booking (48h) CAN be rescheduled cleanly and logs booking_history; rejects expired/time-off target slots
    const validStart = new Date(Date.now() + 48 * 3_600_000).toISOString()
    const validEnd = new Date(Date.now() + 49 * 3_600_000).toISOString()
    const validSlotId = `slot-valid-${Date.now()}`
    storeMod.insertSlot({
      id: validSlotId,
      instructor_id: sara.id,
      start_at: validStart,
      end_at: validEnd,
      is_booked: false,
      booked_by_booking_id: null,
    })
    const validBookRes = await apiJson<{ id: string }>(
      'POST',
      '/api/v1/student/bookings',
      studentToken,
      { instructor_id: sara.id, slot_id: validSlotId, is_trial: false },
    )
    expect(validBookRes.status).toBe(201)

    const expiredSlotId = `slot-expired-${Date.now()}`
    storeMod.insertSlot({
      id: expiredSlotId,
      instructor_id: sara.id,
      start_at: new Date(Date.now() - 3_600_000).toISOString(),
      end_at: new Date(Date.now() - 1_800_000).toISOString(),
      is_booked: false,
      booked_by_booking_id: null,
    })
    const expiredResched = await apiJson<{ error?: { code: string } }>(
      'PATCH',
      `/api/v1/student/bookings/${validBookRes.data.id}/reschedule`,
      studentToken,
      { new_slot_id: expiredSlotId },
    )
    expect(expiredResched.status).toBe(409)
    expect(expiredResched.data.error?.code).toBe('SLOT_EXPIRED')

    const newValidStart = new Date(Date.now() + 72 * 3_600_000).toISOString()
    const newValidEnd = new Date(Date.now() + 73 * 3_600_000).toISOString()
    const newValidSlotId = `slot-newvalid-${Date.now()}`
    storeMod.insertSlot({
      id: newValidSlotId,
      instructor_id: sara.id,
      start_at: newValidStart,
      end_at: newValidEnd,
      is_booked: false,
      booked_by_booking_id: null,
    })
    const okResched = await apiJson<{ status: string }>(
      'PATCH',
      `/api/v1/student/bookings/${validBookRes.data.id}/reschedule`,
      studentToken,
      { new_slot_id: newValidSlotId },
    )
    expect(okResched.status).toBe(200)
    expect(okResched.data.status).toBe('rescheduled')
    expect(
      storeMod.getBookingHistory(validBookRes.data.id).some((h) => h.action === 'student_reschedule'),
    ).toBe(true)

    // 4. Cancel then verify double-cancel & complete on cancelled are rejected
    const cancelOk = await apiJson(
      'PATCH',
      `/api/v1/student/bookings/${validBookRes.data.id}/cancel`,
      studentToken,
    )
    expect(cancelOk.status).toBe(200)

    const doubleCancel = await apiJson<{ error?: { code: string } }>(
      'PATCH',
      `/api/v1/student/bookings/${validBookRes.data.id}/cancel`,
      studentToken,
    )
    expect(doubleCancel.status).toBe(409)
    expect(doubleCancel.data.error?.code).toBe('INVALID_TRANSITION')

    const completeCancelledStudent = await apiJson<{ error?: { code: string } }>(
      'POST',
      `/api/v1/student/bookings/${validBookRes.data.id}/complete`,
      studentToken,
    )
    expect(completeCancelledStudent.status).toBe(409)
    expect(completeCancelledStudent.data.error?.code).toBe('INVALID_TRANSITION')

    const completeCancelledInstructor = await apiJson<{ error?: { code: string } }>(
      'POST',
      `/api/v1/instructor/bookings/${validBookRes.data.id}/complete`,
      saraToken,
    )
    expect(completeCancelledInstructor.status).toBe(409)
    expect(completeCancelledInstructor.data.error?.code).toBe('INVALID_TRANSITION')

    // 5. Late homework blocked when policy = block_after_deadline
    const lateHwId = `hw-late-${Date.now()}`
    storeMod.insertHomework({
      id: lateHwId,
      student_id: student.id,
      instructor_id: sara.id,
      booking_id: null,
      title: 'Overdue Task',
      instructions: 'Write a short reflection paragraph.',
      language: 'english',
      due_at: new Date(Date.now() - 86_400_000).toISOString(),
      status: 'published',
      attachment_name: null,
      submission_text: '',
      submission_file_name: null,
      submitted_at: null,
      grade: null,
      max_grade: 20,
      feedback: '',
      created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    })

    const lateHwRes = await apiJson<{ error?: { code: string } }>(
      'POST',
      `/api/v1/student/homework/${lateHwId}/submit`,
      studentToken,
      { submission_text: 'Submitting after deadline' },
    )
    expect(lateHwRes.status).toBe(409)
    expect(lateHwRes.data.error?.code).toBe('DEADLINE_PASSED')

    // Restore original settings
    await apiJson('PUT', '/api/v1/admin/settings', adminToken, origPlatform)
    await apiJson('PUT', '/api/v1/admin/policies', adminToken, origPolicy)
  })

  it('P0-5 & P1-5: keeps revenue identical across all 5 endpoints, excludes trials, validates resume magic bytes, and omits fake recording URLs', async () => {
    const adminToken = await login('admin@institute.com', 'Admin@1234')
    const minaToken = await login('mina@institute.com', 'Password123!')
    const studentToken = await login('student@institute.com', 'Student@1234')
    const mina = storeMod.getUserByEmail('mina@institute.com')! // hourly_rate: 320000

    // Create a 90-minute non-trial booking + a 60-minute trial booking for Mina
    const start90 = new Date(Date.now() + 9 * 86_400_000).toISOString()
    const end90 = new Date(Date.now() + 9 * 86_400_000 + 90 * 60_000).toISOString()
    const slot90Id = `slot-rev90-${Date.now()}`
    storeMod.insertSlot({
      id: slot90Id,
      instructor_id: mina.id,
      start_at: start90,
      end_at: end90,
      is_booked: false,
      booked_by_booking_id: null,
    })
    const b90 = await apiJson<{ id: string }>('POST', '/api/v1/student/bookings', studentToken, {
      instructor_id: mina.id,
      slot_id: slot90Id,
      is_trial: false,
    })
    expect(b90.status).toBe(201)

    const startTrial = new Date(Date.now() + 10 * 86_400_000).toISOString()
    const endTrial = new Date(Date.now() + 10 * 86_400_000 + 60 * 60_000).toISOString()
    const slotTrialId = `slot-revtrial-${Date.now()}`
    storeMod.insertSlot({
      id: slotTrialId,
      instructor_id: mina.id,
      start_at: startTrial,
      end_at: endTrial,
      is_booked: false,
      booked_by_booking_id: null,
    })
    const bTrial = await apiJson<{ id: string }>('POST', '/api/v1/student/bookings', studentToken, {
      instructor_id: mina.id,
      slot_id: slotTrialId,
      is_trial: true,
    })
    expect(bTrial.status).toBe(201)

    const comp90 = await apiJson<{ recording_url: string | null }>(
      'POST',
      `/api/v1/instructor/bookings/${b90.data.id}/complete`,
      minaToken,
    )
    expect(comp90.status).toBe(200)
    // P1-5: no fake /media/recordings/...mp4
    expect(comp90.data.recording_url).toBeNull()

    const compTrial = await apiJson(
      'POST',
      `/api/v1/instructor/bookings/${bTrial.data.id}/complete`,
      minaToken,
    )
    expect(compTrial.status).toBe(200)

    const expectedGross = Math.round(mina.hourly_rate * 1.5) // 480000
    const commissionRate = storeMod.getPlatformSettings().commission_rate
    const expectedNet = Math.round(expectedGross * (1 - commissionRate / 100))

    const adminStats = await apiJson<{ total_revenue: number }>(
      'GET',
      '/api/v1/dashboard/admin/stats',
      adminToken,
    )
    const analytics = await apiJson<{ revenue: { gross_revenue: number } }>(
      'GET',
      '/api/v1/admin/analytics/summary',
      adminToken,
    )
    const minaStats = await apiJson<{ net_earnings: number }>(
      'GET',
      '/api/v1/dashboard/instructor/stats',
      minaToken,
    )
    const minaReviews = await apiJson<{ earnings: { gross_amount: number; net_amount: number } }>(
      'GET',
      '/api/v1/instructor/reviews',
      minaToken,
    )
    const csvRes = await apiJson<string>('GET', '/api/v1/admin/export/revenue', adminToken)

    expect(minaReviews.data.earnings.gross_amount).toBe(expectedGross)
    expect(minaReviews.data.earnings.net_amount).toBe(expectedNet)
    expect(minaStats.data.net_earnings).toBe(expectedNet)
    expect(adminStats.data.total_revenue).toBe(analytics.data.revenue.gross_revenue)
    expect(csvRes.status).toBe(200)
    expect(csvRes.data).toContain(String(expectedGross))

    // P1-5: Resume upload magic-byte verification rejects spoofed .pdf and accepts real %PDF-
    const fakeForm = new FormData()
    fakeForm.append(
      'file',
      new Blob([Buffer.from('not-a-pdf-payload')], { type: 'application/pdf' }),
      'spoof.pdf',
    )
    const fakeUpload = await fetch(`${baseUrl}/api/v1/uploads/resume`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${minaToken}` },
      body: fakeForm,
    })
    expect(fakeUpload.status).toBe(422)

    const validForm = new FormData()
    validForm.append(
      'file',
      new Blob([Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n')], { type: 'application/pdf' }),
      'real-cv.pdf',
    )
    const validUpload = await fetch(`${baseUrl}/api/v1/uploads/resume`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${minaToken}` },
      body: validForm,
    })
    expect(validUpload.status).toBe(201)
  })

  it('creates multi-day alternating packages, rejects 409 conflicts on any day, and enrolls sessions atomically', async () => {
    const sara = storeMod.getUserByEmail('sara@institute.com')!
    const saraToken = await login('sara@institute.com', 'Password123!')
    const studentToken = await login('student@institute.com', 'Student@1234')

    // Compute the first upcoming Wednesday 19:00 Tehran session for this package
    const { generateTermClassDates } = await import('../../../shared/termSchedule.js')
    const preview = generateTermClassDates({
      day_of_week: ['Monday', 'Wednesday'],
      start_time: '19:00',
      total_sessions: 4,
      duration_minutes: 60,
      alternating_weeks: true,
    })
    expect(preview).toHaveLength(4)

    // Add a time-off block conflicting with session #2 (Wednesday)
    const conflictTimeOff = {
      id: `toff-test-${Date.now()}`,
      instructor_id: sara.id,
      start_at: preview[1]!.start_at,
      end_at: preview[1]!.end_at,
      reason: 'Workshop overlap test',
      created_at: new Date().toISOString(),
    }
    storeMod.insertTimeOff(conflictTimeOff)

    const conflictCreate = await apiJson<{ error?: { code: string } }>(
      'POST',
      '/api/v1/packages',
      saraToken,
      {
        title: 'تست تداخل چندروزه',
        total_sessions: 4,
        price: 2000000,
        duration_minutes: 60,
        day_of_week: ['Monday', 'Wednesday'],
        alternating_weeks: true,
        start_time: '19:00',
      },
    )
    expect(conflictCreate.status).toBe(409)
    expect(conflictCreate.data.error?.code).toBe('SCHEDULE_CONFLICT')

    // Remove the time-off conflict and create cleanly
    storeMod.deleteTimeOff(conflictTimeOff.id)

    const createdPkg = await apiJson<{
      id: string
      day_of_week: string[]
      alternating_weeks: boolean
    }>('POST', '/api/v1/packages', saraToken, {
      title: 'ترم مکالمه دوشنبه و چهارشنبه',
      total_sessions: 4,
      price: 2400000,
      duration_minutes: 60,
      day_of_week: ['Monday', 'Wednesday'],
      alternating_weeks: true,
      start_time: '19:00',
    })
    expect(createdPkg.status).toBe(201)
    expect(createdPkg.data.day_of_week).toEqual(['Monday', 'Wednesday'])
    expect(createdPkg.data.alternating_weeks).toBe(true)

    const enrolled = await apiJson<{ classes: Array<{ id: string }> }>(
      'POST',
      `/api/v1/packages/${createdPkg.data.id}/enroll`,
      studentToken,
      { payment_method: 'online_gateway', note: 'Multi-day enrollment' },
    )
    expect(enrolled.status).toBe(201)
    expect(enrolled.data.classes).toHaveLength(4)
  })
})

