import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/routeApi'
import type { Contact, NewContact } from './types'

/**
 * The address book of the server. Read only where it is looked at: it can be long. A change
 * resolves to whether it was done; a refusal is left in `error`.
 */
export function useContacts() {
  const [contacts, setContacts] = useState<Contact[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    api.contacts().then(
      (list) => current && setContacts(list),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [])

  const change = useCallback(async (work: () => Promise<(all: Contact[]) => Contact[]>) => {
    setError(null)
    try {
      const apply = await work()
      setContacts((all) => apply(all ?? []))
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }, [])

  return {
    contacts,
    error,
    add: (list: NewContact[]) =>
      change(async () => {
        const added = await api.addContacts(list)
        return (all) => [...all, ...added]
      }),
    edit: (id: number, contact: NewContact) =>
      change(async () => {
        const saved = await api.editContact(id, contact)
        return (all) => all.map((c) => (c.id === id ? saved : c))
      }),
    remove: (ids: number[]) =>
      change(async () => {
        await api.removeContacts(ids)
        return (all) => all.filter((c) => !ids.includes(c.id))
      }),
  }
}
