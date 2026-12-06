import { expect, test } from '@playwright/test'

test.describe('Student Critical Flow', () => {
  test('Login → Discovery → View Instructor → Book Class', async ({ page }) => {
    await page.goto('/login')

    await page.locator('input[name="email"]').fill('student@institute.com')
    await page.locator('input[name="password"]').fill('Student@1234')
    await page.locator('button[type="submit"]').click()

    await expect(page).toHaveURL(/\/dashboard\/student$/, { timeout: 15_000 })
    await expect(page.locator('[data-test="student-dashboard"]')).toBeVisible()

    // Navigate to Instructor Discovery
    await page.locator('a[href="/dashboard/student/discover"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/student\/discover$/)
    await expect(page.locator('[data-test="instructor-discovery"]')).toBeVisible()

    const cards = page.locator('[data-test="instructor-card"]')
    await expect(cards.first()).toBeVisible()

    // Filter/locate Sara Karimi or open the first instructor profile
    const saraCard = cards.filter({ hasText: 'سارا کریمی' }).first()
    await expect(saraCard).toBeVisible()
    await saraCard.locator('[data-test="instructor-profile-link"]').click()

    // View Instructor Detail & Availability Calendar
    await expect(page).toHaveURL(/\/dashboard\/student\/discover\//)
    await expect(page.locator('[data-test="instructor-detail"]')).toBeVisible()
    await expect(page.locator('[data-test="profile-name"]')).toContainText('سارا کریمی')
    await expect(page.locator('[data-test="availability-calendar"]')).toBeVisible()

    // Select an available (unbooked) slot and book the class
    const availableSlot = page.locator('[data-test="availability-slot"]:not([disabled])').first()
    await expect(availableSlot).toBeVisible()
    await availableSlot.click()

    await page.locator('[data-test="trial-checkbox"]').check()
    await page
      .locator('[data-test="booking-note"]')
      .fill('تمرکز روی IELTS Speaking و رفع اشکال گرامری')
    await page.locator('[data-test="book-class"]').click()

    await expect(page.locator('[data-test="booking-success"]')).toBeVisible()
  })

  test('My Classes Messaging & Session, Homework Submission, Progress & Support Ticket', async ({
    page,
  }) => {
    await page.goto('/login')
    await page.locator('input[name="email"]').fill('student@institute.com')
    await page.locator('input[name="password"]').fill('Student@1234')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard\/student$/, { timeout: 15_000 })

    // 1. My Classes: Send direct message to instructor + join & complete live session
    await page.locator('a[href="/dashboard/classes"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/classes$/)
    await expect(page.locator('[data-test="student-classes-page"]')).toBeVisible()

    const firstUpcoming = page.locator('[data-test="class-card"]').first()
    await expect(firstUpcoming).toBeVisible()

    await firstUpcoming.locator('[data-test="message-instructor-btn"]').click()
    const msgModal = page.locator('[data-test="student-message-modal"]')
    await expect(msgModal).toBeVisible()
    await msgModal.locator('[data-test="student-message-input"]').fill('سلام استاد، فایل نمونه قبل از کلاس مرور شد.')
    await msgModal.locator('[data-test="student-message-send"]').click()
    await expect(msgModal.locator('[data-test="student-message-thread"]')).toContainText('مرور شد')
    await page.keyboard.press('Escape')
    await expect(msgModal).toBeHidden()

    await firstUpcoming.locator('[data-test="prejoin-btn"]').click()
    await expect(page.locator('[data-test="prejoin-modal"]')).toBeVisible()
    await page.locator('[data-test="enter-room-btn"]').click()
    await expect(page.locator('[data-test="classroom-modal"]')).toBeVisible()
    await page.locator('[data-test="complete-session-btn"]').click()
    await expect(page.locator('[data-test="classroom-modal"]')).toBeHidden()

    // 2. Homework Box: Open pending assignment & submit answer
    await page.locator('a[href="/dashboard/homework"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/homework$/)
    await expect(page.locator('[data-test="student-homework-page"]')).toBeVisible()
    await page.locator('[data-test="hw-tab-pending"]').click()
    await page.locator('[data-test="open-homework-btn"]').first().click()
    await expect(page.locator('[data-test="homework-modal"]')).toBeVisible()
    await page
      .locator('[data-test="homework-answer-input"]')
      .fill('My academic goal is to achieve IELTS band 7.5 through daily structured speaking and writing practice.')
    await page.locator('[data-test="submit-homework-btn"]').click()
    await page.keyboard.press('Escape')

    // 3. Learning Progress
    await page.locator('a[href="/dashboard/progress"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/progress$/)
    await expect(page.locator('[data-test="student-progress-page"]')).toBeVisible()

    // 4. Support Ticket Creation & History
    await page.locator('a[href="/dashboard/support"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/support$/)
    await expect(page.locator('[data-test="support-page"]')).toBeVisible()
    await page.locator('[data-test="support-subject"]').fill('تست زمان‌بندی کلاس هفته آینده')
    await page.locator('[data-test="support-description"]').fill('لطفاً بازه تغییر زمان کلاس پیش از ۲۴ ساعت را تأیید بفرمایید.')
    await page.locator('[data-test="support-submit"]').click()
    await expect(page.locator('[data-test="support-success"]')).toBeVisible()
    await expect(page.locator('[data-test="support-history"]')).toContainText('تست زمان‌بندی کلاس هفته آینده')
  })
})
