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

  test('Service Quality Oversight, Complaints Drawer & User Management Modals', async ({ page }) => {
    await page.goto('/login')
    await page.locator('input[name="email"]').fill('admin@institute.com')
    await page.locator('input[name="password"]').fill('Admin@1234')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard\/admin$/, { timeout: 15_000 })

    // 1. Service Quality — Bookings auto-load immediately without extra click + localized statuses
    await page.locator('a[href="/dashboard/quality"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/quality$/)
    await expect(page.locator('[data-test="quality-page"]')).toBeVisible()
    const firstBookingRow = page.locator('[data-test="admin-booking-row"]').first()
    await expect(firstBookingRow).toBeVisible()

    await firstBookingRow.locator('[data-test="correct-attendance-btn"]').click()
    await expect(page.locator('[data-test="attendance-modal"]')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-test="attendance-modal"]')).toBeHidden()

    await page.locator('[data-test="quality-tab-reviews"]').click()
    await expect(page.locator('[data-test="admin-review-row"]').first()).toBeVisible()

    await page.locator('[data-test="quality-tab-health"]').click()
    await expect(page.locator('[data-test="health-diagnostics-panel"]')).toBeVisible()

    // 2. Complaints Queue — filter & open detail drawer
    await page.locator('a[href="/dashboard/admin/complaints"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/admin\/complaints$/)
    await expect(page.locator('[data-test="complaints-page"]')).toBeVisible()
    const firstComplaint = page.locator('[data-test="complaint-row"]').first()
    await expect(firstComplaint).toBeVisible()
    await firstComplaint.locator('[data-test="complaint-drawer-btn"]').click()
    await expect(page.locator('[data-test="complaint-drawer"]')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-test="complaint-drawer"]')).toBeHidden()

    // 3. User Management — filters & modal accessibility
    await page.locator('a[href="/dashboard/admin/users"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/admin\/users$/)
    await expect(page.locator('[data-test="users-page"]')).toBeVisible()
    await page.locator('[data-test="users-role-filter"]').selectOption('instructor')
    await expect(page.locator('[data-test="user-row"]').first()).toBeVisible()

    await page.locator('[data-test="open-create-admin"]').click()
    await expect(page.locator('[data-test="create-admin-modal"]')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-test="create-admin-modal"]')).toBeHidden()
  })

  test('Role Management: assign multiple roles to a user and persist across reload in SQLite', async ({
    page,
  }) => {
    await page.goto('/login')
    await page.locator('input[name="email"]').fill('admin@institute.com')
    await page.locator('input[name="password"]').fill('Admin@1234')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard\/admin$/, { timeout: 15_000 })

    // Navigate to Role Management via sidebar
    await page.locator('a[href="/dashboard/admin/roles"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/admin\/roles$/)
    await expect(page.locator('[data-test="roles-page"]')).toBeVisible()

    // Find instructor sara@institute.com and assign Academic Manager as an additional role
    const saraRow = page
      .locator('[data-test="roles-user-row"]')
      .filter({ hasText: 'sara@institute.com' })
      .first()
    await expect(saraRow).toBeVisible()
    await saraRow.locator('[data-test="edit-user-roles"]').click()
    await expect(page.locator('[data-test="user-roles-modal"]')).toBeVisible()

    await page.locator('[data-test="role-checkbox-academic_manager"]').check()
    await page.locator('[data-test="save-user-roles"]').click()
    await expect(page.locator('[data-test="roles-success"]')).toBeVisible()

    // Reload page and confirm multi-role assignment persisted in SQLite
    await page.reload()
    const reloadedSaraRow = page
      .locator('[data-test="roles-user-row"]')
      .filter({ hasText: 'sara@institute.com' })
      .first()
    await expect(reloadedSaraRow.locator('[data-test="user-roles-badges"]')).toContainText(
      'مدیر آموزشی',
    )
    await expect(reloadedSaraRow.locator('[data-test="user-roles-badges"]')).toContainText('مدرس')

    // Restore sara@institute.com to instructor-only so subsequent tests remain isolated
    await reloadedSaraRow.locator('[data-test="edit-user-roles"]').click()
    await expect(page.locator('[data-test="user-roles-modal"]')).toBeVisible()
    await page.locator('[data-test="role-checkbox-academic_manager"]').uncheck()
    await page.locator('[data-test="save-user-roles"]').click()
    await expect(page.locator('[data-test="roles-success"]')).toBeVisible()
    await expect(reloadedSaraRow.locator('[data-test="user-roles-badges"]')).not.toContainText(
      'مدیر آموزشی',
    )

    // Create a custom role without code changes and verify it persists in matrix
    await page.locator('[data-test="open-create-role"]').click()
    await expect(page.locator('[data-test="create-role-modal"]')).toBeVisible()
    await page.locator('[data-test="create-role-code"]').fill('quality_auditor')
    await page.locator('[data-test="create-role-name-fa"]').fill('ناظر کیفیت')
    await page.locator('[data-test="create-role-name-en"]').fill('Quality Auditor')
    await page.locator('[data-test="create-role-submit"]').click()

    await expect(page.locator('[data-test="roles-success"]')).toBeVisible()
    await expect(page.locator('[data-test="role-item-quality_auditor"]')).toBeVisible()
  })
})
