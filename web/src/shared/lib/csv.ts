/**
 * Rows and cells of a CSV file (RFC 4180). The separator is the one the first line has most of:
 * comma, semicolon or tab. Empty lines are left out.
 */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, '')
  const head = source.slice(0, source.indexOf('\n') >>> 0)
  const separator = [',', ';', '\t'].map((s) => [s, head.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endRow = () => {
    row.push(cell)
    if (row.some((c) => c.trim())) rows.push(row.map((c) => c.trim()))
    row = []
    cell = ''
  }
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (source[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (c === '"' && cell === '') quoted = true
    else if (c === separator) {
      row.push(cell)
      cell = ''
    } else if (c === '\n') endRow()
    else if (c !== '\r') cell += c
  }
  endRow()
  return rows
}
