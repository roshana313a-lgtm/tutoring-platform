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
})
