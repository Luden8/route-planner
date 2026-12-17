export function toISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso: string, days: number): string {
  const d = fromISODate(iso)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export function formatDate(iso: string): string {
  return fromISODate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatTime(minutes: number): string {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440
  const h = Math.floor(total / 60)
  const m = String(total % 60).padStart(2, '0')
  return `${String(h % 12 || 12).padStart(2, '0')}:${m} ${h < 12 ? 'AM' : 'PM'}`
}

/** Which day from the route date a time falls on: 0 is the route date itself. */
export const dayOf = (minutes: number) => Math.floor(Math.round(minutes) / 1440)

/** The time, with the day when it is not the route date: "Day 1 09:00 AM". */
export function formatDayTime(minutes: number): string {
  const day = dayOf(minutes)
  return day > 0 ? `Day ${day} ${formatTime(minutes)}` : formatTime(minutes)
}

/** "29.76, -95.36" as a point, or null when it is not one. */
export function parsePoint(text: string): { lat: number; lng: number } | null {
  const parts = text.split(',').map((part) => part.trim())
  const [lat, lng] = parts.map(Number)
  return parts.length === 2 && parts.every(Boolean) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes)
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`
}

export function toTimeInput(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export function fromTimeInput(value: string): number {
  const [h, m] = value.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** Saves rows as a CSV file. Cells that a spreadsheet could read as a formula are quoted as text. */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    const text = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v)
    return `"${text.replaceAll('"', '""')}"`
  }
  const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, '_')}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

/** Short name of the time zone on that date, for example "CDT". */
export function timeZoneName(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(fromISODate(iso))
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? ''
}
