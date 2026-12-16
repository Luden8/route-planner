import { ArrowLeft, Copy, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { MAX_PROFILES, blankProfile, profileAsRoute, useStore, type Profile } from '@/entities/route'
import { SettingsDrawer } from '@/features/edit-route-settings'
import { formatTime } from '@/shared/lib'
import { Button, Modal, cx } from '@/shared/ui'

type Open = { kind: 'edit'; profile: Profile; name: string | null } | { kind: 'remove'; name: string }

const action = 'rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent'

/**
 * Route settings kept under a name. A new route can start from one: it gets a copy of the
 * settings, and later changes to the profile leave the routes made from it as they are.
 */
export function ProfilesPage() {
  const store = useStore()
  const { profiles, defaultProfile } = store.directory
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => setOpen(null)
  const full = profiles.length >= MAX_PROFILES

  const copyOf = (p: Profile): Profile => {
    let name = `${p.name} copy`
    for (let n = 2; profiles.some((q) => q.name === name); n++) name = `${p.name} copy ${n}`
    return { ...p, name }
  }

  return (
    <main className="h-screen overflow-auto bg-slate-100 p-6 text-sm text-slate-700">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <a href="#/routes" aria-label="Back to routes" className="rounded p-1.5 hover:bg-white"><ArrowLeft className="size-5" /></a>
        <h1 className="text-2xl font-semibold text-slate-900">Optimization Profiles</h1>
        <span className="text-slate-500">{profiles.length} profiles</span>
        <Button variant="primary" className="ml-auto" disabled={full} title={full ? `At most ${MAX_PROFILES} profiles` : undefined} onClick={() => setOpen({ kind: 'edit', profile: blankProfile(), name: null })}>
          <Plus className="size-4" />Create New Profile
        </Button>
      </header>

      <section aria-label="Profiles" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        {profiles.length === 0 ? (
          <p className="text-slate-500">There are no profiles. A profile keeps route settings under a name, to start new routes from; the first one becomes the default.</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-200 text-left">
                <th scope="col" className="py-1">Name</th>
                <th scope="col" className="px-2">Route Name Prefix</th>
                <th scope="col" className="px-2">Start Time</th>
                <th scope="col" className="px-2">Route End</th>
                <th className="w-40" />
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => {
                const isDefault = p.name === defaultProfile
                const only = profiles.length === 1
                return (
                  <tr key={p.name} className="border-b border-slate-100">
                    <th scope="row" className="py-1.5 text-left font-medium text-slate-900">
                      {p.name}
                      {isDefault && <span className="ml-2 rounded bg-brand-50 px-1.5 py-0.5 text-xs font-medium text-brand-800">Default</span>}
                    </th>
                    <td className="px-2">{p.routePrefix || '–'}</td>
                    <td className="px-2">{formatTime(p.startMinutes)}</td>
                    <td className="px-2">{p.settings.roundTrip ? 'Round trip' : p.settings.lockLast ? 'Last address' : 'Any address'}</td>
                    <td className="text-right whitespace-nowrap">
                      <button type="button" aria-label={`Edit ${p.name}`} title="Edit" className={action} onClick={() => setOpen({ kind: 'edit', profile: p, name: p.name })}><Pencil className="size-4" /></button>
                      <button type="button" aria-label={`Duplicate ${p.name}`} title={full ? `At most ${MAX_PROFILES} profiles` : 'Duplicate'} disabled={full} className={action} onClick={() => store.addProfile(copyOf(p))}><Copy className="size-4" /></button>
                      <button type="button" aria-label={`Set ${p.name} as default`} title="Set as default" disabled={isDefault} className={cx(action)} onClick={() => store.setDefaultProfile(p.name)}><Star className="size-4" /></button>
                      <button
                        type="button"
                        aria-label={`Delete ${p.name}`}
                        title={isDefault && !only ? 'The default profile cannot be deleted: make another one the default first' : 'Delete'}
                        disabled={isDefault && !only}
                        className={action}
                        onClick={() => setOpen({ kind: 'remove', name: p.name })}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>

      {open?.kind === 'edit' && (
        <SettingsDrawer
          route={profileAsRoute(open.profile, store.today)}
          prefix={open.profile.routePrefix}
          onClose={close}
          onSave={(patch, routePrefix) => {
            const profile: Profile = {
              name: patch.name ?? open.profile.name,
              routePrefix,
              startMinutes: patch.startMinutes ?? open.profile.startMinutes,
              facility: patch.facility ?? '',
              driver: patch.driver ?? '',
              vehicle: patch.vehicle ?? '',
              settings: patch.settings ?? open.profile.settings,
            }
            if (open.name === null) store.addProfile(profile)
            else store.saveProfile(open.name, profile)
          }}
        />
      )}
      {open?.kind === 'remove' && (
        <Modal
          title="Delete Profile"
          submitLabel="Delete"
          onClose={close}
          onSubmit={() => {
            store.removeProfile(open.name)
            close()
          }}
        >
          <p>Delete “{open.name}”? The routes made from it keep their settings.</p>
        </Modal>
      )}
    </main>
  )
}
