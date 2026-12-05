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
})
