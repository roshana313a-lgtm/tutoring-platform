import type { User } from '../../auth/api/auth'
import { http } from '../../../shared/api/http'

export interface AdminUserUpdatePayload {
  full_name?: string
  phone_number?: string
  timezone?: string
  current_level?: string
  hourly_rate?: number
  education_level?: string
}

export interface CreateAdminPayload {
  email: string
  password: string
  full_name: string
  phone_number?: string
}

export async function fetchUsers(includeAdmins = false): Promise<User[]> {
  const path = includeAdmins ? '/api/v1/admin/users?include_admins=true' : '/api/v1/admin/users'
  return http.get<User[]>(path)
}

export async function createAdminUser(payload: CreateAdminPayload): Promise<User> {
  return http.post<User>('/api/v1/admin/admins', payload)
}

export async function updateAdminUser(userId: string, payload: AdminUserUpdatePayload): Promise<User> {
  return http.patch<User>(`/api/v1/admin/users/${userId}`, payload)
}

export async function toggleUserSuspension(userId: string): Promise<User> {
  return http.patch<User>(`/api/v1/admin/users/${userId}/suspend`)
}
