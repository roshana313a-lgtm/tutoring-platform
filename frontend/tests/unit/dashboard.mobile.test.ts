// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { useAuthStore } from '../../src/features/auth/stores/useAuthStore'
import { routes } from '../../src/router'
import { clearStoredToken, setStoredToken } from '../../src/shared/api/http'
import DashboardLayout from '../../src/features/dashboard/components/DashboardLayout.vue'

async function mountLayout(role: 'student' | 'instructor' | 'admin' = 'student') {
  setStoredToken('test-token')

  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = {
    id: '11111111-1111-4111-8111-111111111111',
    email: `${role}@example.com`,
    role,
    created_at: '2026-11-24T10:00:00Z',
    full_name: 'علی احمدی',
  }

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/dashboard')
  await router.isReady()

  const wrapper = mount(DashboardLayout, {
    global: { plugins: [pinia, router], stubs: { RouterView: true } },
  })
  await flushPromises()
  return { wrapper, router }
}

afterEach(() => {
  clearStoredToken()
})

describe('mobile sidebar drawer', () => {
  it('starts closed with a hamburger toggle in the top bar', async () => {
    const { wrapper } = await mountLayout()

    const toggle = wrapper.get('[data-test="sidebar-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-controls')).toBe('dashboard-sidebar')
    expect(wrapper.get('[data-test="sidebar"]').classes()).not.toContain('is-open')
    expect(wrapper.find('[data-test="sidebar-overlay"]').exists()).toBe(false)
  })

  it('opens the drawer from the hamburger button', async () => {
    const { wrapper } = await mountLayout()

    await wrapper.get('[data-test="sidebar-toggle"]').trigger('click')

    expect(wrapper.get('[data-test="sidebar"]').classes()).toContain('is-open')
    expect(wrapper.get('[data-test="sidebar-toggle"]').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('[data-test="sidebar-overlay"]').exists()).toBe(true)
  })

  it('closes the drawer when the overlay behind it is clicked', async () => {
    const { wrapper } = await mountLayout()

    await wrapper.get('[data-test="sidebar-toggle"]').trigger('click')
    await wrapper.get('[data-test="sidebar-overlay"]').trigger('click')

    expect(wrapper.get('[data-test="sidebar"]').classes()).not.toContain('is-open')
    expect(wrapper.find('[data-test="sidebar-overlay"]').exists()).toBe(false)
  })

  it('closes the drawer after navigating from a sidebar link', async () => {
    const { wrapper, router } = await mountLayout()

    await wrapper.get('[data-test="sidebar-toggle"]').trigger('click')
    expect(wrapper.get('[data-test="sidebar"]').classes()).toContain('is-open')

    // The drawer follows the router, so any sidebar navigation closes it.
    await router.push('/profile')
    await flushPromises()
    await nextTick()

    expect(router.currentRoute.value.path).toBe('/profile')
    expect(wrapper.get('[data-test="sidebar"]').classes()).not.toContain('is-open')
  })
})

describe('mobile top bar search', () => {
  it('collapses the search input behind an icon until it is clicked', async () => {
    const { wrapper } = await mountLayout()

    const toggle = wrapper.get('[data-test="search-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.get('[data-test="global-search"]').classes()).not.toContain('is-open')

    await toggle.trigger('click')

    expect(wrapper.get('[data-test="search-toggle"]').attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('[data-test="global-search"]').classes()).toContain('is-open')
  })

  it('closes the expanded search when the icon is clicked again', async () => {
    const { wrapper } = await mountLayout()

    await wrapper.get('[data-test="search-toggle"]').trigger('click')
    await wrapper.get('[data-test="search-toggle"]').trigger('click')

    expect(wrapper.get('[data-test="global-search"]').classes()).not.toContain('is-open')
  })
})
