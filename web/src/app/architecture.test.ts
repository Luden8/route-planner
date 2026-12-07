import { describe, expect, it } from 'vitest'

// Feature-Sliced Design: a module imports only from layers below its own, never from a
// neighbouring slice, and reaches another slice through its index.ts.
const LAYERS = ['shared', 'entities', 'features', 'widgets', 'pages', 'app']

const files = import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })

/** "/src/features/x/ui/a.tsx" -> layer and slice; `app` has no slices. */
function place(path: string) {
  const [, , layer, slice] = path.split('/')
  return { layer, slice: layer === 'app' ? '' : slice }
}

function resolve(from: string, relative: string) {
  const parts = from.split('/').slice(0, -1)
  for (const part of relative.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.') parts.push(part)
  }
  return parts.join('/')
}

describe('layers', () => {
  it('has every source file in a known layer', () => {
    expect(Object.keys(files).filter((f) => !LAYERS.includes(place(f).layer))).toEqual([])
  })

  it('imports only downwards and through public APIs', () => {
    const broken: string[] = []
    for (const [file, text] of Object.entries(files)) {
      const from = place(file)
      for (const [, path] of text.matchAll(/(?:\bfrom\s+|\bimport\s+)'((?:@\/|\.)[^']*)'/g)) {
        const problem = (why: string) => broken.push(`${file} -> ${path}: ${why}`)
        if (path.startsWith('@/')) {
          const [layer, slice, ...inside] = path.slice(2).split('/')
          const above = LAYERS.indexOf(layer) >= LAYERS.indexOf(from.layer)
          if (above && !(layer === 'shared' && from.layer === 'shared')) problem('not a lower layer')
          // entities/route/testing is a second entry, for tests.
          const testing = inside.join('/') === 'testing' && file.endsWith('.test.ts')
          if (inside.length > 0 && !testing) problem(`reaches inside ${slice}`)
        } else {
          const to = place(resolve(file, path))
          if (to.layer !== from.layer || to.slice !== from.slice) problem('a relative path leaves the slice')
        }
      }
    }
    expect(broken).toEqual([])
  })
})
