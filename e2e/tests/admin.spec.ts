import { expect, test } from '@playwright/test'

test.describe('Admin Critical Flow', () => {
  test('Login → Manage Instructors → Approve an Instructor', async ({ page }) => {
    await page.goto('/login')

    await page.locator('input[name="email"]').fill('admin@institute.com')
    await page.locator('input[name="password"]').fill('Admin@1234')
    await page.locator('button[type="submit"]').click()

    await expect(page).toHaveURL(/\/dashboard\/admin$/, { timeout: 15_000 })
    await expect(page.locator('[data-test="admin-dashboard"]')).toBeVisible()

    // Navigate to Manage Instructors
    await page.locator('a[href="/dashboard/manage-instructors"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/manage-instructors/)
    await expect(page.locator('[data-test="manage-instructors-page"]')).toBeVisible()

    // Filter by Pending Instructors
    await page.locator('[data-test="filter-pending"]').click()

    const pendingRow = page
      .locator('[data-test="instructor-row"]')
      .filter({ hasText: 'نیما توسلی' })
      .first()
    await expect(pendingRow).toBeVisible()

    // Approve instructor
    await pendingRow.locator('[data-test="approve"]').click()

    await expect(page.locator('[data-test="manage-success"]')).toBeVisible()

    // Confirm instructor now appears in Approved tab
    await page.locator('[data-test="filter-approved"]').click()
    await expect(
      page.locator('[data-test="instructor-row"]').filter({ hasText: 'نیما توسلی' }).first(),
    ).toBeVisible()
  })
})
