import { CURRENCY_CODES } from '../lib/currency.ts'
import { VERTICAL_PRESETS } from '../lib/presets.ts'
import type { CurrencyCode, VerticalPreset } from '../types/proposal.ts'

interface VerticalPresetBarProps {
  selectedPresetId: string
  currency: CurrencyCode
  onSelectPreset: (preset: VerticalPreset) => void
  onSelectCurrency: (currency: CurrencyCode) => void
}

export function VerticalPresetBar({
  selectedPresetId,
  currency,
  onSelectPreset,
  onSelectCurrency,
}: VerticalPresetBarProps) {
  return (
    <section
      aria-label="Industry presets and currency"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-meta font-medium text-[var(--ink-secondary)]">
          Start from an industry benchmark
        </p>

        <div
          role="group"
          aria-label="Currency selector"
          className="inline-flex w-fit items-center rounded-lg bg-[var(--surface-subtle)] p-1"
        >
          {CURRENCY_CODES.map((code) => {
            const isActive = currency === code
            return (
              <button
                key={code}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectCurrency(code)}
                className={[
                  'min-h-[40px] w-auto cursor-pointer rounded-md border-2 px-4 py-1.5 text-meta font-medium transition-colors',
                  isActive
                    ? 'border-transparent bg-[var(--surface-1)] text-[var(--ink-primary)]'
                    : 'border-transparent bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
                ].join(' ')}
              >
                {code}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-nowrap gap-2.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {VERTICAL_PRESETS.map((preset) => {
          const isSelected = preset.id === selectedPresetId
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectPreset(preset)}
              className={[
                'min-h-[44px] w-auto shrink-0 cursor-pointer whitespace-nowrap rounded-lg border-2 px-5 py-2.5 text-body font-medium transition-colors',
                isSelected
                  ? 'border-transparent bg-[var(--ink-primary)] text-white hover:opacity-90'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--ink-primary)] hover:border-[var(--border-control)]',
              ].join(' ')}
            >
              {preset.label}
            </button>
          )
        })}
      </div>
    </section>
  )
}
