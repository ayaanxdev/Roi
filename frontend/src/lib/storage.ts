import type { BootstrapResponse, ProposalDraft } from '../types/proposal.ts'

export const DRAFT_STORAGE_KEY = 'proposal_roi_draft_v1'
export const BOOTSTRAP_CACHE_KEY = 'proposal_bootstrap_cache_v1'

export function readRoiDraft(): Partial<ProposalDraft> | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object') {
      return parsed as Partial<ProposalDraft>
    }
    return null
  } catch {
    return null
  }
}

export function hasRoiDraft(): boolean {
  try {
    return window.localStorage.getItem(DRAFT_STORAGE_KEY) !== null
  } catch {
    return false
  }
}

export function writeRoiDraft(draft: Partial<ProposalDraft>): void {
  try {
    const existing = readRoiDraft() ?? {}
    window.localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({ ...existing, ...draft }),
    )
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function clearRoiDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
}

export function readBootstrapCache(): BootstrapResponse | null {
  try {
    const raw = window.localStorage.getItem(BOOTSTRAP_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (
      parsed &&
      typeof parsed === 'object' &&
      'profile' in parsed &&
      'proposals' in parsed &&
      Array.isArray((parsed as BootstrapResponse).proposals)
    ) {
      return parsed as BootstrapResponse
    }
    return null
  } catch {
    return null
  }
}

export function writeBootstrapCache(data: BootstrapResponse): void {
  try {
    window.localStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(data))
  } catch {
    // Ignore storage errors
  }
}

export function clearBootstrapCache(): void {
  try {
    window.localStorage.removeItem(BOOTSTRAP_CACHE_KEY)
  } catch {
    // Ignore storage errors
  }
}
