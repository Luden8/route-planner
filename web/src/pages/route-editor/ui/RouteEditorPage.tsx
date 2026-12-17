import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { api, scheduleOf, useStore, type Route } from '@/entities/route'
import { InsertDestinationDialog } from '@/features/add-destination'
import { MetricColumnsDrawer, useMetricLayout } from '@/features/choose-metrics'
import { useDestinationActions } from '@/features/destination-actions'
import { DynamicInsertDialog } from '@/features/dynamic-insert'
import { DestinationPanel } from '@/features/edit-destination'
import { ImportDialog } from '@/features/import-addresses'
import { SettingsDrawer } from '@/features/edit-route-settings'
import { RouteDialog, type DialogState } from '@/features/manage-routes'
import { RemoveDestinationsDialog } from '@/features/remove-destinations'
import { useOrderHistory } from '@/features/reorder-destinations'
import { formatDuration, openRoute } from '@/shared/lib'
import { RouteHeader } from '@/widgets/route-header'
import { RouteInfoPanel } from '@/widgets/route-info'
import { MapControls, NO_TRACKING, RouteMap, type MapHandle } from '@/widgets/route-map'
import { RoutePropertiesPanel } from '@/widgets/route-properties'
import { StopList } from '@/widgets/stop-list'

/** The panel next to the destination list. */
type Panel = { kind: 'stop'; id: number } | { kind: 'properties' } | null

export function RouteEditorPage({ id }: { id: string }) {
  const route = useStore().routes.find((r) => r.id === id)
  if (!route) {
    return (
      <main className="grid h-screen place-items-center text-slate-600">
        <div className="text-center">
          <p className="mb-3">Route not found.</p>
          <a href="#/routes" className="text-brand-600 underline">Back to routes</a>
        </div>
      </main>
    )
  }
  return <Editor key={route.id} route={route} />
}

function Editor({ route }: { route: Route }) {
  const store = useStore()
  const [panel, setPanel] = useState<Panel>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [metricLayout, setMetricLayout] = useMetricLayout()
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** What the next point picked on the map is for. */
  const [picking, setPicking] = useState<'here' | 'dynamic' | null>(null)
  const [wanted, setWanted] = useState<{ lat: number; lng: number } | null>(null)
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null)
  const [removing, setRemoving] = useState<number[] | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [showList, setShowList] = useState(true)
  const [importing, setImporting] = useState(false)
  const [tracking, setTracking] = useState(NO_TRACKING)
  /** The stop last dragged to a new place, and where it was. */
  const [relocated, setRelocated] = useState<{ id: number; alias: string; lat: number; lng: number } | null>(null)
  const map = useRef<MapHandle>(null)
  const schedule = useMemo(() => scheduleOf(route), [route])
  const history = useOrderHistory(route)

  const selectedId = panel?.kind === 'stop' ? panel.id : null
  const selected = route.destinations.find((d) => d.id === selectedId)
  const at = selected ? route.destinations.indexOf(selected) : -1
  const selectStop = (stopId: number) => setPanel({ kind: 'stop', id: stopId })
  // Another route may take the address even when this one is locked.
  const pickingNow = picking === 'dynamic' || (picking === 'here' && !route.locked)
  const reorder = (action: () => void) => {
    history.record()
    action()
  }
  const move = (from: number, to: number) => {
    if (from !== to) reorder(() => store.moveStop(route.id, from, to))
  }
  const destinationActions = useDestinationActions(route, { onMove: move, onRemove: setRemoving })

  return (
    <main className="flex h-screen flex-col bg-white text-sm text-slate-700">
      <RouteHeader
        route={route}
        listShown={showList}
        infoShown={infoOpen}
        onToggleList={() => setShowList((v) => !v)}
        onToggleInfo={() => setInfoOpen((v) => !v)}
        onProperties={() => setPanel({ kind: 'properties' })}
        onFit={() => map.current?.fit()}
        onOpenSettings={() => setSettingsOpen(true)}
        onPickDestination={() => setPicking('here')}
        onDynamicInsert={() => setPicking('dynamic')}
        onImport={() => setImporting(true)}
        onOptimize={() => reorder(() => store.optimize(route.id))}
        onReverse={() => reorder(() => store.reverseStops(route.id))}
        onDialog={setDialog}
      />

      <div className="relative flex min-h-0 flex-1">
        {showList && (
          <aside className="flex w-80 shrink-0 flex-col border-r border-slate-200 lg:w-96">
            <button type="button" onClick={() => setPanel({ kind: 'properties' })} className="flex items-center justify-between bg-brand-50 px-4 py-2.5 text-left hover:bg-blue-100">
              <span>
                <span className="block font-semibold text-slate-900">Route</span>
                {route.destinations.length - 1} Destinations • Planned Duration: {formatDuration(schedule.durationMin)}
              </span>
              <ChevronRight className="size-4" />
            </button>
            <StopList
              destinations={route.destinations}
              schedule={schedule}
              selectedId={selectedId}
              onSelect={selectStop}
              lockLast={route.settings.lockLast}
              bundleBy={route.settings.bundleBy}
              readOnly={route.locked}
              onMove={move}
              onRemove={setRemoving}
              onMenu={destinationActions.openMenu}
            />
          </aside>
        )}

        {panel?.kind === 'stop' && selected && (
          <DestinationPanel
            key={selected.id}
            destination={selected}
            visit={{ arrival: schedule.arrivals[at], departure: schedule.departures[at], wait: schedule.waits[at], service: schedule.service[at], late: schedule.late[at] }}
            settings={route.settings}
            readOnly={route.locked}
            onClose={() => setPanel(null)}
            onChange={(patch) => store.editStop(route.id, selected.id, patch)}
            onStatus={(status, times) => store.setVisitStatus(route.id, selected.id, status, times)}
            onAddNote={(text) => store.addNote(route.id, selected.id, text)}
            onRemoveNote={(noteId) => store.removeNote(route.id, selected.id, noteId)}
            pictureUrl={(proofId) => api.pictureUrl(route.id, proofId)}
            onRemoveProof={(proofId) => store.removeProof(route.id, proofId)}
          />
        )}
        {panel?.kind === 'properties' && <RoutePropertiesPanel route={route} onClose={() => setPanel(null)} onDialog={setDialog} />}

        <div className="relative min-w-0 flex-1">
          <RouteMap
            ref={map}
            route={route}
            selectedId={selectedId}
            picking={pickingNow}
            tracking={tracking}
            onResequence={move}
            onRelocate={(stopId, to) => {
              const stop = route.destinations.find((d) => d.id === stopId)
              if (!stop) return
              setRelocated({ id: stop.id, alias: stop.alias, lat: stop.lat, lng: stop.lng })
              store.editStop(route.id, stopId, to)
            }}
            onSelect={selectStop}
            onPick={(picked) => {
              if (picking === 'dynamic') setWanted(picked)
              else setPoint(picked)
              setPicking(null)
            }}
          />
          <MapControls map={map} picking={pickingNow} onCancelPick={() => setPicking(null)} onOpenSettings={() => setSettingsOpen(true)} history={history} tracking={tracking} onTracking={setTracking} />
          {relocated && (
            <div role="status" className="absolute top-3 left-16 flex items-center gap-3 rounded-md bg-white px-3 py-2 shadow-lg">
              “{relocated.alias}” moved
              <button
                type="button"
                className="font-semibold text-brand-600 hover:underline"
                onClick={() => {
                  store.editStop(route.id, relocated.id, { lat: relocated.lat, lng: relocated.lng })
                  setRelocated(null)
                }}
              >
                Undo
              </button>
              <button type="button" aria-label="Dismiss" onClick={() => setRelocated(null)}><X className="size-4" /></button>
            </div>
          )}
          <button
            type="button"
            aria-label="Toggle route info"
            aria-pressed={infoOpen}
            onClick={() => setInfoOpen((v) => !v)}
            className="absolute top-1/2 right-0 -translate-y-1/2 rounded-l-md bg-white py-4 shadow-md hover:bg-slate-100"
          >
            {infoOpen ? <ChevronRight className="size-5" /> : <ChevronLeft className="size-5" />}
          </button>
        </div>

        {infoOpen && <RouteInfoPanel route={route} layout={metricLayout} onChooseColumns={() => setColumnsOpen(true)} onClose={() => setInfoOpen(false)} />}
      </div>

      {destinationActions.layer}
      {columnsOpen && <MetricColumnsDrawer layout={metricLayout} onApply={setMetricLayout} onClose={() => setColumnsOpen(false)} />}
      {settingsOpen && <SettingsDrawer route={route} onClose={() => setSettingsOpen(false)} onSave={(patch) => store.update(route.id, patch)} />}
      {dialog && <RouteDialog state={dialog} onClose={() => setDialog(null)} onCreated={openRoute} onRemoved={() => {}} />}
      {point && (
        <InsertDestinationDialog routeId={route.id} point={point} index={route.destinations.length} onClose={() => setPoint(null)} onAdded={selectStop} />
      )}
      {importing && <ImportDialog route={route} onClose={() => setImporting(false)} onDone={() => map.current?.fit()} />}
      {wanted && (
        <DynamicInsertDialog
          date={route.date}
          point={wanted}
          onClose={() => setWanted(null)}
          onAdded={(routeId, stopId) => (routeId === route.id ? selectStop(stopId) : openRoute(routeId))}
        />
      )}
      {removing && (
        <RemoveDestinationsDialog
          routeId={route.id}
          stopIds={removing}
          onClose={() => setRemoving(null)}
          onRemoved={() => selectedId && removing.includes(selectedId) && setPanel(null)}
        />
      )}
    </main>
  )
}
