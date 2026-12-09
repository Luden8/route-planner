// The address book: what a contact gives to a destination, and what the routes say about it.
import type { ImportStop } from '../api/routeApi'
import type { Contact, NewContact, Route } from './types'

/** What a contact nobody has filled in holds; the same as the server takes for what is left out. */
export const BLANK_CONTACT: NewContact = {
  alias: '', address: '', lat: 0, lng: 0, group: '', firstName: '', lastName: '', phone: '', email: '', referenceNo: '',
  stopType: 'DELIVERY', serviceSeconds: 300, priority: 1, pieces: 0, weight: 0, cube: 0, revenue: 0, timeWindows: [], custom: [],
}

export const personOf = (c: Pick<Contact, 'firstName' | 'lastName'>) => [c.firstName, c.lastName].filter(Boolean).join(' ')

/** A destination made from a contact. It is a copy: a later change of the contact leaves it alone. */
export function stopOf(c: Contact): ImportStop {
  const { id, alias, address, lat, lng, firstName, lastName, group: _, ...details } = c
  return { alias, address, lat, lng, contactId: id, details: { ...details, customerName: personOf({ firstName, lastName }).slice(0, 500) } }
}

export interface Visits {
  /** Routes the contact is on. */
  routes: number
  /** Destinations of it reported as done. */
  visits: number
  lastVisit: string | null
  /** The route of the latest date it is on. */
  lastRoute: { id: string; name: string; date: string }
}

/** By contact id; a contact that is on no route has no entry. */
export function visitsOf(routes: Route[]): Map<number, Visits> {
  const out = new Map<number, Visits>()
  for (const { id, name, date, destinations } of routes) {
    const here = new Set<number>()
    for (const d of destinations) {
      if (d.contactId === undefined) continue
      let known = out.get(d.contactId)
      if (!known) out.set(d.contactId, (known = { routes: 0, visits: 0, lastVisit: null, lastRoute: { id, name, date } }))
      if (!here.has(d.contactId)) {
        here.add(d.contactId)
        known.routes++
        if (date > known.lastRoute.date) known.lastRoute = { id, name, date }
      }
      if (d.visitStatus === 'done') {
        known.visits++
        if (!known.lastVisit || date > known.lastVisit) known.lastVisit = date
      }
    }
  }
  return out
}

export function matchesContact(c: Contact, query: string): boolean {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return true
  const held = [c.alias, c.address, c.group, personOf(c), c.phone, c.email, c.referenceNo, ...c.custom.flatMap((f) => [f.name, f.value])]
  return held.some((text) => text.toLowerCase().includes(wanted))
}
