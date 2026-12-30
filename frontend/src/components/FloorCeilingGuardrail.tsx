import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react'
import { formatCurrency } from '../lib/currency.ts'
import type {
  CurrencyCode,
  RoiOutputs,
  TierDraft,
  TierPricingOutput,
} from '../types/proposal.ts'

interface FloorCeilingGuardrailProps {
  tiers: TierDraft[]
  computedTiers: TierPricingOutput[]
  roiOutputs: RoiOutputs
  currency: CurrencyCode
}

export function FloorCeilingGuardrail({
  tiers,
  computedTiers,
  roiOutputs,
  currency,
}: FloorCeilingGuardrailProps) {
  const belowFloorTiers = tiers.filter((tier) =>
    computedTiers.some(
      (computed) => computed.tierKey === tier.tierKey && computed.belowFloor,
    ),
  )
  const aboveCeilingTiers = tiers.filter((tier) =>
    computedTiers.some(
      (computed) => computed.tierKey === tier.tierKey && computed.aboveCeiling,
    ),
  )

  const hasFloorRisk = belowFloorTiers.length > 0
  const hasCeilingRisk = aboveCeilingTiers.length > 0
  const allClear = !hasFloorRisk && !hasCeilingRisk

  return (
    <div
      role="status"
      aria-live="polite"
      className={[
        'flex flex-col gap-4 rounded-xl p-5 sm:p-6',
        hasFloorRisk
          ? 'bg-[var(--status-risk-bg)] text-[var(--status-risk-ink)]'
          : hasCeilingRisk
            ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn-ink)]'
            : 'bg-[var(--status-ok-bg)] text-[var(--status-ok-ink)]',
      ].join(' ')}
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3">
          {hasFloorRisk ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : hasCeilingRisk ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          )}

          <div className="flex flex-col gap-1">
            <p className="text-body font-semibold">
              {allClear
                ? 'All three tiers sit inside your Floor and 5× Ceiling guardrails'
                : hasFloorRisk && hasCeilingRisk
                  ? 'Action needed: Pricing drops below your cost floor and exceeds the 5× ceiling'
                  : hasFloorRisk
                    ? 'Urgent: One or more build fees are below your cost floor'
                    : 'Watch out: One or more Year-1 totals exceed the 5× ROI ceiling'}
            </p>

            {hasFloorRisk ? (
              <p className="text-body">
                Below cost floor ({belowFloorTiers.map((t) => t.name).join(', ')}
                ): raise the build fee to at least{' '}
                <strong className="tabular-nums">
                  {formatCurrency(roiOutputs.floorPrice, currency)}
                </strong>{' '}
                so scope creep does not erode your margin.
              </p>
            ) : null}

            {hasCeilingRisk ? (
              <p className="text-body">
                Above 5× ROI ceiling (
                {aboveCeilingTiers.map((t) => t.name).join(', ')}): Year-1 total
                exceeds{' '}
                <strong className="tabular-nums">
                  {formatCurrency(roiOutputs.ceiling5x, currency)}
                </strong>
                . Clients may push back unless you narrow scope or verify higher
                annual impact.
              </p>
            ) : null}

            {allClear ? (
              <p className="text-body">
                Every tier protects your delivery time while giving the client at
                least a 5× Year-1 return on total investment.
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap gap-6 sm:flex-col sm:items-end sm:gap-2">
          <div className="flex flex-col sm:items-end">
            <span className="text-body font-medium opacity-80">
              Your cost floor (2× hours)
            </span>
            <span className="text-heading font-bold tabular-nums">
              {formatCurrency(roiOutputs.floorPrice, currency)}
            </span>
          </div>
          <div className="flex flex-col sm:items-end">
            <span className="text-body font-medium opacity-80">
              5× ROI Year-1 ceiling
            </span>
            <span className="text-heading font-bold tabular-nums">
              {formatCurrency(roiOutputs.ceiling5x, currency)}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 border-t border-[currentColor]/15 pt-4 sm:grid-cols-3">
        {tiers.map((tier) => {
          const metrics = computedTiers.find(
            (item) => item.tierKey === tier.tierKey,
          )
          const belowFloor = metrics?.belowFloor ?? false
          const aboveCeiling = metrics?.aboveCeiling ?? false
          const statusText =
            belowFloor && aboveCeiling
              ? 'Below floor & above ceiling'
              : belowFloor
                ? 'Below floor — underpriced'
                : aboveCeiling
                  ? 'Above 5× ceiling'
                  : 'Healthy range'

          return (
            <div
              key={tier.tierKey}
              className="flex items-baseline justify-between gap-2 text-body"
            >
              <span className="font-semibold">{tier.name}</span>
              <span className="tabular-nums opacity-90">{statusText}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
