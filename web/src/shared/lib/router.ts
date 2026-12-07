// Hash routes of the application.
export const routeHref = (id: string) => `#/routes/${id}`
export const openRoute = (id: string) => (window.location.hash = routeHref(id))
export const openRouteList = () => (window.location.hash = '#/routes')
export const openManifest = (ids: string[]) => (window.location.hash = `#/manifest/${ids.join(',')}`)
export const sharedUrl = (token: string) => `${window.location.origin}${window.location.pathname}#/shared/${token}`
