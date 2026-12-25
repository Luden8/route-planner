import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { cx } from '@/shared/ui'
import { History } from './History'
import { Templates } from './Templates'
import { TrackingSettings } from './TrackingSettings'

const TABS = { templates: 'Notifications', history: 'Notification History', tracking: 'Tracking Page' } as const

/** What the customers of the stops are told about their stop, and what was written for them. */
export function NotificationsPage() {
  const [tab, setTab] = useState<keyof typeof TABS>('templates')
  return (
    <main className="h-screen overflow-auto bg-slate-100 p-6 text-sm text-slate-700">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Customer Notifications</h1>
        <div role="tablist" aria-label="Section" className="ml-4 inline-flex rounded-md bg-white p-0.5 shadow-sm">
          {(Object.entries(TABS) as [keyof typeof TABS, string][]).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={cx('rounded px-3 py-1.5 font-medium', tab === key ? 'bg-brand-800 text-white' : 'hover:bg-slate-100')}>
              {label}
            </button>
          ))}
        </div>
      </header>
      {tab !== 'tracking' && (
        <p className="mb-4 max-w-3xl text-slate-500">
          Messages are written down for each stop as its route goes on; none is handed to a provider of SMS or email yet, so the history shows what customers would be told.
        </p>
      )}
      {tab === 'tracking' && <p className="mb-4 max-w-3xl text-slate-500">The page where a customer follows an order by its tracking number. It needs no login.</p>}
      {tab === 'templates' ? <Templates /> : tab === 'history' ? <History /> : <TrackingSettings />}
    </main>
  )
}
