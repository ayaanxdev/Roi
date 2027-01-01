import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AuthModalMode } from '../lib/auth.tsx'
import { hasRoiDraft } from '../lib/storage.ts'
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts'

interface AuthGateModalProps {
  open: boolean
  initialMode?: AuthModalMode
  reason?: string | null
  onClose?: () => void
  inline?: boolean
}

type AuthMethod = 'password' | 'magic'

export function AuthGateModal({
  open,
  initialMode = 'signin',
  reason = null,
  onClose,
  inline = false,
}: AuthGateModalProps) {
  const navigate = useNavigate()
  const [mode, setMode] = useState<AuthModalMode>(initialMode)
  const [method, setMethod] = useState<AuthMethod>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null)

  useEffect(() => {
    setMode(initialMode)
    setErrorMessage(null)
    setNoticeMessage(null)
  }, [initialMode, open])

  useEffect(() => {
    if (!open || inline || !onClose) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, inline, onClose])

  if (!open && !inline) return null

  const getPostAuthPath = () => (hasRoiDraft() ? '/builder/new' : '/dashboard')

  const handleForgotPassword = async () => {
    setErrorMessage(null)
    setNoticeMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setErrorMessage('Enter your work email above, then click Forgot password.')
      return
    }
    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        'Supabase auth is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.',
      )
      return
    }

    setSubmitting(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/auth/callback`,
      })
      if (error) {
        setErrorMessage(error.message)
        return
      }
      setNoticeMessage(
        `Password reset email sent to ${trimmedEmail}. Open the link to reset your password.`,
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setErrorMessage(null)
    setNoticeMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setErrorMessage('Enter your email address.')
      return
    }

    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        'Supabase auth is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.',
      )
      return
    }

    setSubmitting(true)
    try {
      const emailRedirectTo = `${window.location.origin}/auth/callback`

      if (method === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email: trimmedEmail,
          options: { emailRedirectTo },
        })
        if (error) {
          setErrorMessage(error.message)
          return
        }
        setNoticeMessage(
          `Magic link sent to ${trimmedEmail}. Open it to continue straight to your workspace.`,
        )
        return
      }

      if (mode === 'signup' && password.length < 8) {
        setErrorMessage('Password must be at least 8 characters.')
        return
      }
      if (mode === 'signin' && password.length === 0) {
        setErrorMessage('Enter your password.')
        return
      }

      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: { emailRedirectTo },
        })
        if (error) {
          setErrorMessage(error.message)
          return
        }
        if (data.session) {
          onClose?.()
          navigate(getPostAuthPath())
          return
        }
        setNoticeMessage(
          `Check ${trimmedEmail} to confirm your account, then you will return to your workspace.`,
        )
        return
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      })
      if (error) {
        setErrorMessage(error.message)
        return
      }
      if (data.session) {
        onClose?.()
        navigate(getPostAuthPath())
      }
    } finally {
      setSubmitting(false)
    }
  }

  const card = (
    <div
      role={inline ? undefined : 'dialog'}
      aria-modal={inline ? undefined : 'true'}
      aria-labelledby="auth-gate-title"
      className="relative flex w-full max-w-md flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h2 id="auth-gate-title" className="text-heading font-bold">
            {mode === 'signup'
              ? 'Create your ValueAnchor account'
              : 'Sign in to ValueAnchor'}
          </h2>
          <p className="text-body text-[var(--ink-secondary)]">
            {reason ??
              (hasRoiDraft()
                ? 'Your ROI inputs are saved locally and will open in the 3-tier builder.'
                : 'Manage your proposals, track client views, and send shareable links.')}
          </p>
        </div>

        {!inline && onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div
        role="group"
        aria-label="Sign-in method"
        className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1"
      >
        <button
          type="button"
          aria-pressed={method === 'password'}
          onClick={() => {
            setMethod('password')
            setErrorMessage(null)
            setNoticeMessage(null)
          }}
          className={[
            'min-h-[44px] cursor-pointer rounded-md px-3 py-2 text-meta font-medium transition-colors',
            method === 'password'
              ? 'bg-[var(--surface-1)] text-[var(--ink-primary)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
          ].join(' ')}
        >
          Email &amp; password
        </button>
        <button
          type="button"
          aria-pressed={method === 'magic'}
          onClick={() => {
            setMethod('magic')
            setErrorMessage(null)
            setNoticeMessage(null)
          }}
          className={[
            'min-h-[44px] cursor-pointer rounded-md px-3 py-2 text-meta font-medium transition-colors',
            method === 'magic'
              ? 'bg-[var(--surface-1)] text-[var(--ink-primary)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
          ].join(' ')}
        >
          Magic link
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="auth-email"
            className="text-meta font-medium text-[var(--ink-primary)]"
          >
            Work email
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@agency.com"
            className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
          />
        </div>

        {method === 'password' ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="auth-password"
                className="text-meta font-medium text-[var(--ink-primary)]"
              >
                Password
              </label>
              {mode === 'signin' ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    void handleForgotPassword()
                  }}
                  className="cursor-pointer text-meta font-medium text-[var(--color-accent-600)] underline decoration-1 underline-offset-4 hover:text-[var(--color-accent-700)]"
                >
                  Forgot password?
                </button>
              ) : null}
            </div>
            <input
              id="auth-password"
              type="password"
              autoComplete={
                mode === 'signup' ? 'new-password' : 'current-password'
              }
              required
              minLength={mode === 'signup' ? 8 : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={
                mode === 'signup' ? 'At least 8 characters' : 'Your password'
              }
              className="min-h-[48px] w-full rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-4 py-3 text-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--ink-primary)]"
            />
          </div>
        ) : null}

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

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting
            ? 'Please wait…'
            : method === 'magic'
              ? 'Send magic link'
              : mode === 'signup'
                ? 'Sign up'
                : 'Sign in'}
        </button>
      </form>

      {method === 'password' ? (
        <div className="flex items-center justify-center gap-2 text-meta text-[var(--ink-secondary)]">
          <span>
            {mode === 'signup'
              ? 'Already have an account?'
              : 'Need an account?'}
          </span>
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'signup' ? 'signin' : 'signup')
              setErrorMessage(null)
              setNoticeMessage(null)
            }}
            className="cursor-pointer font-semibold text-[var(--color-accent-600)] underline decoration-1 underline-offset-4 hover:text-[var(--color-accent-700)]"
          >
            {mode === 'signup' ? 'Sign in' : 'Sign up'}
          </button>
        </div>
      ) : null}
    </div>
  )

  if (inline) {
    return card
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[oklch(0.185_0.018_250_/_0.52)] p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      {card}
    </div>
  )
}
