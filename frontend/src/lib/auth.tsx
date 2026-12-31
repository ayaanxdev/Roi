import type { Session, User } from '@supabase/supabase-js'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { AuthGateModal } from '../components/AuthGateModal.tsx'
import { identifyUser, resetAnalytics } from './analytics.ts'
import { setSlowRequestHandler, setUnauthorizedHandler } from './api.ts'
import { clearAllBuilderAutosaves, clearBootstrapCache } from './storage.ts'
import { isSupabaseConfigured, supabase } from './supabase.ts'

export type AuthModalMode = 'signin' | 'signup'

interface AuthContextValue {
  session: Session | null
  user: User | null
  authReady: boolean
  isConfigured: boolean
  serverWaking: boolean
  openAuthModal: (mode?: AuthModalMode, reason?: string | null) => void
  closeAuthModal: () => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate()
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured)
  const [serverWaking, setServerWaking] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<AuthModalMode>('signin')
  const [modalReason, setModalReason] = useState<string | null>(null)
  const lastSignedInUserIdRef = useRef<string | null>(null)

  const syncUserChange = useCallback((nextUserId: string | null) => {
    if (nextUserId === null) {
      // Transient expiry/sign-out event: drop bootstrap cache, preserve user-scoped autosaves
      clearBootstrapCache()
      return
    }
    if (
      lastSignedInUserIdRef.current !== null &&
      lastSignedInUserIdRef.current !== nextUserId
    ) {
      clearBootstrapCache()
      clearAllBuilderAutosaves()
    }
    lastSignedInUserIdRef.current = nextUserId
  }, [])

  const openAuthModal = useCallback(
    (mode: AuthModalMode = 'signin', reason: string | null = null) => {
      setModalMode(mode)
      setModalReason(reason)
      setModalOpen(true)
    },
    [],
  )

  const closeAuthModal = useCallback(() => {
    setModalOpen(false)
    setModalReason(null)
  }, [])

  const signOut = useCallback(async () => {
    clearBootstrapCache()
    clearAllBuilderAutosaves()
    lastSignedInUserIdRef.current = null
    resetAnalytics()
    if (supabase) {
      await supabase.auth.signOut().catch(() => {
        // Ignore sign-out network errors
      })
    }
    setSession(null)
    navigate('/')
  }, [navigate])

  // Optimistic auth: trust local Supabase session immediately on load
  useEffect(() => {
    if (!supabase) return

    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      const nextSession = data.session ?? null
      syncUserChange(nextSession?.user?.id ?? null)
      setSession(nextSession)
      if (nextSession?.user) {
        identifyUser(nextSession.user.id, nextSession.user.email)
      }
      setAuthReady(true)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!active) return
        syncUserChange(nextSession?.user?.id ?? null)
        setSession(nextSession ?? null)
        if (nextSession?.user) {
          identifyUser(nextSession.user.id, nextSession.user.email)
        }
        setAuthReady(true)
      },
    )

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [syncUserChange])

  // Only clear session & prompt sign-in when API explicitly returns 401
  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Preserve user-scoped autosaves across transient 401 expiry
      clearBootstrapCache()
      setSession(null)
      resetAnalytics()
      openAuthModal('signin', 'Your session expired. Sign in to continue.')
    })
    return () => setUnauthorizedHandler(null)
  }, [openAuthModal])

  // Friendly cold-start notice when API requests take > 4 seconds
  useEffect(() => {
    setSlowRequestHandler((slow) => setServerWaking(slow))
    return () => setSlowRequestHandler(null)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      authReady,
      isConfigured: isSupabaseConfigured,
      serverWaking,
      openAuthModal,
      closeAuthModal,
      signOut,
    }),
    [session, authReady, serverWaking, openAuthModal, closeAuthModal, signOut],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthGateModal
        open={modalOpen}
        initialMode={modalMode}
        reason={modalReason}
        onClose={closeAuthModal}
      />
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
