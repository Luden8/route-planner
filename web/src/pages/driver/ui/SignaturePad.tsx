import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Button, Field, inputClass } from '@/shared/ui'

/** Where the person who takes the delivery writes with a finger. */
export function SignaturePad({ name: suggested, onSave, onCancel }: { name: string; onSave: (picture: Blob, by: string) => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const [drawn, setDrawn] = useState(false)
  const [by, setBy] = useState(suggested)

  const clear = () => {
    const c = canvas.current!
    const context = c.getContext('2d')!
    // White behind, so that the picture reads anywhere.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, c.width, c.height)
    setDrawn(false)
  }
  useEffect(() => {
    const c = canvas.current!
    // As many pixels as the screen has, or the line comes out blurred.
    c.width = c.clientWidth * devicePixelRatio
    c.height = c.clientHeight * devicePixelRatio
    clear()
  }, [])

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return [(e.clientX - box.left) * devicePixelRatio, (e.clientY - box.top) * devicePixelRatio] as const
  }

  return (
    <div role="group" aria-label="Signature" className="space-y-2">
      <canvas
        ref={canvas}
        aria-label="Sign here"
        className="h-40 w-full touch-none rounded-lg border-2 border-dashed border-slate-300 bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drawing.current = true
          const context = e.currentTarget.getContext('2d')!
          context.beginPath()
          context.moveTo(...point(e))
          context.lineWidth = 2.5 * devicePixelRatio
          context.lineCap = context.lineJoin = 'round'
          context.strokeStyle = '#0f172a'
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return
          const context = e.currentTarget.getContext('2d')!
          context.lineTo(...point(e))
          context.stroke()
          setDrawn(true)
        }}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
      />
      <Field label="Received by">
        <input maxLength={200} className={`${inputClass} text-base`} value={by} onChange={(e) => setBy(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button className="flex-1 justify-center py-2" onClick={onCancel}>Cancel</Button>
        <Button className="flex-1 justify-center py-2" onClick={clear}>Clear</Button>
        <Button
          variant="primary"
          className="flex-1 justify-center py-2"
          disabled={!drawn || !by.trim()}
          onClick={() => canvas.current!.toBlob((picture) => picture && onSave(picture, by.trim()), 'image/png')}
        >
          Save
        </Button>
      </div>
    </div>
  )
}
