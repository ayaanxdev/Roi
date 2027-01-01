import { Check, Copy, Mail, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { sendProposal, updateProposal } from '../lib/api.ts'
import type { ProposalRecord } from '../types/proposal.ts'

interface SendProposalModalProps {
  open: boolean
  proposal: ProposalRecord
  onClose: () => void
  onSent: (updated: ProposalRecord) => void
}

export function SendProposalModal({
  open,
  proposal,
  onClose,
  onSent,
}: SendProposalModalProps) {
  const [recipientEmail, setRecipientEmail] = useState(
    proposal.client_email ?? '',
  )
  const [copied, setCopied] = useState(false)
  const [pulseKey, setPulseKey] = useState(0)
  const [sending, setSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    setRecipientEmail(proposal.client_email ?? '')
    setErrorMessage(null)
    setSuccessMessage(null)
    setCopied(false)
  }, [proposal.id, proposal.client_email, open])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const shareUrl = `${window.location.origin}/p/${proposal.slug}`

  const handleCopyLink = async () => {
    setErrorMessage(null)
    let didCopy = false
    try {
      await navigator.clipboard.writeText(shareUrl)
      didCopy = true
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = shareUrl
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      try {
        textarea.select()
        didCopy = document.execCommand('copy')
      } finally {
        textarea.remove()
      }
    }
    if (didCopy) {
      setCopied(true)
      setPulseKey((key) => key + 1)
      window.setTimeout(() => setCopied(false), 2000)
    } else {
      setErrorMessage(
        'Could not copy link automatically. Please select and copy it manually.',
      )
    }
  }

  const handleSend = async (event: React.FormEvent) => {
    event.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    const trimmedEmail = recipientEmail.trim()
    if (!trimmedEmail) {
      setErrorMessage('Enter a recipient email address before sending.')
      return
    }

    setSending(true)
    try {
      if (trimmedEmail !== (proposal.client_email ?? '').trim()) {
        await updateProposal(proposal.id, { client_email: trimmedEmail })
      }
      const updated = await sendProposal(proposal.id)
      onSent(updated)
      setSuccessMessage(`Proposal email sent to ${trimmedEmail}.`)
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not send proposal email. Please try again.',
      )
    } finally {
      setSending(false)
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
        aria-labelledby="send-proposal-title"
        className="flex w-full max-w-lg flex-col gap-6 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="send-proposal-title" className="text-heading font-bold">
              Share &amp; Send Proposal
            </h2>
            <p className="text-body text-[var(--ink-secondary)]">
              Send {proposal.client_name} their private link or copy it below.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <label
            htmlFor="proposal-share-link"
            className="text-body font-medium text-[var(--ink-primary)]"
          >
            Client share link
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="proposal-share-link"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="min-h-[48px] flex-1 rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-0)] px-4 py-3 text-body text-[var(--ink-primary)]"
            />
            <button
              key={pulseKey}
              type="button"
              onClick={() => {
                void handleCopyLink()
              }}
              className={[
                'inline-flex min-h-[48px] w-auto shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-[var(--border-control)] bg-[var(--surface-1)] px-5 py-3 text-body font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]',
                pulseKey > 0 ? 'animate-copy-pulse' : '',
              ].join(' ')}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-[var(--status-ok-ink)]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copy link</span>
                </>
              )}
            </button>
          </div>
        </div>

        <form onSubmit={handleSend} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label
              htmlFor="send-recipient-email"
              className="text-body font-medium text-[var(--ink-primary)]"
            >
              Recipient email
            </label>
            <input
              id="send-recipient-email"
              type="email"
              required
              value={recipientEmail}
              onChange={(event) => setRecipientEmail(event.target.value)}
              placeholder="client@company.com"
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

          {successMessage ? (
            <p
              role="status"
              className="rounded-lg bg-[var(--status-ok-bg)] px-4 py-3 text-body font-medium text-[var(--status-ok-ink)]"
            >
              {successMessage}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center rounded-lg border-2 border-transparent bg-transparent px-5 py-3 text-body font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex min-h-[48px] w-auto cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-transparent bg-[var(--color-accent-500)] px-6 py-3 text-body font-semibold text-white transition-colors hover:bg-[var(--color-accent-600)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{sending ? 'Sending…' : 'Send Proposal Email'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
