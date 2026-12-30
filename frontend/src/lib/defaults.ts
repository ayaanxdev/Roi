import { calculateRoi } from './math.ts'
import { DEFAULT_PRESET } from './presets.ts'
import type {
  CurrencyCode,
  FaqItem,
  ProposalDraft,
  ProposalRecord,
  RoiInputs,
  ScenarioMode,
  TierDraft,
} from '../types/proposal.ts'

export const DEFAULT_FAQ_ITEMS: FaqItem[] = [
  {
    question: 'How do scope changes work if we want to add something later?',
    answer:
      'Every tier includes a clear deliverable list and revision cap. If new workflows come up during delivery, we price them as a separate fixed-fee phase so your timeline and budget stay predictable.',
  },
  {
    question: 'What is the expected timeline from kickoff to launch?',
    answer:
      'Map It (discovery & process blueprint) completes in week 1. Most Core builds launch in 3 to 5 weeks once account access and sample data are ready.',
  },
  {
    question: 'What are the cancellation terms for the monthly Run It retainer?',
    answer:
      'The Run It retainer is month-to-month after launch with 30 days written notice. You own all workflows, credentials, and accounts outright from day one.',
  },
]

function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value / step) * step
}

export function buildDefaultOffer(
  roiInputs: RoiInputs,
  scenarioMode: ScenarioMode,
  currency: CurrencyCode,
): {
  discoveryFee: number
  monthlyRetainer: number
  tiers: TierDraft[]
} {
  const outputs = calculateRoi(roiInputs, scenarioMode)
  const step = currency === 'INR' ? 500 : 100
  const ceiling = outputs.ceiling5x
  const floor = outputs.floorPrice

  const rawDiscovery = roundToStep(Math.min(ceiling * 0.08, currency === 'INR' ? 50000 : 2500), step)
  const discoveryFee = ceiling > 0 ? Math.max(0, rawDiscovery) : 0

  const rawRetainer = roundToStep(Math.min(ceiling * 0.02, currency === 'INR' ? 20000 : 800), currency === 'INR' ? 500 : 50)
  const monthlyRetainer = ceiling > 0 ? Math.max(0, rawRetainer) : 0

  const availableBuildBudget = Math.max(
    floor,
    ceiling - discoveryFee - monthlyRetainer * 12,
  )

  const coreBuildFee = Math.max(
    floor,
    roundToStep(availableBuildBudget * 0.9, step),
  )
  const smallBuildFee = Math.max(
    floor,
    roundToStep(availableBuildBudget * 0.65, step),
  )
  const fullBuildFee = Math.max(
    coreBuildFee + step * 2,
    roundToStep(availableBuildBudget, step),
  )

  const tiers: TierDraft[] = [
    {
      tierKey: 'small',
      name: 'Small — Focused Quick Win',
      buildFee: smallBuildFee,
      isRecommended: false,
      deliverables: [
        'Primary workflow automation mapped and deployed',
        'Error alerts and basic runbook documentation',
        '1 team handover walkthrough',
      ],
      scopeBoundaries:
        'Covers one core workflow only. Legacy data cleanup and third-party custom apps are excluded.',
      revisionCap: 1,
    },
    {
      tierKey: 'core',
      name: 'Core — End-to-End System',
      buildFee: coreBuildFee,
      isRecommended: true,
      deliverables: [
        'End-to-end lead, follow-up, and admin automation',
        'CRM & calendar sync with duplicate protection',
        'Live failure monitoring and team training session',
        '30-day post-launch stabilization window',
      ],
      scopeBoundaries:
        'Up to 3 connected tools and standard APIs. Paid third-party subscriptions and AI usage are billed directly to your accounts.',
      revisionCap: 2,
    },
    {
      tierKey: 'full',
      name: 'Full — Multi-Team Operations',
      buildFee: fullBuildFee,
      isRecommended: false,
      deliverables: [
        'Everything in Core plus secondary department workflows',
        'Executive reporting dashboard for weekly throughput',
        'Role-based approvals and exception routing',
        '60-day priority optimization and team enablement',
      ],
      scopeBoundaries:
        'Does not include custom mobile apps or ERP migrations. External API usage fees remain client-owned.',
      revisionCap: 3,
    },
  ]

  return {
    discoveryFee,
    monthlyRetainer,
    tiers,
  }
}

export function createInitialDraft(
  stored: Partial<ProposalDraft> | null,
): ProposalDraft {
  const roiInputs: RoiInputs = {
    staffCount:
      typeof stored?.roiInputs?.staffCount === 'number' &&
      stored.roiInputs.staffCount >= 0
        ? stored.roiInputs.staffCount
        : DEFAULT_PRESET.inputs.staffCount,
    hoursPerWeek:
      typeof stored?.roiInputs?.hoursPerWeek === 'number' &&
      stored.roiInputs.hoursPerWeek >= 0
        ? stored.roiInputs.hoursPerWeek
        : DEFAULT_PRESET.inputs.hoursPerWeek,
    hourlyRate:
      typeof stored?.roiInputs?.hourlyRate === 'number' &&
      stored.roiInputs.hourlyRate >= 0
        ? stored.roiInputs.hourlyRate
        : DEFAULT_PRESET.inputs.hourlyRate,
    missedJobsPerMonth:
      typeof stored?.roiInputs?.missedJobsPerMonth === 'number' &&
      stored.roiInputs.missedJobsPerMonth >= 0
        ? stored.roiInputs.missedJobsPerMonth
        : DEFAULT_PRESET.inputs.missedJobsPerMonth,
    avgTicketValue:
      typeof stored?.roiInputs?.avgTicketValue === 'number' &&
      stored.roiInputs.avgTicketValue >= 0
        ? stored.roiInputs.avgTicketValue
        : DEFAULT_PRESET.inputs.avgTicketValue,
    gutEstimateHours:
      typeof stored?.roiInputs?.gutEstimateHours === 'number' &&
      stored.roiInputs.gutEstimateHours >= 0
        ? stored.roiInputs.gutEstimateHours
        : DEFAULT_PRESET.inputs.gutEstimateHours,
    targetHourlyRate:
      typeof stored?.roiInputs?.targetHourlyRate === 'number' &&
      stored.roiInputs.targetHourlyRate >= 0
        ? stored.roiInputs.targetHourlyRate
        : DEFAULT_PRESET.inputs.targetHourlyRate,
  }

  const currency: CurrencyCode =
    stored?.currency === 'USD' ||
    stored?.currency === 'INR' ||
    stored?.currency === 'EUR'
      ? stored.currency
      : 'USD'

  const scenarioMode: ScenarioMode =
    stored?.scenarioMode === 'conservative' ||
    stored?.scenarioMode === 'realistic' ||
    stored?.scenarioMode === 'optimistic'
      ? stored.scenarioMode
      : 'realistic'

  const defaultOffer = buildDefaultOffer(roiInputs, scenarioMode, currency)

  return {
    clientName: stored?.clientName ?? '',
    clientEmail: stored?.clientEmail ?? '',
    verticalPreset: stored?.verticalPreset ?? DEFAULT_PRESET.id,
    currency,
    bookingUrl: stored?.bookingUrl ?? '',
    hideBranding: Boolean(stored?.hideBranding),
    scenarioMode,
    roiInputs,
    discoveryFee: defaultOffer.discoveryFee,
    monthlyRetainer: defaultOffer.monthlyRetainer,
    faqItems: DEFAULT_FAQ_ITEMS.map((item) => ({ ...item })),
    tiers: defaultOffer.tiers,
  }
}

export function proposalRecordToDraft(record: ProposalRecord): ProposalDraft {
  return {
    clientName: record.client_name,
    clientEmail: record.client_email ?? '',
    verticalPreset: record.vertical_preset ?? DEFAULT_PRESET.id,
    currency: record.currency,
    bookingUrl: record.booking_url ?? '',
    hideBranding: record.hide_branding,
    scenarioMode: record.scenario_mode,
    roiInputs: {
      staffCount: record.roi_inputs.staff_count,
      hoursPerWeek: record.roi_inputs.hours_per_week,
      hourlyRate: record.roi_inputs.hourly_rate,
      missedJobsPerMonth: record.roi_inputs.missed_jobs_per_month,
      avgTicketValue: record.roi_inputs.avg_ticket_value,
      gutEstimateHours: record.roi_inputs.gut_estimate_hours,
      targetHourlyRate: record.roi_inputs.target_hourly_rate,
    },
    discoveryFee: record.discovery_fee,
    monthlyRetainer: record.monthly_retainer,
    faqItems: record.faq_items.map((item) => ({ ...item })),
    tiers: [...record.tiers]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((tier) => ({
        tierKey: tier.tier_key,
        name: tier.name,
        buildFee: tier.build_fee,
        isRecommended: tier.is_recommended,
        deliverables: [...tier.deliverables],
        scopeBoundaries: tier.scope_boundaries,
        revisionCap: tier.revision_cap,
      })),
  }
}
