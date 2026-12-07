import { ChevronDown, X } from 'lucide-react'
import type { ReactNode } from 'react'

export function SidePanel({ title, icon, actions, onClose, children }: {
  title: string
  icon: ReactNode
  actions?: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  return (
    <section
      aria-label={title}
      className="absolute inset-y-0 right-0 z-20 flex w-80 shrink-0 flex-col border-r border-slate-200 bg-white shadow-xl lg:static lg:w-96 lg:shadow-none"
    >
      <header className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
        {icon}
        <h2 className="mr-auto text-base font-semibold text-slate-900">{title}</h2>
        {actions}
        <button type="button" aria-label="Close panel" onClick={onClose} className="rounded p-1 hover:bg-slate-100">
          <X className="size-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details open className="group border-b border-slate-200 px-4 py-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-base text-slate-900">
        <ChevronDown className="size-4 -rotate-90 transition-transform group-open:rotate-0" />
        {title}
      </summary>
      <div className="mt-3 space-y-2">{children}</div>
    </details>
  )
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid grid-cols-[8rem_1fr] items-center gap-2">
      <span className="text-slate-500">{label}</span>
      {children}
    </label>
  )
}
