import { ArrowRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.tsx'
import { RoiHeroMetric } from '../components/RoiHeroMetric.tsx'
import {
  type EditableRoiField,
  RoiInputPanel,
} from '../components/RoiInputPanel.tsx'
import { ScenarioToggle } from '../components/ScenarioToggle.tsx'
import { VerticalPresetBar } from '../components/VerticalPresetBar.tsx'
import { isCurrencyCode } from '../lib/currency.ts'
import { calculateRoi, isScenarioMode } from '../lib/math.ts'
import { DEFAULT_PRESET, getPresetById } from '../lib/presets.ts'
import type {
  CurrencyCode,
  ProposalDraft,
  RoiInputs,
  ScenarioMode,
  VerticalPreset,
} from '../types/proposal.ts'

export const DRAFT_STORAGE_KEY = 'proposal_roi_draft_v1'

interface CalculatorState {
  presetId: string
  currency: CurrencyCode
  scenarioMode: ScenarioMode
  roiInputs: RoiInputs
}

function parseNonNegative(value: string | null, fallback: number): number {
  if (value === null || value.trim() === '') return fallback
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

function readStoredDraft(): Partial<ProposalDraft> | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object') {
      return parsed as Partial<ProposalDraft>
    }
    return null
  } catch {
    return null
  }
}

function resolveInitialState(params: URLSearchParams): CalculatorState {
  const hasUrlParams = [
    'preset',
    'currency',
    'scenario',
    'staff',
    'hours',
    'rate',
    'missed',
    'ticket',
    'gut',
    'target',
  ].some((key) => params.has(key))

  const stored = readStoredDraft()
  const basePreset =
    getPresetById(params.get('preset')) ??
    getPresetById(stored?.verticalPreset ?? null) ??
    DEFAULT_PRESET

  if (hasUrlParams) {
    const urlCurrency = params.get('currency')
    const urlScenario = params.get('scenario')
    return {
      presetId: basePreset.id,
      currency: isCurrencyCode(urlCurrency)
        ? urlCurrency
        : isCurrencyCode(stored?.currency ?? null)
          ? (stored?.currency as CurrencyCode)
          : 'USD',
      scenarioMode: isScenarioMode(urlScenario)
        ? urlScenario
        : isScenarioMode(stored?.scenarioMode ?? null)
          ? (stored?.scenarioMode as ScenarioMode)
          : 'realistic',
      roiInputs: {
        staffCount: parseNonNegative(
          params.get('staff'),
          basePreset.inputs.staffCount,
        ),
        hoursPerWeek: parseNonNegative(
          params.get('hours'),
          basePreset.inputs.hoursPerWeek,
        ),
        hourlyRate: parseNonNegative(
          params.get('rate'),
          basePreset.inputs.hourlyRate,
        ),
        missedJobsPerMonth: parseNonNegative(
          params.get('missed'),
          basePreset.inputs.missedJobsPerMonth,
        ),
        avgTicketValue: parseNonNegative(
          params.get('ticket'),
          basePreset.inputs.avgTicketValue,
        ),
        gutEstimateHours: parseNonNegative(
          params.get('gut'),
          stored?.roiInputs?.gutEstimateHours ??
            basePreset.inputs.gutEstimateHours,
        ),
        targetHourlyRate: parseNonNegative(
          params.get('target'),
          stored?.roiInputs?.targetHourlyRate ??
            basePreset.inputs.targetHourlyRate,
        ),
      },
    }
  }

  if (stored?.roiInputs) {
    return {
      presetId: basePreset.id,
      currency: isCurrencyCode(stored.currency ?? null)
        ? (stored.currency as CurrencyCode)
        : 'USD',
      scenarioMode: isScenarioMode(stored.scenarioMode ?? null)
        ? (stored.scenarioMode as ScenarioMode)
        : 'realistic',
      roiInputs: {
        staffCount:
          typeof stored.roiInputs.staffCount === 'number' &&
          stored.roiInputs.staffCount >= 0
            ? stored.roiInputs.staffCount
            : basePreset.inputs.staffCount,
        hoursPerWeek:
          typeof stored.roiInputs.hoursPerWeek === 'number' &&
          stored.roiInputs.hoursPerWeek >= 0
            ? stored.roiInputs.hoursPerWeek
            : basePreset.inputs.hoursPerWeek,
        hourlyRate:
          typeof stored.roiInputs.hourlyRate === 'number' &&
          stored.roiInputs.hourlyRate >= 0
            ? stored.roiInputs.hourlyRate
            : basePreset.inputs.hourlyRate,
        missedJobsPerMonth:
          typeof stored.roiInputs.missedJobsPerMonth === 'number' &&
          stored.roiInputs.missedJobsPerMonth >= 0
            ? stored.roiInputs.missedJobsPerMonth
            : basePreset.inputs.missedJobsPerMonth,
        avgTicketValue:
          typeof stored.roiInputs.avgTicketValue === 'number' &&
          stored.roiInputs.avgTicketValue >= 0
            ? stored.roiInputs.avgTicketValue
            : basePreset.inputs.avgTicketValue,
        gutEstimateHours:
          typeof stored.roiInputs.gutEstimateHours === 'number' &&
          stored.roiInputs.gutEstimateHours >= 0
            ? stored.roiInputs.gutEstimateHours
            : basePreset.inputs.gutEstimateHours,
        targetHourlyRate:
          typeof stored.roiInputs.targetHourlyRate === 'number' &&
          stored.roiInputs.targetHourlyRate >= 0
            ? stored.roiInputs.targetHourlyRate
            : basePreset.inputs.targetHourlyRate,
      },
    }
  }

  return {
    presetId: DEFAULT_PRESET.id,
    currency: 'USD',
    scenarioMode: 'realistic',
    roiInputs: { ...DEFAULT_PRESET.inputs },
  }
}

function writeDraftToStorage(state: CalculatorState): void {
  try {
    const existing = readStoredDraft() ?? {}
    const nextDraft: Partial<ProposalDraft> = {
      ...existing,
      verticalPreset: state.presetId,
      currency: state.currency,
      scenarioMode: state.scenarioMode,
      roiInputs: state.roiInputs,
    }
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(nextDraft))
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function LandingCalculatorPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [state, setState] = useState<CalculatorState>(() =>
    resolveInitialState(searchParams),
  )

  const staffRef = useRef<HTMLInputElement>(null)
  const hoursRef = useRef<HTMLInputElement>(null)
  const rateRef = useRef<HTMLInputElement>(null)
  const missedRef = useRef<HTMLInputElement>(null)
  const ticketRef = useRef<HTMLInputElement>(null)

  const fieldRefs = useMemo<
    Record<EditableRoiField, React.RefObject<HTMLInputElement | null>>
  >(
    () => ({
      staffCount: staffRef,
      hoursPerWeek: hoursRef,
      hourlyRate: rateRef,
      missedJobsPerMonth: missedRef,
      avgTicketValue: ticketRef,
    }),
    [],
  )

  const outputs = useMemo(
    () => calculateRoi(state.roiInputs, state.scenarioMode),
    [state.roiInputs, state.scenarioMode],
  )

  // Sync state bidirectionally to URL query params and localStorage
  useEffect(() => {
    writeDraftToStorage(state)
    const nextParams = new URLSearchParams({
      preset: state.presetId,
      currency: state.currency,
      scenario: state.scenarioMode,
      staff: String(state.roiInputs.staffCount),
      hours: String(state.roiInputs.hoursPerWeek),
      rate: String(state.roiInputs.hourlyRate),
      missed: String(state.roiInputs.missedJobsPerMonth),
      ticket: String(state.roiInputs.avgTicketValue),
    })
    if (nextParams.toString() !== searchParams.toString()) {
      setSearchParams(nextParams, { replace: true })
    }
  }, [state, searchParams, setSearchParams])

  const handleSelectPreset = (preset: VerticalPreset) => {
    setState((prev) => ({
      ...prev,
      presetId: preset.id,
      roiInputs: { ...preset.inputs },
    }))
  }

  const handleSelectCurrency = (currency: CurrencyCode) => {
    setState((prev) => ({ ...prev, currency }))
  }

  const handleScenarioChange = (scenarioMode: ScenarioMode) => {
    setState((prev) => ({ ...prev, scenarioMode }))
  }

  const handleFieldChange = (field: EditableRoiField, value: number) => {
    setState((prev) => ({
      ...prev,
      roiInputs: {
        ...prev.roiInputs,
        [field]: value,
      },
    }))
  }

  const handleFocusField = (field: EditableRoiField) => {
    const input = fieldRefs[field].current
    if (input) {
      input.focus()
      input.select()
    }
  }

  const handleContinue = () => {
    writeDraftToStorage(state)
    navigate('/builder/new')
  }

  return (
    <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
      <AppHeader />
      <header className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-8 pb-6 sm:px-8 sm:pt-10 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex max-w-2xl flex-col gap-3">
          <h1 className="text-heading font-bold">
            Price your automation from the cost of inaction
          </h1>
          <p className="text-body text-[var(--ink-secondary)]">
            Quantify what manual work and slow follow-up cost your client every
            year, then anchor a defensible 5× ROI fee before writing a proposal.
          </p>
        </div>

        <ScenarioToggle
          value={state.scenarioMode}
          onChange={handleScenarioChange}
        />
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-16 sm:px-8">
        <VerticalPresetBar
          selectedPresetId={state.presetId}
          currency={state.currency}
          onSelectPreset={handleSelectPreset}
          onSelectCurrency={handleSelectCurrency}
        />

        <section
          aria-label="ROI calculator"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          <div className="lg:col-span-5">
            <RoiInputPanel
              inputs={state.roiInputs}
              currency={state.currency}
              onChange={handleFieldChange}
              fieldRefs={fieldRefs}
            />
          </div>

          <div className="flex flex-col gap-6 lg:col-span-7">
            <RoiHeroMetric
              inputs={state.roiInputs}
              outputs={outputs}
              currency={state.currency}
              onFocusField={handleFocusField}
            />

            <div className="flex flex-col items-start justify-between gap-4 rounded-xl bg-[var(--surface-1)] p-6 sm:flex-row sm:items-center sm:p-8">
              <div className="flex flex-col gap-1">
                <p className="text-body font-semibold text-[var(--ink-primary)]">
                  Turn these numbers into a client-ready proposal
                </p>
                <p className="text-body text-[var(--ink-secondary)]">
                  Your inputs save automatically as you build 3 pricing tiers.
                </p>
              </div>

              <button
                type="button"
                onClick={handleContinue}
                className="inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center gap-2 rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] py-3 pr-4 pl-6 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)]"
              >
                <span>Save &amp; Build 3-Tier Proposal</span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl items-center justify-end gap-6 border-t border-[var(--border-row)] px-4 py-6 text-body text-[var(--ink-muted)] sm:px-8">
        <Link
          to="/privacy"
          className="no-underline transition-colors hover:text-[var(--ink-primary)]"
        >
          Privacy
        </Link>
        <Link
          to="/terms"
          className="no-underline transition-colors hover:text-[var(--ink-primary)]"
        >
          Terms
        </Link>
      </footer>
    </div>
  )
}
