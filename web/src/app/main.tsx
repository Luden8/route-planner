import { StrictMode, Suspense, lazy, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { session, type Account } from '@/entities/session'
import { DriverPage, saved } from '@/pages/driver'
import { LoginPage } from '@/pages/login'
import { ApiError, SESSION_ENDED } from '@/shared/api'

const Dispatcher = lazy(() => import('./Dispatcher'))
const SharedRoutePage = lazy(() => import('@/pages/shared-route').then((m) => ({ default: m.SharedRoutePage })))
const TrackingPage = lazy(() => import('@/pages/tracking').then((m) => ({ default: m.TrackingPage })))
const RatingPage = lazy(() => import('@/pages/rating').then((m) => ({ default: m.RatingPage })))

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

const waiting = <p className="grid min-h-dvh place-items-center text-sm text-slate-600">Loading…</p>

/** The login form, the driver's page or the office, by who is asking. */
function SignedIn({ hash }: { hash: string }) {
  // Undefined until the server has said who this is; null when nobody. A driver's phone
  // remembers, and goes on with that until the server says otherwise.
  const [account, setAccount] = useState<Account | null | undefined>(() => saved.account() ?? undefined)
  const [failed, setFailed] = useState(false)

  const signIn = useCallback((who: Account) => {
    saved.keepAccount(who)
    setAccount(who)
  }, [])
  const signOut = useCallback(() => {
    saved.forget()
    setAccount(null)
  }, [])

  useEffect(() => {
    session.me().then(signIn, (error) => {
      if (error instanceof ApiError && error.status === 401) signOut()
      else setFailed(true)
    })
    const ended = () => signOut()
    window.addEventListener(SESSION_ENDED, ended)
    return () => window.removeEventListener(SESSION_ENDED, ended)
  }, [signIn, signOut])

  if (account === undefined) {
    return failed ? (
      <div role="alert" className="grid min-h-dvh place-content-center justify-items-center gap-3 text-sm text-slate-600">
        <p>Cannot reach the server. Is the API running?</p>
        <button type="button" className="underline" onClick={() => window.location.reload()}>Try again</button>
      </div>
    ) : waiting
  }
  if (!account) return <LoginPage onLogin={signIn} />
  if (account.role === 'driver') return <DriverPage key={account.login} account={account} onLogout={signOut} />
  return <Suspense fallback={waiting}><Dispatcher hash={hash} /></Suspense>
}

function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  // The public link needs no login and shows one route only.
  const token = hash.match(/^#\/shared\/(.+)$/)?.[1]
  if (token) return <Suspense fallback={waiting}><SharedRoutePage key={token} token={token} /></Suspense>
  // So does the page where a customer follows an order by its number.
  const rating = hash.match(/^#\/rate\/(.+)$/)
  if (rating) {
    let number = rating[1]
    try {
      number = decodeURIComponent(number)
    } catch {
      // A number that is not written right is looked for as it is.
    }
    return <Suspense fallback={waiting}><RatingPage key={number} number={number} /></Suspense>
  }
  const tracking = hash.match(/^#\/track(?:\/(.*))?$/)
  if (tracking) {
    let number = tracking[1] ?? ''
    try {
      number = decodeURIComponent(number)
    } catch {
      // A number that is not written right is looked for as it is.
    }
    return <Suspense fallback={waiting}><TrackingPage number={number} /></Suspense>
  }
  return <SignedIn hash={hash} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
