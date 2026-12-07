import { useMemo, type Ref } from 'react'
import { VISIT_COLORS, isReported, type Destination } from '@/entities/route'
import { MapView, type MapHandle, type MapTrack } from '@/shared/map'

const COLORS = { selected: '#2c3a93', pending: '#f97316', line: '#2f6fd6' }

export function RouteMap({ ref, destinations, roundTrip, selectedId, picking, onSelect, onPick }: {
  ref: Ref<MapHandle>
  destinations: Destination[]
  roundTrip: boolean
  selectedId: number | null
  picking: boolean
  onSelect: (id: number) => void
  onPick: (point: { lat: number; lng: number }) => void
}) {
  const tracks = useMemo<MapTrack[]>(
    () => [
      {
        key: 'route',
        color: COLORS.line,
        line: roundTrip && destinations.length > 1 ? [...destinations, destinations[0]] : destinations,
        pins: destinations.map((d, i) => ({
          key: String(d.id),
          lat: d.lat,
          lng: d.lng,
          text: d.isDepot ? undefined : String(i),
          label: d.alias,
          color: d.id === selectedId ? COLORS.selected : isReported(d) ? VISIT_COLORS[d.visitStatus] : COLORS.pending,
          raised: d.id === selectedId,
        })),
      },
    ],
    [destinations, roundTrip, selectedId],
  )
  return <MapView ref={ref} tracks={tracks} picking={picking} onPin={(key) => onSelect(Number(key))} onPick={onPick} />
}
