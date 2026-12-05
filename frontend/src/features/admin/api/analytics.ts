import { http } from '../../../shared/api/http'

export interface RegistrationDay {
  date: string
  count: number
}

export interface RegistrationTrend {
  days: RegistrationDay[]
}

export async function fetchRegistrationTrend(days = 7): Promise<RegistrationTrend> {
  const path =
    days === 7
      ? '/api/v1/admin/stats/registrations'
      : `/api/v1/admin/stats/registrations?days=${days}`
  return http.get<RegistrationTrend>(path)
}
