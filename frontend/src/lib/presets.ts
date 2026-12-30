import type { VerticalPreset } from '../types/proposal.ts'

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
  },
]

export const DEFAULT_PRESET = VERTICAL_PRESETS[0]

export function getPresetById(id: string | null): VerticalPreset | undefined {
  if (!id) return undefined
  return VERTICAL_PRESETS.find((preset) => preset.id === id)
}
