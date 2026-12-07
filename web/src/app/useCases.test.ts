// Every numbered scenario of docs/USE_CASES.md has exactly one end-to-end test named after it.
import { describe, expect, it } from 'vitest'

const read = (files: Record<string, unknown>) => Object.values(files).join('\n')
const doc = read(import.meta.glob('../../../docs/USE_CASES.md', { query: '?raw', import: 'default', eager: true }))
const tests = read(import.meta.glob('../../e2e/*.e2e.ts', { query: '?raw', import: 'default', eager: true }))

const ids = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1])
const documented = ids(doc, /^- \*\*(UC-\d\d\.\d+)\*\*/gm)
const tested = ids(tests, /^test\(\s*['"`](UC-\d\d\.\d+) /gm)
const repeated = (list: string[]) => list.filter((id, i) => list.indexOf(id) !== i)

describe('use cases', () => {
  it('are numbered once', () => {
    expect(documented.length).toBeGreaterThan(100)
    expect(repeated(documented)).toEqual([])
  })

  it('all have an end-to-end test', () => {
    expect(documented.filter((id) => !tested.includes(id))).toEqual([])
  })

  it('are the only thing the end-to-end tests are named after, one test each', () => {
    expect(tested.filter((id) => !documented.includes(id))).toEqual([])
    expect(repeated(tested)).toEqual([])
    expect(ids(tests, /^(test)\(/gm).length).toBe(tested.length)
  })
})
