// Keeps the page itself on a driver's phone, so that it opens without a connection. Only the
// shell: what the server says about routes is never cached here.
const CACHE = 'shell-v1'
/** How long a weak signal gets before the kept page is shown instead. */
const PATIENCE = 4000

/** The page together with everything it needs, or nothing: half of a new one would not open. */
async function keep(page) {
  const html = await page.clone().text()
  const needed = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+|\/manifest\.webmanifest)"/g)].map((m) => m[1])
  const cache = await caches.open(CACHE)
  const missing = []
  for (const url of needed) if (!(await cache.match(url, { ignoreVary: true }))) missing.push(url)
  await cache.addAll(missing)
  await cache.put('/', page)
  // What only earlier versions needed.
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url)
    if (pathname !== '/' && !needed.includes(pathname)) await cache.delete(request)
  }
}

const kept = async (url) => (await caches.open(CACHE)).match(url, { ignoreVary: true })

/** The newest page when it can be had in time, the kept one otherwise. */
async function open(event) {
  const network = fetch(event.request)
  // Asked for at once: after the kept page was given, it is too late to ask for more time.
  event.waitUntil(network.then((response) => response.ok && keep(response.clone())).catch(() => {}))
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE))
  // A server that is down behind its proxy answers too, but with nothing to show.
  const fresh = await Promise.race([network.then((r) => (r.ok ? r : null), () => null), late])
  return fresh || (await kept('/')) || network
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch('/', { cache: 'reload' })
      .then(keep)
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && url.pathname === '/') event.respondWith(open(event))
  // Their names change with their contents, so a kept one is never out of date.
  else if (url.pathname.startsWith('/assets/') || url.pathname === '/manifest.webmanifest') {
    event.respondWith(kept(request.url).then((found) => found || fetch(request)))
  }
})
