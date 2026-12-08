// What a driver's phone keeps to open without a connection: who is driving, and the routes
// as they were last loaded. It goes when the driver leaves: it holds addresses of customers.
import type { Route } from '@/entities/route'
import type { Account } from '@/entities/session'

const ACCOUNT = 'driver:account'
const DAY = 'driver:day'

export interface Day {
  login: string
  routes: Route[]
  /** When they were loaded, in milliseconds. */
  at: number
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode or a full phone: the page then needs a connection to open.
  }
}

function forget() {
  localStorage.removeItem(ACCOUNT)
  localStorage.removeItem(DAY)
}

export const saved = {
  account: () => read<Account>(ACCOUNT),
  /** Only drivers are remembered; anyone else signing in ends what was kept. */
  keepAccount: (account: Account) => (account.role === 'driver' ? write(ACCOUNT, account) : forget()),
  day: (login: string) => {
    const day = read<Day>(DAY)
    return day?.login === login ? day : null
  },
  keepDay: (day: Day) => write(DAY, day),
  forget,
}
