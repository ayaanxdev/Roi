import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './lib/auth.tsx'
import { LandingCalculatorPage } from './pages/LandingCalculatorPage.tsx'

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage.tsx').then((m) => ({
    default: m.DashboardPage,
  })),
)
const ProposalBuilderPage = lazy(() =>
  import('./pages/ProposalBuilderPage.tsx').then((m) => ({
    default: m.ProposalBuilderPage,
  })),
)
const PublicProposalPage = lazy(() =>
  import('./pages/PublicProposalPage.tsx').then((m) => ({
    default: m.PublicProposalPage,
  })),
)
const AuthCallbackPage = lazy(() =>
  import('./pages/AuthCallbackPage.tsx').then((m) => ({
    default: m.AuthCallbackPage,
  })),
)
const LegalPage = lazy(() =>
  import('./pages/LegalPage.tsx').then((m) => ({
    default: m.LegalPage,
  })),
)

function RouteFallback() {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-6xl items-start px-4 py-16 sm:px-8">
      <p className="text-body text-[var(--ink-secondary)]">Loading…</p>
    </main>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingCalculatorPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/builder/new" element={<ProposalBuilderPage />} />
            <Route path="/builder/:id" element={<ProposalBuilderPage />} />
            <Route path="/p/:slug" element={<PublicProposalPage />} />
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route path="/terms" element={<LegalPage variant="terms" />} />
            <Route path="/privacy" element={<LegalPage variant="privacy" />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  )
}
