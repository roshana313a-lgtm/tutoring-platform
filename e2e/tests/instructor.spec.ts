import { expect, test } from '@playwright/test'

test.describe('Instructor Critical Flow', () => {
  test('Login → View Dashboard → Grade a Submission', async ({ page }) => {
    await page.goto('/login')

    await page.locator('input[name="email"]').fill('sara@institute.com')
    await page.locator('input[name="password"]').fill('Password123!')
    await page.locator('button[type="submit"]').click()

    // View Instructor SaaS Dashboard
    await expect(page).toHaveURL(/\/dashboard\/instructor$/, { timeout: 15_000 })
    await expect(page.locator('[data-test="instructor-dashboard"]')).toBeVisible()
    await expect(page.locator('[data-test="instructor-hero"]')).toBeVisible()
    await expect(page.locator('[data-test="instructor-stats"]')).toBeVisible()
    await expect(page.locator('[data-test="classes-bar-chart"]')).toBeVisible()
    await expect(page.locator('[data-test="instructor-action-center"]')).toBeVisible()

    // Navigate to Homework Grading Inbox
    await page.locator('a[href="/dashboard/homework/new"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/homework\/new/)
    await expect(page.locator('[data-test="instructor-homework-page"]')).toBeVisible()

    // Ensure pending submission is visible in needs_grading tab
    const firstSubmission = page.locator('[data-test="hw-list-item"]').first()
    await expect(firstSubmission).toBeVisible()
    await firstSubmission.click()

    await expect(page.locator('[data-test="hw-detail-pane"]')).toBeVisible()

    // Enter grade and feedback, then save
    await page.locator('[data-test="grade-input"]').fill('19')
    await page
      .locator('[data-test="feedback-input"]')
      .fill('تحلیل نمودار بسیار دقیق، منسجم و با واژگان آکادمیک مناسب نوشته شده است.')
    await page.locator('[data-test="save-grade-btn"]').click()

    // Verify graded item moves to Graded tab
    await page.locator('[data-test="hw-tab-graded"]').click()
    await expect(page.locator('[data-test="hw-list-item"]').first()).toBeVisible()
  })

  test('Classes Availability, Student Dossier Messaging & Evaluations', async ({ page }) => {
    await page.goto('/login')
    await page.locator('input[name="email"]').fill('sara@institute.com')
    await page.locator('input[name="password"]').fill('Password123!')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard\/instructor$/, { timeout: 15_000 })

    // 1. Classes & Availability Management
    await page.locator('a[href="/dashboard/classes"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/classes$/)
    await expect(page.locator('[data-test="instructor-classes-page"]')).toBeVisible()

    const bookingCard = page.locator('[data-test="instructor-booking-card"]').first()
    await expect(bookingCard).toBeVisible()
    await bookingCard.locator('[data-test="post-session-btn"]').click()
    await expect(page.locator('[data-test="post-session-modal"]')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-test="post-session-modal"]')).toBeHidden()

    await page.locator('[data-test="tab-availability"]').click()
    await expect(page.locator('[data-test="availability-manager"]')).toBeVisible()
    const futureDate = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10)
    await page.locator('[data-test="slot-date"]').fill(futureDate)
    await page.locator('[data-test="slot-time"]').fill('19:30')
    await page.locator('[data-test="add-slot-btn"]').click()

    // 2. Student Dossier & Messaging
    await page.locator('a[href="/dashboard/students"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/students$/)
    await expect(page.locator('[data-test="instructor-students-page"]')).toBeVisible()
    const rosterCard = page.locator('[data-test="student-roster-card"]').first()
    await expect(rosterCard).toBeVisible()
    await rosterCard.locator('[data-test="open-dossier-btn"]').click()

    const dossier = page.locator('[data-test="student-dossier-modal"]')
    await expect(dossier).toBeVisible()
    await dossier.locator('[data-test="message-input"]').fill('لطفاً پیش از جلسه نکات پاراگراف‌بندی را مرور کنید.')
    await dossier.locator('[data-test="send-message-btn"]').click()
    await expect(dossier.locator('[data-test="messages-thread"]')).toContainText('پاراگراف‌بندی')
    await page.keyboard.press('Escape')
    await expect(dossier).toBeHidden()

    // 3. Evaluations & Earnings/Reviews
    await page.locator('a[href="/dashboard/evaluations"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/evaluations$/)
    await expect(page.locator('[data-test="instructor-evaluations-page"]')).toBeVisible()
    await page.locator('[data-test="eval-title-input"]').fill('ارزیابی پیشرفت میانی مکالمه')
    await page.locator('[data-test="eval-summary-input"]').fill('بهبود محسوس در روانی بیان و استفاده از جملات مرکب.')
    await page.locator('[data-test="submit-eval-btn"]').click()
    await expect(page.locator('[data-test="eval-record"]').first()).toContainText('ارزیابی پیشرفت میانی مکالمه')

    await page.locator('[data-test="tab-reviews"]').click()
    await expect(page.locator('[data-test="instructor-evaluations-page"]')).toBeVisible()
  })
})
