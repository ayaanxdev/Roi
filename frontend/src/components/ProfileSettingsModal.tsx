import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getBootstrap, updateProfile } from '../lib/api.ts'
import { useAuth } from '../lib/auth.tsx'
import { CURRENCY_CODES, getCurrencySymbol } from '../lib/currency.ts'
import { readBootstrapCache, writeBootstrapCache } from '../lib/storage.ts'
import type { CurrencyCode, ProfileRecord } from '../types/proposal.ts'
import { NumberField } from './NumberField.tsx'

interface ProfileSettingsModalProps {
  open: boolean
  onClose: () => void
  onSaved?: (profile: ProfileRecord) => void
}

export function ProfileSettingsModal({
  open,
  onClose,
  onSaved,
}: ProfileSettingsModalProps) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const currentUserIdRef = useRef<string | null>(userId)
  const requestSeqRef = useRef(0)

  const [agencyName, setAgencyName] = useState('')
  const [defaultHourlyRate, setDefaultHourlyRate] = useState(150)
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>('USD')
  const [defaultBookingUrl, setDefaultBookingUrl] = useState('')
  const [loadingProfile, setLoadingProfile] = useState(false)
  const [profileLoaded, setProfileLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryToken, setRetryToken] = useState(0)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null)

  useEffect(() => {
    currentUserIdRef.current = userId
    setSaving(false)
  }, [userId])

  useEffect(() => {
    if (!open || !userId) return
    setErrorMessage(null)
    setNoticeMessage(null)
    setLoadError(null)

    const cached = readBootstrapCache(userId)
    if (cached?.profile && cached.profile.id === userId) {
      setAgencyName(cached.profile.agency_name ?? '')
      setDefaultHourlyRate(cached.profile.default_hourly_rate)
      setDefaultCurrency(cached.profile.default_currency)
      setDefaultBookingUrl(cached.profile.default_booking_url ?? '')
      setProfileLoaded(true)
      setLoadingProfile(false)
      return
    }

    let active = true
    const seq = (requestSeqRef.current += 1)
    const requestUserId = userId
    setLoadingProfile(true)
    setProfileLoaded(false)

    getBootstrap()
      .then((data) => {
        if (
          !active ||
          seq !== requestSeqRef.current ||
          currentUserIdRef.current !== requestUserId ||
          data.profile.id !== requestUserId
        ) {
          return
        }
        writeBootstrapCache(data)
        setAgencyName(data.profile.agency_name ?? '')
        setDefaultHourlyRate(data.profile.default_hourly_rate)
        setDefaultCurrency(data.profile.default_currency)
        setDefaultBookingUrl(data.profile.default_booking_url ?? '')
        setProfileLoaded(true)
      })
      .catch((error: unknown) => {
        if (
          !active ||
          seq !== requestSeqRef.current ||
          currentUserIdRef.current !== requestUserId
        ) {
          return
        }
        setProfileLoaded(false)
        setLoadError(
          error instanceof Error
            ? error.message
            : 'Unable to load your profile settings. Please retry.',
        )
      })
      .finally(() => {
        if (
          !active ||
          seq !== requestSeqRef.current ||
          currentUserIdRef.current !== requestUserId
        ) {
          return
        }
        setLoadingProfile(false)
      })

    return () => {
      active = false
    }
  }, [open, userId, retryToken])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!userId || !profileLoaded || loadingProfile) return
    setErrorMessage(null)
    setNoticeMessage(null)

    const trimmedBooking = defaultBookingUrl.trim()
    if (trimmedBooking && !trimmedBooking.startsWith('https://')) {
      setErrorMessage('Default booking URL must start with https://')
      return
    }

    const requestUserId = userId
    setSaving(true)
    try {
      const updated = await updateProfile({
        agency_name: agencyName.trim() || null,
        default_hourly_rate: defaultHourlyRate,
        default_currency: defaultCurrency,
        default_booking_url: trimmedBooking || null,
      })

      if (
        currentUserIdRef.current !== requestUserId ||
        updated.id !== requestUserId
      ) {
        return
      }

      const cached = readBootstrapCache(requestUserId)
      if (cached) {
        writeBootstrapCache({
          ...cached,
          profile: updated,
        })
      }
      onSaved?.(updated)
      setNoticeMessage('Settings saved.')
    } catch (error: unknown) {
      if (currentUserIdRef.current !== requestUserId) return
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to save settings.',
      )
    } finally {
      if (currentUserIdRef.current === requestUserId) {
        setSaving(false)
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[oklch(0.185_0.018_250_/_0.52)] p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-settings-title"
        className="flex w-full max-w-lg flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="profile-settings-title" className="text-heading font-bold">
              Agency Settings
            </h2>
            <p className="text-body text-[var(--ink-secondary)]">
              These defaults pre-fill every new proposal you create.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings dialog"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {loadingProfile ? (
          <div className="flex flex-col gap-4 py-4">
            <div className="h-12 w-full animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
            <div className="grid grid-cols-2 gap-4">
              <div className="h-12 w-full animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
              <div className="h-12 w-full animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
            </div>
            <p className="text-meta text-[var(--ink-secondary)]">
              Loading your saved settings…
            </p>
          </div>
        ) : loadError ? (
          <div className="flex flex-col gap-4">
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--status-risk-bg)] px-4 py-3 text-body font-medium text-[var(--status-risk-ink)]"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => setRetryToken((count) => count + 1)}
                className="cursor-pointer rounded-md border border-[var(--status-risk-ink)] px-3 py-1.5 text-meta font-semibold"
              >
                Retry
              </button>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-transparent px-5 py-3 text-body font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
              >
                Close
              </button>
              <button
                type="button"
                disabled
                className="inline-flex min-h-[48px] w-auto cursor-not-allowed items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white opacity-50"
              >
                Save Settings
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-agency-name"
                className="text-meta font-medium text-[var(--ink-primary)]"
              >
                Agency name
              </label>
              <input
                id="settings-agency-name"
                type="text"
                maxLength={120}
                value={agencyName}
                onChange={(event) => setAgencyName(event.target.value)}
                placeholder="Northwind Automation Studio"
                className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <NumberField
                id="settings-hourly-rate"
                label="Default hourly rate"
                prefix={getCurrencySymbol(defaultCurrency)}
                step="any"
                value={defaultHourlyRate}
                onValueChange={setDefaultHourlyRate}
              />

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="settings-currency"
                  className="text-meta font-medium text-[var(--ink-primary)]"
                >
                  Default currency
                </label>
                <select
                  id="settings-currency"
                  value={defaultCurrency}
                  onChange={(event) =>
                    setDefaultCurrency(event.target.value as CurrencyCode)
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
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-booking-url"
                className="text-meta font-medium text-[var(--ink-primary)]"
              >
                Default booking link
              </label>
              <input
                id="settings-booking-url"
                type="url"
                maxLength={500}
                value={defaultBookingUrl}
                onChange={(event) => setDefaultBookingUrl(event.target.value)}
                placeholder="https://cal.com/your-agency/kickoff"
                className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
              />
            </div>

            {errorMessage ? (
              <p
                role="alert"
                className="rounded-lg bg-[var(--status-risk-bg)] px-4 py-3 text-body font-medium text-[var(--status-risk-ink)]"
              >
                {errorMessage}
              </p>
            ) : null}

            {noticeMessage ? (
              <p
                role="status"
                className="rounded-lg bg-[var(--status-ok-bg)] px-4 py-3 text-body font-medium text-[var(--status-ok-ink)]"
              >
                {noticeMessage}
              </p>
            ) : null}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-transparent px-5 py-3 text-body font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving || !profileLoaded}
                className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
