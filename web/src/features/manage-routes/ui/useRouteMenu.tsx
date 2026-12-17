import { Ban, Building2, CalendarClock, CheckCircle2, Clock, Coffee, Contact, Copy, Download, FileText, Map as MapIcon, MapPinPlus, Pencil, Printer, Repeat, Share2, SquareArrowOutUpRight, Trash2, Truck, User } from 'lucide-react'
import { LOCKED, STOP_TYPE_LABELS, VISIT_LABELS, dispatchBlocker, formatWindows, scheduleOf, useStore, type Route } from '@/entities/route'
import { downloadCsv, formatTime, openManifest, openRoute } from '@/shared/lib'
import type { MenuEntry } from '@/shared/ui'
import type { DialogState } from './RouteDialog'

/** The destinations of a route in visit order. */
export function exportRoute(route: Route) {
  const { arrivals } = scheduleOf(route)
  downloadCsv(route.name, [
    ['#', 'Alias', 'Address', 'Lat', 'Lng', 'Type', 'Arrival', 'Time Windows', 'Status', 'Notes', 'Order ID'],
    ...route.destinations.map((d, i) => [i, d.alias, d.address, d.lat, d.lng, STOP_TYPE_LABELS[d.stopType], formatTime(arrivals[i]), formatWindows(d.timeWindows), d.isDepot ? '' : VISIT_LABELS[d.visitStatus], d.notes.map((n) => n.text).join(' | '), d.orderNo]),
  ])
}

/** Actions of one route, as in the row menu of the list. */
export function useRouteMenu(onDialog: (dialog: DialogState) => void, onShowOnMap?: (id: string) => void) {
  const store = useStore()
  return (r: Route): MenuEntry[] => {
    const lock = { disabled: r.locked, hint: r.locked ? LOCKED : undefined }
    const blocker = dispatchBlocker(r)
    const dialog = (kind: DialogState['kind']) => () => onDialog({ kind, ids: [r.id] })
    return [
      { label: 'Edit Route', icon: <SquareArrowOutUpRight className="size-4" />, onSelect: () => openRoute(r.id) },
      'separator',
      { label: 'Rename', icon: <Pencil className="size-4" />, onSelect: dialog('rename'), ...lock },
      { label: 'Assign User', icon: <User className="size-4" />, onSelect: dialog('driver'), ...lock },
      { label: 'Assign Vehicle', icon: <Truck className="size-4" />, onSelect: dialog('vehicle'), ...lock },
      { label: 'Assign Facility', icon: <Building2 className="size-4" />, onSelect: dialog('facility') },
      { label: 'Assign Contract', icon: <FileText className="size-4" />, onSelect: dialog('contract') },
      { label: 'Assign Customer', icon: <Contact className="size-4" />, onSelect: dialog('customer') },
      { label: 'Insert Address', icon: <MapPinPlus className="size-4" />, onSelect: dialog('address'), ...lock },
      { label: 'Insert Breaks', icon: <Coffee className="size-4" />, onSelect: dialog('breaks'), ...lock },
      { label: 'Change Start Time', icon: <Clock className="size-4" />, onSelect: dialog('schedule'), ...lock },
      r.dispatchedAt
        ? { label: 'Cancel Dispatch', icon: <Ban className="size-4" />, onSelect: () => store.cancelDispatch(r.id) }
        : { label: 'Dispatch', icon: <CheckCircle2 className="size-4" />, onSelect: () => store.dispatch([r.id]), disabled: !!blocker, hint: blocker ?? undefined },
      'separator',
      { label: 'Duplicate', icon: <Copy className="size-4" />, onSelect: () => store.duplicate([r.id]) },
      { label: 'Create Recurring Schedule', icon: <Repeat className="size-4" />, onSelect: dialog('repeat') },
      { label: 'Create Route Template', icon: <CalendarClock className="size-4" />, onSelect: dialog('template') },
      { label: 'Export CSV', icon: <Download className="size-4" />, onSelect: () => exportRoute(r) },
      ...(onShowOnMap ? [{ label: 'View on Map', icon: <MapIcon className="size-4" />, onSelect: () => onShowOnMap(r.id) }] : []),
      { label: 'View Manifest', icon: <Printer className="size-4" />, onSelect: () => openManifest([r.id]) },
      { label: 'Share', icon: <Share2 className="size-4" />, onSelect: dialog('share') },
      'separator',
      { label: 'Remove Route', icon: <Trash2 className="size-4" />, onSelect: dialog('remove'), ...lock },
    ]
  }
}
