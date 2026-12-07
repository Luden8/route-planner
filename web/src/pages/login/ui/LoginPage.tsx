import { useState } from 'react'
import { session, type Account } from '@/entities/session'
import { Button, Field, inputClass } from '@/shared/ui'

export function LoginPage({ onLogin }: { onLogin: (account: Account) => void }) {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-100 p-4 text-sm text-slate-700">
      <form
        className="w-full max-w-sm space-y-3 rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault()
          setBusy(true)
          setError(null)
          session.login(login, password).then(onLogin, (reason: Error) => {
            setError(reason.message)
            setPassword('')
            setBusy(false)
          })
        }}
      >
        <h1 className="text-xl font-semibold text-slate-900">Route Planner</h1>
        {/* 16px text keeps phones from zooming in on the field. */}
        <Field label="Login">
          <input autoFocus required autoCapitalize="none" autoCorrect="off" autoComplete="username" className={`${inputClass} py-2 text-base`} value={login} onChange={(e) => setLogin(e.target.value)} />
        </Field>
        <Field label="Password">
          <input required type="password" autoComplete="current-password" className={`${inputClass} py-2 text-base`} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-red-700">{error}.</p>}
        <Button type="submit" variant="primary" className="w-full justify-center py-2.5" disabled={busy}>Log in</Button>
      </form>
    </main>
  )
}
