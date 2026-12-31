export type CurrencyCode = 'USD' | 'INR' | 'EUR'

export type ScenarioMode = 'conservative' | 'realistic' | 'optimistic'

export type TierKey = 'small' | 'core' | 'full'

export type ProposalStatus = 'draft' | 'sent' | 'viewed' | 'accepted'

export interface FaqItem {
  question: string
  answer: string
}

export interface RoiInputs {
  staffCount: number
  hoursPerWeek: number
  hourlyRate: number
  missedJobsPerMonth: number
  avgTicketValue: number
  gutEstimateHours: number
  targetHourlyRate: number
}

export interface ScenarioBreakdown {
  conservative: number
  realistic: number
  optimistic: number
}

export interface RoiOutputs {
  scenarioMode: ScenarioMode
  annualLaborCost: number
  annualLostRevenue: number
  baseAnnualProblemCost: number
  totalAnnualProblemCost: number
  scenarios: ScenarioBreakdown
  ceiling5x: number
  floorPrice: number
}

export interface TierDraft {
  tierKey: TierKey
  name: string
  buildFee: number
  isRecommended: boolean
  deliverables: string[]
  scopeBoundaries: string
  revisionCap: number
}

export interface TierPricingOutput {
  tierKey: TierKey
  buildFee: number
  year1Total: number
  roiMultiple: number
  netYear1Value: number
  paybackMonths: number | null
  belowFloor: boolean
  aboveCeiling: boolean
}

export interface ProposalDraft {
  clientName: string
  clientEmail: string
  verticalPreset: string
  currency: CurrencyCode
  bookingUrl: string
  validUntil: string
  hideBranding: boolean
  scenarioMode: ScenarioMode
  roiInputs: RoiInputs
  discoveryFee: number
  monthlyRetainer: number
  faqItems: FaqItem[]
  tiers: TierDraft[]
}

export interface VerticalTierTemplate {
  name: string
  deliverables: string[]
  scopeBoundaries: string
  revisionCap: number
}

export interface VerticalPreset {
  id: string
  label: string
  description: string
  inputs: RoiInputs
  tierTemplates: Record<TierKey, VerticalTierTemplate>
}

/* Backend API models (normalized to numeric types) */

export interface ApiRoiInputs {
  staff_count: number
  hours_per_week: number
  hourly_rate: number
  missed_jobs_per_month: number
  avg_ticket_value: number
  gut_estimate_hours: number
  target_hourly_rate: number
}

export interface ApiTierPayload {
  tier_key: TierKey
  name: string
  build_fee: number
  is_recommended: boolean
  deliverables: string[]
  scope_boundaries: string
  revision_cap: number
}

export interface ProposalSavePayload {
  client_name: string
  client_email: string | null
  vertical_preset: string | null
  currency: CurrencyCode
  booking_url: string | null
  valid_until: string | null
  hide_branding: boolean
  scenario_mode: ScenarioMode
  roi_inputs: ApiRoiInputs
  discovery_fee: number
  monthly_retainer: number
  faq_items: FaqItem[]
  tiers: ApiTierPayload[]
}

export interface ProfileRecord {
  id: string
  email: string
  agency_name: string | null
  default_hourly_rate: number
  default_currency: CurrencyCode
  default_booking_url: string | null
  is_pro: boolean
  created_at: string | null
}

export interface ProfileUpdatePayload {
  agency_name?: string | null
  default_hourly_rate?: number
  default_currency?: CurrencyCode
  default_booking_url?: string | null
}

export interface TierRecord {
  id: string
  proposal_id: string
  tier_key: TierKey
  name: string
  build_fee: number
  is_recommended: boolean
  deliverables: string[]
  scope_boundaries: string
  revision_cap: number
  year_1_total: number
  roi_multiple: number
  net_year_1_value: number
  payback_months: number | null
  sort_order: number
  below_floor: boolean
  above_ceiling: boolean
}

export interface ProposalRecord {
  id: string
  owner_id: string
  slug: string
  client_name: string
  client_email: string | null
  vertical_preset: string | null
  currency: CurrencyCode
  booking_url: string | null
  valid_until: string | null
  hide_branding: boolean
  status: ProposalStatus
  scenario_mode: ScenarioMode
  roi_inputs: ApiRoiInputs
  roi_outputs: {
    scenario_mode: ScenarioMode
    annual_labor_cost: number
    annual_lost_revenue: number
    base_annual_problem_cost: number
    total_annual_problem_cost: number
    scenarios: ScenarioBreakdown
    ceiling_5x: number
    floor_price: number
  }
  floor_price: number
  ceiling_5x: number
  below_floor: boolean
  above_ceiling: boolean
  discovery_fee: number
  monthly_retainer: number
  faq_items: FaqItem[]
  view_count: number
  last_viewed_at: string | null
  accepted_tier_id: string | null
  accepted_at: string | null
  created_at: string
  updated_at: string
  tiers: TierRecord[]
}

export interface BootstrapResponse {
  profile: ProfileRecord
  proposals: ProposalRecord[]
}

export type BackendErrorCode =
  | 'PRO_LIMIT_REACHED'
  | 'PRO_REQUIRED_FOR_BRANDING'
  | 'CLIENT_EMAIL_REQUIRED'
  | 'PROPOSAL_ALREADY_ACCEPTED'
  | 'PROPOSAL_LOCKED_ACCEPTED'
  | 'EMAIL_DELIVERY_FAILED'

/* Sanitized public proposal models (omit private floor_price, ceiling_5x & internal hours/rates) */

export interface PublicRoiInputs {
  staff_count: number
  hours_per_week: number
  hourly_rate: number
  missed_jobs_per_month: number
  avg_ticket_value: number
}

export interface PublicRoiOutputs {
  scenario_mode: ScenarioMode
  annual_labor_cost: number
  annual_lost_revenue: number
  base_annual_problem_cost: number
  total_annual_problem_cost: number
  scenarios: ScenarioBreakdown
}

export interface PublicTierResponse {
  id: string
  tier_key: TierKey
  name: string
  build_fee: number
  is_recommended: boolean
  deliverables: string[]
  scope_boundaries: string
  revision_cap: number
  year_1_total: number
  roi_multiple: number
  net_year_1_value: number
  payback_months: number | null
  sort_order: number
}

export interface PublicProposalResponse {
  slug: string
  client_name: string
  vertical_preset: string | null
  currency: CurrencyCode
  booking_url: string | null
  valid_until: string | null
  agency_name: string | null
  show_branding: boolean
  status: ProposalStatus
  scenario_mode: ScenarioMode
  roi_inputs: PublicRoiInputs
  roi_outputs: PublicRoiOutputs
  discovery_fee: number
  monthly_retainer: number
  faq_items: FaqItem[]
  tiers: PublicTierResponse[]
  accepted_tier_id: string | null
  accepted_at: string | null
  created_at: string
  updated_at: string
}

export interface AcceptTierPayload {
  tier_id: string
  client_name?: string
}
