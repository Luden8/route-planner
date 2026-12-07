import { X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useStore } from '@/entities/route'
import { session, type Account } from '@/entities/session'
import { Button, Field, inputClass } from '@/shared/ui'

/** Who can log in: dispatchers to the office, drivers to their routes on a phone. */
export function Accounts() {
  const { directory } = useStore()
  const [users, setUsers] = useState<Account[]>([])
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<Account['role']>('driver')
  const [driver, setDriver] = useState('')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')

  const load = useCallback(() => session.users().then(setUsers, (e: Error) => setError(e.message)), [])
  useEffect(() => {
    void load()
  }, [load])

  const act = (change: Promise<void>, done?: () => void) =>
    void change.then(
      () => {
        setError(null)
        done?.()
        return load()
      },
      (e: Error) => setError(e.message),
    )
  const name = login.trim().toLowerCase()
  const existing = users.find((u) => u.login === name)
  const ready = name !== '' && (existing || password.length >= 8) && (role === 'dispatcher' || driver !== '')

  return (
    <section aria-label="Accounts" className="mb-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-2 font-semibold text-slate-900">Accounts</h2>
      <ul>
        {users.map((u) => (
          <li key={u.login} className="flex items-center gap-3 border-b border-slate-100 py-1">
            <b className="w-48 truncate">{u.login}</b>
            <span className="mr-auto text-slate-500">{u.role === 'driver' ? `Drives as ${u.driver}` : 'Dispatcher'}</span>
            <button
              type="button"
              aria-label={`Remove account ${u.login}`}
              onClick={() => act(session.removeUser(u.login))}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ready) return
          act(session.saveUser(name, { role, driver: role === 'driver' ? driver : undefined, password: password || undefined }), () => {
            setLogin('')
            setPassword('')
          })
        }}
      >
        <Field label="Kind">
          <select className={inputClass} value={role} onChange={(e) => setRole(e.target.value as Account['role'])}>
            <option value="driver">Driver</option>
            <option value="dispatcher">Dispatcher</option>
          </select>
        </Field>
        {role === 'driver' && (
          <Field label="Drives as">
            <select className={inputClass} value={driver} onChange={(e) => setDriver(e.target.value)}>
              <option value="">Choose…</option>
              {directory.drivers.map((d) => <option key={d}>{d}</option>)}
            </select>
          </Field>
        )}
        <Field label="Login"><input autoCapitalize="none" autoComplete="off" maxLength={100} className={inputClass} value={login} onChange={(e) => setLogin(e.target.value)} /></Field>
        <Field label={existing ? 'New password (empty keeps it)' : 'Password, 8 or more'}>
          <input type="password" autoComplete="new-password" maxLength={200} className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" disabled={!ready}>{existing ? 'Change account' : 'Add account'}</Button>
      </form>
      {error && <p role="alert" className="mt-2 text-red-700">{error}.</p>}
    </section>
  )
}
