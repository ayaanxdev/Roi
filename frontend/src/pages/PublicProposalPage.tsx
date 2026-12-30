import { Calendar, CheckCircle2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ObjectionFaqAccordion } from '../components/ObjectionFaqAccordion.tsx'
import { RoiHeroMetric } from '../components/RoiHeroMetric.tsx'
import { ScenarioToggle } from '../components/ScenarioToggle.tsx'
import { TierComparisonGrid } from '../components/TierComparisonGrid.tsx'
import { acceptPublicProposal, getPublicProposal } from '../lib/api.ts'
import { formatCurrency } from '../lib/currency.ts'
import { calculateProposalMath } from '../lib/math.ts'
import type {
  PublicProposalResponse,
  PublicTierResponse,
  RoiInputs,
  ScenarioMode,
} from '../types/proposal.ts'

function pickDefaultTierId(tiers: PublicTierResponse[]): string {
  const recommended =
    tiers.find((tier) => tier.is_recommended) ??
    tiers.find((tier) => tier.tier_key === 'core') ??
    tiers[0]
  return recommended?.id ?? ''
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function formatAcceptLabel(tierName: string): string {
  const trimmed = tierName.trim()
  if (!trimmed) return 'Accept Selected Tier'
  return trimmed.toLowerCase().endsWith('tier')
    ? `Accept ${trimmed}`
    : `Accept ${trimmed} Tier`
}

export function PublicProposalPage() {
  const { slug } = useParams<{ slug: string }>()
  const [proposal, setProposal] = useState<PublicProposalResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [scenarioMode, setScenarioMode] = useState<ScenarioMode>('realistic')
  const [selectedTierId, setSelectedTierId] = useState<string>('')
  const [confirmName, setConfirmName] = useState('')
  const [accepting, setAccepting] = useState(false)
  const [acceptError, setAcceptError] = useState<string | null>(null)

  useEffect(() => {
    if (!slug) {
      setErrorMessage('This proposal link is invalid.')
      setLoading(false)
      return
    }

    let active = true
    setLoading(true)
    setErrorMessage(null)

    getPublicProposal(slug)
      .then((data) => {
        if (!active) return
        const orderedTiers = [...data.tiers].sort(
          (a, b) => a.sort_order - b.sort_order,
        )
        setProposal({ ...data, tiers: orderedTiers })
        setScenarioMode(data.scenario_mode)
        setSelectedTierId(
          data.accepted_tier_id ?? pickDefaultTierId(orderedTiers),
        )
        setConfirmName(data.client_name)
      })
      .catch((error: unknown) => {
        if (!active) return
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'We could not find this proposal.',
        )
      })
      .finally(() => {
        if (!active) return
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [slug])

  const roiInputs = useMemo<RoiInputs>(() => {
    if (!proposal) {
      return {
        staffCount: 0,
        hoursPerWeek: 0,
        hourlyRate: 0,
        missedJobsPerMonth: 0,
        avgTicketValue: 0,
        gutEstimateHours: 0,
        targetHourlyRate: 0,
      }
    }
    return {
      staffCount: proposal.roi_inputs.staff_count,
      hoursPerWeek: proposal.roi_inputs.hours_per_week,
      hourlyRate: proposal.roi_inputs.hourly_rate,
      missedJobsPerMonth: proposal.roi_inputs.missed_jobs_per_month,
      avgTicketValue: proposal.roi_inputs.avg_ticket_value,
      gutEstimateHours: 0,
      targetHourlyRate: 0,
    }
  }, [proposal])

  const liveMath = useMemo(() => {
    if (!proposal) return null
    return calculateProposalMath(
      roiInputs,
      proposal.tiers.map((tier) => ({
        tierKey: tier.tier_key,
        buildFee: tier.build_fee,
      })),
      proposal.discovery_fee,
      proposal.monthly_retainer,
      scenarioMode,
    )
  }, [proposal, roiInputs, scenarioMode])

  const handleAccept = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!slug || !proposal || !selectedTierId) return

    setAccepting(true)
    setAcceptError(null)
    try {
      const updated = await acceptPublicProposal(slug, {
        tier_id: selectedTierId,
        client_name: confirmName.trim() || undefined,
      })
      const orderedTiers = [...updated.tiers].sort(
        (a, b) => a.sort_order - b.sort_order,
      )
      setProposal({ ...updated, tiers: orderedTiers })
    } catch (error: unknown) {
      setAcceptError(
        error instanceof Error
          ? error.message
          : 'Could not submit your acceptance. Please try again.',
      )
    } finally {
      setAccepting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
        <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-12 sm:px-8">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
          <div className="h-12 w-full max-w-xl animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
          <div className="h-64 w-full animate-pulse rounded-xl bg-[var(--surface-1)]" />
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            <div className="h-96 animate-pulse rounded-xl bg-[var(--surface-1)]" />
            <div className="h-96 animate-pulse rounded-xl bg-[var(--surface-1)]" />
            <div className="h-96 animate-pulse rounded-xl bg-[var(--surface-1)]" />
          </div>
        </main>
      </div>
    )
  }

  if (errorMessage || !proposal || !liveMath) {
    return (
      <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
        <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col items-start justify-center gap-6 px-6">
          <div className="flex flex-col gap-2">
            <h1 className="text-heading font-bold">Proposal unavailable</h1>
            <p className="text-body text-[var(--ink-secondary)]">
              {errorMessage ??
                'This link may have expired or been removed by the sender.'}
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-[48px] w-auto items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white no-underline transition-colors hover:bg-[var(--color-accent-600)]"
          >
            Go to ROI Calculator
          </Link>
        </main>
      </div>
    )
  }

  const isAccepted =
    proposal.status === 'accepted' || proposal.accepted_tier_id !== null
  const acceptedTier = proposal.tiers.find(
    (tier) => tier.id === proposal.accepted_tier_id,
  )
  const selectedTier =
    proposal.tiers.find((tier) => tier.id === selectedTierId) ??
    proposal.tiers[0]
  const selectedComputed = selectedTier
    ? liveMath.tiers.find((item) => item.tierKey === selectedTier.tier_key)
    : undefined
  const acceptedTimestamp = formatTimestamp(proposal.accepted_at)

  return (
    <div className="flex min-h-svh flex-col bg-[var(--surface-0)] text-[var(--ink-primary)]">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-4 py-10 sm:px-8 sm:py-12">
        {/* Header with agency, client, and single top-level ScenarioToggle */}
        <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            {proposal.agency_name ? (
              <p className="text-body font-semibold text-[var(--ink-secondary)]">
                Prepared by {proposal.agency_name}
              </p>
            ) : null}
            <h1 className="text-heading font-bold">
              Automation proposal for {proposal.client_name}
            </h1>
            <p className="text-body text-[var(--ink-secondary)]">
              Compare three clear options anchored against the annual cost of
              leaving manual workflows as they are.
            </p>
          </div>

          <ScenarioToggle value={scenarioMode} onChange={setScenarioMode} />
        </header>

        {/* Post-Acceptance Confirmation Banner */}
        {isAccepted ? (
          <section
            role="status"
            aria-live="polite"
            className="flex flex-col gap-5 rounded-xl bg-[var(--status-ok-bg)] p-6 text-[var(--status-ok-ink)] sm:flex-row sm:items-center sm:justify-between sm:p-8"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-6 w-6 shrink-0"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <h2 className="text-heading font-bold text-[var(--status-ok-ink)]">
                  Proposal accepted
                  {acceptedTier ? ` — ${acceptedTier.name}` : ''}
                </h2>
                <p className="text-body">
                  Thank you, {proposal.client_name}. Your selection is confirmed
                  {acceptedTimestamp ? ` on ${acceptedTimestamp}` : ''}. We have
                  notified{' '}
                  {proposal.agency_name ? proposal.agency_name : 'the team'}.
                </p>
              </div>
            </div>

            {proposal.booking_url ? (
              <a
                href={proposal.booking_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] w-auto shrink-0 items-center justify-center gap-2 rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white no-underline transition-colors hover:bg-[var(--color-accent-600)]"
              >
                <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Book Your Kickoff Call</span>
              </a>
            ) : null}
          </section>
        ) : null}

        {/* ROI Hero Metric */}
        <section aria-label="Annual problem cost summary">
          <RoiHeroMetric
            inputs={roiInputs}
            outputs={liveMath.roiOutputs}
            currency={proposal.currency}
          />
        </section>

        {/* 3-Tier Comparison Grid */}
        <section aria-labelledby="options-heading" className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2 id="options-heading" className="text-heading font-bold">
              Choose your option
            </h2>
            <p className="text-body text-[var(--ink-secondary)]">
              Every option follows a clear 3-part structure: Map It
              (discovery), Build It (fixed implementation fee), and Run It
              (optional flat monthly support).
            </p>
          </div>

          <TierComparisonGrid
            tiers={proposal.tiers}
            computedTiers={liveMath.tiers}
            selectedTierId={selectedTierId}
            acceptedTierId={proposal.accepted_tier_id}
            discoveryFee={proposal.discovery_fee}
            monthlyRetainer={proposal.monthly_retainer}
            currency={proposal.currency}
            onSelectTier={setSelectedTierId}
          />

          {/* Acceptance Bar (1 Primary CTA) */}
          {!isAccepted && selectedTier ? (
            <form
              onSubmit={handleAccept}
              className="flex flex-col gap-5 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
            >
              <div className="flex flex-col gap-1">
                <p className="text-body font-semibold text-[var(--ink-primary)]">
                  Ready to move forward with {selectedTier.name}?
                </p>
                <p className="text-body text-[var(--ink-secondary)] tabular-nums">
                  Year-1 total:{' '}
                  {formatCurrency(
                    selectedComputed?.year1Total ?? selectedTier.year_1_total,
                    proposal.currency,
                  )}{' '}
                  (estimated{' '}
                  {(
                    selectedComputed?.roiMultiple ?? selectedTier.roi_multiple
                  ).toFixed(1)}
                  × return)
                </p>
              </div>

              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex w-full max-w-sm flex-col gap-2">
                  <label
                    htmlFor="accept-client-name"
                    className="text-body font-medium text-[var(--ink-primary)]"
                  >
                    Confirm your name (optional)
                  </label>
                  <input
                    id="accept-client-name"
                    type="text"
                    value={confirmName}
                    onChange={(event) => setConfirmName(event.target.value)}
                    placeholder={proposal.client_name}
                    className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {proposal.booking_url ? (
                    <a
                      href={proposal.booking_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[48px] w-auto items-center justify-center rounded-lg border-2 border-transparent bg-transparent px-4 py-3 text-body font-semibold text-[var(--ink-secondary)] no-underline transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                    >
                      Book a quick call
                    </a>
                  ) : null}

                  <button
                    type="submit"
                    disabled={accepting}
                    className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {accepting
                      ? 'Confirming…'
                      : formatAcceptLabel(selectedTier.name)}
                  </button>
                </div>
              </div>

              {acceptError ? (
                <p
                  role="alert"
                  className="rounded-lg bg-[var(--status-risk-bg)] px-4 py-3 text-body font-medium text-[var(--status-risk-ink)]"
                >
                  {acceptError}
                </p>
              ) : null}
            </form>
          ) : null}
        </section>

        {/* Objection FAQ Accordion */}
        <ObjectionFaqAccordion items={proposal.faq_items} />
      </main>

      {/* Subtle Branding Footer (hidden when show_branding === false) */}
      {proposal.show_branding ? (
        <footer className="w-full border-t border-[var(--border-row)] bg-[var(--surface-0)] py-6">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-center px-4 sm:px-8">
            <Link
              to="/"
              className="text-body text-[var(--ink-muted)] no-underline transition-colors hover:text-[var(--ink-primary)]"
            >
              Built with Proposal &amp; ROI Builder
            </Link>
          </div>
        </footer>
      ) : null}
    </div>
  )
}
