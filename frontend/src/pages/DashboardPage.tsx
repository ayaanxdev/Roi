import { ArrowRight, Check, Copy, Eye, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.tsx'
import { AuthGateModal } from '../components/AuthGateModal.tsx'
import { Toast } from '../components/Toast.tsx'
import { UpgradePromptBanner } from '../components/UpgradePromptBanner.tsx'
import { trackEvent } from '../lib/analytics.ts'
import { ApiError, duplicateProposal, getBootstrap } from '../lib/api.ts'
import { useAuth } from '../lib/auth.tsx'
import { formatCurrency } from '../lib/currency.ts'
import { readBootstrapCache, writeBootstrapCache } from '../lib/storage.ts'
import type {
  BackendErrorCode,
  BootstrapResponse,
  CurrencyCode,
  ProposalRecord,
  ProposalStatus,
} from '../types/proposal.ts'

const STATUS_LABEL: Record<ProposalStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  viewed: 'Viewed',
  accepted: 'Accepted',
}

const STATUS_STYLE: Record<ProposalStatus, string> = {
  draft: 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
  sent: 'bg-[var(--color-accent-50)] text-[var(--color-accent-600)]',
  viewed: 'bg-[var(--status-warn-bg)] text-[var(--status-warn-ink)]',
  accepted: 'bg-[var(--status-ok-bg)] text-[var(--status-ok-ink)]',
}

type StatusFilter = 'all' | ProposalStatus

const FILTER_TABS: ReadonlyArray<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'sent', label: 'Sent' },
  { id: 'viewed', label: 'Viewed' },
  { id: 'accepted', label: 'Accepted' },
]

function getRecommendedYear1(proposal: ProposalRecord): number {
  const recommended =
    proposal.tiers.find((tier) => tier.is_recommended) ??
    proposal.tiers.find((tier) => tier.tier_key === 'core') ??
    proposal.tiers[0]
  return recommended?.year_1_total ?? 0
}

function getAcceptedTier(proposal: ProposalRecord) {
  if (!proposal.accepted_tier_id) return null
  return (
    proposal.tiers.find((tier) => tier.id === proposal.accepted_tier_id) ?? null
  )
}

function formatUpdatedDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

function formatCurrencyTotals(totals: Map<CurrencyCode, number>): string {
  if (totals.size === 0) return '$0'
  return Array.from(totals.entries())
    .map(([currency, amount]) => formatCurrency(amount, currency))
    .join(' + ')
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { user, authReady } = useAuth()
  const userId = user?.id ?? null
  const currentUserIdRef = useRef<string | null>(userId)
  const requestSeqRef = useRef(0)

  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isNetworkError, setIsNetworkError] = useState(false)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)
  const [upgradePrompt, setUpgradePrompt] = useState<BackendErrorCode | null>(
    null,
  )
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  useEffect(() => {
    currentUserIdRef.current = userId
  }, [userId])

  const loadBootstrap = useCallback(
    async (requestUserId: string, isSilent = false) => {
      const seq = (requestSeqRef.current += 1)
      if (isSilent) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      setErrorMessage(null)
      setIsNetworkError(false)

      try {
        const fresh = await getBootstrap()
        if (
          seq !== requestSeqRef.current ||
          currentUserIdRef.current !== requestUserId ||
          fresh.profile.id !== requestUserId
        ) {
          return
        }
        setBootstrap(fresh)
        writeBootstrapCache(fresh)
      } catch (error: unknown) {
        if (
          seq !== requestSeqRef.current ||
          currentUserIdRef.current !== requestUserId
        ) {
          return
        }
        if (error instanceof ApiError && error.status === 401) {
          return
        }
        setIsNetworkError(error instanceof ApiError && error.isNetworkError)
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to load your proposals right now.',
        )
      } finally {
        if (
          seq === requestSeqRef.current &&
          currentUserIdRef.current === requestUserId
        ) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [],
  )

  useEffect(() => {
    if (!authReady) return
    if (!userId) {
      requestSeqRef.current += 1
      setBootstrap(null)
      setLoading(false)
      setRefreshing(false)
      return
    }

    const cached = readBootstrapCache(userId)
    if (cached) {
      setBootstrap(cached)
      setLoading(false)
      void loadBootstrap(userId, true)
    } else {
      setBootstrap(null)
      void loadBootstrap(userId, false)
    }

    return () => {
      requestSeqRef.current += 1
    }
  }, [authReady, userId, loadBootstrap])

  const proposals = useMemo(() => bootstrap?.proposals ?? [], [bootstrap])

  const pipelineStats = useMemo(() => {
    const openTotals = new Map<CurrencyCode, number>()
    const acceptedTotals = new Map<CurrencyCode, number>()
    let totalViews = 0

    for (const proposal of proposals) {
      totalViews += proposal.view_count
      if (proposal.status === 'accepted') {
        const acceptedTier = getAcceptedTier(proposal)
        const value = acceptedTier?.year_1_total ?? getRecommendedYear1(proposal)
        acceptedTotals.set(
          proposal.currency,
          (acceptedTotals.get(proposal.currency) ?? 0) + value,
        )
      } else {
        const value = getRecommendedYear1(proposal)
        openTotals.set(
          proposal.currency,
          (openTotals.get(proposal.currency) ?? 0) + value,
        )
      }
    }

    return {
      openTotals,
      acceptedTotals,
      totalViews,
    }
  }, [proposals])

  const filteredProposals = useMemo(() => {
    if (statusFilter === 'all') return proposals
    return proposals.filter((proposal) => proposal.status === statusFilter)
  }, [proposals, statusFilter])

  const handleCopyLink = async (
    event: React.MouseEvent,
    proposal: ProposalRecord,
  ) => {
    event.stopPropagation()
    const shareUrl = `${window.location.origin}/p/${proposal.slug}`
    let copied = false
    try {
      await navigator.clipboard.writeText(shareUrl)
      copied = true
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = shareUrl
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      try {
        textarea.select()
        copied = document.execCommand('copy')
      } finally {
        textarea.remove()
      }
    }
    if (copied) {
      setCopiedId(proposal.id)
      setToastMessage('Proposal link copied.')
      window.setTimeout(
        () => setCopiedId((prev) => (prev === proposal.id ? null : prev)),
        2000,
      )
    } else {
      setToastMessage('Could not copy link automatically. Please copy it manually.')
    }
  }

  const handleDuplicate = async (
    event: React.MouseEvent,
    proposal: ProposalRecord,
  ) => {
    event.stopPropagation()
    if (!userId) return
    const requestUserId = userId
    setDuplicatingId(proposal.id)
    setUpgradePrompt(null)
    setErrorMessage(null)
    try {
      const cloned = await duplicateProposal(proposal.id)
      if (
        currentUserIdRef.current !== requestUserId ||
        cloned.owner_id !== requestUserId
      ) {
        return
      }
      trackEvent('proposal_duplicated', { proposal_id: cloned.id })
      setBootstrap((prev) => {
        if (!prev || prev.profile.id !== requestUserId) return prev
        const next: BootstrapResponse = {
          ...prev,
          proposals: [cloned, ...prev.proposals],
        }
        writeBootstrapCache(next)
        return next
      })
      setToastMessage(`Duplicated as "${cloned.client_name}".`)
    } catch (error: unknown) {
      if (currentUserIdRef.current !== requestUserId) return
      if (error instanceof ApiError && error.code === 'PRO_LIMIT_REACHED') {
        setUpgradePrompt('PRO_LIMIT_REACHED')
      } else {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Could not duplicate proposal.',
        )
      }
    } finally {
      if (currentUserIdRef.current === requestUserId) {
        setDuplicatingId(null)
      }
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
        <AppHeader showDashboardLink={false} />
        <main className="mx-auto flex w-full max-w-6xl px-4 py-16 sm:px-8">
          <p className="text-body text-[var(--ink-secondary)]">
            Loading workspace…
          </p>
        </main>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
        <AppHeader showDashboardLink={false} />
        <main className="mx-auto flex w-full max-w-6xl items-center justify-center px-4 py-16 sm:px-8">
          <AuthGateModal
            open
            inline
            initialMode="signin"
            reason="Sign in to view your saved proposals and build new 3-tier offers."
          />
        </main>
      </div>
    )
  }

  const profile = bootstrap?.profile
  const showFreeCounter = profile !== undefined && !profile.is_pro

  return (
    <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-8">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-2">
            <h1 className="text-heading font-bold">Proposals</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-[var(--ink-secondary)]">
              {showFreeCounter ? (
                <span className="tabular-nums">
                  {proposals.length} / 3 free proposals used
                </span>
              ) : (
                <span>
                  {proposals.length}{' '}
                  {proposals.length === 1 ? 'proposal' : 'proposals'} saved
                </span>
              )}
              {refreshing ? (
                <span className="text-[var(--ink-muted)]">Syncing…</span>
              ) : null}
            </div>
          </div>

          <Link
            to="/builder/new"
            className="inline-flex min-h-[48px] w-auto shrink-0 items-center justify-center gap-2 rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white no-underline transition-colors hover:bg-[var(--color-accent-600)]"
          >
            <Plus className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>New Proposal</span>
          </Link>
        </div>

        {upgradePrompt ? (
          <UpgradePromptBanner
            code={upgradePrompt}
            onDismiss={() => setUpgradePrompt(null)}
          />
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--status-risk-bg)] px-5 py-4 text-body font-medium text-[var(--status-risk-ink)]"
          >
            <span>{errorMessage}</span>
            {isNetworkError && userId ? (
              <button
                type="button"
                onClick={() => {
                  void loadBootstrap(userId, false)
                }}
                className="cursor-pointer rounded-md border border-[var(--status-risk-ink)] px-3 py-1.5 text-meta font-semibold"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Pipeline Summary Strip */}
        {proposals.length > 0 ? (
          <section
            aria-label="Pipeline summary"
            className="grid grid-cols-1 gap-4 sm:grid-cols-3"
          >
            <div className="flex flex-col gap-1 rounded-xl bg-[var(--surface-1)] p-5">
              <span className="text-meta font-medium text-[var(--ink-secondary)]">
                Open Pipeline
              </span>
              <span className="text-heading font-bold text-[var(--ink-primary)] tabular-nums">
                {formatCurrencyTotals(pipelineStats.openTotals)}
              </span>
            </div>
            <div className="flex flex-col gap-1 rounded-xl bg-[var(--surface-1)] p-5">
              <span className="text-meta font-medium text-[var(--ink-secondary)]">
                Accepted Value
              </span>
              <span className="text-heading font-bold text-[var(--status-ok-ink)] tabular-nums">
                {formatCurrencyTotals(pipelineStats.acceptedTotals)}
              </span>
            </div>
            <div className="flex flex-col gap-1 rounded-xl bg-[var(--surface-1)] p-5">
              <span className="text-meta font-medium text-[var(--ink-secondary)]">
                Total Client Views
              </span>
              <span className="text-heading font-bold text-[var(--ink-primary)] tabular-nums">
                {pipelineStats.totalViews}
              </span>
            </div>
          </section>
        ) : null}

        {/* Status Filter Tabs */}
        {proposals.length > 0 ? (
          <div
            role="tablist"
            aria-label="Filter proposals by status"
            className="flex flex-nowrap gap-1 overflow-x-auto rounded-lg bg-[var(--surface-subtle)] p-1 sm:w-fit"
          >
            {FILTER_TABS.map((tab) => {
              const isActive = statusFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setStatusFilter(tab.id)}
                  className={[
                    'min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-md px-4 py-1.5 text-meta font-medium transition-colors',
                    isActive
                      ? 'bg-[var(--surface-1)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        ) : null}

        {loading && !bootstrap ? (
          <section
            aria-label="Loading proposals"
            className="flex flex-col gap-3 rounded-xl bg-[var(--surface-1)] p-6"
          >
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 border-b border-[var(--border-row)] py-4 last:border-b-0"
              >
                <div className="flex flex-col gap-2">
                  <div className="h-5 w-44 animate-pulse rounded bg-[var(--surface-subtle)]" />
                  <div className="h-4 w-32 animate-pulse rounded bg-[var(--surface-subtle)]" />
                </div>
                <div className="h-7 w-20 animate-pulse rounded bg-[var(--surface-subtle)]" />
                <div className="h-5 w-24 animate-pulse rounded bg-[var(--surface-subtle)]" />
              </div>
            ))}
          </section>
        ) : proposals.length === 0 ? (
          <section className="flex flex-col items-start gap-6 rounded-xl bg-[var(--surface-1)] p-8 sm:p-12">
            <div className="flex max-w-lg flex-col gap-2">
              <h2 className="text-heading font-semibold">No proposals yet</h2>
              <p className="text-body text-[var(--ink-secondary)]">
                Turn a client&apos;s cost of inaction into a clear Small, Core,
                and Full offer with built-in margin guardrails.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/builder/new')}
              className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] py-3 pr-5 pl-6 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)]"
            >
              <span>Create your first proposal</span>
              <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
            </button>
          </section>
        ) : filteredProposals.length === 0 ? (
          <section className="rounded-xl bg-[var(--surface-1)] p-8 text-body text-[var(--ink-secondary)]">
            No {STATUS_LABEL[statusFilter as ProposalStatus].toLowerCase()}{' '}
            proposals found.
          </section>
        ) : (
          <>
            {/* Desktop Table */}
            <section
              aria-label="Saved proposals"
              className="hidden overflow-x-auto rounded-xl bg-[var(--surface-1)] px-6 py-2 md:block"
            >
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-row)] text-meta text-[var(--ink-muted)]">
                    <th scope="col" className="py-4 pr-4 font-medium">
                      Client
                    </th>
                    <th scope="col" className="px-3 py-4 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-4 text-right font-medium">
                      Core Yr-1
                    </th>
                    <th scope="col" className="px-3 py-4 text-right font-medium">
                      Views
                    </th>
                    <th scope="col" className="px-3 py-4 text-right font-medium">
                      Updated
                    </th>
                    <th scope="col" className="py-4 pl-3 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProposals.map((proposal) => {
                    const acceptedTier = getAcceptedTier(proposal)
                    return (
                      <tr
                        key={proposal.id}
                        onClick={() => navigate(`/builder/${proposal.id}`)}
                        className="cursor-pointer border-b border-[var(--border-row)] transition-colors last:border-b-0 hover:bg-[var(--surface-0)]"
                      >
                        <td className="py-4 pr-4">
                          <Link
                            to={`/builder/${proposal.id}`}
                            onClick={(event) => event.stopPropagation()}
                            className="font-semibold text-[var(--ink-primary)] no-underline hover:text-[var(--color-accent-600)]"
                          >
                            {proposal.client_name}
                          </Link>
                          {proposal.client_email ? (
                            <p className="text-meta text-[var(--ink-muted)]">
                              {proposal.client_email}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-4">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={[
                                'inline-flex items-center rounded-md px-2.5 py-1 text-meta font-medium',
                                STATUS_STYLE[proposal.status],
                              ].join(' ')}
                            >
                              {STATUS_LABEL[proposal.status]}
                            </span>
                            {acceptedTier ? (
                              <span className="text-meta text-[var(--status-ok-ink)]">
                                {acceptedTier.name}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-4 text-right text-body font-semibold text-[var(--ink-primary)] tabular-nums">
                          {formatCurrency(
                            acceptedTier?.year_1_total ??
                              getRecommendedYear1(proposal),
                            proposal.currency,
                          )}
                        </td>
                        <td className="px-3 py-4 text-right text-body text-[var(--ink-secondary)] tabular-nums">
                          <span className="inline-flex items-center justify-end gap-1.5">
                            <Eye
                              className="h-4 w-4 text-[var(--ink-muted)]"
                              aria-hidden="true"
                            />
                            {proposal.view_count}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-right text-meta text-[var(--ink-muted)] tabular-nums">
                          {formatUpdatedDate(proposal.updated_at)}
                        </td>
                        <td className="py-4 pl-3 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={(event) => {
                                void handleCopyLink(event, proposal)
                              }}
                              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2.5 py-1 text-meta font-medium text-[var(--ink-primary)] hover:border-[var(--border-control)]"
                            >
                              {copiedId === proposal.id ? (
                                <Check
                                  className="h-3.5 w-3.5 text-[var(--status-ok-ink)]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>
                                {copiedId === proposal.id ? 'Copied' : 'Copy Link'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={duplicatingId === proposal.id}
                              onClick={(event) => {
                                void handleDuplicate(event, proposal)
                              }}
                              className="inline-flex min-h-[36px] cursor-pointer items-center rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2.5 py-1 text-meta font-medium text-[var(--ink-primary)] hover:border-[var(--border-control)] disabled:opacity-60"
                            >
                              {duplicatingId === proposal.id
                                ? 'Copying…'
                                : 'Duplicate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>

            {/* Mobile Stacked Cards (zero horizontal scroll at 360px) */}
            <section
              aria-label="Saved proposals"
              className="flex flex-col gap-3 md:hidden"
            >
              {filteredProposals.map((proposal) => {
                const acceptedTier = getAcceptedTier(proposal)
                return (
                  <article
                    key={proposal.id}
                    onClick={() => navigate(`/builder/${proposal.id}`)}
                    className="flex cursor-pointer flex-col gap-3 rounded-xl bg-[var(--surface-1)] p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--ink-primary)]">
                          {proposal.client_name}
                        </p>
                        {proposal.client_email ? (
                          <p className="truncate text-meta text-[var(--ink-muted)]">
                            {proposal.client_email}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className={[
                          'inline-flex shrink-0 items-center rounded-md px-2.5 py-1 text-meta font-medium',
                          STATUS_STYLE[proposal.status],
                        ].join(' ')}
                      >
                        {STATUS_LABEL[proposal.status]}
                      </span>
                    </div>

                    {acceptedTier ? (
                      <p className="text-meta font-medium text-[var(--status-ok-ink)]">
                        Accepted: {acceptedTier.name}
                      </p>
                    ) : null}

                    <div className="flex items-baseline justify-between gap-3 border-t border-[var(--border-row)] pt-3 text-meta">
                      <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                        {formatCurrency(
                          acceptedTier?.year_1_total ??
                            getRecommendedYear1(proposal),
                          proposal.currency,
                        )}{' '}
                        Yr-1
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)] tabular-nums">
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        {proposal.view_count}
                      </span>
                      <span className="text-[var(--ink-muted)] tabular-nums">
                        {formatUpdatedDate(proposal.updated_at)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={(event) => {
                          void handleCopyLink(event, proposal)
                        }}
                        className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-meta font-medium text-[var(--ink-primary)]"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {copiedId === proposal.id ? 'Copied' : 'Copy Link'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={duplicatingId === proposal.id}
                        onClick={(event) => {
                          void handleDuplicate(event, proposal)
                        }}
                        className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-meta font-medium text-[var(--ink-primary)] disabled:opacity-60"
                      >
                        {duplicatingId === proposal.id
                          ? 'Copying…'
                          : 'Duplicate'}
                      </button>
                    </div>
                  </article>
                )
              })}
            </section>
          </>
        )}
      </main>

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  )
}
