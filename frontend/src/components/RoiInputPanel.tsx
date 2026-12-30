import type { RefObject } from 'react'
import { getCurrencySymbol } from '../lib/currency.ts'
import type { CurrencyCode, RoiInputs } from '../types/proposal.ts'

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

interface NumberFieldProps {
  id: string
  label: string
  value: number
  step?: string
  prefix?: string
  suffix?: string
  inputRef: RefObject<HTMLInputElement | null>
  onValueChange: (value: number) => void
}

function NumberField({
  id,
  label,
  value,
  step = '1',
  prefix,
  suffix,
  inputRef,
  onValueChange,
}: NumberFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        className="text-body font-medium text-[var(--ink-primary)]"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        {prefix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-4 text-body font-medium text-[var(--ink-muted)] tabular-nums"
          >
            {prefix}
          </span>
        ) : null}
        <input
          ref={inputRef}
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          step={step}
          value={Number.isFinite(value) ? value : 0}
          onChange={(event) => {
            const parsed = Number.parseFloat(event.target.value)
            onValueChange(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0)
          }}
          className={[
            'min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] py-3 text-body font-medium text-[var(--ink-primary)] tabular-nums transition-colors hover:border-[var(--ink-primary)]',
            prefix ? 'pl-10' : 'pl-4',
            suffix ? 'pr-16' : 'pr-4',
          ].join(' ')}
        />
        {suffix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-4 text-body text-[var(--ink-muted)]"
          >
            {suffix}
          </span>
        ) : null}
      </div>
    </div>
  )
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
      <div className="flex flex-col gap-3">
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

      <div className="flex flex-col gap-3 pt-2">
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
