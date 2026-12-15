import { useState } from 'react'
import { metersBetween, type LatLng, type Shape } from '@/entities/route'

export type DrawMode = 'polygon' | 'rectangle' | 'circle'

export interface Draft {
  mode: DrawMode
  points: LatLng[]
}

/**
 * Drawing an area on a map by clicks. A polygon is finished with a button, a rectangle by its
 * second corner, a circle by a point of its edge. `onFinish` gets the shape.
 */
export function useDrawing(onFinish: (shape: Shape) => void) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const finish = (shape: Shape) => {
    setDraft(null)
    onFinish(shape)
  }
  const pick = (at: LatLng) => {
    if (!draft) return
    const points = [...draft.points, at]
    if (draft.mode === 'polygon' || points.length < 2) return setDraft({ ...draft, points })
    const [a, b] = points
    if (draft.mode === 'rectangle') {
      if (a.lat !== b.lat && a.lng !== b.lng) finish({ type: 'rectangle', points })
    } else {
      const radius = Math.round(metersBetween(a, b))
      if (radius > 0) finish({ type: 'circle', points: [a], radius })
    }
  }
  return { draft, setDraft, pick, finish }
}
