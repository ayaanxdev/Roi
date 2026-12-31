import type { RefObject } from 'react'
import { getCurrencySymbol } from '../lib/currency.ts'
import type { CurrencyCode, RoiInputs } from '../types/proposal.ts'
import { NumberField } from './NumberField.tsx'

export type EditableRoiField =
  | 'staffCount'
  | 'hoursPerWeek'
  | 'hourlyRate'
  | 'missedJobsPerMonth'
  | 'avgTicketValue'

interface RoiInputPanelProps {
  inputs: RoiInputs
  currency: CurrencyCode
  onChange: (field: EditableRoiField, value: number) => void
  fieldRefs: Record<EditableRoiField, RefObject<HTMLInputElement | null>>
}

export function RoiInputPanel({
  inputs,
  currency,
  onChange,
  fieldRefs,
}: RoiInputPanelProps) {
  const symbol = getCurrencySymbol(currency)

  return (
    <div className="flex flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8">
      <div className="flex flex-col gap-2">
        <h2 className="text-heading font-semibold">Manual workflow cost</h2>
        <p className="text-body text-[var(--ink-secondary)]">
          Estimate the team time spent on repetitive admin every week.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <NumberField
          id="roi-staff-count"
          label="Staff Count"
          value={inputs.staffCount}
          step="1"
          inputRef={fieldRefs.staffCount}
          onValueChange={(value) => onChange('staffCount', value)}
        />
        <NumberField
          id="roi-hours-per-week"
          label="Hours Wasted / Week"
          value={inputs.hoursPerWeek}
          step="0.5"
          suffix="hrs"
          inputRef={fieldRefs.hoursPerWeek}
          onValueChange={(value) => onChange('hoursPerWeek', value)}
        />
      </div>

      <NumberField
        id="roi-hourly-rate"
        label="Hourly Rate"
        value={inputs.hourlyRate}
        step="1"
        prefix={symbol}
        suffix="/hr"
        inputRef={fieldRefs.hourlyRate}
        onValueChange={(value) => onChange('hourlyRate', value)}
      />

      <div className="flex flex-col gap-2 pt-2">
        <h2 className="text-heading font-semibold">Revenue slipping through</h2>
        <p className="text-body text-[var(--ink-secondary)]">
          Count inquiries, recalls, or quotes lost to slow follow-up.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <NumberField
          id="roi-missed-jobs"
          label="Missed Jobs / Month"
          value={inputs.missedJobsPerMonth}
          step="1"
          inputRef={fieldRefs.missedJobsPerMonth}
          onValueChange={(value) => onChange('missedJobsPerMonth', value)}
        />
        <NumberField
          id="roi-avg-ticket"
          label="Avg Ticket Value"
          value={inputs.avgTicketValue}
          step="50"
          prefix={symbol}
          inputRef={fieldRefs.avgTicketValue}
          onValueChange={(value) => onChange('avgTicketValue', value)}
        />
      </div>
    </div>
  )
}
