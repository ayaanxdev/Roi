import type { BootstrapResponse, ProposalDraft } from '../types/proposal.ts'

export const DRAFT_STORAGE_KEY = 'proposal_roi_draft_v1'
export const BOOTSTRAP_CACHE_KEY = 'proposal_bootstrap_cache_v1'
const BUILDER_AUTOSAVE_PREFIX = 'proposal_builder_autosave_'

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

export function readBootstrapCache(
  expectedUserId?: string,
): BootstrapResponse | null {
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
      const data = parsed as BootstrapResponse
      if (
        expectedUserId &&
        (!data.profile || data.profile.id !== expectedUserId)
      ) {
        return null
      }
      return data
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

function autosaveStorageKey(userId: string, draftKey: string): string {
  return `${BUILDER_AUTOSAVE_PREFIX}${userId}_${draftKey}`
}

export function readBuilderAutosave(
  userId: string,
  draftKey: string,
): { ownerId: string; draft: ProposalDraft; savedAt: number } | null {
  if (!userId) return null
  try {
    const raw = window.localStorage.getItem(autosaveStorageKey(userId, draftKey))
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (
      parsed &&
      typeof parsed === 'object' &&
      'ownerId' in parsed &&
      'draft' in parsed &&
      'savedAt' in parsed &&
      (parsed as { ownerId: unknown }).ownerId === userId
    ) {
      return parsed as {
        ownerId: string
        draft: ProposalDraft
        savedAt: number
      }
    }
    return null
  } catch {
    return null
  }
}

export function writeBuilderAutosave(
  userId: string,
  draftKey: string,
  draft: ProposalDraft,
): void {
  if (!userId) return
  try {
    window.localStorage.setItem(
      autosaveStorageKey(userId, draftKey),
      JSON.stringify({ ownerId: userId, draft, savedAt: Date.now() }),
    )
  } catch {
    // Ignore storage errors
  }
}

export function clearBuilderAutosave(userId: string, draftKey: string): void {
  if (!userId) return
  try {
    window.localStorage.removeItem(autosaveStorageKey(userId, draftKey))
  } catch {
    // Ignore storage errors
  }
}

export function clearAllBuilderAutosaves(): void {
  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (key && key.startsWith(BUILDER_AUTOSAVE_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage errors
  }
}
