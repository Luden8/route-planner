// Everything of the office, loaded only for a dispatcher: a driver's phone does not need it.
import { StoreProvider } from '@/entities/route'
import { AssignmentsPage } from '@/pages/assignments'
import { AddressBookPage } from '@/pages/address-book'
import { IncidentsPage } from '@/pages/incidents'
import { InsightsPage } from '@/pages/insights'
import { NotificationsPage } from '@/pages/notifications'
import { OperationsPage } from '@/pages/operations'
import { RatingsPage } from '@/pages/ratings'
import { OrdersPage } from '@/pages/orders'
import { AvoidanceZonesPage } from '@/pages/avoidance-zones'
import { TerritoriesPage } from '@/pages/territories'
import { LivePage } from '@/pages/live'
import { ManifestPage } from '@/pages/manifest'
import { RouteEditorPage } from '@/pages/route-editor'
import { RoutesListPage } from '@/pages/routes-list'
import { ProfilesPage } from '@/pages/profiles'
import { ServiceRulesPage } from '@/pages/service-rules'
import { TemplatesPage } from '@/pages/templates'
import { TeamPage } from '@/pages/team'

export default function Dispatcher({ hash }: { hash: string }) {
  const manifest = hash.match(/^#\/manifest\/(.+)$/)?.[1]
  const id = hash.match(/^#\/routes\/(.+)$/)?.[1]
  const incidents = hash.match(/^#\/incidents(\?|$)/)
  const replay = incidents ? new URLSearchParams(hash.slice(hash.indexOf('?') + 1)).get('replay') : null
  const page = () => {
    if (manifest) return <ManifestPage ids={manifest.split(',')} />
    if (id) return <RouteEditorPage key={id} id={id} />
    if (hash === '#/live') return <LivePage />
    if (hash === '#/operations') return <OperationsPage />
    if (hash === '#/insights') return <InsightsPage />
    if (hash === '#/ratings') return <RatingsPage />
    if (hash === '#/notifications') return <NotificationsPage />
    if (incidents) return <IncidentsPage replay={replay} />
    if (hash === '#/assignments') return <AssignmentsPage />
    if (hash === '#/contacts') return <AddressBookPage />
    if (hash === '#/orders') return <OrdersPage />
    if (hash === '#/territories') return <TerritoriesPage />
    if (hash === '#/avoidance-zones') return <AvoidanceZonesPage />
    if (hash === '#/profiles') return <ProfilesPage />
    if (hash === '#/service-rules') return <ServiceRulesPage />
    if (hash === '#/templates') return <TemplatesPage />
    return hash === '#/team' ? <TeamPage /> : <RoutesListPage />
  }
  return <StoreProvider>{page()}</StoreProvider>
}
