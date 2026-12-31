import {
  ArrowLeft,
  ExternalLink,
  Lock,
  Plus,
  Send,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.tsx'
import { AuthGateModal } from '../components/AuthGateModal.tsx'
import { FloorCeilingGuardrail } from '../components/FloorCeilingGuardrail.tsx'
import { NumberField } from '../components/NumberField.tsx'
import { ScenarioToggle } from '../components/ScenarioToggle.tsx'
import { SendProposalModal } from '../components/SendProposalModal.tsx'
import { Toast } from '../components/Toast.tsx'
import { UpgradePromptBanner } from '../components/UpgradePromptBanner.tsx'
import { trackEvent } from '../lib/analytics.ts'
import {
  ApiError,
  createProposal,
  deleteProposal,
  duplicateProposal,
  getBootstrap,
  getProposal,
  updateProposal,
} from '../lib/api.ts'
import { useAuth } from '../lib/auth.tsx'
import {
  CURRENCY_CODES,
  formatCurrency,
  getCurrencySymbol,
} from '../lib/currency.ts'
import {
  buildDefaultOffer,
  buildVerticalTiers,
  createInitialDraft,
  proposalRecordToDraft,
} from '../lib/defaults.ts'
import { calculateProposalMath } from '../lib/math.ts'
import { VERTICAL_PRESETS } from '../lib/presets.ts'
import {
  clearBuilderAutosave,
  clearRoiDraft,
  readBootstrapCache,
  readBuilderAutosave,
  readRoiDraft,
  writeBootstrapCache,
  writeBuilderAutosave,
} from '../lib/storage.ts'
import type {
  BackendErrorCode,
  CurrencyCode,
  ProfileRecord,
  ProposalDraft,
  ProposalRecord,
  ProposalSavePayload,
  RoiInputs,
  TierDraft,
  TierKey,
} from '../types/proposal.ts'

const TIER_BADGE_LABEL: Record<TierKey, string> = {
  small: 'Small',
  core: 'Core',
  full: 'Full',
}

function toSavePayload(draft: ProposalDraft): ProposalSavePayload {
  const cleanFaq = draft.faqItems
    .map((item) => ({
      question: item.question.trim(),
      answer: item.answer.trim(),
    }))
    .filter((item) => item.question.length > 0 && item.answer.length > 0)

  return {
    client_name: draft.clientName.trim(),
    client_email: draft.clientEmail.trim() || null,
    vertical_preset: draft.verticalPreset || null,
    currency: draft.currency,
    booking_url: draft.bookingUrl.trim() || null,
    valid_until: draft.validUntil.trim() || null,
    hide_branding: draft.hideBranding,
    scenario_mode: draft.scenarioMode,
    roi_inputs: {
      staff_count: draft.roiInputs.staffCount,
      hours_per_week: draft.roiInputs.hoursPerWeek,
      hourly_rate: draft.roiInputs.hourlyRate,
      missed_jobs_per_month: draft.roiInputs.missedJobsPerMonth,
      avg_ticket_value: draft.roiInputs.avgTicketValue,
      gut_estimate_hours: draft.roiInputs.gutEstimateHours,
      target_hourly_rate: draft.roiInputs.targetHourlyRate,
    },
    discovery_fee: draft.discoveryFee,
    monthly_retainer: draft.monthlyRetainer,
    faq_items: cleanFaq,
    tiers: draft.tiers.map((tier) => ({
      tier_key: tier.tierKey,
      name: tier.name.trim() || TIER_BADGE_LABEL[tier.tierKey],
      build_fee: tier.buildFee,
      is_recommended: tier.isRecommended,
      deliverables: tier.deliverables
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
      scope_boundaries: tier.scopeBoundaries.trim(),
      revision_cap: Math.max(0, Math.round(tier.revisionCap)),
    })),
  }
}

function syncProposalIntoCache(userId: string, saved: ProposalRecord): void {
  const cached = readBootstrapCache(userId)
  if (!cached) return
  const exists = cached.proposals.some((item) => item.id === saved.id)
  const nextProposals = exists
    ? cached.proposals.map((item) => (item.id === saved.id ? saved : item))
    : [saved, ...cached.proposals]
  writeBootstrapCache({
    ...cached,
    proposals: nextProposals,
  })
}

function removeProposalFromCache(userId: string, proposalId: string): void {
  const cached = readBootstrapCache(userId)
  if (!cached) return
  writeBootstrapCache({
    ...cached,
    proposals: cached.proposals.filter((item) => item.id !== proposalId),
  })
}

export function ProposalBuilderPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, authReady } = useAuth()
  const userId = user?.id ?? null
  const isNew = !id || id === 'new'
  const autosaveKey = isNew ? 'new' : id

  const currentUserIdRef = useRef<string | null>(userId)
  const profileRequestSeqRef = useRef(0)
  const skipLoadForIdRef = useRef<string | null>(null)

  const [profile, setProfile] = useState<ProfileRecord | null>(() =>
    userId ? (readBootstrapCache(userId)?.profile ?? null) : null,
  )
  const [savedProposal, setSavedProposal] = useState<ProposalRecord | null>(null)
  const [draft, setDraft] = useState<ProposalDraft>(() =>
    createInitialDraft(
      readRoiDraft(),
      userId ? (readBootstrapCache(userId)?.profile ?? null) : null,
    ),
  )
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    JSON.stringify(
      createInitialDraft(
        readRoiDraft(),
        userId ? (readBootstrapCache(userId)?.profile ?? null) : null,
      ),
    ),
  )
  const [loading, setLoading] = useState<boolean>(!isNew)
  const [loadRetryToken, setLoadRetryToken] = useState(0)
  const [isNetworkError, setIsNetworkError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [sendModalOpen, setSendModalOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [upgradePrompt, setUpgradePrompt] = useState<BackendErrorCode | null>(
    null,
  )
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [restoredFromAutosave, setRestoredFromAutosave] = useState(false)
  const baseDraftRef = useRef<ProposalDraft | null>(null)
  const latestDraftRef = useRef<ProposalDraft>(draft)
  const latestIsDirtyRef = useRef(false)
  const restoredFromAutosaveRef = useRef(false)
  const hadRoiDraftOnMountRef = useRef(Boolean(readRoiDraft()))
  const [initializedKey, setInitializedKey] = useState<string | null>(null)

  useEffect(() => {
    currentUserIdRef.current = userId
  }, [userId])

  useEffect(() => {
    latestDraftRef.current = draft
  }, [draft])

  useEffect(() => {
    restoredFromAutosaveRef.current = restoredFromAutosave
  }, [restoredFromAutosave])

  const isLocked = savedProposal?.status === 'accepted'
  const isDirty = useMemo(
    () => !loading && !isLocked && JSON.stringify(draft) !== savedSnapshot,
    [draft, savedSnapshot, loading, isLocked],
  )

  useEffect(() => {
    latestIsDirtyRef.current = isDirty
  }, [isDirty])

  // Skip redundant getBootstrap() if cache for this exact user already exists
  useEffect(() => {
    if (!authReady) return
    if (!userId) {
      profileRequestSeqRef.current += 1
      setProfile(null)
      return
    }
    const cached = readBootstrapCache(userId)
    if (cached?.profile && cached.profile.id === userId) {
      setProfile(cached.profile)
      return
    }

    let active = true
    const seq = (profileRequestSeqRef.current += 1)
    const requestUserId = userId
    getBootstrap()
      .then((data) => {
        if (
          !active ||
          seq !== profileRequestSeqRef.current ||
          currentUserIdRef.current !== requestUserId ||
          data.profile.id !== requestUserId
        ) {
          return
        }
        setProfile(data.profile)
        writeBootstrapCache(data)

        // Apply profile defaults on /builder/new when draft is still untouched
        if (
          isNew &&
          !latestIsDirtyRef.current &&
          !restoredFromAutosaveRef.current &&
          !hadRoiDraftOnMountRef.current
        ) {
          const nextBase = createInitialDraft(null, data.profile)
          baseDraftRef.current = nextBase
          setDraft(nextBase)
          setSavedSnapshot(JSON.stringify(nextBase))
        }
      })
      .catch(() => {
        // Keep defaults
      })
    return () => {
      active = false
    }
  }, [authReady, userId, isNew])

  // Load existing proposal or hydrate new draft (user-scoped autosave restore)
  useEffect(() => {
    if (!authReady || !userId) return
    const requestUserId = userId

    if (isNew) {
      const roiDraft = readRoiDraft()
      hadRoiDraftOnMountRef.current = Boolean(roiDraft)
      const base = createInitialDraft(
        roiDraft,
        readBootstrapCache(requestUserId)?.profile ?? null,
      )
      baseDraftRef.current = base
      const autosaved = readBuilderAutosave(requestUserId, 'new')
      if (autosaved) {
        setDraft(autosaved.draft)
        setSavedSnapshot(JSON.stringify(base))
        setRestoredFromAutosave(true)
        setToastMessage('Restored your unsaved draft.')
      } else {
        setDraft(base)
        setSavedSnapshot(JSON.stringify(base))
        setRestoredFromAutosave(false)
      }
      setSavedProposal(null)
      setLoading(false)
      setErrorMessage(null)
      setIsNetworkError(false)
      setInitializedKey(`${requestUserId}:new`)
      return
    }

    if (skipLoadForIdRef.current === id) {
      skipLoadForIdRef.current = null
      setInitializedKey(`${requestUserId}:${id}`)
      return
    }

    let active = true
    setLoading(true)
    setErrorMessage(null)
    setIsNetworkError(false)
    setInitializedKey(null)

    getProposal(id)
      .then((record) => {
        if (
          !active ||
          currentUserIdRef.current !== requestUserId ||
          record.owner_id !== requestUserId
        ) {
          return
        }
        const base = proposalRecordToDraft(record)
        baseDraftRef.current = base
        setSavedProposal(record)
        setSavedSnapshot(JSON.stringify(base))
        if (record.status !== 'accepted') {
          const autosaved = readBuilderAutosave(requestUserId, id)
          if (
            autosaved &&
            JSON.stringify(autosaved.draft) !== JSON.stringify(base)
          ) {
            setDraft(autosaved.draft)
            setRestoredFromAutosave(true)
            setToastMessage('Restored unsaved local edits.')
            setInitializedKey(`${requestUserId}:${id}`)
            return
          }
        }
        setDraft(base)
        setRestoredFromAutosave(false)
        setInitializedKey(`${requestUserId}:${id}`)
      })
      .catch((error: unknown) => {
        if (!active || currentUserIdRef.current !== requestUserId) return
        if (error instanceof ApiError && error.status === 401) return
        setIsNetworkError(error instanceof ApiError && error.isNetworkError)
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to load this proposal.',
        )
      })
      .finally(() => {
        if (!active || currentUserIdRef.current !== requestUserId) return
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [authReady, userId, id, isNew, loadRetryToken])

  // Debounced user-scoped localStorage autosave when dirty; clear when reverted to clean state
  useEffect(() => {
    if (!userId || loading || isLocked) return
    const expectedKey = `${userId}:${autosaveKey}`
    if (initializedKey !== expectedKey) return

    if (!isDirty) {
      clearBuilderAutosave(userId, autosaveKey)
      if (restoredFromAutosave) {
        setRestoredFromAutosave(false)
      }
      return
    }

    const saveUserId = userId
    const timer = window.setTimeout(() => {
      if (currentUserIdRef.current === saveUserId) {
        writeBuilderAutosave(saveUserId, autosaveKey, draft)
      }
    }, 600)
    return () => window.clearTimeout(timer)
  }, [draft, isDirty, userId, autosaveKey, loading, isLocked, initializedKey, restoredFromAutosave])

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    if (!isDirty) return
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  const liveMath = useMemo(
    () =>
      calculateProposalMath(
        draft.roiInputs,
        draft.tiers,
        draft.discoveryFee,
        draft.monthlyRetainer,
        draft.scenarioMode,
      ),
    [
      draft.roiInputs,
      draft.tiers,
      draft.discoveryFee,
      draft.monthlyRetainer,
      draft.scenarioMode,
    ],
  )

  const currencySymbol = getCurrencySymbol(draft.currency)
  const isPro = Boolean(profile?.is_pro)

  const updateRoiField = (field: keyof RoiInputs, value: number) => {
    setDraft((prev) => ({
      ...prev,
      roiInputs: { ...prev.roiInputs, [field]: value },
    }))
  }

  const updateTier = (tierKey: TierKey, patch: Partial<TierDraft>) => {
    setDraft((prev) => ({
      ...prev,
      tiers: prev.tiers.map((tier) =>
        tier.tierKey === tierKey ? { ...tier, ...patch } : tier,
      ),
    }))
  }

  const setRecommendedTier = (tierKey: TierKey) => {
    setDraft((prev) => ({
      ...prev,
      tiers: prev.tiers.map((tier) => ({
        ...tier,
        isRecommended: tier.tierKey === tierKey,
      })),
    }))
  }

  const handleToggleBranding = () => {
    if (!isPro) {
      setUpgradePrompt('PRO_REQUIRED_FOR_BRANDING')
      return
    }
    setDraft((prev) => ({ ...prev, hideBranding: !prev.hideBranding }))
    setUpgradePrompt(null)
  }

  const handleAutoFitGuardrails = () => {
    const fitted = buildDefaultOffer(
      draft.roiInputs,
      draft.scenarioMode,
      draft.currency,
      draft.verticalPreset,
    )
    const nextTiers = draft.tiers.map((tier) => {
      const match = fitted.tiers.find((item) => item.tierKey === tier.tierKey)
      return match ? { ...tier, buildFee: match.buildFee } : tier
    })
    const check = calculateProposalMath(
      draft.roiInputs,
      nextTiers,
      fitted.discoveryFee,
      fitted.monthlyRetainer,
      draft.scenarioMode,
    )
    const allFit = check.tiers.every(
      (tier) => !tier.belowFloor && !tier.aboveCeiling,
    )
    setDraft((prev) => ({
      ...prev,
      discoveryFee: fitted.discoveryFee,
      monthlyRetainer: fitted.monthlyRetainer,
      tiers: nextTiers,
    }))
    if (allFit) {
      setToastMessage('Fees auto-fitted inside Floor and 5× Ceiling.')
    } else {
      setToastMessage(
        'Fees adjusted, but the problem cost is too small to fit all 3 tiers within your Floor and 5× Ceiling.',
      )
    }
  }

  const handleApplyVerticalDeliverables = () => {
    const feeMap: Record<TierKey, number> = {
      small: draft.tiers.find((t) => t.tierKey === 'small')?.buildFee ?? 0,
      core: draft.tiers.find((t) => t.tierKey === 'core')?.buildFee ?? 0,
      full: draft.tiers.find((t) => t.tierKey === 'full')?.buildFee ?? 0,
    }
    const templated = buildVerticalTiers(draft.verticalPreset, feeMap)
    setDraft((prev) => ({
      ...prev,
      tiers: prev.tiers.map((tier) => {
        const match = templated.find((item) => item.tierKey === tier.tierKey)
        return match
          ? {
              ...tier,
              name: match.name,
              deliverables: match.deliverables,
              scopeBoundaries: match.scopeBoundaries,
              revisionCap: match.revisionCap,
            }
          : tier
      }),
    }))
    setToastMessage('Applied industry deliverables & scope boundaries.')
  }

  const handleDiscardAutosave = () => {
    if (userId) {
      clearBuilderAutosave(userId, autosaveKey)
    }
    if (baseDraftRef.current) {
      setDraft(baseDraftRef.current)
    }
    setRestoredFromAutosave(false)
    setToastMessage(null)
  }

  const handleDuplicateRevision = async () => {
    if (!savedProposal || !userId) return
    const requestUserId = userId
    setDuplicating(true)
    setErrorMessage(null)
    setUpgradePrompt(null)
    try {
      const cloned = await duplicateProposal(savedProposal.id)
      if (
        currentUserIdRef.current !== requestUserId ||
        cloned.owner_id !== requestUserId
      ) {
        return
      }
      trackEvent('proposal_duplicated', { proposal_id: cloned.id })
      syncProposalIntoCache(requestUserId, cloned)
      setToastMessage('Created editable draft revision.')
      navigate(`/builder/${cloned.id}`)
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
        setDuplicating(false)
      }
    }
  }

  const handleSave = async () => {
    if (isLocked || !userId) return
    setErrorMessage(null)
    setUpgradePrompt(null)

    if (!draft.clientName.trim()) {
      setErrorMessage('Enter a client name before saving the proposal.')
      return
    }

    const trimmedBooking = draft.bookingUrl.trim()
    if (trimmedBooking && !trimmedBooking.startsWith('https://')) {
      setErrorMessage('Booking URL must start with https://')
      return
    }

    const submittedUserId = userId
    const submittedAutosaveKey = autosaveKey
    const submittedSnapshot = JSON.stringify(draft)
    const wasNew = !savedProposal

    setSaving(true)
    try {
      const payload = toSavePayload(draft)
      const persisted = wasNew
        ? await createProposal(payload)
        : await updateProposal(savedProposal.id, payload)

      if (
        currentUserIdRef.current !== submittedUserId ||
        persisted.owner_id !== submittedUserId
      ) {
        return
      }

      const serverDraft = proposalRecordToDraft(persisted)
      setSavedProposal(persisted)
      setSavedSnapshot(JSON.stringify(serverDraft))
      baseDraftRef.current = serverDraft
      syncProposalIntoCache(submittedUserId, persisted)

      if (wasNew) {
        clearRoiDraft()
      }

      const editedDuringSave =
        JSON.stringify(latestDraftRef.current) !== submittedSnapshot

      if (editedDuringSave) {
        // Preserve newer in-memory edits and migrate autosave key if transitioning from new -> id
        if (wasNew) {
          writeBuilderAutosave(
            submittedUserId,
            persisted.id,
            latestDraftRef.current,
          )
          clearBuilderAutosave(submittedUserId, 'new')
          skipLoadForIdRef.current = persisted.id
          navigate(`/builder/${persisted.id}`, { replace: true })
        } else {
          writeBuilderAutosave(
            submittedUserId,
            persisted.id,
            latestDraftRef.current,
          )
        }
        setToastMessage('Saved earlier version — your newer edits are kept.')
      } else {
        setDraft(serverDraft)
        clearBuilderAutosave(submittedUserId, submittedAutosaveKey)
        if (wasNew) {
          clearBuilderAutosave(submittedUserId, persisted.id)
          skipLoadForIdRef.current = persisted.id
          navigate(`/builder/${persisted.id}`, { replace: true })
          setToastMessage('Proposal created and saved.')
        } else {
          setToastMessage('Proposal saved.')
        }
        setRestoredFromAutosave(false)
      }
    } catch (error: unknown) {
      if (currentUserIdRef.current !== submittedUserId) return
      if (error instanceof ApiError) {
        if (error.status === 401) return
        if (
          error.code === 'PRO_LIMIT_REACHED' ||
          error.code === 'PRO_REQUIRED_FOR_BRANDING'
        ) {
          setUpgradePrompt(error.code)
          return
        }
        setErrorMessage(error.message)
      } else {
        setErrorMessage('Could not save proposal. Please try again.')
      }
    } finally {
      if (currentUserIdRef.current === submittedUserId) {
        setSaving(false)
      }
    }
  }

  const handleDelete = async () => {
    if (!savedProposal || !userId) return
    const requestUserId = userId
    setDeleting(true)
    setErrorMessage(null)
    try {
      await deleteProposal(savedProposal.id)
      if (currentUserIdRef.current !== requestUserId) return
      clearBuilderAutosave(requestUserId, savedProposal.id)
      removeProposalFromCache(requestUserId, savedProposal.id)
      navigate('/dashboard', { replace: true })
    } catch (error: unknown) {
      if (currentUserIdRef.current !== requestUserId) return
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not delete proposal. Please try again.',
      )
    } finally {
      if (currentUserIdRef.current === requestUserId) {
        setDeleting(false)
        setConfirmDelete(false)
      }
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
        <AppHeader showDashboardLink={false} />
        <main className="mx-auto flex w-full max-w-6xl px-4 py-16 sm:px-8">
          <p className="text-body text-[var(--ink-secondary)]">
            Loading builder…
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
            initialMode="signup"
            reason="Create an account or sign in to save your 3-tier proposal and share it with your client."
          />
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 pb-28 sm:px-8 sm:py-10">
        {/* Top Action Bar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <Link
              to="/dashboard"
              className="inline-flex w-fit items-center gap-1.5 text-meta font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to dashboard</span>
            </Link>
            <h1 className="text-heading font-bold">
              {savedProposal
                ? draft.clientName || 'Edit Proposal'
                : 'New 3-Tier Proposal'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {savedProposal ? (
              <>
                <a
                  href={`/p/${savedProposal.slug}?preview=1`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[48px] w-auto items-center justify-center gap-2 rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-5 py-3 text-body font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
                >
                  <span>Preview Client View</span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
                {!isLocked ? (
                  <button
                    type="button"
                    onClick={() => setSendModalOpen(true)}
                    className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-5 py-3 text-body font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]"
                  >
                    <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Share &amp; Send</span>
                  </button>
                ) : null}
              </>
            ) : null}

            <button
              type="button"
              onClick={() => {
                void handleSave()
              }}
              disabled={saving || loading || isLocked}
              className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Proposal'}
            </button>
          </div>
        </div>

        {/* Locked Accepted Banner */}
        {isLocked ? (
          <div
            role="status"
            className="flex flex-col items-start justify-between gap-4 rounded-xl bg-[var(--status-ok-bg)] p-5 text-[var(--status-ok-ink)] sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <p className="text-body font-semibold">
                  This proposal has been accepted and locked
                </p>
                <p className="text-meta">
                  Editing is disabled to preserve agreed terms. Duplicate it to
                  prepare a new revision.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={duplicating}
              onClick={() => {
                void handleDuplicateRevision()
              }}
              className="inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-5 py-3 text-body font-semibold text-white hover:bg-[var(--color-accent-600)] disabled:opacity-60"
            >
              {duplicating ? 'Duplicating…' : 'Duplicate to New Revision'}
            </button>
          </div>
        ) : null}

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
            {isNetworkError ? (
              <button
                type="button"
                onClick={() => setLoadRetryToken((count) => count + 1)}
                className="cursor-pointer rounded-md border border-[var(--status-risk-ink)] px-3 py-1.5 text-meta font-semibold"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <section className="rounded-xl bg-[var(--surface-1)] p-8">
            <p className="text-body text-[var(--ink-secondary)]">
              Loading proposal details…
            </p>
          </section>
        ) : (
          <fieldset
            disabled={isLocked}
            className="m-0 flex flex-col gap-8 border-0 p-0 disabled:opacity-90"
          >
            {/* Section 1: Client & Settings */}
            <section
              aria-labelledby="section-client"
              className="flex flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
            >
              <div className="flex flex-col gap-1">
                <h2 id="section-client" className="text-heading font-semibold">
                  1. Client &amp; settings
                </h2>
                <p className="text-body text-[var(--ink-secondary)]">
                  Who this proposal is for, how fees are formatted, and where
                  clients book next steps.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="builder-client-name"
                    className="text-meta font-medium text-[var(--ink-primary)]"
                  >
                    Client name
                  </label>
                  <input
                    id="builder-client-name"
                    type="text"
                    required
                    maxLength={120}
                    value={draft.clientName}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        clientName: event.target.value,
                      }))
                    }
                    placeholder="Acme Dental Group"
                    className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="builder-client-email"
                    className="text-meta font-medium text-[var(--ink-primary)]"
                  >
                    Client email
                  </label>
                  <input
                    id="builder-client-email"
                    type="email"
                    maxLength={254}
                    value={draft.clientEmail}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        clientEmail: event.target.value,
                      }))
                    }
                    placeholder="owner@acmedental.com"
                    className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="builder-currency"
                    className="text-meta font-medium text-[var(--ink-primary)]"
                  >
                    Currency
                  </label>
                  <select
                    id="builder-currency"
                    value={draft.currency}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        currency: event.target.value as CurrencyCode,
                      }))
                    }
                    className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                  >
                    {CURRENCY_CODES.map((code) => (
                      <option key={code} value={code}>
                        {code} ({getCurrencySymbol(code)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="builder-valid-until"
                    className="text-meta font-medium text-[var(--ink-primary)]"
                  >
                    Valid until (optional)
                  </label>
                  <input
                    id="builder-valid-until"
                    type="date"
                    value={draft.validUntil}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        validUntil: event.target.value,
                      }))
                    }
                    className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                  />
                </div>

                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label
                    htmlFor="builder-booking-url"
                    className="text-meta font-medium text-[var(--ink-primary)]"
                  >
                    Booking link (optional)
                  </label>
                  <input
                    id="builder-booking-url"
                    type="url"
                    maxLength={500}
                    value={draft.bookingUrl}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        bookingUrl: event.target.value,
                      }))
                    }
                    placeholder="https://cal.com/your-agency/kickoff"
                    className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-[var(--border-row)] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <span className="inline-flex items-center gap-2 text-body font-medium text-[var(--ink-primary)]">
                      {!isPro ? (
                        <Lock
                          className="h-4 w-4 text-[var(--color-accent-600)]"
                          aria-hidden="true"
                        />
                      ) : null}
                      Hide ValueAnchor branding on client view
                    </span>
                    <span className="text-meta text-[var(--ink-secondary)]">
                      {isPro
                        ? 'Present this proposal strictly under your agency name.'
                        : 'Pro feature — free proposals include subtle ValueAnchor attribution.'}
                    </span>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isPro && draft.hideBranding}
                    onClick={handleToggleBranding}
                    className={[
                      'inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 px-5 py-3 text-body font-semibold transition-colors',
                      isPro && draft.hideBranding
                        ? 'border-transparent bg-[var(--color-accent-500)] text-white hover:bg-[var(--color-accent-600)]'
                        : 'border-[var(--border-control)] bg-[var(--surface-1)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]',
                    ].join(' ')}
                  >
                    {!isPro
                      ? 'Pro only'
                      : draft.hideBranding
                        ? 'Branding hidden'
                        : 'Showing branding'}
                  </button>
                </div>
              </div>
            </section>

            {/* Section 2: ROI & Internal Cost Inputs */}
            <section
              aria-labelledby="section-roi"
              className="flex flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-col gap-1">
                  <h2 id="section-roi" className="text-heading font-semibold">
                    2. ROI &amp; internal cost inputs
                  </h2>
                  <p className="text-body text-[var(--ink-secondary)]">
                    Annual problem cost anchors the 5× ceiling shown to you;
                    your internal hours set the private cost floor.
                  </p>
                </div>

                <ScenarioToggle
                  value={draft.scenarioMode}
                  onChange={(scenarioMode) =>
                    setDraft((prev) => ({ ...prev, scenarioMode }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <NumberField
                  id="builder-staff-count"
                  label="Staff count"
                  value={draft.roiInputs.staffCount}
                  onValueChange={(value) => updateRoiField('staffCount', value)}
                />
                <NumberField
                  id="builder-hours-week"
                  label="Hours / week"
                  value={draft.roiInputs.hoursPerWeek}
                  step="0.5"
                  onValueChange={(value) => updateRoiField('hoursPerWeek', value)}
                />
                <NumberField
                  id="builder-hourly-rate"
                  label="Client hourly rate"
                  prefix={currencySymbol}
                  value={draft.roiInputs.hourlyRate}
                  onValueChange={(value) => updateRoiField('hourlyRate', value)}
                />
                <NumberField
                  id="builder-missed-jobs"
                  label="Missed jobs / mo"
                  value={draft.roiInputs.missedJobsPerMonth}
                  onValueChange={(value) =>
                    updateRoiField('missedJobsPerMonth', value)
                  }
                />
                <NumberField
                  id="builder-avg-ticket"
                  label="Avg ticket value"
                  prefix={currencySymbol}
                  step="50"
                  value={draft.roiInputs.avgTicketValue}
                  onValueChange={(value) =>
                    updateRoiField('avgTicketValue', value)
                  }
                />
              </div>

              <div className="flex flex-col gap-4 rounded-lg bg-[var(--surface-0)] p-5">
                <div className="flex flex-col gap-1">
                  <p className="text-body font-semibold text-[var(--ink-primary)]">
                    Internal only — never shown to clients
                  </p>
                  <p className="text-meta text-[var(--ink-secondary)]">
                    Used to compute your private floor price: (gut estimate
                    hours × 2) × target hourly rate.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <NumberField
                    id="builder-gut-hours"
                    label="Gut estimate hours"
                    value={draft.roiInputs.gutEstimateHours}
                    step="1"
                    onValueChange={(value) =>
                      updateRoiField('gutEstimateHours', value)
                    }
                  />
                  <NumberField
                    id="builder-target-rate"
                    label="Target hourly rate"
                    prefix={currencySymbol}
                    value={draft.roiInputs.targetHourlyRate}
                    step="5"
                    onValueChange={(value) =>
                      updateRoiField('targetHourlyRate', value)
                    }
                  />
                  <div className="flex flex-col justify-end gap-1 pb-1">
                    <span className="text-meta text-[var(--ink-secondary)]">
                      Annual cost of inaction ({draft.scenarioMode})
                    </span>
                    <span className="text-heading font-bold text-[var(--ink-primary)] tabular-nums">
                      {formatCurrency(
                        liveMath.roiOutputs.totalAnnualProblemCost,
                        draft.currency,
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <FloorCeilingGuardrail
                tiers={draft.tiers}
                computedTiers={liveMath.tiers}
                roiOutputs={liveMath.roiOutputs}
                currency={draft.currency}
              />
            </section>

            {/* Section 3: Map It / Build It / Run It */}
            <section
              aria-labelledby="section-offer"
              className="flex flex-col gap-8 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-col gap-1">
                  <h2 id="section-offer" className="text-heading font-semibold">
                    3. Map It / Build It / Run It
                  </h2>
                  <p className="text-body text-[var(--ink-secondary)]">
                    Structure a 3-part commercial offer: fixed discovery, three
                    build options, and optional flat-fee ongoing support.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Industry template for deliverables"
                    value={draft.verticalPreset}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        verticalPreset: event.target.value,
                      }))
                    }
                    className="min-h-[44px] rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-3 py-2 text-meta font-medium text-[var(--ink-primary)]"
                  >
                    {VERTICAL_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleApplyVerticalDeliverables}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-2 text-meta font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                  >
                    Apply Vertical Deliverables
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoFitGuardrails}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-2 text-meta font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                  >
                    Auto-fit tiers to guardrails
                  </button>
                </div>
              </div>

              {/* Map It */}
              <div className="grid grid-cols-1 gap-4 border-b border-[var(--border-row)] pb-8 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <h3 className="text-body font-semibold text-[var(--ink-primary)]">
                    Map It — Discovery &amp; Blueprint
                  </h3>
                  <p className="text-meta text-[var(--ink-secondary)]">
                    Fixed upfront fee included in each tier&apos;s Year-1 total.
                  </p>
                </div>
                <NumberField
                  id="builder-discovery-fee"
                  label="Discovery fee"
                  prefix={currencySymbol}
                  step="100"
                  value={draft.discoveryFee}
                  onValueChange={(value) =>
                    setDraft((prev) => ({ ...prev, discoveryFee: value }))
                  }
                />
              </div>

              {/* Build It — 3 tiers */}
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-1">
                  <h3 className="text-body font-semibold text-[var(--ink-primary)]">
                    Build It — 3-Tier Options
                  </h3>
                  <p className="text-meta text-[var(--ink-secondary)]">
                    Highlight one recommended option (Core is selected by
                    default). Year-1 totals include Map It + Build It + 12
                    months of Run It.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                  {draft.tiers.map((tier) => {
                    const metrics = liveMath.tiers.find(
                      (item) => item.tierKey === tier.tierKey,
                    )
                    const deliverablesText = tier.deliverables.join('\n')

                    return (
                      <article
                        key={tier.tierKey}
                        className={[
                          'flex flex-col gap-5 rounded-xl p-5',
                          tier.isRecommended
                            ? 'bg-[var(--color-accent-50)]'
                            : 'bg-[var(--surface-0)]',
                        ].join(' ')}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-body font-semibold text-[var(--ink-primary)]">
                            {TIER_BADGE_LABEL[tier.tierKey]}
                          </span>
                          <button
                            type="button"
                            aria-pressed={tier.isRecommended}
                            onClick={() => setRecommendedTier(tier.tierKey)}
                            className={[
                              'inline-flex min-h-[36px] cursor-pointer items-center rounded-md border-2 px-3 py-1 text-meta font-medium transition-colors',
                              tier.isRecommended
                                ? 'border-transparent bg-[var(--ink-primary)] text-white'
                                : 'border-[var(--border-control)] bg-[var(--surface-1)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]',
                            ].join(' ')}
                          >
                            {tier.isRecommended ? 'Recommended' : 'Set recommended'}
                          </button>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label
                            htmlFor={`tier-name-${tier.tierKey}`}
                            className="text-meta font-medium text-[var(--ink-primary)]"
                          >
                            Tier name
                          </label>
                          <input
                            id={`tier-name-${tier.tierKey}`}
                            type="text"
                            maxLength={80}
                            value={tier.name}
                            onChange={(event) =>
                              updateTier(tier.tierKey, {
                                name: event.target.value,
                              })
                            }
                            className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                          />
                        </div>

                        <NumberField
                          id={`tier-fee-${tier.tierKey}`}
                          label="Build fee"
                          prefix={currencySymbol}
                          step="100"
                          value={tier.buildFee}
                          onValueChange={(value) =>
                            updateTier(tier.tierKey, { buildFee: value })
                          }
                        />

                        <div className="flex flex-col gap-2 rounded-lg bg-[var(--surface-1)] p-4">
                          <div className="flex items-baseline justify-between gap-2 text-meta">
                            <span className="text-[var(--ink-secondary)]">
                              Year-1 Total
                            </span>
                            <span className="font-bold text-[var(--ink-primary)] tabular-nums">
                              {formatCurrency(
                                metrics?.year1Total ?? 0,
                                draft.currency,
                              )}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-2 text-meta">
                            <span className="text-[var(--ink-secondary)]">
                              ROI Multiple
                            </span>
                            <span className="font-bold text-[var(--color-accent-600)] tabular-nums">
                              {(metrics?.roiMultiple ?? 0).toFixed(1)}×
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-2 text-meta">
                            <span className="text-[var(--ink-secondary)]">
                              Payback
                            </span>
                            <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                              {metrics?.paybackMonths === null ||
                              metrics?.paybackMonths === undefined
                                ? '—'
                                : metrics.paybackMonths <= 0
                                  ? 'Immediate'
                                  : `~${metrics.paybackMonths.toFixed(1)} mo`}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label
                            htmlFor={`tier-deliverables-${tier.tierKey}`}
                            className="text-meta font-medium text-[var(--ink-primary)]"
                          >
                            Deliverables (one per line, max 15)
                          </label>
                          <textarea
                            id={`tier-deliverables-${tier.tierKey}`}
                            rows={4}
                            value={deliverablesText}
                            onChange={(event) =>
                              updateTier(tier.tierKey, {
                                deliverables: event.target.value.split('\n'),
                              })
                            }
                            className="w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                          />
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label
                            htmlFor={`tier-boundaries-${tier.tierKey}`}
                            className="text-meta font-medium text-[var(--ink-primary)]"
                          >
                            Scope boundaries
                          </label>
                          <textarea
                            id={`tier-boundaries-${tier.tierKey}`}
                            rows={3}
                            maxLength={1000}
                            value={tier.scopeBoundaries}
                            onChange={(event) =>
                              updateTier(tier.tierKey, {
                                scopeBoundaries: event.target.value,
                              })
                            }
                            className="w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                          />
                        </div>

                        <NumberField
                          id={`tier-revisions-${tier.tierKey}`}
                          label="Revision cap"
                          step="1"
                          value={tier.revisionCap}
                          onValueChange={(value) =>
                            updateTier(tier.tierKey, {
                              revisionCap: Math.round(value),
                            })
                          }
                        />
                      </article>
                    )
                  })}
                </div>
              </div>

              {/* Run It */}
              <div className="grid grid-cols-1 gap-4 border-t border-[var(--border-row)] pt-8 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <h3 className="text-body font-semibold text-[var(--ink-primary)]">
                    Run It — Ongoing Support
                  </h3>
                  <p className="text-meta text-[var(--ink-secondary)]">
                    Client owns all accounts and pays AI/API usage directly.
                  </p>
                </div>
                <NumberField
                  id="builder-monthly-retainer"
                  label="Flat monthly retainer"
                  prefix={currencySymbol}
                  step="50"
                  value={draft.monthlyRetainer}
                  onValueChange={(value) =>
                    setDraft((prev) => ({ ...prev, monthlyRetainer: value }))
                  }
                />
              </div>
            </section>

            {/* Section 4: Objection FAQ Editor */}
            <section
              aria-labelledby="section-faq"
              className="flex flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <h2 id="section-faq" className="text-heading font-semibold">
                    4. Objection FAQ
                  </h2>
                  <p className="text-body text-[var(--ink-secondary)]">
                    Answer common buyer questions around scope changes,
                    timeline, and cancellation terms before they hesitate.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={draft.faqItems.length >= 12}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      faqItems: [
                        ...prev.faqItems,
                        { question: '', answer: '' },
                      ],
                    }))
                  }
                  className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-5 py-3 text-body font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add FAQ item</span>
                </button>
              </div>

              <div className="flex flex-col gap-6">
                {draft.faqItems.length === 0 ? (
                  <p className="text-body text-[var(--ink-muted)]">
                    No FAQ items yet. Add one above to help answer client
                    objections.
                  </p>
                ) : (
                  draft.faqItems.map((item, index) => (
                    <div
                      key={index}
                      className="flex flex-col gap-4 border-b border-[var(--border-row)] pb-6 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex flex-1 flex-col gap-1.5">
                          <label
                            htmlFor={`faq-q-${index}`}
                            className="text-meta font-medium text-[var(--ink-primary)]"
                          >
                            Question {index + 1}
                          </label>
                          <input
                            id={`faq-q-${index}`}
                            type="text"
                            maxLength={200}
                            value={item.question}
                            onChange={(event) => {
                              const nextQuestion = event.target.value
                              setDraft((prev) => ({
                                ...prev,
                                faqItems: prev.faqItems.map((entry, idx) =>
                                  idx === index
                                    ? { ...entry, question: nextQuestion }
                                    : entry,
                                ),
                              }))
                            }}
                            placeholder="What happens if our requirements change mid-build?"
                            className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              faqItems: prev.faqItems.filter(
                                (_, idx) => idx !== index,
                              ),
                            }))
                          }
                          aria-label={`Remove FAQ item ${index + 1}`}
                          className="mt-7 inline-flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--status-risk-ink)]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor={`faq-a-${index}`}
                          className="text-meta font-medium text-[var(--ink-primary)]"
                        >
                          Answer {index + 1}
                        </label>
                        <textarea
                          id={`faq-a-${index}`}
                          rows={2}
                          maxLength={1500}
                          value={item.answer}
                          onChange={(event) => {
                            const nextAnswer = event.target.value
                            setDraft((prev) => ({
                              ...prev,
                              faqItems: prev.faqItems.map((entry, idx) =>
                                idx === index
                                  ? { ...entry, answer: nextAnswer }
                                  : entry,
                              ),
                            }))
                          }}
                          placeholder="We handle scope changes transparently as a separate fixed-fee phase."
                          className="w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </fieldset>
        )}

        {/* Bottom Danger Zone — separated from Save */}
        {savedProposal && !loading ? (
          <section
            aria-labelledby="section-danger"
            className="mt-6 flex flex-col gap-4 rounded-xl border border-[var(--border-row)] bg-[var(--surface-1)] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
          >
            <div className="flex flex-col gap-1">
              <h2
                id="section-danger"
                className="text-body font-semibold text-[var(--status-risk-ink)]"
              >
                Delete proposal
              </h2>
              <p className="text-meta text-[var(--ink-secondary)]">
                Permanently remove this proposal and disable its share link.
                This cannot be undone.
              </p>
            </div>

            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-[var(--status-risk-ink)] bg-transparent px-5 py-3 text-body font-semibold text-[var(--status-risk-ink)] transition-colors hover:bg-[var(--status-risk-bg)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete Proposal</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-transparent px-4 py-3 text-body font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleDelete()
                  }}
                  disabled={deleting}
                  className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-transparent bg-[var(--status-risk-ink)] px-5 py-3 text-body font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>{deleting ? 'Deleting…' : 'Confirm delete'}</span>
                </button>
              </div>
            )}
          </section>
        ) : null}
      </main>

      {/* Sticky Bottom Save Bar when dirty */}
      {isDirty ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-row)] bg-[var(--surface-1)] px-4 py-3 sm:px-8">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
            <span className="text-meta font-semibold text-[var(--status-warn-ink)]">
              Unsaved changes
            </span>
            <div className="flex items-center gap-3">
              {restoredFromAutosave ? (
                <button
                  type="button"
                  onClick={handleDiscardAutosave}
                  className="cursor-pointer text-meta font-semibold text-[var(--ink-secondary)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
                >
                  Discard draft
                </button>
              ) : null}
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  void handleSave()
                }}
                className="inline-flex min-h-[44px] w-auto shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-5 py-2 text-meta font-semibold text-white hover:bg-[var(--color-accent-600)] disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save Proposal'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {savedProposal ? (
        <SendProposalModal
          open={sendModalOpen}
          proposal={savedProposal}
          onClose={() => setSendModalOpen(false)}
          onSent={(updated) => {
            setSavedProposal(updated)
            if (userId) {
              syncProposalIntoCache(userId, updated)
            }
          }}
        />
      ) : null}

      <Toast
        message={toastMessage}
        actionLabel={restoredFromAutosave ? 'Discard draft' : undefined}
        onAction={restoredFromAutosave ? handleDiscardAutosave : undefined}
        onDismiss={() => setToastMessage(null)}
      />
    </div>
  )
}
