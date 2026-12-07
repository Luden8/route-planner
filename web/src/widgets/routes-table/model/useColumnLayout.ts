import { useState } from 'react'
import { DEFAULT_LAYOUT, type ColumnLayout } from './columns'

const KEY = 'route-columns'

/** Order and widths of the columns, remembered in this browser. */
export function useColumnLayout(): [ColumnLayout, (layout: ColumnLayout) => void] {
  const [layout, setLayout] = useState<ColumnLayout>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ColumnLayout | null
      return saved && Array.isArray(saved.order) && typeof saved.widths === 'object' && saved.widths ? saved : DEFAULT_LAYOUT
    } catch {
      return DEFAULT_LAYOUT
    }
  })
  return [
    layout,
    (next) => {
      setLayout(next)
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // Private mode: the choice lasts until the page is closed.
      }
    },
  ]
}
