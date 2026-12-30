import { ArrowRight, Eye, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.tsx'
import { AuthGateModal } from '../components/AuthGateModal.tsx'
import { ApiError, getBootstrap } from '../lib/api.ts'
import { useAuth } from '../lib/auth.tsx'
import { formatCurrency } from '../lib/currency.ts'
import {
  readBootstrapCache,
  writeBootstrapCache,
} from '../lib/storage.ts'
import type {
  BootstrapResponse,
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

function getRecommendedYear1(proposal: ProposalRecord): number {
  const recommended =
    proposal.tiers.find((tier) => tier.is_recommended) ??
    proposal.tiers.find((tier) => tier.tier_key === 'core') ??
    proposal.tiers[0]
  return recommended?.year_1_total ?? 0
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

export function DashboardPage() {
  const navigate = useNavigate()
  const { user, authReady } = useAuth()
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(() =>
    readBootstrapCache(),
  )
  const [loading, setLoading] = useState<boolean>(() => !readBootstrapCache())
  const [refreshing, setRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!authReady || !user) return

    let active = true
    const cached = readBootstrapCache()
    if (cached) {
      setBootstrap(cached)
      setLoading(false)
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    setErrorMessage(null)
    getBootstrap()
      .then((fresh) => {
        if (!active) return
        setBootstrap(fresh)
        writeBootstrapCache(fresh)
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ApiError && error.status === 401) {
          return
        }
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to load your proposals right now.'
        setErrorMessage(message)
      })
      .finally(() => {
        if (!active) return
        setLoading(false)
        setRefreshing(false)
      })

    return () => {
      active = false
    }
  }, [authReady, user])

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

  const proposals = bootstrap?.proposals ?? []
  const profile = bootstrap?.profile
  const showFreeCounter = profile !== undefined && !profile.is_pro

  return (
    <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-8">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-2">
            <h1 className="text-heading font-bold">Proposals</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body text-[var(--ink-secondary)]">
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

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-lg bg-[var(--status-risk-bg)] px-5 py-4 text-body font-medium text-[var(--status-risk-ink)]"
          >
            {errorMessage}
          </div>
        ) : null}

        {loading && !bootstrap ? (
          <section className="rounded-xl bg-[var(--surface-1)] p-8">
            <p className="text-body text-[var(--ink-secondary)]">
              Loading your saved proposals…
            </p>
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
        ) : (
          <section
            aria-label="Saved proposals"
            className="overflow-x-auto rounded-xl bg-[var(--surface-1)] px-4 py-2 sm:px-6"
          >
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border-row)] text-body text-[var(--ink-muted)]">
                  <th scope="col" className="py-4 pr-4 font-medium">
                    Client
                  </th>
                  <th scope="col" className="px-4 py-4 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-4 text-right font-medium">
                    5× ceiling
                  </th>
                  <th scope="col" className="px-4 py-4 text-right font-medium">
                    Core Yr-1
                  </th>
                  <th scope="col" className="px-4 py-4 text-right font-medium">
                    Views
                  </th>
                  <th scope="col" className="py-4 pl-4 text-right font-medium">
                    Updated
                  </th>
                </tr>
              </thead>
              <tbody>
                {proposals.map((proposal) => (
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
                        <p className="text-body text-[var(--ink-muted)]">
                          {proposal.client_email}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={[
                          'inline-flex items-center rounded-md px-2.5 py-1 text-body font-medium',
                          STATUS_STYLE[proposal.status],
                        ].join(' ')}
                      >
                        {STATUS_LABEL[proposal.status]}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-right text-body text-[var(--ink-secondary)] tabular-nums">
                      {formatCurrency(proposal.ceiling_5x, proposal.currency)}
                    </td>
                    <td className="px-4 py-4 text-right text-body font-semibold text-[var(--ink-primary)] tabular-nums">
                      {formatCurrency(
                        getRecommendedYear1(proposal),
                        proposal.currency,
                      )}
                    </td>
                    <td className="px-4 py-4 text-right text-body text-[var(--ink-secondary)] tabular-nums">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <Eye
                          className="h-4 w-4 text-[var(--ink-muted)]"
                          aria-hidden="true"
                        />
                        {proposal.view_count}
                      </span>
                    </td>
                    <td className="py-4 pl-4 text-right text-body text-[var(--ink-muted)] tabular-nums">
                      {formatUpdatedDate(proposal.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  )
}
