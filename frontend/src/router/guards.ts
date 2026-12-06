import type { NavigationGuardWithThis } from 'vue-router'

import { useAuthStore } from '../features/auth/stores/useAuthStore'
import { dashboardRouteName } from '../features/dashboard/roleDashboard'

export const authGuard: NavigationGuardWithThis<undefined> = (to, _from, next) => {
  const auth = useAuthStore()

  if (!auth.isAuthenticated) {
    next({ name: 'login', query: { redirect: to.fullPath } })
    return
  }

  const allowedRoles = to.meta?.roles
  if (
    auth.user &&
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(auth.user.role)
  ) {
    next({ name: dashboardRouteName(auth.user.role) })
    return
  }

  next()
}
