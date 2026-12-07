import { StrictMode, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { StoreProvider } from '@/entities/route'
import { ManifestPage } from '@/pages/manifest'
import { RouteEditorPage } from '@/pages/route-editor'
import { RoutesListPage } from '@/pages/routes-list'
import { SharedRoutePage } from '@/pages/shared-route'
import { TeamPage } from '@/pages/team'

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  // The public link shows one route and must not load the others.
  const token = hash.match(/^#\/shared\/(.+)$/)?.[1]
  if (token) return <SharedRoutePage key={token} token={token} />
  const manifest = hash.match(/^#\/manifest\/(.+)$/)?.[1]
  const id = hash.match(/^#\/routes\/(.+)$/)?.[1]
  const page = () => {
    if (manifest) return <ManifestPage ids={manifest.split(',')} />
    if (id) return <RouteEditorPage key={id} id={id} />
    return hash === '#/team' ? <TeamPage /> : <RoutesListPage />
  }
  return <StoreProvider>{page()}</StoreProvider>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
