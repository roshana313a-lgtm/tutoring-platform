import { http } from '../../../shared/api/http'

export interface BookingHistoryEntry {
  id: string
  booking_id: string
  action: string
  previous_value: string
  new_value: string
  actor_id: string
  actor_email: string
  reason: string
  created_at: string
}

export interface AdminBookingItem {
  id: string
  student_id: string
  instructor_id: string
  student_name: string
  student_email: string
  instructor_name: string
  start_at: string
  end_at: string
  is_trial: boolean
  status: string
  session_status: string
  attendance: 'pending' | 'present' | 'late' | 'absent' | 'excused'
  attendance_dispute_reason: string | null
  history: BookingHistoryEntry[]
}

export interface AdminReviewModerationRequest {
  id: string
  review_id: string
  instructor_id: string
  reason: string
  status: 'pending' | 'resolved'
  admin_note?: string
  resolved_at?: string | null
  created_at: string
}

export interface AdminReviewItem {
  id: string
  booking_id: string
  instructor_id: string
  instructor_name: string
  instructor_email: string
  student_id: string
  student_name: string
  rating: number
  comment: string
  moderation_status: 'published' | 'hidden' | 'rejected'
  moderation_reason: string | null
  moderated_at: string | null
  created_at: string
  moderation_request: AdminReviewModerationRequest | null
}

export type TaxonomyKind = 'language' | 'level' | 'subject'

export interface TaxonomyItem {
  id: string
  kind: TaxonomyKind
  code: string
  label_fa: string
  label_en: string
  active: boolean
  created_at: string
}

export interface MaskedSmtpConfig {
  host: string
  port: number
  username: string
  has_password: boolean
  password_masked: string
  sender_name: string
  sender_email: string
  use_tls: boolean
  last_test_at: string | null
  last_test_status: string | null
}

export interface MaskedPaymentConfig {
  provider: 'zarinpal' | 'idpay' | 'stripe' | 'manual'
  merchant_id: string
  has_secret_key: boolean
  secret_key_masked: string
  has_webhook_secret: boolean
  webhook_secret_masked: string
  currency: string
  enabled_methods: string[]
  sandbox_mode: boolean
}

export interface PolicyRetentionSettings {
  late_submission_policy: 'allow_marked_late' | 'block_after_deadline'
  refund_policy: 'full_within_window' | 'credit_only' | 'manual_review'
  booking_horizon_days: number
  retention_accounts_days: number
  retention_audit_days: number
  retention_recordings_days: number
}

export interface NotificationTemplate {
  key: string
  title_fa: string
  title_en: string
  channel_email: boolean
  channel_in_app: boolean
  subject_fa: string
  body_fa: string
}

export interface AuditEventRecord {
  id: string
  actor_id: string
  actor_email: string
  actor_role: string
  action: string
  entity_type: string
  entity_id: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string
  created_at: string
}

export interface AdminAnalyticsSummary {
  users: {
    total: number
    students: number
    instructors: number
    admins: number
    pending_instructors: number
    approved_instructors: number
    suspended_users: number
  }
  bookings: {
    total: number
    confirmed: number
    completed: number
    cancelled: number
    disputed_attendance: number
  }
  attendance: {
    present: number
    late: number
    absent: number
    excused: number
    pending: number
  }
  revenue: {
    currency: string
    commission_rate: number
    gross_revenue: number
    commission_revenue: number
    net_instructor_payouts: number
  }
  reviews: {
    total: number
    published: number
    hidden: number
    rejected: number
    pending_moderation_requests: number
    average_rating: number
  }
  complaints: {
    total: number
    open: number
    in_progress: number
    resolved: number
  }
}

export interface AdminHealthDiagnostics {
  status: string
  uptime_seconds: number
  maintenance_mode: boolean
  smtp_configured: boolean
  smtp_last_test_status: string | null
  payment_provider: string
  payment_sandbox_mode: boolean
  pending_instructors: number
  open_complaints: number
  pending_moderation: number
  unread_notifications_total: number
}

export function fetchAdminBookings(): Promise<AdminBookingItem[]> {
  return http.get<AdminBookingItem[]>('/api/v1/admin/bookings')
}

export function cancelBookingByAdmin(bookingId: string, reason: string): Promise<AdminBookingItem> {
  return http.patch<AdminBookingItem>(`/api/v1/admin/bookings/${bookingId}/status`, { reason })
}

export function correctBookingAttendance(
  bookingId: string,
  attendance: 'present' | 'late' | 'absent' | 'excused',
  reason: string,
): Promise<AdminBookingItem> {
  return http.patch<AdminBookingItem>(`/api/v1/admin/bookings/${bookingId}/attendance`, {
    attendance,
    reason,
  })
}

export function fetchAdminReviews(): Promise<AdminReviewItem[]> {
  return http.get<AdminReviewItem[]>('/api/v1/admin/reviews')
}

export function moderateReview(
  reviewId: string,
  moderation_status: 'published' | 'hidden' | 'rejected',
  reason: string,
): Promise<AdminReviewItem> {
  return http.patch<AdminReviewItem>(`/api/v1/admin/reviews/${reviewId}/moderate`, {
    moderation_status,
    reason,
  })
}

export function fetchAdminTaxonomy(): Promise<TaxonomyItem[]> {
  return http.get<TaxonomyItem[]>('/api/v1/admin/taxonomy')
}

export function createTaxonomyItem(payload: {
  kind: TaxonomyKind
  code: string
  label_fa: string
  label_en: string
  active?: boolean
}): Promise<TaxonomyItem> {
  return http.post<TaxonomyItem>('/api/v1/admin/taxonomy', payload)
}

export function updateTaxonomyItem(
  itemId: string,
  payload: { label_fa?: string; label_en?: string; active?: boolean },
): Promise<TaxonomyItem> {
  return http.patch<TaxonomyItem>(`/api/v1/admin/taxonomy/${itemId}`, payload)
}

export function deleteTaxonomyItem(itemId: string): Promise<void> {
  return http.delete(`/api/v1/admin/taxonomy/${itemId}`)
}

export function fetchSmtpConfig(): Promise<MaskedSmtpConfig> {
  return http.get<MaskedSmtpConfig>('/api/v1/admin/integrations/smtp')
}

export function saveSmtpConfig(payload: {
  host: string
  port: number
  username: string
  password?: string
  sender_name: string
  sender_email: string
  use_tls: boolean
}): Promise<MaskedSmtpConfig> {
  return http.put<MaskedSmtpConfig>('/api/v1/admin/integrations/smtp', payload)
}

export function testSmtpConfig(recipient_email: string): Promise<MaskedSmtpConfig> {
  return http.post<MaskedSmtpConfig>('/api/v1/admin/integrations/smtp/test', { recipient_email })
}

export function fetchPaymentConfig(): Promise<MaskedPaymentConfig> {
  return http.get<MaskedPaymentConfig>('/api/v1/admin/integrations/payment')
}

export function savePaymentConfig(payload: {
  provider: 'zarinpal' | 'idpay' | 'stripe' | 'manual'
  merchant_id: string
  secret_key?: string
  webhook_secret?: string
  currency: string
  enabled_methods: string[]
  sandbox_mode: boolean
}): Promise<MaskedPaymentConfig> {
  return http.put<MaskedPaymentConfig>('/api/v1/admin/integrations/payment', payload)
}

export function fetchPoliciesConfig(): Promise<PolicyRetentionSettings> {
  return http.get<PolicyRetentionSettings>('/api/v1/admin/policies')
}

export function savePoliciesConfig(
  payload: PolicyRetentionSettings,
): Promise<PolicyRetentionSettings> {
  return http.put<PolicyRetentionSettings>('/api/v1/admin/policies', payload)
}

export function fetchNotificationTemplates(): Promise<NotificationTemplate[]> {
  return http.get<NotificationTemplate[]>('/api/v1/admin/notification-templates')
}

export function saveNotificationTemplate(
  key: string,
  payload: {
    channel_email: boolean
    channel_in_app: boolean
    subject_fa: string
    body_fa: string
  },
): Promise<NotificationTemplate> {
  return http.put<NotificationTemplate>(`/api/v1/admin/notification-templates/${key}`, payload)
}

export function fetchAuditLogs(filters?: {
  actor?: string
  action?: string
  entity_type?: string
  from?: string
  to?: string
}): Promise<AuditEventRecord[]> {
  const params = new URLSearchParams()
  if (filters?.actor?.trim()) params.set('actor', filters.actor.trim())
  if (filters?.action?.trim()) params.set('action', filters.action.trim())
  if (filters?.entity_type?.trim()) params.set('entity_type', filters.entity_type.trim())
  if (filters?.from?.trim()) params.set('from', filters.from.trim())
  if (filters?.to?.trim()) params.set('to', filters.to.trim())
  const qs = params.toString()
  return http.get<AuditEventRecord[]>(
    qs ? `/api/v1/admin/audit-logs?${qs}` : '/api/v1/admin/audit-logs',
  )
}

export function fetchAnalyticsSummary(): Promise<AdminAnalyticsSummary> {
  return http.get<AdminAnalyticsSummary>('/api/v1/admin/analytics/summary')
}

export function fetchAdminHealth(): Promise<AdminHealthDiagnostics> {
  return http.get<AdminHealthDiagnostics>('/api/v1/admin/health')
}

export async function downloadAdminCsv(
  exportType: 'users' | 'bookings' | 'audit' | 'revenue',
): Promise<void> {
  const token = localStorage.getItem('token') ?? ''
  const response = await fetch(`/api/v1/admin/export/${exportType}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!response.ok) {
    throw new Error('CSV export failed')
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `admin-${exportType}-export.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
