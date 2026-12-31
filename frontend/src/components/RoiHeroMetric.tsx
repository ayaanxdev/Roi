import { formatCurrency } from '../lib/currency.ts'
import { SCENARIO_MULTIPLIERS } from '../lib/math.ts'
import type { CurrencyCode, RoiInputs, RoiOutputs } from '../types/proposal.ts'
import type { EditableRoiField } from './RoiInputPanel.tsx'

interface SelectedTierComparison {
  name: string
  year1Total: number
  netYear1Value: number
  paybackMonths: number | null
}

interface RoiHeroMetricProps {
  inputs: RoiInputs
  outputs: RoiOutputs
  currency: CurrencyCode
  onFocusField?: (field: EditableRoiField) => void
  /** When set (public client view), hides ceiling_5x and compares selected tier vs annual cost. */
  publicMode?: boolean
  selectedTierComparison?: SelectedTierComparison | null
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
  publicMode = false,
  selectedTierComparison = null,
}: RoiHeroMetricProps) {
  const monthlyCost = outputs.totalAnnualProblemCost / 12
  const dailyWorkdayCost = outputs.totalAnnualProblemCost / 250
  const multiplier = SCENARIO_MULTIPLIERS[outputs.scenarioMode]
  const multiplierLabel = `${multiplier.toFixed(1)}×`

  const barInvestment = publicMode
    ? selectedTierComparison?.year1Total ?? 0
    : outputs.ceiling5x
  const barRatio =
    outputs.totalAnnualProblemCost > 0
      ? Math.min(100, Math.max(0, (barInvestment / outputs.totalAnnualProblemCost) * 100))
      : 0

  return (
    <div className="print-card flex flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8">
      <div className="flex flex-col gap-3">
        <p className="text-meta font-medium text-[var(--ink-secondary)]">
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
            <span className="text-meta text-[var(--ink-muted)]">/mo</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-heading font-semibold text-[var(--ink-primary)] tabular-nums">
              {formatCurrency(dailyWorkdayCost, currency)}
            </span>
            <span className="text-meta text-[var(--ink-muted)]">/workday</span>
          </div>
        </div>
      </div>

      {/* Value vs Investment Comparison Block */}
      {publicMode ? (
        <div className="flex flex-col gap-4 rounded-lg bg-[var(--surface-0)] p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6">
            <div className="flex flex-col gap-1">
              <p className="text-meta font-medium text-[var(--ink-secondary)]">
                Projected Net Year-1 Value
              </p>
              <p className="text-heading font-semibold text-[var(--ink-primary)] tabular-nums">
                {formatCurrency(
                  selectedTierComparison?.netYear1Value ??
                    outputs.totalAnnualProblemCost,
                  currency,
                )}
              </p>
              <p className="text-meta text-[var(--ink-muted)]">
                {selectedTierComparison
                  ? `After ${selectedTierComparison.name} investment`
                  : 'Annual problem cost saved'}
              </p>
            </div>

            <div className="flex flex-col gap-1">
              <p className="text-meta font-medium text-[var(--color-accent-600)]">
                Estimated Payback Period
              </p>
              <p className="text-heading font-semibold text-[var(--color-accent-600)] tabular-nums">
                {selectedTierComparison?.paybackMonths === null ||
                selectedTierComparison?.paybackMonths === undefined
                  ? '—'
                  : selectedTierComparison.paybackMonths <= 0
                    ? 'Immediate'
                    : `~${selectedTierComparison.paybackMonths.toFixed(1)} months`}
              </p>
              <p className="text-meta text-[var(--ink-muted)]">
                {selectedTierComparison
                  ? `${formatCurrency(selectedTierComparison.year1Total, currency)} Year-1 investment`
                  : 'Select an option below'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2 text-meta text-[var(--ink-secondary)]">
              <span>Investment vs. Annual Cost of Inaction</span>
              <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                {barRatio.toFixed(0)}% of annual value
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--color-accent-500)] transition-all duration-300"
                style={{ width: `${barRatio}%` }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 rounded-lg bg-[var(--surface-0)] p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6">
            <div className="flex flex-col gap-1">
              <p className="text-meta font-medium text-[var(--ink-secondary)]">
                Today&apos;s manual cost
              </p>
              <p className="text-heading font-semibold text-[var(--ink-primary)] tabular-nums">
                {formatCurrency(outputs.totalAnnualProblemCost, currency)}
              </p>
              <p className="text-meta text-[var(--ink-muted)]">
                Unautomated every year
              </p>
            </div>

            <div className="flex flex-col gap-1">
              <p className="text-meta font-medium text-[var(--color-accent-600)]">
                Target 5× Year-1 ceiling
              </p>
              <p className="text-heading font-semibold text-[var(--color-accent-600)] tabular-nums">
                {formatCurrency(outputs.ceiling5x, currency)}
              </p>
              <p className="text-meta text-[var(--ink-muted)]">
                20% of annual value delivered
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2 text-meta text-[var(--ink-secondary)]">
              <span>5× ceiling share of annual value</span>
              <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                {barRatio.toFixed(0)}% investment · {(100 - barRatio).toFixed(0)}% net gain
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--color-accent-500)] transition-all duration-300"
                style={{ width: `${barRatio}%` }}
              />
            </div>
          </div>
        </div>
      )}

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
                onClick={
                  onFocusField ? () => onFocusField('staffCount') : undefined
                }
              />
              <span>×</span>
              <FormulaToken
                label={`${inputs.hoursPerWeek}h`}
                onClick={
                  onFocusField ? () => onFocusField('hoursPerWeek') : undefined
                }
              />
              <span>×</span>
              <FormulaToken
                label={formatCurrency(inputs.hourlyRate, currency)}
                onClick={
                  onFocusField ? () => onFocusField('hourlyRate') : undefined
                }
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
                  onFocusField
                    ? () => onFocusField('missedJobsPerMonth')
                    : undefined
                }
              />
              <span>×</span>
              <FormulaToken
                label={formatCurrency(inputs.avgTicketValue, currency)}
                onClick={
                  onFocusField
                    ? () => onFocusField('avgTicketValue')
                    : undefined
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

          {!publicMode ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>5× ROI Year-1 price ceiling (÷ 5)</span>
              <span className="font-semibold text-[var(--color-accent-600)] tabular-nums">
                {formatCurrency(outputs.ceiling5x, currency)}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
