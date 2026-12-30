import { formatCurrency } from '../lib/currency.ts'
import { SCENARIO_MULTIPLIERS } from '../lib/math.ts'
import type { CurrencyCode, RoiInputs, RoiOutputs } from '../types/proposal.ts'
import type { EditableRoiField } from './RoiInputPanel.tsx'

interface RoiHeroMetricProps {
  inputs: RoiInputs
  outputs: RoiOutputs
  currency: CurrencyCode
  onFocusField?: (field: EditableRoiField) => void
}

function FormulaToken({
  label,
  onClick,
}: {
  label: string
  onClick?: () => void
}) {
  if (!onClick) {
    return (
      <span className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 font-medium text-[var(--ink-primary)] tabular-nums">
        {label}
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 font-medium text-[var(--ink-primary)] underline decoration-[var(--border-control)] decoration-1 underline-offset-4 transition-colors hover:bg-[var(--color-accent-50)] hover:text-[var(--color-accent-600)] tabular-nums"
    >
      {label}
    </button>
  )
}

export function RoiHeroMetric({
  inputs,
  outputs,
  currency,
  onFocusField,
}: RoiHeroMetricProps) {
  const monthlyCost = outputs.totalAnnualProblemCost / 12
  const dailyWorkdayCost = outputs.totalAnnualProblemCost / 250
  const multiplier = SCENARIO_MULTIPLIERS[outputs.scenarioMode]
  const multiplierLabel = `${multiplier.toFixed(1)}×`

  return (
    <div className="flex flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8">
      <div className="flex flex-col gap-3">
        <p className="text-body font-medium text-[var(--ink-secondary)]">
          Total annual cost of inaction
        </p>

        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p
            aria-live="polite"
            className="text-hero font-bold text-[var(--ink-primary)] tabular-nums"
          >
            {formatCurrency(outputs.totalAnnualProblemCost, currency)}
          </p>
          <span className="text-body font-medium text-[var(--ink-muted)]">
            /yr
          </span>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 pt-1">
          <div className="flex items-baseline gap-1.5">
            <span className="text-heading font-semibold text-[var(--ink-primary)] tabular-nums">
              {formatCurrency(monthlyCost, currency)}
            </span>
            <span className="text-body text-[var(--ink-muted)]">/mo</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-heading font-semibold text-[var(--ink-primary)] tabular-nums">
              {formatCurrency(dailyWorkdayCost, currency)}
            </span>
            <span className="text-body text-[var(--ink-muted)]">/workday</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-lg bg-[var(--surface-0)] p-5 sm:grid-cols-2 sm:gap-6">
        <div className="flex flex-col gap-1">
          <p className="text-body font-medium text-[var(--ink-secondary)]">
            Today&apos;s manual cost
          </p>
          <p className="text-heading font-semibold text-[var(--ink-primary)] tabular-nums">
            {formatCurrency(outputs.totalAnnualProblemCost, currency)}
          </p>
          <p className="text-body text-[var(--ink-muted)]">
            Unautomated every year
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-body font-medium text-[var(--color-accent-600)]">
            Target 5× Year-1 ceiling
          </p>
          <p className="text-heading font-semibold text-[var(--color-accent-600)] tabular-nums">
            {formatCurrency(outputs.ceiling5x, currency)}
          </p>
          <p className="text-body text-[var(--ink-muted)]">
            20% of annual value delivered
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-body font-semibold text-[var(--ink-primary)]">
          {onFocusField
            ? 'Live formula (click any number to edit)'
            : 'How this annual cost is calculated'}
        </h3>

        <div className="flex flex-col gap-3 text-body text-[var(--ink-secondary)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>Labor:</span>
              <FormulaToken
                label={`${inputs.staffCount}`}
                onClick={onFocusField ? () => onFocusField('staffCount') : undefined}
              />
              <span>×</span>
              <FormulaToken
                label={`${inputs.hoursPerWeek}h`}
                onClick={onFocusField ? () => onFocusField('hoursPerWeek') : undefined}
              />
              <span>×</span>
              <FormulaToken
                label={formatCurrency(inputs.hourlyRate, currency)}
                onClick={onFocusField ? () => onFocusField('hourlyRate') : undefined}
              />
              <span>× 50 wks</span>
            </div>
            <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
              {formatCurrency(outputs.annualLaborCost, currency)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>Missed:</span>
              <FormulaToken
                label={`${inputs.missedJobsPerMonth}`}
                onClick={
                  onFocusField ? () => onFocusField('missedJobsPerMonth') : undefined
                }
              />
              <span>×</span>
              <FormulaToken
                label={formatCurrency(inputs.avgTicketValue, currency)}
                onClick={
                  onFocusField ? () => onFocusField('avgTicketValue') : undefined
                }
              />
              <span>× 12 mos</span>
            </div>
            <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
              {formatCurrency(outputs.annualLostRevenue, currency)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span>
              Scenario multiplier ({outputs.scenarioMode}, {multiplierLabel})
            </span>
            <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
              {formatCurrency(outputs.totalAnnualProblemCost, currency)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>5× ROI Year-1 price ceiling (÷ 5)</span>
            <span className="font-semibold text-[var(--color-accent-600)] tabular-nums">
              {formatCurrency(outputs.ceiling5x, currency)}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
