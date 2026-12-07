// Who is logged in, and the accounts.
import { request } from '@/shared/api'

export interface Account {
  login: string
  role: 'dispatcher' | 'driver'
  /** The name in the team a driver drives as. */
  driver: string
}

export const session = {
  me: () => request<Account>('GET', '/auth/me'),
  login: (login: string, password: string) => request<Account>('POST', '/auth/login', { login, password }),
  logout: () => request<void>('POST', '/auth/logout'),
  users: () => request<Account[]>('GET', '/users'),
  /** Makes or changes an account; an absent password keeps the old one. */
  saveUser: (login: string, account: { role: Account['role']; driver?: string; password?: string }) =>
    request<void>('PUT', `/users/${encodeURIComponent(login)}`, account),
  removeUser: (login: string) => request<void>('DELETE', `/users/${encodeURIComponent(login)}`),
}
