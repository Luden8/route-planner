// Logs the dispatcher in once for the whole run, after the servers are up.
import { request } from '@playwright/test'
import { API, API_SESSION, PASSWORD, WEB, WEB_SESSION } from './auth'

export default async function login() {
  for (const [baseURL, path] of [[WEB, WEB_SESSION], [API, API_SESSION]]) {
    const context = await request.newContext({ baseURL })
    const response = await context.post('/api/v1/auth/login', { data: { login: 'admin', password: PASSWORD } })
    if (!response.ok()) throw new Error(`login: ${response.status()} ${await response.text()}`)
    await context.storageState({ path })
    await context.dispose()
  }
}
