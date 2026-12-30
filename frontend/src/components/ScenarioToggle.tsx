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
      className="inline-flex w-fit flex-wrap items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-1"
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
              'min-h-[48px] w-auto cursor-pointer rounded-md border-2 px-5 py-3 text-body font-medium transition-colors',
              isActive
                ? 'border-transparent bg-[var(--surface-1)] text-[var(--ink-primary)]'
                : 'border-transparent bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
            ].join(' ')}
          >
            <span className="inline-flex items-baseline gap-2">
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
