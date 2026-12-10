import type { Role } from '../auth/api/auth'

export type DashboardRole = Role | 'admin'

export const DASHBOARD_ROUTE_NAMES: Record<DashboardRole, string> = {
  student: 'dashboard-student',
  instructor: 'dashboard-instructor',
  admin: 'dashboard-admin',
}

/**
 * Route name of the dashboard a role owns. An unknown or not-yet-hydrated role
 * falls back to the student dashboard so `/dashboard` never loops on itself.
 */
export function dashboardRouteName(role?: string | null): string {
  if (role && role in DASHBOARD_ROUTE_NAMES) {
    return DASHBOARD_ROUTE_NAMES[role as DashboardRole]
  }
  if (role === 'academic_manager') {
    return DASHBOARD_ROUTE_NAMES.admin
  }

  return DASHBOARD_ROUTE_NAMES.student
}

export function dashboardRouteNameForUser(
  user?: { role?: string | null; roles?: string[]; permissions?: string[] } | null,
): string {
  if (!user) return DASHBOARD_ROUTE_NAMES.student
  const roles = Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : user.role ? [user.role] : []
  const permissions = Array.isArray(user.permissions) ? user.permissions : []

  if (
    roles.includes('admin') ||
    roles.includes('academic_manager') ||
    permissions.includes('admin:dashboard')
  ) {
    return DASHBOARD_ROUTE_NAMES.admin
  }
  if (roles.includes('instructor') || permissions.includes('instructor:dashboard')) {
    return DASHBOARD_ROUTE_NAMES.instructor
  }
  if (roles.includes('student') || permissions.includes('student:dashboard')) {
    return DASHBOARD_ROUTE_NAMES.student
  }
  if (roles.length > 0 || permissions.length > 0) {
    return 'profile'
  }
  return dashboardRouteName(user.role)
}

export function dashboardLocation(role?: string | null): { name: string } {
  return { name: dashboardRouteName(role) }
}
