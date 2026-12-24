// The dispatcher every test is logged in as, see login.ts.
export const API = 'http://127.0.0.1:8181'
// Another program may hold the usual port of the page: E2E_WEB_PORT chooses another.
export const WEB_PORT = process.env.E2E_WEB_PORT ?? '5183'
export const WEB = `http://localhost:${WEB_PORT}`
/** Only of the test database, which is made anew for every run. */
export const PASSWORD = 'e2e dispatcher pass'
// Cookies belong to a host, and the page and the test's own client use different ones.
export const WEB_SESSION = 'node_modules/.cache/e2e/web-session.json'
export const API_SESSION = 'node_modules/.cache/e2e/api-session.json'
