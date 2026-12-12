import { expect, test } from '@playwright/test'

test.describe('Term-Based Enrollment Flow', () => {
  test('Instructor creates a multi-day alternating term package and Student enrolls with simulated payment', async ({
    page,
  }) => {
    const termTitle = 'ترم پاییز — مکالمه تخصصی'

    // 1. Instructor creates a new multi-day alternating term package
    await page.goto('/login')
    await page.locator('input[name="email"]').fill('sara@institute.com')
    await page.locator('input[name="password"]').fill('Password123!')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard\/instructor$/, { timeout: 15_000 })

    // Verify InstructorDashboard has quick Packages link & clickable KPI cards
    await expect(page.locator('[data-test="hero-manage-packages"]')).toBeVisible()
    await page.locator('[data-test="hero-manage-packages"]').click()
    await expect(page).toHaveURL(/\/dashboard\/instructor\/packages$/)
    await expect(page.locator('[data-test="instructor-packages-page"]')).toBeVisible()

    await page.locator('[data-test="pkg-title"]').fill(termTitle)
    await page.locator('[data-test="pkg-sessions"]').fill('8')
    await page.locator('[data-test="pkg-duration"]').fill('60')
    // Switch default Saturday + Wednesday to Tuesday + Thursday via checkboxes
    await page.locator('[data-test="pkg-day-Saturday"]').uncheck()
    await page.locator('[data-test="pkg-day-Wednesday"]').uncheck()
    await page.locator('[data-test="pkg-day-Tuesday"]').check()
    await page.locator('[data-test="pkg-day-Thursday"]').check()
    await page.locator('[data-test="pkg-alternating"]').check()
    await page.locator('[data-test="pkg-time"]').fill('20:30')
    await page.locator('[data-test="pkg-price"]').fill('2800000')
    await page.locator('[data-test="pkg-submit"]').click()

    await expect(page.locator('[data-test="instructor-packages-list"]')).toContainText(termTitle)

    // 2. Log out and sign in as Student
    await page.locator('[data-test="logout"]').click()
    await expect(page).toHaveURL(/\/login$/)

    await page.locator('input[name="email"]').fill('student@institute.com')
    await page.locator('input[name="password"]').fill('Student@1234')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard\/student$/, { timeout: 15_000 })

    // 3. Open Sara Karimi's detail page and enroll in the newly created term package
    await page.locator('a[href="/dashboard/student/discover"]').first().click()
    await expect(page).toHaveURL(/\/dashboard\/student\/discover$/)
    const saraCard = page
      .locator('[data-test="instructor-card"]')
      .filter({ hasText: 'سارا کریمی' })
      .first()
    await expect(saraCard).toBeVisible()
    await saraCard.locator('[data-test="instructor-profile-link"]').click()

    await expect(page.locator('[data-test="term-packages-section"]')).toBeVisible()
    const targetTermCard = page
      .locator('[data-test="term-package-card"]')
      .filter({ hasText: termTitle })
      .first()
    await expect(targetTermCard).toBeVisible()

    await targetTermCard.locator('[data-test="enroll-term-btn"]').click()
    const enrollModal = page.locator('[data-test="term-enroll-modal"]')
    await expect(enrollModal).toBeVisible()
    await expect(enrollModal).toContainText(termTitle)

    await enrollModal.locator('[data-test="term-enroll-note"]').fill('هدف: تقویت مکالمه تخصصی')
    await enrollModal.locator('[data-test="confirm-term-enroll"]').click()

    await expect(enrollModal.locator('[data-test="term-enroll-success"]')).toBeVisible()
    await enrollModal.locator('[data-test="term-go-classes"]').click()

    // 4. Verify all 8 sessions appear in My Classes and persist across reload
    await expect(page).toHaveURL(/\/dashboard\/classes$/)
    await expect(page.locator('[data-test="student-classes-page"]')).toBeVisible()

    const termClassBadges = page
      .locator('[data-test="term-badge"]')
      .filter({ hasText: termTitle })
    await expect(termClassBadges).toHaveCount(8)

    await page.reload()
    await expect(termClassBadges).toHaveCount(8)

    // 5. Mobile responsiveness sanity check (390x844, zero horizontal overflow)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/dashboard/student')
    await expect(page.locator('[data-test="student-dashboard"]')).toBeVisible()
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(hasOverflow).toBe(false)
  })
})

