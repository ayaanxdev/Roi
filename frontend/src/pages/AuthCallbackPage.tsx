import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.tsx'
import { hasRoiDraft } from '../lib/storage.ts'
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts'

export function AuthCallbackPage() {
  const navigate = useNavigate()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function completeAuth() {
      const target = hasRoiDraft() ? '/builder/new' : '/dashboard'

      if (!isSupabaseConfigured || !supabase) {
        if (!active) return
        setErrorMessage(
          'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
        )
        return
      }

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
        navigate(target, { replace: true })
        return
      }

      // Wait briefly for Supabase client to parse URL hash fragments
      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active || !session) return
        sub.subscription.unsubscribe()
        navigate(target, { replace: true })
      })

      window.setTimeout(() => {
        if (!active) return
        sub.subscription.unsubscribe()
        setErrorMessage('Could not verify your sign-in link. Please try signing in again.')
      }, 4000)
    }

    void completeAuth()

    return () => {
      active = false
    }
  }, [navigate])

  return (
    <div className="min-h-svh bg-[var(--surface-0)] text-[var(--ink-primary)]">
      <AppHeader showDashboardLink={false} />
      <main className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-16 sm:px-8">
        <div className="flex flex-col gap-3 rounded-xl bg-[var(--surface-1)] p-8">
          <h1 className="text-heading font-bold">
            {errorMessage ? 'Sign-in could not be completed' : 'Signing you in…'}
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
      </main>
    </div>
  )
}
