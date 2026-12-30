import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth.tsx'

interface AppHeaderProps {
  /** Hide the default nav actions when a page renders its own primary CTA inline. */
  showDashboardLink?: boolean
}

export function AppHeader({ showDashboardLink = true }: AppHeaderProps) {
  const { user, openAuthModal, signOut } = useAuth()

  return (
    <header className="w-full border-b border-[var(--border-row)] bg-[var(--surface-0)]">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
        <div className="flex items-center gap-6">
          <Link
            to={user ? '/dashboard' : '/'}
            className="font-display text-body font-bold tracking-tight text-[var(--ink-primary)] no-underline hover:text-[var(--color-accent-600)]"
          >
            ValueAnchor
          </Link>

          {user && showDashboardLink ? (
            <nav aria-label="Workspace navigation" className="flex items-center gap-4">
              <Link
                to="/dashboard"
                className="text-body font-medium text-[var(--ink-secondary)] no-underline transition-colors hover:text-[var(--ink-primary)]"
              >
                Dashboard
              </Link>
              <Link
                to="/"
                className="text-body font-medium text-[var(--ink-secondary)] no-underline transition-colors hover:text-[var(--ink-primary)]"
              >
                Calculator
              </Link>
            </nav>
          ) : null}
        </div>

        {/* Strict button budget: Ghost + Primary when signed out */}
        {!user ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => openAuthModal('signin')}
              className="inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-transparent px-4 py-3 text-body font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-subtle)]"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('signup')}
              className="inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)]"
            >
              Sign up
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              void signOut()
            }}
            className="inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-transparent px-4 py-3 text-body font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
          >
            Sign out
          </button>
        )}
      </div>
    </header>
  )
}
