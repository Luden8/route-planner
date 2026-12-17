import { Check, ChevronDown, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

type Variant = 'primary' | 'outline' | 'ghost'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-go-500 text-white hover:bg-go-600',
  outline: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
  ghost: 'text-slate-700 hover:bg-slate-100',
}

export function Button({ variant = 'outline', className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40',
        VARIANTS[variant],
        className,
      )}
    />
  )
}

/** Popover that closes on outside click and Escape. */
export function Popover({
  trigger,
  children,
  align = 'left',
  className,
}: {
  trigger: (open: boolean, toggle: () => void) => ReactNode
  children: (close: () => void) => ReactNode
  align?: 'left' | 'right'
  className?: string
}) {
  const [position, setPosition] = useState<{ top: number; left?: number; right?: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const open = position !== null
  const close = () => setPosition(null)

  // Fixed positioning keeps menus from being clipped by scrolling containers.
  const toggle = () => {
    if (open) return close()
    const box = ref.current!.getBoundingClientRect()
    setPosition(
      align === 'left'
        ? { top: box.bottom + 4, left: box.left }
        : { top: box.bottom + 4, right: window.innerWidth - box.right },
    )
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    const onScroll = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  // Menus opened near the bottom edge move up so that they stay on screen.
  useEffect(() => {
    const box = panel.current?.getBoundingClientRect()
    if (position && box && box.bottom > window.innerHeight - 8) {
      const top = Math.max(8, window.innerHeight - box.height - 8)
      if (top < position.top) setPosition({ ...position, top })
    }
  }, [position])

  return (
    <div ref={ref} className="inline-block">
      {trigger(open, toggle)}
      {position && (
        <div
          ref={panel}
          style={position}
          className={cx(
            'fixed z-40 max-h-[calc(100vh-1rem)] min-w-52 overflow-auto rounded-md border border-slate-200 bg-white py-1 text-left text-sm font-normal text-slate-700 shadow-xl',
            className,
          )}
        >
          {children(close)}
        </div>
      )}
    </div>
  )
}

export type MenuEntry =
  | 'separator'
  | { label: string; icon?: ReactNode; onSelect: () => void; checked?: boolean; disabled?: boolean; hint?: string }

export function MenuList({ items, close }: { items: MenuEntry[]; close: () => void }) {
  return (
    <>
      {items.map((item, i) =>
        item === 'separator' ? (
          <div key={i} className="my-1 border-t border-slate-100" />
        ) : (
          <button
            key={item.label}
            type="button"
            disabled={item.disabled}
            title={item.hint}
            onClick={() => {
              close()
              item.onSelect()
            }}
            className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent"
          >
            {item.checked !== undefined && <Check className={cx('size-4 text-brand-800', !item.checked && 'invisible')} />}
            {item.icon}
            <span className={cx(item.checked && 'font-medium text-brand-800')}>{item.label}</span>
          </button>
        ),
      )}
    </>
  )
}

export function Menu({
  label,
  items,
  align,
  className,
  caret = true,
}: {
  label: ReactNode
  items: MenuEntry[]
  align?: 'left' | 'right'
  className?: string
  caret?: boolean
}) {
  return (
    <Popover
      align={align}
      trigger={(open, toggle) => (
        <button
          type="button"
          aria-expanded={open}
          onClick={toggle}
          className={cx('inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm hover:bg-slate-100', open && 'bg-slate-100', className)}
        >
          {label}
          {caret && <ChevronDown className="size-3.5" />}
        </button>
      )}
    >
      {(close) => <MenuList items={items} close={close} />}
    </Popover>
  )
}

/** A menu at the pointer, for a right click or a "more" button. */
export function ContextMenu({ at, items, onClose }: { at: { x: number; y: number }; items: MenuEntry[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState(at)
  useEscape(onClose)
  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose()
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])
  // Keep the whole menu on screen.
  useLayoutEffect(() => {
    const box = ref.current!.getBoundingClientRect()
    setPosition({ x: Math.max(8, Math.min(at.x, window.innerWidth - box.width - 8)), y: Math.max(8, Math.min(at.y, window.innerHeight - box.height - 8)) })
  }, [at])
  return (
    <div ref={ref} role="menu" style={{ left: position.x, top: position.y }} className="fixed z-50 min-w-60 rounded-md border border-slate-200 bg-white py-1 text-sm text-slate-700 shadow-xl">
      <MenuList items={items} close={onClose} />
    </div>
  )
}

/** A wide panel that slides over the page from the right. */
export function Drawer({ title, onClose, footer, width = 'max-w-3xl', children }: {
  title: string
  onClose: () => void
  footer: ReactNode
  width?: string
  children: ReactNode
}) {
  useEscape(onClose)
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div role="dialog" aria-label={title} className={cx('flex w-full flex-col bg-white shadow-2xl', width)}>
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="text-2xl text-slate-900">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 hover:bg-slate-100">
            <X className="size-5" />
          </button>
        </header>
        <div className="flex min-h-0 flex-1">{children}</div>
        <footer className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</footer>
      </div>
    </div>
  )
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
}

export function Modal({ title, onClose, onSubmit, submitLabel = 'Save', submitDisabled, wide, children }: {
  title: string
  onClose: () => void
  onSubmit: () => void
  submitLabel?: string
  submitDisabled?: boolean
  wide?: boolean
  children: ReactNode
}) {
  useEscape(onClose)
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4">
      <form
        role="dialog"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        className={cx('max-h-[92vh] w-full overflow-auto rounded-lg bg-white shadow-2xl', wide ? 'max-w-3xl' : 'max-w-md')}
      >
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 hover:bg-slate-100">
            <X className="size-5" />
          </button>
        </header>
        <div className="space-y-3 px-5 py-4">{children}</div>
        <footer className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={submitDisabled}>{submitLabel}</Button>
        </footer>
      </form>
    </div>
  )
}

export const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20 read-only:bg-slate-50'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  )
}

export function Select({ value, options, onChange, empty, disabled, required, label }: {
  /** Accessible name, when no visible label wraps the control. */
  label?: string
  value: string | null
  options: string[]
  onChange: (v: string | null) => void
  empty: string
  disabled?: boolean
  /** The value cannot be cleared. */
  required?: boolean
}) {
  return (
    <select aria-label={label} className={cx(inputClass, 'disabled:bg-slate-50 disabled:text-slate-400')} disabled={disabled} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="" disabled={required}>{empty}</option>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-brand-800' : 'bg-slate-300')}
    >
      <span className={cx('absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform', checked && 'translate-x-4')} />
    </button>
  )
}

export function Bar({ value, color = 'bg-go-500', className = 'w-24' }: { value: number; color?: string; className?: string }) {
  return (
    <span className={cx('inline-block h-2 overflow-hidden rounded-full bg-slate-200', className)}>
      <span className={cx('block h-full rounded-full', color)} style={{ width: `${Math.min(100, value)}%` }} />
    </span>
  )
}
