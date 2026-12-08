import { http } from '../../../shared/api/http'
import type { TermPackage } from '../../packages/api/packages'

export interface AvailabilitySlot {
  id: string
  instructor_id: string
  start_at: string
  end_at: string
  is_booked: boolean
  booked_by_booking_id: string | null
}

export interface InstructorReview {
  id: string
  booking_id: string
  instructor_id: string
  student_id: string
  student_name: string
  rating: number
  comment: string
  created_at: string
}

export interface InstructorListItem {
  id: string
  full_name: string
  email: string
  short_summary: string
  bio?: string
  teaching_languages: string[]
  hourly_rate: number
  education_level: string
  years_of_experience?: number
  avatar_url: string
  average_rating: number | null
  review_count?: number
  is_favorite?: boolean
  next_available_slot?: string | null
}

export interface InstructorProfile {
  id: string
  full_name: string
  avatar_url: string
  short_summary: string
  bio: string
  teaching_languages: string[]
  hourly_rate: number
  average_rating: number | null
  review_count?: number
  years_of_experience: number
  education_level: string
  is_favorite?: boolean
  availability_slots?: AvailabilitySlot[]
  packages?: TermPackage[]
  reviews?: InstructorReview[]
}

export interface InstructorQuery {
  search?: string
  max_price?: number
  language?: string
  sort?: string
  min_rating?: number
}

/** Approved instructors only; the API applies the search and price filters. */
export function fetchInstructors(query: InstructorQuery = {}): Promise<InstructorListItem[]> {
  const params = new URLSearchParams()
  const search = query.search?.trim()
  if (search) params.set('search', search)
  if (query.max_price !== undefined) params.set('max_price', String(query.max_price))
  if (query.language) params.set('language', query.language)
  if (query.sort && query.sort !== 'default') params.set('sort', query.sort)
  if (query.min_rating !== undefined && query.min_rating > 0) {
    params.set('min_rating', String(query.min_rating))
  }

  const suffix = params.size > 0 ? `?${params.toString()}` : ''
  return http.get<InstructorListItem[]>(`/api/v1/instructors${suffix}`)
}

export function fetchInstructor(id: string): Promise<InstructorProfile> {
  return http.get<InstructorProfile>(`/api/v1/instructors/${encodeURIComponent(id)}`)
}
