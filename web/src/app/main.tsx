import { StrictMode, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { StoreProvider } from '@/entities/route'
import { RouteEditorPage } from '@/pages/route-editor'
import { RoutesListPage } from '@/pages/routes-list'

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const id = hash.match(/^#\/routes\/(.+)$/)?.[1]
  return id ? <RouteEditorPage key={id} id={id} /> : <RoutesListPage />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
)
