import type { CurrencyCode, RoiInputs, VerticalPreset } from '../types/proposal.ts'

const CURRENCY_SCALE: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 0.9,
  INR: 85,
}

function roundScaled(value: number, step: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.max(step, Math.round(value / step) * step)
}

export function scaleInputsForCurrency(
  inputs: RoiInputs,
  currency: CurrencyCode,
): RoiInputs {
  const factor = CURRENCY_SCALE[currency]
  const rateStep = currency === 'INR' ? 50 : 1
  const ticketStep = currency === 'INR' ? 500 : 10
  const targetStep = currency === 'INR' ? 250 : 5

  return {
    ...inputs,
    hourlyRate: roundScaled(inputs.hourlyRate * factor, rateStep),
    avgTicketValue: roundScaled(inputs.avgTicketValue * factor, ticketStep),
    targetHourlyRate: roundScaled(inputs.targetHourlyRate * factor, targetStep),
  }
}

export const VERTICAL_PRESETS: readonly VerticalPreset[] = [
  {
    id: 'home-services',
    label: 'Home Services / Trades',
    description: 'Dispatch follow-up, missed call recovery, and quote chasing.',
    inputs: {
      staffCount: 2,
      hoursPerWeek: 10,
      hourlyRate: 38,
      missedJobsPerMonth: 5,
      avgTicketValue: 1200,
      gutEstimateHours: 36,
      targetHourlyRate: 150,
    },
    tierTemplates: {
      small: {
        name: 'Small — Missed-Call Recovery',
        deliverables: [
          'Missed-Call Text-Back automation with instant booking link',
          'Instant 60-Second Lead Reply for web & ad inquiries',
          'Basic alert routing to dispatch phone/email',
        ],
        scopeBoundaries:
          'Covers one phone number and one web form. Dispatch CRM migrations are excluded.',
        revisionCap: 1,
      },
      core: {
        name: 'Core — Dispatch & Quote Engine',
        deliverables: [
          'Missed-Call Text-Back + Instant 60-Second Lead Reply',
          'Automated quote follow-up sequence (Day 1, 3, 7)',
          '3-Day Review Ask after job completion',
          '7-Day Invoice Nudge for overdue balances',
        ],
        scopeBoundaries:
          'Connects up to 3 tools (CRM, calendar, SMS). Carrier SMS/AI usage is billed directly to your accounts.',
        revisionCap: 2,
      },
      full: {
        name: 'Full — Complete Revenue Ops',
        deliverables: [
          'Everything in Core plus Dormant Client Reactivation campaigns',
          'Seasonal maintenance reminder sequences',
          'Weekly lead-to-job conversion dashboard',
          'Priority 60-day optimization and crew onboarding',
        ],
        scopeBoundaries:
          'Excludes custom field mobile apps or paid ad management. Client owns all software & API accounts.',
        revisionCap: 3,
      },
    },
  },
  {
    id: 'small-law',
    label: 'Small Law',
    description: 'Client intake, document assembly, and billing reminders.',
    inputs: {
      staffCount: 2,
      hoursPerWeek: 8,
      hourlyRate: 85,
      missedJobsPerMonth: 2,
      avgTicketValue: 3500,
      gutEstimateHours: 48,
      targetHourlyRate: 175,
    },
    tierTemplates: {
      small: {
        name: 'Small — Fast Intake Capture',
        deliverables: [
          'Instant 60-Second Lead Reply for consultation inquiries',
          'No-Show Reminder sequence (24h & 2h before consult)',
          'Structured conflict-check intake form routed to staff',
        ],
        scopeBoundaries:
          'One practice area intake flow. Custom document drafting templates are excluded.',
        revisionCap: 1,
      },
      core: {
        name: 'Core — Intake-to-Retainer System',
        deliverables: [
          'Instant 60-Second Lead Reply + Missed-Call Text-Back',
          'Automated consultation booking & No-Show Reminder sequence',
          'Engagement letter & intake checklist automation',
          '7-Day Invoice Nudge for unpaid retainers',
        ],
        scopeBoundaries:
          'Integrates with standard practice management APIs (up to 3 tools). Legal advice & compliance review stay in-house.',
        revisionCap: 2,
      },
      full: {
        name: 'Full — Firm Growth & Ops Suite',
        deliverables: [
          'Everything in Core plus Dormant Client Reactivation',
          '3-Day Review Ask after matter closure',
          'Matter status update digests for active clients',
          'Intake conversion & staff hours-saved dashboard',
        ],
        scopeBoundaries:
          'Excludes legacy case file migration or custom ERP development. External API fees billed to client.',
        revisionCap: 3,
      },
    },
  },
  {
    id: 'accounting',
    label: 'Accounting / Bookkeeping',
    description: 'Receipt chasing, onboarding checklists, and tax reminders.',
    inputs: {
      staffCount: 3,
      hoursPerWeek: 9,
      hourlyRate: 60,
      missedJobsPerMonth: 3,
      avgTicketValue: 1800,
      gutEstimateHours: 40,
      targetHourlyRate: 150,
    },
    tierTemplates: {
      small: {
        name: 'Small — Automated Document Chaser',
        deliverables: [
          'Monthly receipt & statement nudge sequence',
          'Instant 60-Second Lead Reply for advisory inquiries',
          '7-Day Invoice Nudge for overdue retainers',
        ],
        scopeBoundaries:
          'Single client portal workflow. Historical bookkeeping cleanup is excluded.',
        revisionCap: 1,
      },
      core: {
        name: 'Core — Client Onboarding & Billing',
        deliverables: [
          'Instant 60-Second Lead Reply + discovery scheduling',
          'Automated onboarding checklist & document collection',
          '7-Day Invoice Nudge & payment confirmation flow',
          '3-Day Review Ask after tax/filing milestones',
        ],
        scopeBoundaries:
          'Connects up to 3 core systems (practice CRM, billing, email). Software licenses remain client-owned.',
        revisionCap: 2,
      },
      full: {
        name: 'Full — Advisory Practice Automation',
        deliverables: [
          'Everything in Core plus Dormant Client Reactivation for tax season',
          'Quarterly deadline reminder sequences by client segment',
          'Capacity & receivable aging summary dashboard',
          '60-day priority tuning during peak close',
        ],
        scopeBoundaries:
          'Excludes custom tax engine coding or historical GL migrations. Direct API billing owned by client.',
        revisionCap: 3,
      },
    },
  },
  {
    id: 'dental-medical',
    label: 'Dental / Medical',
    description: 'Patient recalls, no-show recovery, and intake forms.',
    inputs: {
      staffCount: 2,
      hoursPerWeek: 12,
      hourlyRate: 32,
      missedJobsPerMonth: 8,
      avgTicketValue: 650,
      gutEstimateHours: 32,
      targetHourlyRate: 150,
    },
    tierTemplates: {
      small: {
        name: 'Small — No-Show Shield',
        deliverables: [
          'Missed-Call Text-Back for front-desk overflow',
          'No-Show Reminder sequence (48h, 24h, and 2h SMS/email)',
          'One-click reschedule link to keep chairs full',
        ],
        scopeBoundaries:
          'Covers one clinic location. Custom EHR modules are excluded.',
        revisionCap: 1,
      },
      core: {
        name: 'Core — Patient Booking & Recall',
        deliverables: [
          'Instant 60-Second Lead Reply + Missed-Call Text-Back',
          'No-Show Reminder sequence with waitlist backfill',
          '3-Day Review Ask after completed appointments',
          'Dormant Client Reactivation for 6-month recalls',
        ],
        scopeBoundaries:
          'Uses approved non-PHI messaging flows unless client provides BAA-covered platforms.',
        revisionCap: 2,
      },
      full: {
        name: 'Full — Multi-Chair Growth System',
        deliverables: [
          'Everything in Core plus 7-Day Invoice Nudge for balances',
          'Treatment-plan follow-up sequences',
          'Front-desk response & reactivation dashboard',
          '60-day multi-provider rollout support',
        ],
        scopeBoundaries:
          'Excludes clinical software replacement. Client owns all messaging/AI provider accounts.',
        revisionCap: 3,
      },
    },
  },
  {
    id: 'recruitment',
    label: 'Recruitment / Staffing',
    description: 'Candidate screening, interview scheduling, and CRM updates.',
    inputs: {
      staffCount: 3,
      hoursPerWeek: 10,
      hourlyRate: 55,
      missedJobsPerMonth: 1,
      avgTicketValue: 8500,
      gutEstimateHours: 50,
      targetHourlyRate: 165,
    },
    tierTemplates: {
      small: {
        name: 'Small — Speed-to-Candidate',
        deliverables: [
          'Instant 60-Second Lead Reply for new applicants',
          'No-Show Reminder sequence for screening calls',
          'Structured pre-screen tags pushed to ATS/CRM',
        ],
        scopeBoundaries:
          'One active job pipeline. Custom sourcing scrapers are excluded.',
        revisionCap: 1,
      },
      core: {
        name: 'Core — Placement Pipeline Engine',
        deliverables: [
          'Instant 60-Second Lead Reply for both candidates & hiring leads',
          'Automated interview scheduling & No-Show Reminder sequence',
          'Dormant Client Reactivation for past hiring managers',
          '7-Day Invoice Nudge after placement start dates',
        ],
        scopeBoundaries:
          'Connects up to 3 recruiting tools (ATS, calendar, email). AI/SMS usage paid directly by client.',
        revisionCap: 2,
      },
      full: {
        name: 'Full — Agency-Wide Ops Suite',
        deliverables: [
          'Everything in Core plus 3-Day Review Ask post-placement',
          'Weekly hiring-manager digest & pipeline velocity dashboard',
          'Passive talent pool reactivation sequences',
          '60-day recruiter team enablement',
        ],
        scopeBoundaries:
          'Excludes custom ATS engineering or LinkedIn automation violating platform terms.',
        revisionCap: 3,
      },
    },
  },
  {
    id: 'insurance',
    label: 'Independent Insurance',
    description: 'Renewal outreach, quote comparisons, and claims follow-up.',
    inputs: {
      staffCount: 2,
      hoursPerWeek: 11,
      hourlyRate: 45,
      missedJobsPerMonth: 6,
      avgTicketValue: 950,
      gutEstimateHours: 38,
      targetHourlyRate: 150,
    },
    tierTemplates: {
      small: {
        name: 'Small — Quote Speed-to-Lead',
        deliverables: [
          'Instant 60-Second Lead Reply for quote requests',
          'Missed-Call Text-Back routing straight to calendar',
          'Automated follow-up if quote goes unanswered',
        ],
        scopeBoundaries:
          'Covers one line of business. Carrier rating API integrations are excluded.',
        revisionCap: 1,
      },
      core: {
        name: 'Core — Renewal & Retention Engine',
        deliverables: [
          'Instant 60-Second Lead Reply + Missed-Call Text-Back',
          '60/30/7-day renewal review reminder sequences',
          'Dormant Client Reactivation for lost quotes',
          '3-Day Review Ask after bound policies',
        ],
        scopeBoundaries:
          'Integrates up to 3 AMS/CRM/messaging tools. Client keeps direct ownership of carrier & API accounts.',
        revisionCap: 2,
      },
      full: {
        name: 'Full — Complete Agency Automation',
        deliverables: [
          'Everything in Core plus 7-Day Invoice Nudge for agency fees',
          'Cross-sell outreach triggers for multi-policy households',
          'Producer response-time & retention dashboard',
          '60-day rollout & compliance check-in support',
        ],
        scopeBoundaries:
          'Excludes custom underwriting engines. Client retains final compliance review of copy.',
        revisionCap: 3,
      },
    },
  },
  {
    id: 'property-management',
    label: 'Property Management',
    description: 'Maintenance triage, leasing inquiries, and owner reporting.',
    inputs: {
      staffCount: 2,
      hoursPerWeek: 14,
      hourlyRate: 36,
      missedJobsPerMonth: 3,
      avgTicketValue: 2200,
      gutEstimateHours: 44,
      targetHourlyRate: 150,
    },
    tierTemplates: {
      small: {
        name: 'Small — Leasing Inquiry Auto-Reply',
        deliverables: [
          'Instant 60-Second Lead Reply for listing inquiries',
          'Missed-Call Text-Back with showing scheduler',
          'No-Show Reminder sequence before property tours',
        ],
        scopeBoundaries:
          'Covers leasing inquiries for one portfolio feed. Accounting sync excluded.',
        revisionCap: 1,
      },
      core: {
        name: 'Core — Leasing & Maintenance Triage',
        deliverables: [
          'Instant 60-Second Lead Reply + tour No-Show Reminders',
          'Automated maintenance request triage & vendor dispatch',
          '7-Day Invoice Nudge for overdue rent/owner charges',
          '3-Day Review Ask after resolved work orders',
        ],
        scopeBoundaries:
          'Connects up to 3 tools (PMS, SMS, email). SMS/AI usage billed directly to client accounts.',
        revisionCap: 2,
      },
      full: {
        name: 'Full — Portfolio Operations Suite',
        deliverables: [
          'Everything in Core plus Dormant Client Reactivation for prospective owners',
          'Automated monthly owner statement digests',
          'Vacancy-to-lease speed & SLA dashboard',
          '60-day multi-property optimization',
        ],
        scopeBoundaries:
          'Excludes PMS database migration or custom resident mobile apps.',
        revisionCap: 3,
      },
    },
  },
]

export const DEFAULT_PRESET = VERTICAL_PRESETS[0]

export function getPresetById(id: string | null): VerticalPreset | undefined {
  if (!id) return undefined
  return VERTICAL_PRESETS.find((preset) => preset.id === id)
}
