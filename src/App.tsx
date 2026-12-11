/**
 * App.tsx — application root: providers, the auth guard and the top-level routes.
 * The post-login shell lives in components/layout/DashboardLayout; the page
 * registry (lazy imports + renderPage + titles) in components/layout/appPages.
 */
import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useTranslation }                         from 'react-i18next'
import { QueryClientProvider }                    from '@tanstack/react-query'
import { queryClient }                            from './lib/queryClient'
import { AuthProvider, useAuth }                  from './context/AuthContext'
import { RightPanelProvider }                     from './context/RightPanelContext'
import { ThemeProvider }                          from './context/ThemeContext'
import { UiPreferenceSync }                       from './context/UiPreferenceSync'
import { AppsProvider }                           from './context/AppsContext'
import { LookupsProvider }                        from './context/LookupsContext'
import ErrorBoundary                              from '@/components/ui/ErrorBoundary'
import Toaster                                    from '@/components/ui/Toaster'
import ShortcutsOverviewHost                      from '@/components/layout/ShortcutsOverviewHost'
import LoginPage                                  from './pages/auth/LoginPage'
import DashboardLayout                            from './components/layout/DashboardLayout'
import TenantThemed from './components/layout/TenantThemed'
import './index.css'
import { mfaSignals } from '@/lib/mfaGate'
import api from '@/lib/api'
import { registerOffboardingGate } from '@/lib/offboardingGate'
import { useOffboardingState } from './pages/auth/useOffboardingState'

// Lazy: only users blocked by tenant-wide MFA enforcement ever load this screen.
const MfaEnrollmentGate = lazy(() => import('./pages/auth/MfaEnrollmentGate'))
// Lazy: TENANT-PICKER-FE-1 — only a super admin without a valid stored bureau ever loads it.
const TenantPickPage = lazy(() => import('./pages/auth/TenantPickPage'))
// Lazy: public forgot-password page, only loaded by visitors who ask for a reset link.
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'))
// Lazy: public set-password pages opened from the reset and invitation mails.
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'))
const AcceptInvitePage = lazy(() => import('./pages/auth/AcceptInvitePage'))
// Lazy: NOTITIE-POPOUT-1 F5 — the standalone second-screen notes window, only
// loaded when a recruiter actually opens one (route-level code splitting, §9).
const NotesPopoutPage = lazy(() => import('./pages/popout/NotesPopoutPage'))
const NoteEditPopout = lazy(() => import('./pages/popout/NoteEditPopout'))
// Lazy: F5-uitbreiding — legacy alias for the originally shipped candidate-only
// popout URL (`/popout/notes/:candidateId`), redirecting to the new entity-aware route.
const CandidatePopoutRedirect = lazy(() => import('./pages/popout/CandidatePopoutRedirect'))
// Lazy: TEKST-POPOUT-1 — the second-screen window for ONE free-text field
// (candidate profile text today), same recipe as the notes popout above.
const TextPopoutPage = lazy(() => import('./pages/popout/TextPopoutPage'))

// Lazy: shown instead of the app while the bureau is in its offboarding grace.
const OffboardingPage = lazy(() => import('./pages/auth/OffboardingPage'))
// Boot: detect 423 tenant_offboarding on any API call (module scope, registered once).
registerOffboardingGate(api)

// Boot loader — shown while the auth context resolves (and as Suspense fallback).
function BootLoader() {
  const { t } = useTranslation('common')
  return (
    <div className="flex items-center justify-center h-screen" style={{ background: 'var(--bg)' }}>
      <div className="flex flex-col items-center gap-3">
        <div className="flex items-center justify-center rounded-xl animate-pulse"
          style={{ width: 40, height: 40, background: 'var(--color-primary)' }}>
          <span style={{ color: 'var(--color-on-accent)', fontSize: 18 }}>⚡</span>
        </div>
        <p className="text-sm text-(--text-muted)">{t('loading')}</p>
      </div>
    </div>
  )
}

// Guards authenticated routes — redirects to /login when not logged in.
function ProtectedRoute({ children }: { children: ReactNode }) {
  // Defensive: tolerate a null auth context (provider not ready, or an upstream
  // failure like /auth/me 500'ing) — show the loader instead of crashing the tree.
  const auth = useAuth()
  const offboarding = useOffboardingState()
  if (!auth || auth.loading) return <BootLoader />
  // Offboarding wall: a suspended bureau sees one calm notice and a sign-out, nothing else.
  if (auth.user && offboarding.offboarding) {
    return <Suspense fallback={<BootLoader />}><OffboardingPage dueAt={offboarding.dueAt} /></Suspense>
  }
  // MFA: the enrollment WALL only on the hard signals (a 403 mfa_enrollment_required seen
  // mid-session, or user.mfa_enrollment_blocked from /auth/me); mfa_setup_required is the
  // soft policy flag, a profile nudge, never a wall (MFA-GATE-SPLIT-1, CMBE 08-09).
  if (auth.mfaBlocked === true || mfaSignals(auth.user).hard) {
    return <Suspense fallback={<BootLoader />}><MfaEnrollmentGate /></Suspense>
  }
  // TENANT-PICKER-FE-1 (ONIX B-003, Danny 4a = A): a super admin without a valid stored bureau
  // picks one before any bureau-scoped screen renders — the server has no first-bureau
  // fallback any more (400 tenant_required), so the client never guesses one either.
  if (auth.user && auth.needsTenantPick) {
    return <Suspense fallback={<BootLoader />}><TenantPickPage /></Suspense>
  }
  return auth.user ? <>{children}</> : <Navigate to="/login" replace />
}

// Blocks authenticated users from the login page.
function PublicRoute({ children }: { children: ReactNode }) {
  const auth = useAuth()
  if (!auth || auth.loading) return null
  return auth.user ? <Navigate to="/" replace /> : <>{children}</>
}

// Wires the app's providers and top-level routes.
export default function App() {
  return (
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
      <ThemeProvider>
      <AuthProvider>
        <UiPreferenceSync />
        <AppsProvider>
        <LookupsProvider>
        {/* RightPanelProvider inside AuthProvider so components can use both auth and filter panel context */}
        <RightPanelProvider>
          {/* App-wide toast host — outside the boundary so it survives a page crash. */}
          <Toaster />
          {/* Global boundary: a crash in any page shows a recoverable fallback,
              not a blank screen (§3). Heavy widgets get their own local boundaries. */}
          <ErrorBoundary>
            {/* App-wide keyboard-shortcut overview (Cmd/Ctrl+/) on every screen and pop-out window. */}
            <ShortcutsOverviewHost />
            <Routes>
              <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
              <Route path="/forgot-password" element={<PublicRoute><Suspense fallback={<BootLoader />}><ForgotPasswordPage /></Suspense></PublicRoute>} />
              {/* Mail-link pages stay outside PublicRoute: a signed-in visitor must still reach them. */}
              <Route path="/reset-password" element={<Suspense fallback={<BootLoader />}><ResetPasswordPage /></Suspense>} />
              <Route path="/accept-invite" element={<Suspense fallback={<BootLoader />}><AcceptInvitePage /></Suspense>} />
              {/* NOTITIE-POPOUT-1 F5 (Trap B), generalised by F5-uitbreiding to
                  candidate|customer|vacancy: a slim, id-driven second-screen window —
                  auth-guarded like every other route, but rendered OUTSIDE DashboardLayout
                  (no sidebar/topbar/Koios panel) so it's a bare full-viewport page a
                  recruiter can drag to a second monitor. */}
              <Route path="/popout/notes/:entity/:id" element={
                <ProtectedRoute>
                  {/* TenantThemed: a pop-out lives outside DashboardLayout, which is
                      the only place the brand tokens were applied — without this the
                      second screen renders in the default blue (Danny 09-08). */}
                  <TenantThemed>
                    <Suspense fallback={<BootLoader />}>
                      <NotesPopoutPage />
                    </Suspense>
                  </TenantThemed>
                </ProtectedRoute>
              } />
              {/* NOTITIE-POPOUT-URL-1 (Danny 11-08/13-08): ONE existing note on a route
                  of its own — the profile-text treatment for a note. The id in the URL
                  is what makes it robust: no channel handoff, no race against a thread
                  window's own loading. */}
              <Route path="/popout/notes/:entity/:id/:noteId" element={
                <ProtectedRoute>
                  <TenantThemed>
                    <Suspense fallback={<BootLoader />}>
                      <NoteEditPopout />
                    </Suspense>
                  </TenantThemed>
                </ProtectedRoute>
              } />
              {/* TEKST-POPOUT-1 (Danny 08-08 punt 2): the same second-screen treatment
                  for ONE free-text field — the candidate's profile text today. Outside
                  DashboardLayout for the same reason as the notes popout: a bare window
                  that can live on a second monitor. */}
              <Route path="/popout/text/:entity/:id/:field" element={
                <ProtectedRoute>
                  <TenantThemed>
                    <Suspense fallback={<BootLoader />}>
                      <TextPopoutPage />
                    </Suspense>
                  </TenantThemed>
                </ProtectedRoute>
              } />
              {/* Legacy alias — the originally shipped candidate-only URL (pre F5-
                  uitbreiding) keeps resolving via a redirect, so an already-open OS
                  window or a bookmarked link never breaks. */}
              <Route path="/popout/notes/:candidateId" element={
                <ProtectedRoute>
                  <Suspense fallback={<BootLoader />}>
                    <CandidatePopoutRedirect />
                  </Suspense>
                </ProtectedRoute>
              } />
              <Route path="/*"     element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>} />
            </Routes>
          </ErrorBoundary>
        </RightPanelProvider>
        </LookupsProvider>
        </AppsProvider>
      </AuthProvider>
      </ThemeProvider>
      </QueryClientProvider>
    </BrowserRouter>
  )
}
