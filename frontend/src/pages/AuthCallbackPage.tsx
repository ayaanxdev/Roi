import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.tsx'
import { hasRoiDraft } from '../lib/storage.ts'
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts'

function urlIndicatesRecovery(): boolean {
  const queryParams = new URLSearchParams(window.location.search)
  if (queryParams.get('type') === 'recovery') return true

  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash
  if (rawHash) {
    const hashParams = new URLSearchParams(rawHash)
    if (hashParams.get('type') === 'recovery') return true
  }
  return false
}

export function AuthCallbackPage() {
  const navigate = useNavigate()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [recoveryMode, setRecoveryMode] = useState<boolean>(() =>
    urlIndicatesRecovery(),
  )
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [updatingPassword, setUpdatingPassword] = useState(false)
  const [recoveryError, setRecoveryError] = useState<string | null>(null)
  const [recoverySuccess, setRecoverySuccess] = useState(false)

  useEffect(() => {
    let active = true
    let isRecovery = urlIndicatesRecovery()
    let timeoutId: number | null = null
    let unsubscribe: (() => void) | null = null

    async function completeAuth() {
      const target = hasRoiDraft() ? '/builder/new' : '/dashboard'

      if (!isSupabaseConfigured || !supabase) {
        if (!active) return
        setErrorMessage(
          'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
        )
        return
      }

      // Always subscribe to catch PASSWORD_RECOVERY events (including PKCE exchanges)
      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return
        if (event === 'PASSWORD_RECOVERY') {
          isRecovery = true
          if (timeoutId !== null) window.clearTimeout(timeoutId)
          setErrorMessage(null)
          setRecoveryMode(true)
          return
        }
        if (session && !isRecovery && !urlIndicatesRecovery()) {
          if (timeoutId !== null) window.clearTimeout(timeoutId)
          sub.subscription.unsubscribe()
          navigate(target, { replace: true })
        }
      })
      unsubscribe = () => sub.subscription.unsubscribe()

      const params = new URLSearchParams(window.location.search)
      const authError = params.get('error_description') ?? params.get('error')
      if (authError) {
        if (!active) return
        setErrorMessage(authError)
        return
      }

      const code = params.get('code')
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (!active) return
        if (error) {
          setErrorMessage(error.message)
          return
        }
        if (isRecovery || urlIndicatesRecovery()) {
          isRecovery = true
          setRecoveryMode(true)
          return
        }
        navigate(target, { replace: true })
        return
      }

      // Implicit hash redirect or already hydrated session
      const { data, error } = await supabase.auth.getSession()
      if (!active) return
      if (error) {
        setErrorMessage(error.message)
        return
      }
      if (data.session) {
        if (isRecovery || urlIndicatesRecovery()) {
          isRecovery = true
          setRecoveryMode(true)
          return
        }
        navigate(target, { replace: true })
        return
      }

      // Wait briefly for Supabase client to parse URL hash fragments
      timeoutId = window.setTimeout(() => {
        if (!active || isRecovery) return
        unsubscribe?.()
        setErrorMessage(
          'Could not verify your sign-in link. Please try signing in again.',
        )
      }, 4000)
    }

    void completeAuth()

    return () => {
      active = false
      if (timeoutId !== null) window.clearTimeout(timeoutId)
      unsubscribe?.()
    }
  }, [navigate])

  const handleUpdatePassword = async (event: React.FormEvent) => {
    event.preventDefault()
    setRecoveryError(null)

    if (newPassword.length < 8) {
      setRecoveryError('Password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setRecoveryError('Passwords do not match.')
      return
    }
    if (!supabase) {
      setRecoveryError('Supabase auth is not configured.')
      return
    }

    setUpdatingPassword(true)
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      })
      if (error) {
        setRecoveryError(error.message)
        return
      }
      setRecoverySuccess(true)
      window.setTimeout(() => {
        navigate('/dashboard', { replace: true })
      }, 800)
    } finally {
      setUpdatingPassword(false)
    }
  }

  return (
    <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
      <AppHeader showDashboardLink={false} />
      <main className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-16 sm:px-8">
        {recoveryMode && !errorMessage ? (
          <div className="flex flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8">
            <div className="flex flex-col gap-2">
              <h1 className="text-heading font-bold">Set a new password</h1>
              <p className="text-body text-[var(--ink-secondary)]">
                Choose a strong password (at least 8 characters) to finish
                recovering your ValueAnchor account.
              </p>
            </div>

            <form onSubmit={handleUpdatePassword} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="recovery-new-password"
                  className="text-meta font-medium text-[var(--ink-primary)]"
                >
                  New password
                </label>
                <input
                  id="recovery-new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="recovery-confirm-password"
                  className="text-meta font-medium text-[var(--ink-primary)]"
                >
                  Confirm password
                </label>
                <input
                  id="recovery-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter your new password"
                  className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
                />
              </div>

              {recoveryError ? (
                <p
                  role="alert"
                  className="rounded-lg bg-[var(--status-risk-bg)] px-4 py-3 text-body font-medium text-[var(--status-risk-ink)]"
                >
                  {recoveryError}
                </p>
              ) : null}

              {recoverySuccess ? (
                <p
                  role="status"
                  className="rounded-lg bg-[var(--status-ok-bg)] px-4 py-3 text-body font-medium text-[var(--status-ok-ink)]"
                >
                  Password updated. Redirecting to your dashboard…
                </p>
              ) : null}

              <button
                type="submit"
                disabled={updatingPassword || recoverySuccess}
                className="mt-2 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {updatingPassword
                  ? 'Updating password…'
                  : recoverySuccess
                    ? 'Password updated'
                    : 'Update password'}
              </button>
            </form>
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-xl bg-[var(--surface-1)] p-8">
            <h1 className="text-heading font-bold">
              {errorMessage
                ? 'Sign-in could not be completed'
                : 'Signing you in…'}
            </h1>
            <p className="text-body text-[var(--ink-secondary)]">
              {errorMessage ??
                (hasRoiDraft()
                  ? 'Restoring your saved ROI draft and opening the proposal builder.'
                  : 'Redirecting you to your proposal dashboard.')}
            </p>
            {errorMessage ? (
              <button
                type="button"
                onClick={() => navigate('/', { replace: true })}
                className="mt-2 inline-flex min-h-[48px] w-fit cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)]"
              >
                Back to calculator
              </button>
            ) : null}
          </div>
        )}
      </main>
    </div>
  )
}
