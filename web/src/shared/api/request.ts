/** The server answered, and refused. A request that got no answer fails with another error. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

/** Fired when the server says the session is over. */
export const SESSION_ENDED = 'session-ended'

/** JSON over our API. In development Vite proxies /api to the Go server. */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    if (response.status === 401) window.dispatchEvent(new Event(SESSION_ENDED))
    throw new ApiError(error?.error ?? `The server answered ${response.status}`, response.status)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}
