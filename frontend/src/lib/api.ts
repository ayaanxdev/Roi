import type {
  AcceptTierPayload,
  BackendErrorCode,
  BootstrapResponse,
  ProfileRecord,
  ProfileUpdatePayload,
  ProposalRecord,
  ProposalSavePayload,
  PublicProposalResponse,
  PublicTierResponse,
  TierRecord,
} from '../types/proposal.ts'
import { clearBootstrapCache } from './storage.ts'
import { supabase } from './supabase.ts'

const API_BASE_URL = (
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8000'
).replace(/\/+$/, '')

const KNOWN_ERROR_CODES = new Set<string>([
  'PRO_LIMIT_REACHED',
  'PRO_REQUIRED_FOR_BRANDING',
  'CLIENT_EMAIL_REQUIRED',
  'PROPOSAL_ALREADY_ACCEPTED',
  'PROPOSAL_LOCKED_ACCEPTED',
  'EMAIL_DELIVERY_FAILED',
])

export class ApiError extends Error {
  readonly status: number
  readonly code: BackendErrorCode | null
  readonly detail: unknown
  readonly isNetworkError: boolean

  constructor(
    message: string,
    status: number,
    code: BackendErrorCode | null = null,
    detail: unknown = null,
    isNetworkError = false,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.detail = detail
    this.isNetworkError = isNetworkError
  }
}

let unauthorizedHandler: (() => void) | null = null
let slowRequestHandler: ((slow: boolean) => void) | null = null
let activeSlowCount = 0

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

export function setSlowRequestHandler(
  handler: ((slow: boolean) => void) | null,
): void {
  slowRequestHandler = handler
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }
  return fallback
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const num = toNumber(value, Number.NaN)
  return Number.isFinite(num) ? num : null
}

function normalizeProfile(raw: Record<string, unknown>): ProfileRecord {
  return {
    id: String(raw.id ?? ''),
    email: String(raw.email ?? ''),
    agency_name: raw.agency_name ? String(raw.agency_name) : null,
    default_hourly_rate: toNumber(raw.default_hourly_rate, 150),
    default_currency:
      (raw.default_currency as ProfileRecord['default_currency']) ?? 'USD',
    default_booking_url: raw.default_booking_url
      ? String(raw.default_booking_url)
      : null,
    is_pro: Boolean(raw.is_pro),
    created_at: raw.created_at ? String(raw.created_at) : null,
  }
}

function normalizeTier(raw: Record<string, unknown>): TierRecord {
  return {
    id: String(raw.id ?? ''),
    proposal_id: String(raw.proposal_id ?? ''),
    tier_key: raw.tier_key as TierRecord['tier_key'],
    name: String(raw.name ?? ''),
    build_fee: toNumber(raw.build_fee),
    is_recommended: Boolean(raw.is_recommended),
    deliverables: Array.isArray(raw.deliverables)
      ? raw.deliverables.map((item) => String(item))
      : [],
    scope_boundaries: String(raw.scope_boundaries ?? ''),
    revision_cap: Math.max(0, Math.round(toNumber(raw.revision_cap, 2))),
    year_1_total: toNumber(raw.year_1_total),
    roi_multiple: toNumber(raw.roi_multiple),
    net_year_1_value: toNumber(raw.net_year_1_value),
    payback_months: toNullableNumber(raw.payback_months),
    sort_order: Math.round(toNumber(raw.sort_order, 1)),
    below_floor: Boolean(raw.below_floor),
    above_ceiling: Boolean(raw.above_ceiling),
  }
}

function normalizeProposal(raw: Record<string, unknown>): ProposalRecord {
  const inputs = (raw.roi_inputs ?? {}) as Record<string, unknown>
  const outputs = (raw.roi_outputs ?? {}) as Record<string, unknown>
  const scenarios = (outputs.scenarios ?? {}) as Record<string, unknown>
  const tiers = Array.isArray(raw.tiers) ? raw.tiers : []

  return {
    id: String(raw.id ?? ''),
    owner_id: String(raw.owner_id ?? ''),
    slug: String(raw.slug ?? ''),
    client_name: String(raw.client_name ?? ''),
    client_email: raw.client_email ? String(raw.client_email) : null,
    vertical_preset: raw.vertical_preset ? String(raw.vertical_preset) : null,
    currency: (raw.currency as ProposalRecord['currency']) ?? 'USD',
    booking_url: raw.booking_url ? String(raw.booking_url) : null,
    valid_until: raw.valid_until ? String(raw.valid_until) : null,
    hide_branding: Boolean(raw.hide_branding),
    status: (raw.status as ProposalRecord['status']) ?? 'draft',
    scenario_mode:
      (raw.scenario_mode as ProposalRecord['scenario_mode']) ?? 'realistic',
    roi_inputs: {
      staff_count: toNumber(inputs.staff_count),
      hours_per_week: toNumber(inputs.hours_per_week),
      hourly_rate: toNumber(inputs.hourly_rate),
      missed_jobs_per_month: toNumber(inputs.missed_jobs_per_month),
      avg_ticket_value: toNumber(inputs.avg_ticket_value),
      gut_estimate_hours: toNumber(inputs.gut_estimate_hours),
      target_hourly_rate: toNumber(inputs.target_hourly_rate),
    },
    roi_outputs: {
      scenario_mode:
        (outputs.scenario_mode as ProposalRecord['scenario_mode']) ??
        'realistic',
      annual_labor_cost: toNumber(outputs.annual_labor_cost),
      annual_lost_revenue: toNumber(outputs.annual_lost_revenue),
      base_annual_problem_cost: toNumber(outputs.base_annual_problem_cost),
      total_annual_problem_cost: toNumber(outputs.total_annual_problem_cost),
      scenarios: {
        conservative: toNumber(scenarios.conservative),
        realistic: toNumber(scenarios.realistic),
        optimistic: toNumber(scenarios.optimistic),
      },
      ceiling_5x: toNumber(outputs.ceiling_5x),
      floor_price: toNumber(outputs.floor_price),
    },
    floor_price: toNumber(raw.floor_price),
    ceiling_5x: toNumber(raw.ceiling_5x),
    below_floor: Boolean(raw.below_floor),
    above_ceiling: Boolean(raw.above_ceiling),
    discovery_fee: toNumber(raw.discovery_fee),
    monthly_retainer: toNumber(raw.monthly_retainer),
    faq_items: Array.isArray(raw.faq_items)
      ? raw.faq_items.map((item) => {
          const entry = (item ?? {}) as Record<string, unknown>
          return {
            question: String(entry.question ?? ''),
            answer: String(entry.answer ?? ''),
          }
        })
      : [],
    view_count: Math.max(0, Math.round(toNumber(raw.view_count))),
    last_viewed_at: raw.last_viewed_at ? String(raw.last_viewed_at) : null,
    accepted_tier_id: raw.accepted_tier_id ? String(raw.accepted_tier_id) : null,
    accepted_at: raw.accepted_at ? String(raw.accepted_at) : null,
    created_at: String(raw.created_at ?? ''),
    updated_at: String(raw.updated_at ?? ''),
    tiers: tiers.map((tier) => normalizeTier(tier as Record<string, unknown>)),
  }
}

async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

function extractErrorDetails(
  body: unknown,
  status: number,
): {
  message: string
  code: BackendErrorCode | null
} {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') {
      const code = KNOWN_ERROR_CODES.has(detail)
        ? (detail as BackendErrorCode)
        : null
      if (code === 'PRO_LIMIT_REACHED') {
        return {
          code,
          message:
            'You have reached the 3-proposal limit on the Free plan. Upgrade to ValueAnchor Pro to save unlimited proposals.',
        }
      }
      if (code === 'PRO_REQUIRED_FOR_BRANDING') {
        return {
          code,
          message:
            'Hiding branding on client proposals is a Pro feature. Upgrade to ValueAnchor Pro to enable white-label links.',
        }
      }
      if (code === 'CLIENT_EMAIL_REQUIRED') {
        return {
          code,
          message: 'Add a client email address before sending the proposal.',
        }
      }
      if (code === 'PROPOSAL_ALREADY_ACCEPTED') {
        return {
          code,
          message: 'This proposal has already been accepted.',
        }
      }
      if (code === 'PROPOSAL_LOCKED_ACCEPTED') {
        return {
          code,
          message:
            'Accepted proposals are locked to protect agreed terms. Duplicate it to create a new revision.',
        }
      }
      if (code === 'EMAIL_DELIVERY_FAILED') {
        return {
          code,
          message:
            'We could not deliver the email right now. Please check the address and retry, or copy the share link directly.',
        }
      }
      return { code, message: detail }
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string; loc?: unknown[] }
      const loc = Array.isArray(first.loc)
        ? first.loc.filter((part) => part !== 'body').join('.')
        : ''
      return {
        code: null,
        message: loc
          ? `${loc}: ${first.msg ?? 'Invalid input.'}`
          : (first.msg ?? 'Invalid input.'),
      }
    }
  }
  if (status === 401) {
    return { code: null, message: 'Your session expired. Please sign in again.' }
  }
  return { code: null, message: `Request failed (${status}).` }
}

async function handleUnauthorized(): Promise<void> {
  clearBootstrapCache()
  if (supabase) {
    await supabase.auth.signOut().catch(() => {
      // Ignore network errors while clearing local session
    })
  }
  if (unauthorizedHandler) {
    unauthorizedHandler()
  }
}

function normalizePublicTier(raw: Record<string, unknown>): PublicTierResponse {
  return {
    id: String(raw.id ?? ''),
    tier_key: raw.tier_key as PublicTierResponse['tier_key'],
    name: String(raw.name ?? ''),
    build_fee: toNumber(raw.build_fee),
    is_recommended: Boolean(raw.is_recommended),
    deliverables: Array.isArray(raw.deliverables)
      ? raw.deliverables.map((item) => String(item))
      : [],
    scope_boundaries: String(raw.scope_boundaries ?? ''),
    revision_cap: Math.max(0, Math.round(toNumber(raw.revision_cap, 2))),
    year_1_total: toNumber(raw.year_1_total),
    roi_multiple: toNumber(raw.roi_multiple),
    net_year_1_value: toNumber(raw.net_year_1_value),
    payback_months: toNullableNumber(raw.payback_months),
    sort_order: Math.round(toNumber(raw.sort_order, 1)),
  }
}

function normalizePublicProposal(
  raw: Record<string, unknown>,
): PublicProposalResponse {
  const inputs = (raw.roi_inputs ?? {}) as Record<string, unknown>
  const outputs = (raw.roi_outputs ?? {}) as Record<string, unknown>
  const scenarios = (outputs.scenarios ?? {}) as Record<string, unknown>
  const tiers = Array.isArray(raw.tiers) ? raw.tiers : []

  return {
    slug: String(raw.slug ?? ''),
    client_name: String(raw.client_name ?? ''),
    vertical_preset: raw.vertical_preset ? String(raw.vertical_preset) : null,
    currency: (raw.currency as PublicProposalResponse['currency']) ?? 'USD',
    booking_url: raw.booking_url ? String(raw.booking_url) : null,
    valid_until: raw.valid_until ? String(raw.valid_until) : null,
    agency_name: raw.agency_name ? String(raw.agency_name) : null,
    show_branding: Boolean(raw.show_branding),
    status: (raw.status as PublicProposalResponse['status']) ?? 'draft',
    scenario_mode:
      (raw.scenario_mode as PublicProposalResponse['scenario_mode']) ??
      'realistic',
    roi_inputs: {
      staff_count: toNumber(inputs.staff_count),
      hours_per_week: toNumber(inputs.hours_per_week),
      hourly_rate: toNumber(inputs.hourly_rate),
      missed_jobs_per_month: toNumber(inputs.missed_jobs_per_month),
      avg_ticket_value: toNumber(inputs.avg_ticket_value),
    },
    roi_outputs: {
      scenario_mode:
        (outputs.scenario_mode as PublicProposalResponse['scenario_mode']) ??
        'realistic',
      annual_labor_cost: toNumber(outputs.annual_labor_cost),
      annual_lost_revenue: toNumber(outputs.annual_lost_revenue),
      base_annual_problem_cost: toNumber(outputs.base_annual_problem_cost),
      total_annual_problem_cost: toNumber(outputs.total_annual_problem_cost),
      scenarios: {
        conservative: toNumber(scenarios.conservative),
        realistic: toNumber(scenarios.realistic),
        optimistic: toNumber(scenarios.optimistic),
      },
    },
    discovery_fee: toNumber(raw.discovery_fee),
    monthly_retainer: toNumber(raw.monthly_retainer),
    faq_items: Array.isArray(raw.faq_items)
      ? raw.faq_items.map((item) => {
          const entry = (item ?? {}) as Record<string, unknown>
          return {
            question: String(entry.question ?? ''),
            answer: String(entry.answer ?? ''),
          }
        })
      : [],
    tiers: tiers.map((tier) =>
      normalizePublicTier(tier as Record<string, unknown>),
    ),
    accepted_tier_id: raw.accepted_tier_id ? String(raw.accepted_tier_id) : null,
    accepted_at: raw.accepted_at ? String(raw.accepted_at) : null,
    created_at: String(raw.created_at ?? ''),
    updated_at: String(raw.updated_at ?? ''),
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  includeAuth = true,
  attachOptionalAuth = false,
): Promise<T> {
  const headers = new Headers(options.headers)
  if (!headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }
  if (includeAuth || attachOptionalAuth) {
    const token = await getAccessToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
  }

  let markedSlow = false
  const slowTimer = window.setTimeout(() => {
    markedSlow = true
    activeSlowCount += 1
    if (slowRequestHandler) slowRequestHandler(true)
  }, 4000)

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    })
  } catch {
    throw new ApiError(
      'Unable to reach the server. Check your connection and try again.',
      0,
      null,
      null,
      true,
    )
  } finally {
    window.clearTimeout(slowTimer)
    if (markedSlow) {
      activeSlowCount = Math.max(0, activeSlowCount - 1)
      if (slowRequestHandler && activeSlowCount === 0) {
        slowRequestHandler(false)
      }
    }
  }

  if (response.status === 401 && includeAuth) {
    await handleUnauthorized()
    throw new ApiError('Your session expired. Please sign in again.', 401)
  }

  if (response.status === 204) {
    return undefined as T
  }

  let body: unknown = null
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    body = await response.json().catch(() => null)
  } else {
    const text = await response.text().catch(() => '')
    body = text ? { detail: text } : null
  }

  if (!response.ok) {
    const { message, code } = extractErrorDetails(body, response.status)
    throw new ApiError(message, response.status, code, body)
  }

  return body as T
}

export async function getBootstrap(): Promise<BootstrapResponse> {
  const raw = await requestJson<{
    profile: Record<string, unknown>
    proposals: Array<Record<string, unknown>>
  }>('/api/bootstrap')
  return {
    profile: normalizeProfile(raw.profile ?? {}),
    proposals: Array.isArray(raw.proposals)
      ? raw.proposals.map((item) => normalizeProposal(item))
      : [],
  }
}

export async function updateProfile(
  payload: ProfileUpdatePayload,
): Promise<ProfileRecord> {
  const raw = await requestJson<Record<string, unknown>>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return normalizeProfile(raw)
}

export async function createProposal(
  payload: ProposalSavePayload,
): Promise<ProposalRecord> {
  const raw = await requestJson<Record<string, unknown>>('/api/proposals', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return normalizeProposal(raw)
}

export async function getProposal(id: string): Promise<ProposalRecord> {
  const raw = await requestJson<Record<string, unknown>>(
    `/api/proposals/${encodeURIComponent(id)}`,
  )
  return normalizeProposal(raw)
}

export async function updateProposal(
  id: string,
  payload: Partial<ProposalSavePayload>,
): Promise<ProposalRecord> {
  const raw = await requestJson<Record<string, unknown>>(
    `/api/proposals/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  return normalizeProposal(raw)
}

export async function duplicateProposal(id: string): Promise<ProposalRecord> {
  const raw = await requestJson<Record<string, unknown>>(
    `/api/proposals/${encodeURIComponent(id)}/duplicate`,
    {
      method: 'POST',
    },
  )
  return normalizeProposal(raw)
}

export async function deleteProposal(id: string): Promise<void> {
  await requestJson<void>(`/api/proposals/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function sendProposal(id: string): Promise<ProposalRecord> {
  const raw = await requestJson<Record<string, unknown>>(
    `/api/proposals/${encodeURIComponent(id)}/send`,
    {
      method: 'POST',
    },
  )
  return normalizeProposal(raw)
}

export async function getPublicProposal(
  slug: string,
  preview = false,
): Promise<PublicProposalResponse> {
  const query = preview ? '?preview=true' : ''
  const raw = await requestJson<Record<string, unknown>>(
    `/api/public/proposals/${encodeURIComponent(slug)}${query}`,
    {},
    false,
    preview,
  )
  return normalizePublicProposal(raw)
}

export async function acceptPublicProposal(
  slug: string,
  payload: AcceptTierPayload,
): Promise<PublicProposalResponse> {
  const raw = await requestJson<Record<string, unknown>>(
    `/api/public/proposals/${encodeURIComponent(slug)}/accept`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    false,
  )
  return normalizePublicProposal(raw)
}
