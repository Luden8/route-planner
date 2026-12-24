import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import {
  MAX_SUBJECT, MAX_TEXT, NOTIFICATION_CHANNELS, NOTIFICATION_EVENTS, NOTIFICATION_WHEN, VARIABLES, hoursText, unknownVariables, useStore,
  type NotificationChannel, type NotificationEvent, type NotificationTemplate,
} from '@/entities/route'
import { fromTimeInput, toTimeInput } from '@/shared/lib'
import { Button, Field, Modal, Toggle, inputClass } from '@/shared/ui'

const same = (a: NotificationTemplate, b: Pick<NotificationTemplate, 'event' | 'channel'>) => a.event === b.event && a.channel === b.channel

/** The messages the customers of the stops are told, and the hours in which they go out. */
export function Templates() {
  const { directory, setNotifications } = useStore()
  const settings = directory.notifications
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<NotificationTemplate | 'new' | null>(null)
  const [removing, setRemoving] = useState<NotificationTemplate | null>(null)
  const [rangeError, setRangeError] = useState(false)
  const needle = search.trim().toLowerCase()
  const shown = useMemo(
    () => settings.templates.filter((t) => !needle || [NOTIFICATION_EVENTS[t.event], NOTIFICATION_CHANNELS[t.channel], t.subject, t.text].some((s) => s.toLowerCase().includes(needle))),
    [settings.templates, needle],
  )
  const save = (templates: NotificationTemplate[]) => setNotifications({ ...settings, templates })

  return (
    <div className="space-y-4">
      <section aria-label="Sending Hours" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold text-slate-900">Sending Hours</h2>
        <div className="flex flex-wrap items-end gap-4">
          {(['from', 'to'] as const).map((key) => (
            <div key={key} className="w-56">
              <Field label={key === 'from' ? 'Earliest Notification Time' : 'Latest Notification Time'}>
                <input
                  key={settings[key]}
                  type="time"
                  className={inputClass}
                  defaultValue={toTimeInput(settings[key])}
                  onBlur={(e) => {
                    const minutes = fromTimeInput(e.target.value)
                    const [from, to] = key === 'from' ? [minutes, settings.to] : [settings.from, minutes]
                    if (!e.target.value || minutes === settings[key]) e.target.value = toTimeInput(settings[key])
                    else if (from >= to) {
                      e.target.value = toTimeInput(settings[key])
                      setRangeError(true)
                    } else (setRangeError(false), setNotifications({ ...settings, from, to }))
                  }}
                />
              </Field>
            </div>
          ))}
        </div>
        {rangeError && <p role="alert" className="mt-2 text-red-700">The earliest time must be before the latest.</p>}
        <p className="mt-2 text-slate-500">
          Messages go out between {hoursText(settings.from)} and {hoursText(settings.to)}, by the clock of the server. A message that falls outside them is written down
          as “Outside sending hours” and is not sent.
        </p>
      </section>

      <section aria-label="Notifications" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="mr-auto font-semibold text-slate-900">Notifications</h2>
          <div className="w-64"><input aria-label="Find Notification" placeholder="Find Notification" className={inputClass} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <Button type="button" variant="primary" onClick={() => setEditing('new')}><Plus className="size-4" />Add Notification</Button>
        </div>
        {shown.length === 0 ? (
          <p className="text-slate-500">{settings.templates.length === 0 ? 'No notifications yet: add the first one to tell customers what happens to their stop.' : 'No notification matches.'}</p>
        ) : (
          <table aria-label="Notification templates" className="w-full">
            <thead>
              <tr className="border-b border-slate-200 text-left">
                <th scope="col" className="py-1">Event</th>
                <th scope="col" className="px-2">Channel</th>
                <th scope="col" className="px-2">Message</th>
                <th scope="col" className="w-24 px-2">Enable</th>
                <th scope="col" className="w-24 px-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <tr key={`${t.event}/${t.channel}`} className="border-b border-slate-100">
                  <th scope="row" className="py-1.5 text-left font-medium">{NOTIFICATION_EVENTS[t.event]}</th>
                  <td className="px-2">{NOTIFICATION_CHANNELS[t.channel]}</td>
                  <td className="max-w-xl truncate px-2" title={t.text}>{t.subject && <strong>{t.subject}: </strong>}{t.text}</td>
                  <td className="px-2">
                    <Toggle label={`Enable ${NOTIFICATION_EVENTS[t.event]} ${NOTIFICATION_CHANNELS[t.channel]}`} checked={t.enabled} onChange={(enabled) => save(settings.templates.map((x) => (same(x, t) ? { ...x, enabled } : x)))} />
                  </td>
                  <td className="px-2">
                    <button type="button" aria-label={`Edit ${NOTIFICATION_EVENTS[t.event]} ${NOTIFICATION_CHANNELS[t.channel]}`} onClick={() => setEditing(t)} className="rounded p-1.5 hover:bg-slate-100"><Pencil className="size-4" /></button>
                    <button type="button" aria-label={`Delete ${NOTIFICATION_EVENTS[t.event]} ${NOTIFICATION_CHANNELS[t.channel]}`} onClick={() => setRemoving(t)} className="rounded p-1.5 hover:bg-slate-100"><Trash2 className="size-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {editing && (
        <TemplateDialog
          template={editing === 'new' ? null : editing}
          taken={settings.templates}
          onSave={(t) => save(editing === 'new' ? [...settings.templates, t] : settings.templates.map((x) => (same(x, editing) ? t : x)))}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <Modal title="Delete Notification" submitLabel="Delete" onClose={() => setRemoving(null)} onSubmit={() => (save(settings.templates.filter((x) => !same(x, removing))), setRemoving(null))}>
          <p>Delete the {NOTIFICATION_CHANNELS[removing.channel]} message for “{NOTIFICATION_EVENTS[removing.event]}”? Customers will no longer be told.</p>
        </Modal>
      )}
    </div>
  )
}

function TemplateDialog({ template, taken, onSave, onClose }: {
  template: NotificationTemplate | null
  taken: NotificationTemplate[]
  onSave: (t: NotificationTemplate) => void
  onClose: () => void
}) {
  const [event, setEvent] = useState<NotificationEvent>(template?.event ?? 'completed')
  const [channel, setChannel] = useState<NotificationChannel>(template?.channel ?? 'sms')
  const [subject, setSubject] = useState(template?.subject ?? '')
  const [text, setText] = useState(template?.text ?? '')
  const field = useRef<HTMLTextAreaElement>(null)
  const unknown = unknownVariables(`${subject} ${text}`)
  const exists = !template && taken.some((t) => t.event === event && t.channel === channel)
  const problem = exists
    ? 'There is already a message for that event and channel.'
    : unknown.length > 0
      ? `Unknown variable: ${unknown.join(', ')}`
      : !text.trim()
        ? 'The message is empty.'
        : null
  const insert = (name: string) => {
    const at = field.current?.selectionStart ?? text.length
    const end = field.current?.selectionEnd ?? at
    setText(`${text.slice(0, at)}{{${name}}}${text.slice(end)}`)
  }
  return (
    <Modal
      title={template ? 'Edit Notification' : 'Add Notification'}
      submitLabel={template ? 'Save' : 'Create Notification'}
      submitDisabled={problem !== null}
      onClose={onClose}
      onSubmit={() => (onSave({ event, channel, subject: channel === 'email' ? subject.trim() : '', text: text.trim(), enabled: template?.enabled ?? true }), onClose())}
      wide
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Event">
          <select className={inputClass} value={event} disabled={!!template} onChange={(e) => setEvent(e.target.value as NotificationEvent)}>
            {Object.entries(NOTIFICATION_EVENTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
        <Field label="Message Delivery">
          <select className={inputClass} value={channel} disabled={!!template} onChange={(e) => setChannel(e.target.value as NotificationChannel)}>
            {Object.entries(NOTIFICATION_CHANNELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
      </div>
      <p className="text-slate-500">Goes out when: {NOTIFICATION_WHEN[event].toLowerCase()}.</p>
      {channel === 'email' && (
        <Field label="Subject"><input aria-label="Subject" className={inputClass} maxLength={MAX_SUBJECT} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
      )}
      <Field label="Message">
        <textarea ref={field} aria-label="Message" rows={5} maxLength={MAX_TEXT} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <div className="w-64">
          <select aria-label="Insert Variable" className={inputClass} value="" onChange={(e) => e.target.value && insert(e.target.value)}>
            <option value="">Insert Variable</option>
            {VARIABLES.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        <span className="whitespace-nowrap text-slate-500">{text.length} / {MAX_TEXT}</span>
      </div>
      {problem && (text.trim() !== '' || exists) && <p role="alert" className="text-red-700">{problem}</p>}
    </Modal>
  )
}
