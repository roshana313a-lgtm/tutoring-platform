import { expect, test } from '@playwright/test'

test.describe('Auth Validation, Forgot Password & Role Guards', () => {
  test('Register confirms matching password and surfaces social notice', async ({ page }) => {
    await page.goto('/register')

    await page.locator('input[name="email"]').fill('mismatch-e2e@institute.com')
    await page.locator('input[name="password"]').fill('Password123!')
    await page.locator('input[name="confirmPassword"]').fill('Different123!')
    await page.locator('label.role-card').first().click()
    await page.locator('button[type="submit"]').click()

    await expect(page.getByText('تکرار رمز عبور با رمز عبور یکسان نیست')).toBeVisible()
    await expect(page).toHaveURL(/\/register$/)

    await page.locator('.social-button').first().click()
    await expect(page.locator('[data-test="social-notice"]')).toBeVisible()
  })

  test('Login forgot-password modal submits request and closes on Escape', async ({ page }) => {
    await page.goto('/login')

    await page.locator('[data-test="forgot-password-btn"]').click()
    const modal = page.locator('[data-test="forgot-password-modal"]')
    await expect(modal).toBeVisible()

    await modal.locator('input[name="forgotEmail"]').fill('student@institute.com')
    await modal.locator('[data-test="forgot-submit-btn"]').click()
    await expect(modal.locator('.base-banner')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(modal).toBeHidden()
  })

  test('Cross-role routes enforce Student and Instructor access boundaries', async ({ page }) => {
    // Student cannot access /dashboard/admin or /dashboard/instructor
    await page.goto('/login')
    await page.locator('input[name="email"]').fill('student@institute.com')
    await page.locator('input[name="password"]').fill('Student@1234')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard\/student$/, { timeout: 15_000 })

    await page.goto('/dashboard/admin')
    await expect(page).toHaveURL(/\/dashboard\/student$/)

    await page.goto('/dashboard/instructor')
    await expect(page).toHaveURL(/\/dashboard\/student$/)

    // Unknown route under /dashboard falls back to student dashboard
    await page.goto('/dashboard/unknown-route')
    await expect(page).toHaveURL(/\/dashboard\/student$/)

    // Sign out cleanly and verify Instructor isolation
    await page.locator('[data-test="logout"]').click()
    await expect(page).toHaveURL(/\/login$/)

    await page.locator('input[name="email"]').fill('sara@institute.com')
    await page.locator('input[name="password"]').fill('Password123!')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard\/instructor$/, { timeout: 15_000 })

    await page.goto('/dashboard/admin')
    await expect(page).toHaveURL(/\/dashboard\/instructor$/)
  })
})
