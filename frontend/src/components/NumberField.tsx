import { type RefObject, useEffect, useState } from 'react'

interface NumberFieldProps {
  id: string
  label: string
  value: number
  step?: string
  prefix?: string
  suffix?: string
  min?: number
  inputRef?: RefObject<HTMLInputElement | null>
  onValueChange: (value: number) => void
}

function formatNumberInput(value: number): string {
  return Number.isFinite(value) ? String(value) : '0'
}

export function NumberField({
  id,
  label,
  value,
  step = '1',
  prefix,
  suffix,
  min = 0,
  inputRef,
  onValueChange,
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string>(() => formatNumberInput(value))
  const [isFocused, setIsFocused] = useState(false)

  useEffect(() => {
    if (!isFocused) {
      setDraft(formatNumberInput(value))
    }
  }, [value, isFocused])

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value
    setDraft(raw)
    if (raw.trim() === '') return
    const parsed = Number.parseFloat(raw)
    if (Number.isFinite(parsed) && parsed >= min) {
      onValueChange(parsed)
    }
  }

  const handleBlur = () => {
    setIsFocused(false)
    const parsed = Number.parseFloat(draft)
    const normalized = Number.isFinite(parsed) && parsed >= min ? parsed : min
    setDraft(formatNumberInput(normalized))
    if (normalized !== value) {
      onValueChange(normalized)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-meta font-medium text-[var(--ink-primary)]"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        {prefix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-4 text-meta font-medium text-[var(--ink-muted)] tabular-nums"
          >
            {prefix}
          </span>
        ) : null}
        <input
          ref={inputRef}
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={draft}
          onFocus={() => setIsFocused(true)}
          onBlur={handleBlur}
          onWheel={(event) => event.currentTarget.blur()}
          onChange={handleChange}
          className={[
            'min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] py-3 text-body font-medium text-[var(--ink-primary)] tabular-nums transition-colors hover:border-[var(--ink-primary)]',
            prefix ? 'pl-10' : 'pl-4',
            suffix ? 'pr-16' : 'pr-4',
          ].join(' ')}
        />
        {suffix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-4 text-meta text-[var(--ink-muted)]"
          >
            {suffix}
          </span>
        ) : null}
      </div>
    </div>
  )
}
