import { useState, type DragEvent, type KeyboardEvent } from 'react'

/** The list with `from` put where `to` is. */
export function moveTo<T>(list: T[], from: T, to: T): T[] {
  const a = list.indexOf(from)
  const b = list.indexOf(to)
  if (a < 0 || b < 0 || a === b) return list
  const next = list.slice()
  next.splice(a, 1)
  next.splice(b, 0, from)
  return next
}

/**
 * Reordering by dragging. `item` gives the props of one draggable element, `keys` moves the
 * same element with the arrow keys of its handle.
 */
export function useDragSort<T>(list: T[], onChange: (list: T[]) => void) {
  const [dragged, setDragged] = useState<T | null>(null)
  const [over, setOver] = useState<T | null>(null)
  const end = () => {
    setDragged(null)
    setOver(null)
  }
  return {
    item: (key: T) => ({
      draggable: true,
      'data-over': (over === key && dragged !== key) || undefined,
      onDragStart: (e: DragEvent) => {
        e.stopPropagation()
        // Firefox starts a drag only with data on it.
        e.dataTransfer.setData('text/plain', String(key))
        setDragged(key)
      },
      onDragOver: (e: DragEvent) => {
        if (dragged === null || !list.includes(dragged)) return
        e.preventDefault()
        e.stopPropagation()
        setOver(key)
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (dragged !== null) onChange(moveTo(list, dragged, key))
        end()
      },
      onDragEnd: end,
    }),
    keys: (key: T, direction: 'vertical' | 'horizontal' = 'vertical') => ({
      onKeyDown: (e: KeyboardEvent) => {
        const [back, forth] = direction === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
        const step = e.key === back ? -1 : e.key === forth ? 1 : 0
        const to = list[list.indexOf(key) + step]
        if (!step || to === undefined) return
        e.preventDefault()
        onChange(moveTo(list, key, to))
      },
    }),
  }
}
