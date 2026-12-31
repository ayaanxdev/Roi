import { Lock } from 'lucide-react'
import type { BackendErrorCode } from '../types/proposal.ts'

interface UpgradePromptBannerProps {
  code: BackendErrorCode | 'PRO_LIMIT_REACHED' | 'PRO_REQUIRED_FOR_BRANDING'
  onDismiss?: () => void
  compact?: boolean
}

export function UpgradePromptBanner({
  code,
  onDismiss,
  compact = false,
}: UpgradePromptBannerProps) {
  const isBranding = code === 'PRO_REQUIRED_FOR_BRANDING'
  const title = isBranding
    ? 'White-label branding requires Pro'
    : 'Free plan limit reached (3 of 3 proposals)'
  const description = isBranding
    ? 'Client proposals on the Free plan show subtle ValueAnchor attribution. Upgrade to ValueAnchor Pro to hide branding on any proposal.'
    : 'You have saved all 3 free proposals included in your account. Upgrade to ValueAnchor Pro for unlimited proposals and white-label links.'

  return (
    <div
      role="alert"
      className={[
        'flex flex-col gap-3 rounded-lg bg-[var(--color-accent-50)] text-[var(--ink-primary)]',
        compact ? 'p-4' : 'p-5 sm:flex-row sm:items-center sm:justify-between',
      ].join(' ')}
    >
      <div className="flex items-start gap-3">
        <Lock
          className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-accent-600)]"
          aria-hidden="true"
        />
        <div className="flex flex-col gap-1">
          <p className="text-body font-semibold text-[var(--ink-primary)]">
            {title}
          </p>
          <p className="text-body text-[var(--ink-secondary)]">{description}</p>
        </div>
      </div>

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-[var(--color-accent-500)] bg-transparent px-5 py-3 text-body font-semibold text-[var(--color-accent-600)] transition-colors hover:bg-[var(--surface-1)]"
        >
          Dismiss
        </button>
      ) : null}
    </div>
  )
}
