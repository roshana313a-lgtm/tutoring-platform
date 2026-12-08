import type { User } from '../../auth/api/auth'
import { http } from '../../../shared/api/http'

export interface RoleItem {
  id: string
  code: string
  name_fa: string
  name_en: string
  description: string
  is_system: boolean
  permissions: string[]
  user_count: number
  created_at: string
}

export interface PermissionItem {
  id: string
  code: string
  module: string
  label_fa: string
  label_en: string
}

export interface CreateRolePayload {
  code: string
  name_fa: string
  name_en: string
  description?: string
  permissions: string[]
}

export interface UpdateRolePayload {
  name_fa?: string
  name_en?: string
  description?: string
  permissions: string[]
}

export async function fetchRoles(): Promise<RoleItem[]> {
  return http.get<RoleItem[]>('/api/v1/admin/roles')
}

export async function fetchPermissions(): Promise<PermissionItem[]> {
  return http.get<PermissionItem[]>('/api/v1/admin/permissions')
}

export async function createRole(payload: CreateRolePayload): Promise<RoleItem> {
  return http.post<RoleItem>('/api/v1/admin/roles', payload)
}

export async function updateRole(roleId: string, payload: UpdateRolePayload): Promise<RoleItem> {
  return http.patch<RoleItem>(`/api/v1/admin/roles/${roleId}`, payload)
}

export async function updateUserRoles(userId: string, roles: string[]): Promise<User> {
  return http.put<User>(`/api/v1/admin/users/${userId}/roles`, { roles })
}
