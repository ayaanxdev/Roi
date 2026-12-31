import type { ScenarioMode } from '../types/proposal.ts'

interface ScenarioToggleProps {
  value: ScenarioMode
  onChange: (mode: ScenarioMode) => void
}

const SCENARIO_OPTIONS: ReadonlyArray<{
  mode: ScenarioMode
  label: string
  multiplier: string
}> = [
  { mode: 'conservative', label: 'Conservative', multiplier: '0.7×' },
  { mode: 'realistic', label: 'Realistic', multiplier: '1.0×' },
  { mode: 'optimistic', label: 'Optimistic', multiplier: '1.3×' },
]

export function ScenarioToggle({ value, onChange }: ScenarioToggleProps) {
  return (
    <div
      role="group"
      aria-label="Scenario assumption"
      className="print-hide inline-flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-[var(--surface-subtle)] p-1 sm:w-fit"
    >
      {SCENARIO_OPTIONS.map((option) => {
        const isActive = option.mode === value
        return (
          <button
            key={option.mode}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.mode)}
            className={[
              'min-h-[44px] flex-1 shrink-0 cursor-pointer whitespace-nowrap rounded-md border-2 px-2.5 py-2 text-meta font-medium transition-colors sm:flex-none sm:px-4 sm:py-2.5 sm:text-body',
              isActive
                ? 'border-transparent bg-[var(--surface-1)] text-[var(--ink-primary)]'
                : 'border-transparent bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
            ].join(' ')}
          >
            <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
              <span>{option.label}</span>
              <span className="tabular-nums text-[var(--ink-muted)]">
                {option.multiplier}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
