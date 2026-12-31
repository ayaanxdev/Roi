import { Check } from 'lucide-react'
import { formatCurrency } from '../lib/currency.ts'
import type {
  CurrencyCode,
  PublicTierResponse,
  TierPricingOutput,
} from '../types/proposal.ts'

interface TierComparisonGridProps {
  tiers: PublicTierResponse[]
  computedTiers: TierPricingOutput[]
  selectedTierId: string
  acceptedTierId: string | null
  discoveryFee: number
  monthlyRetainer: number
  currency: CurrencyCode
  onSelectTier: (tierId: string) => void
}

function formatPayback(months: number | null): string {
  if (months === null) return '—'
  if (months <= 0) return 'Immediate payback'
  return `Pays back in ~${months.toFixed(1)} mo`
}

export function TierComparisonGrid({
  tiers,
  computedTiers,
  selectedTierId,
  acceptedTierId,
  discoveryFee,
  monthlyRetainer,
  currency,
  onSelectTier,
}: TierComparisonGridProps) {
  const isLocked = acceptedTierId !== null

  return (
    <div
      role="radiogroup"
      aria-label="Proposal pricing options"
      className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
    >
      {tiers.map((tier) => {
        const computed = computedTiers.find(
          (item) => item.tierKey === tier.tier_key,
        )
        const year1Total = computed?.year1Total ?? tier.year_1_total
        const roiMultiple = computed?.roiMultiple ?? tier.roi_multiple
        const paybackMonths =
          computed !== undefined ? computed.paybackMonths : tier.payback_months
        const monthlyAnchor = year1Total / 12
        const dailyAnchor = year1Total / 365
        const isSelected = tier.id === selectedTierId
        const isAccepted = tier.id === acceptedTierId
        const isHighlighted = isLocked ? isAccepted : isSelected

        return (
          <article
            key={tier.id}
            onClick={() => {
              if (!isLocked) onSelectTier(tier.id)
            }}
            className={[
              'print-card relative flex min-w-0 flex-col overflow-hidden rounded-xl border-2 p-6 text-left transition-colors sm:p-7',
              isLocked ? 'cursor-default' : 'cursor-pointer',
              isHighlighted
                ? 'border-[var(--color-accent-500)] bg-[var(--surface-1)]'
                : 'border-transparent bg-[var(--surface-1)] hover:border-[var(--border-subtle)]',
            ].join(' ')}
          >
            {/* 4px flat brand accent bar for the recommended tier (Von Restorff effect) */}
            {tier.is_recommended ? (
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1 bg-[var(--color-accent-500)]"
              />
            ) : null}

            {/* Header & Selection Control */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="text-heading font-bold text-[var(--ink-primary)]">
                  {tier.name}
                </h3>
                {isAccepted ? (
                  <span className="text-meta font-semibold text-[var(--status-ok-ink)]">
                    Accepted option
                  </span>
                ) : tier.is_recommended ? (
                  <span className="text-meta font-semibold text-[var(--color-accent-600)]">
                    Recommended option
                  </span>
                ) : (
                  <span className="text-meta text-[var(--ink-muted)]">
                    {tier.tier_key === 'small'
                      ? 'Focused starter scope'
                      : 'Expanded multi-team scope'}
                  </span>
                )}
              </div>

              {!isLocked ? (
                <button
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={`Select ${tier.name}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onSelectTier(tier.id)
                  }}
                  className={[
                    'inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition-colors',
                    isSelected
                      ? 'border-[var(--color-accent-500)] bg-[var(--color-accent-500)] text-white'
                      : 'border-[var(--border-control)] bg-transparent text-transparent hover:border-[var(--ink-primary)]',
                  ].join(' ')}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : isAccepted ? (
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--status-ok-ink)] text-white">
                  <Check className="h-4 w-4" aria-hidden="true" />
                </span>
              ) : null}
            </div>

            {/* Primary Price Anchor */}
            <div className="mt-6 flex flex-col gap-1 border-b border-[var(--border-row)] pb-6">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-heading font-bold text-[var(--ink-primary)] tabular-nums">
                  {formatCurrency(year1Total, currency)}
                </span>
                <span className="text-meta text-[var(--ink-muted)]">
                  Year-1 total
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-meta text-[var(--ink-secondary)]">
                <span className="inline-flex items-baseline gap-1 tabular-nums">
                  <strong className="font-semibold text-[var(--ink-primary)]">
                    {formatCurrency(monthlyAnchor, currency)}
                  </strong>
                  <span>/mo</span>
                </span>
                <span className="inline-flex items-baseline gap-1 tabular-nums">
                  <strong className="font-semibold text-[var(--ink-primary)]">
                    {formatCurrency(dailyAnchor, currency)}
                  </strong>
                  <span>/day</span>
                </span>
              </div>

              <div className="mt-2 flex flex-col gap-0.5">
                <p className="text-body font-semibold text-[var(--color-accent-600)] tabular-nums">
                  {roiMultiple.toFixed(1)}× estimated Year-1 ROI
                </p>
                <p className="text-meta text-[var(--ink-secondary)] tabular-nums">
                  {formatPayback(paybackMonths)}
                </p>
              </div>
            </div>

            {/* 3-Part Commercial Breakdown: Map It / Build It / Run It */}
            <dl className="flex flex-col gap-3 border-b border-[var(--border-row)] py-5 text-body">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[var(--ink-secondary)]">
                  Map It (discovery)
                </dt>
                <dd className="font-semibold text-[var(--ink-primary)] tabular-nums">
                  {formatCurrency(discoveryFee, currency)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[var(--ink-secondary)]">
                  Build It (fixed fee)
                </dt>
                <dd className="font-semibold text-[var(--ink-primary)] tabular-nums">
                  {formatCurrency(tier.build_fee, currency)}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-[var(--ink-secondary)]">
                    Run It (flat monthly)
                  </dt>
                  <dd className="font-semibold text-[var(--ink-primary)] tabular-nums">
                    {formatCurrency(monthlyRetainer, currency)}/mo
                  </dd>
                </div>
                <p className="text-meta text-[var(--ink-muted)]">
                  Client owns all accounts and pays AI/API usage directly.
                </p>
              </div>
            </dl>

            {/* Deliverables */}
            <div className="flex flex-col gap-3 border-b border-[var(--border-row)] py-5">
              <p className="text-body font-semibold text-[var(--ink-primary)]">
                What&apos;s included
              </p>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-body text-[var(--ink-secondary)]">
                {tier.deliverables.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <Check
                      className="mt-1 h-4 w-4 shrink-0 text-[var(--color-accent-600)]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Scope Boundaries & Revision Cap */}
            <div className="mt-auto flex flex-col gap-3 pt-5 text-body">
              {tier.scope_boundaries ? (
                <div className="flex flex-col gap-1">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Scope boundaries
                  </p>
                  <p className="text-meta text-[var(--ink-secondary)]">
                    {tier.scope_boundaries}
                  </p>
                </div>
              ) : null}

              <div className="flex items-baseline justify-between gap-2 border-t border-[var(--border-row)] pt-3">
                <span className="text-meta text-[var(--ink-secondary)]">
                  Revision rounds included
                </span>
                <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                  {tier.revision_cap}
                </span>
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}
