import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

import DashboardLayout from '../features/dashboard/components/DashboardLayout.vue'
import { dashboardRouteNameForUser } from '../features/dashboard/roleDashboard'
import { useAuthStore } from '../features/auth/stores/useAuthStore'
import { authGuard } from './guards'

const StudentDashboard = () => import('../features/dashboard/pages/StudentDashboard.vue')
const InstructorDashboard = () => import('../features/dashboard/pages/InstructorDashboard.vue')
const AdminDashboard = () => import('../features/dashboard/pages/AdminDashboard.vue')
const ClassesRouteView = () => import('../features/dashboard/pages/ClassesRouteView.vue')
const StudentHomeworkPage = () => import('../features/student/pages/StudentHomeworkPage.vue')
const StudentProgressPage = () => import('../features/student/pages/StudentProgressPage.vue')
const InstructorStudentsPage = () => import('../features/instructor/pages/InstructorStudentsPage.vue')
const InstructorPackagesPage = () => import('../features/instructor/pages/InstructorPackagesPage.vue')
const InstructorHomeworkPage = () => import('../features/instructor/pages/InstructorHomeworkPage.vue')
const InstructorEvaluationsPage = () =>
  import('../features/instructor/pages/InstructorEvaluationsPage.vue')
const UserManagementPage = () => import('../features/admin/pages/UserManagementPage.vue')
const RoleManagementPage = () => import('../features/admin/pages/RoleManagementPage.vue')
const AdminSettingsPage = () => import('../features/admin/pages/AdminSettingsPage.vue')
const ManageInstructorsPage = () => import('../features/admin/pages/ManageInstructorsPage.vue')
const ServiceQualityPage = () => import('../features/admin/pages/ServiceQualityPage.vue')
const ComplaintsPage = () => import('../features/admin/pages/ComplaintsPage.vue')
const SupportPage = () => import('../features/support/pages/SupportPage.vue')
const ProfilePage = () => import('../features/profile/pages/ProfilePage.vue')
const InstructorDiscoveryPage = () => import('../features/instructors/pages/InstructorDiscoveryPage.vue')
const InstructorDetailPage = () => import('../features/instructors/pages/InstructorDetailPage.vue')

export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/login' },
  {
    path: '/login',
    name: 'login',
    component: () => import('../features/auth/pages/LoginPage.vue'),
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('../features/auth/pages/RegisterPage.vue'),
  },
  {
    path: '/dashboard',
    component: DashboardLayout,
    beforeEnter: authGuard,
    children: [
      {
        // Each role owns its own dashboard, so the shared path resolves per role.
        path: '',
        name: 'dashboard',
        redirect: () => ({ name: dashboardRouteNameForUser(useAuthStore().user) }),
      },
      {
        path: 'student',
        name: 'dashboard-student',
        component: StudentDashboard,
        meta: { title: 'nav.titles.student', roles: ['student'], permission: 'student:dashboard' },
      },
      {
        path: 'instructor',
        name: 'dashboard-instructor',
        component: InstructorDashboard,
        meta: {
          title: 'nav.titles.instructor',
          roles: ['instructor'],
          permission: 'instructor:dashboard',
        },
      },
      {
        path: 'admin',
        name: 'dashboard-admin',
        component: AdminDashboard,
        meta: {
          title: 'nav.titles.admin',
          roles: ['admin', 'academic_manager'],
          permission: 'admin:dashboard',
        },
      },
      {
        path: 'admin/users',
        name: 'dashboard-admin-users',
        component: UserManagementPage,
        meta: {
          title: 'nav.titles.users',
          roles: ['admin', 'academic_manager'],
          permission: 'admin:users:view',
        },
      },
      {
        path: 'admin/roles',
        name: 'dashboard-admin-roles',
        component: RoleManagementPage,
        meta: {
          title: 'nav.titles.roles',
          roles: ['admin'],
          permission: 'admin:roles:manage',
        },
      },
      {
        path: 'admin/settings',
        name: 'dashboard-admin-settings',
        component: AdminSettingsPage,
        meta: {
          title: 'nav.titles.settings',
          roles: ['admin'],
          permission: 'admin:settings:manage',
        },
      },
      {
        // Legacy path kept as a redirect so older links keep working.
        path: 'profile',
        name: 'dashboard-profile',
        redirect: { name: 'profile' },
      },
      {
        // Legacy path kept as a redirect so older links keep working.
        path: 'instructor-search',
        name: 'dashboard-instructor-search',
        redirect: { name: 'dashboard-student-discover' },
      },
      {
        path: 'student/discover',
        name: 'dashboard-student-discover',
        component: InstructorDiscoveryPage,
        meta: { title: 'nav.titles.instructorSearch', roles: ['student'] },
      },
      {
        path: 'student/discover/:id',
        name: 'dashboard-student-discover-detail',
        component: InstructorDetailPage,
        meta: { title: 'nav.titles.instructorSearch', roles: ['student'] },
      },
      {
        path: 'student/classes',
        redirect: { name: 'dashboard-classes' },
      },
      {
        path: 'instructor/classes',
        redirect: { name: 'dashboard-classes' },
      },
      {
        path: 'instructor/packages',
        name: 'dashboard-instructor-packages',
        component: InstructorPackagesPage,
        meta: {
          title: 'nav.titles.instructorPackages',
          roles: ['instructor'],
          permission: 'instructor:packages',
        },
      },
      {
        path: 'classes',
        name: 'dashboard-classes',
        component: ClassesRouteView,
        meta: { title: 'nav.titles.classes', roles: ['student', 'instructor'] },
      },
      {
        path: 'homework',
        name: 'dashboard-homework',
        component: StudentHomeworkPage,
        meta: { title: 'nav.titles.homework', roles: ['student'] },
      },
      {
        path: 'progress',
        name: 'dashboard-progress',
        component: StudentProgressPage,
        meta: { title: 'nav.titles.progress', roles: ['student'] },
      },
      {
        path: 'students',
        name: 'dashboard-students',
        component: InstructorStudentsPage,
        meta: { title: 'nav.titles.students', roles: ['instructor'] },
      },
      {
        path: 'homework/new',
        name: 'dashboard-homework-new',
        component: InstructorHomeworkPage,
        meta: { title: 'nav.titles.homeworkNew', roles: ['instructor'] },
      },
      {
        path: 'evaluations',
        name: 'dashboard-evaluations',
        component: InstructorEvaluationsPage,
        meta: { title: 'nav.titles.evaluations', roles: ['instructor'] },
      },
      {
        path: 'manage-instructors',
        name: 'dashboard-manage-instructors',
        component: ManageInstructorsPage,
        meta: {
          title: 'nav.titles.manageInstructors',
          roles: ['admin', 'academic_manager'],
          permission: 'admin:instructors:manage',
        },
      },
      {
        path: 'admin/instructors',
        redirect: { name: 'dashboard-manage-instructors' },
      },
      {
        path: 'users',
        name: 'dashboard-users',
        redirect: { name: 'dashboard-admin-users' },
      },
      {
        path: 'quality',
        name: 'dashboard-quality',
        component: ServiceQualityPage,
        meta: {
          title: 'nav.titles.quality',
          roles: ['admin', 'academic_manager'],
          permission: 'admin:analytics:view',
        },
      },
      {
        // The admin area deep-links to its own quality path; keep both forms working.
        path: 'admin/quality',
        redirect: { name: 'dashboard-quality' },
      },
      {
        path: 'complaints',
        redirect: { name: 'dashboard-admin-complaints' },
      },
      {
        path: 'admin/complaints',
        name: 'dashboard-admin-complaints',
        component: ComplaintsPage,
        meta: {
          title: 'nav.titles.complaints',
          roles: ['admin', 'academic_manager'],
          permission: 'admin:complaints:manage',
        },
      },
      {
        path: 'support',
        name: 'dashboard-support',
        component: SupportPage,
        meta: { title: 'nav.titles.support', roles: ['student', 'instructor'] },
      },
      {
        path: 'settings',
        name: 'dashboard-settings',
        redirect: () =>
          useAuthStore().hasRole('admin')
            ? { name: 'dashboard-admin-settings' }
            : { name: 'profile' },
      },
    ],
  },
  {
    path: '/profile',
    component: DashboardLayout,
    beforeEnter: authGuard,
    children: [
      {
        path: '',
        name: 'profile',
        component: ProfilePage,
        meta: { title: 'nav.titles.profile' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/dashboard',
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach((to) => {
  const auth = useAuthStore()
  const allowedRoles = to.meta?.roles
  const requiredPerm = to.meta?.permission
  if (auth.isAuthenticated && auth.user) {
    const hasPermAccess =
      typeof requiredPerm === 'string' &&
      auth.userPermissions.length > 0 &&
      auth.hasPermission(requiredPerm)

    const hasRoleAccess =
      Array.isArray(allowedRoles) && allowedRoles.length > 0
        ? auth.hasAnyRole(allowedRoles)
        : true

    if (!hasPermAccess && !hasRoleAccess) {
      const targetName = dashboardRouteNameForUser(auth.user)
      if (targetName === to.name) {
        return to.name === 'profile' ? true : { name: 'profile' }
      }
      return { name: targetName }
    }
  }
  return true
})

export default router
