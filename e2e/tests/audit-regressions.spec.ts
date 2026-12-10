import { expect, test, type Page } from '@playwright/test'

async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.locator('button[type="submit"]').click()
}

test.describe('Audit Regressions: Multi-Role RBAC, i18n LTR, Language Normalization & Mobile Layout', () => {
  test('Multi-role user (instructor + academic_manager) routes to /dashboard/admin and sees read-only UserManagementPage', async ({
    page,
  }) => {
    // 1. Admin assigns academic_manager to amir@institute.com
    await loginAs(page, 'admin@institute.com', 'Admin@1234')
    await expect(page).toHaveURL(/\/dashboard\/admin$/, { timeout: 15_000 })

    await page.goto('/dashboard/admin/roles')
    await expect(page.locator('[data-test="roles-page"]')).toBeVisible()

    const amirRow = page
      .locator('[data-test="roles-user-row"]')
      .filter({ hasText: 'amir@institute.com' })
      .first()
    await expect(amirRow).toBeVisible()
    await amirRow.locator('[data-test="edit-user-roles"]').click()
    await expect(page.locator('[data-test="user-roles-modal"]')).toBeVisible()
    await page.locator('[data-test="role-checkbox-academic_manager"]').check()
    await page.locator('[data-test="save-user-roles"]').click()
    await expect(page.locator('[data-test="roles-success"]')).toBeVisible()

    // 2. Log out and sign in as amir@institute.com -> must land on /dashboard/admin (not /dashboard/instructor)
    await page.locator('[data-test="logout"]').click()
    await expect(page).toHaveURL(/\/login$/)

    await loginAs(page, 'amir@institute.com', 'Password123!')
    await expect(page).toHaveURL(/\/dashboard\/admin$/, { timeout: 15_000 })

    // 3. Visit /dashboard/admin/users: has admin:users:view, lacks admin:users:manage & admin:roles:manage
    await page.goto('/dashboard/admin/users')
    await expect(page.locator('[data-test="users-page"]')).toBeVisible()
    await expect(page.locator('[data-test="user-row"]').first()).toBeVisible()
    await expect(page.locator('[data-test="open-create-admin"]')).toHaveCount(0)
    await expect(page.locator('[data-test="open-role-management"]')).toHaveCount(0)
    await expect(page.locator('[data-test="edit-user"]')).toHaveCount(0)
    await expect(page.locator('[data-test="toggle-button"]')).toHaveCount(0)

    // 4. Restore amir@institute.com to instructor-only for test isolation
    await page.locator('[data-test="logout"]').click()
    await expect(page).toHaveURL(/\/login$/)

    await loginAs(page, 'admin@institute.com', 'Admin@1234')
    await expect(page).toHaveURL(/\/dashboard\/admin$/, { timeout: 15_000 })
    await page.goto('/dashboard/admin/roles')
    const restoredRow = page
      .locator('[data-test="roles-user-row"]')
      .filter({ hasText: 'amir@institute.com' })
      .first()
    await restoredRow.locator('[data-test="edit-user-roles"]').click()
    await page.locator('[data-test="role-checkbox-academic_manager"]').uncheck()
    await page.locator('[data-test="save-user-roles"]').click()
    await expect(page.locator('[data-test="roles-success"]')).toBeVisible()
  })

  test('Instructor homework page normalizes seeded Persian languages without raw translation keys', async ({
    page,
  }) => {
    await loginAs(page, 'sara@institute.com', 'Password123!')
    await expect(page).toHaveURL(/\/dashboard\/instructor$/, { timeout: 15_000 })

    await page.goto('/dashboard/homework/new')
    await expect(page.locator('[data-test="instructor-homework-page"]')).toBeVisible()

    const bodyText = await page.locator('[data-test="instructor-homework-page"]').innerText()
    expect(bodyText).not.toContain('profile.languageOptions.')
    expect(bodyText).toContain('انگلیسی')
  })

  test('Switching to English LTR translates Admin Settings, Service Quality, and Users without Persian chrome leaks', async ({
    page,
  }) => {
    await loginAs(page, 'admin@institute.com', 'Admin@1234')
    await expect(page).toHaveURL(/\/dashboard\/admin$/, { timeout: 15_000 })

    await page.locator('[data-test="language-select"]').selectOption('en')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')

    // Admin Users page
    await page.goto('/dashboard/admin/users')
    await expect(page.locator('[data-test="users-page"]')).toBeVisible()
    await expect(page.locator('[data-test="open-create-admin"]')).toContainText(/Add admin/i)
    await expect(page.locator('[data-test="open-role-management"]')).toContainText(/Role management/i)

    // Service Quality tabs
    await page.goto('/dashboard/quality')
    await expect(page.locator('[data-test="quality-page"]')).toBeVisible()
    await expect(page.locator('[data-test="quality-tab-bookings"]')).toContainText(/Classes/i)
    await expect(page.locator('[data-test="quality-tab-reviews"]')).toContainText(/Reviews/i)
    await expect(page.locator('[data-test="quality-tab-analytics"]')).toContainText(/Financial report/i)
    await expect(page.locator('[data-test="quality-tab-health"]')).toContainText(/System health/i)

    // Admin Settings workspaces
    await page.goto('/dashboard/admin/settings')
    await expect(page.locator('[data-test="settings-page"]')).toBeVisible()
    await expect(page.locator('[data-test="settings-workspace-taxonomy"]')).toContainText(/Taxonomy/i)
    await expect(page.locator('[data-test="settings-workspace-integrations"]')).toContainText(/SMTP|payment/i)
    await expect(page.locator('[data-test="settings-workspace-policies"]')).toContainText(/Retention & rules/i)
    await expect(page.locator('[data-test="settings-workspace-audit"]')).toContainText(/Audit/i)

    await page.locator('[data-test="settings-workspace-taxonomy"]').click()
    await expect(page.locator('[data-test="taxonomy-panel"]')).toBeVisible()
    await expect(page.locator('[data-test="taxonomy-add-btn"]')).toContainText(/Add/i)

    // Reset back to Persian for clean default state
    await page.locator('[data-test="language-select"]').selectOption('fa')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  })

  test('Mobile viewport (390x844) has zero horizontal overflow and keeps logout clickable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await loginAs(page, 'student@institute.com', 'Student@1234')
    await expect(page).toHaveURL(/\/dashboard\/student$/, { timeout: 15_000 })
    await expect(page.locator('[data-test="student-dashboard"]')).toBeVisible()

    const overflowStudent = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflowStudent).toBeLessThanOrEqual(1)

    await page.goto('/dashboard/student/discover')
    await expect(page.locator('[data-test="instructor-discovery"]')).toBeVisible()
    const overflowDiscover = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflowDiscover).toBeLessThanOrEqual(1)

    // Logout must remain visible & clickable on mobile
    const logoutBtn = page.locator('[data-test="logout"]')
    await expect(logoutBtn).toBeVisible()
    await logoutBtn.click()
    await expect(page).toHaveURL(/\/login$/)

    // Also verify Instructor mobile dashboard has no overflow
    await loginAs(page, 'sara@institute.com', 'Password123!')
    await expect(page).toHaveURL(/\/dashboard\/instructor$/, { timeout: 15_000 })
    const overflowInstructor = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflowInstructor).toBeLessThanOrEqual(1)
  })
})
