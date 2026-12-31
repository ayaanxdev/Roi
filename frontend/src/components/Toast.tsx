import { CheckCircle2, X } from 'lucide-react'
import { useEffect } from 'react'

interface ToastProps {
  message: string | null
  actionLabel?: string
  onAction?: () => void
  onDismiss: () => void
  durationMs?: number
}

export function Toast({
  message,
  actionLabel,
  onAction,
  onDismiss,
  durationMs = 4500,
}: ToastProps) {
  useEffect(() => {
    if (!message || actionLabel) return
    const timer = window.setTimeout(onDismiss, durationMs)
    return () => window.clearTimeout(timer)
  }, [message, actionLabel, durationMs, onDismiss])

  if (!message) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="print-hide fixed bottom-5 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl bg-[var(--ink-primary)] px-4 py-3 text-body text-white"
    >
      <div className="flex items-center gap-2.5">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-accent-200)]" aria-hidden="true" />
        <span className="text-meta font-medium text-white">{message}</span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {actionLabel && onAction ? (
          <button
            type="button"
            onClick={onAction}
            className="cursor-pointer rounded-md px-2 py-1 text-meta font-semibold text-[var(--color-accent-200)] underline underline-offset-2 hover:text-white"
          >
            {actionLabel}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-white/75 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
