import type { NavigationGuardWithThis } from 'vue-router'

import { useAuthStore } from '../features/auth/stores/useAuthStore'
import { dashboardRouteNameForUser } from '../features/dashboard/roleDashboard'

export const authGuard: NavigationGuardWithThis<undefined> = (to, _from, next) => {
  const auth = useAuthStore()

  if (!auth.isAuthenticated) {
    next({ name: 'login', query: { redirect: to.fullPath } })
    return
  }

  const allowedRoles = to.meta?.roles
  const requiredPerm = to.meta?.permission
  if (auth.user) {
    const hasPermAccess =
      typeof requiredPerm === 'string' &&
      auth.userPermissions.length > 0 &&
      auth.hasPermission(requiredPerm)

    const hasRoleAccess =
      Array.isArray(allowedRoles) && allowedRoles.length > 0
        ? auth.hasAnyRole(allowedRoles)
        : true

    if (!hasPermAccess && !hasRoleAccess) {
      next({ name: dashboardRouteNameForUser(auth.user) })
      return
    }
  }

  next()
}
