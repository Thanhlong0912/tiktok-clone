import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * The rules in docs/architecture.md, checked. A layer may import the layers
 * listed for it and itself, nothing else.
 */
const MAY_IMPORT: Record<string, string[]> = {
  domain: [],
  browser: ['domain'],
  data: ['domain'],
  services: ['domain', 'browser', 'data'],
  ui: ['domain', 'browser'],
  state: ['domain', 'browser', 'data', 'services'],
  features: ['domain', 'browser', 'data', 'services', 'ui', 'state'],
  app: ['domain', 'browser', 'data', 'services', 'ui', 'state', 'features'],
}

const SRC = path.resolve(__dirname)

/** Every source file, as a path from src/, with the modules it imports. */
function readImports(): Map<string, string[]> {
  const files = (readdirSync(SRC, { recursive: true }) as string[])
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.endsWith('.d.ts'))
  const known = new Set(files)

  const resolve = (from: string, specifier: string): string => {
    const target = specifier.startsWith('@/')
      ? specifier.slice(2)
      : specifier.startsWith('.')
        ? path.posix.join(path.posix.dirname(from), specifier)
        : null
    if (target === null) return specifier

    const candidates = [target, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`]
    return candidates.find((candidate) => known.has(candidate)) ?? target
  }

  return new Map(
    files.map((file) => {
      const source = readFileSync(path.join(SRC, file), 'utf8')
      const imports = ts.preProcessFile(source).importedFiles.map(({ fileName }) => fileName)
      return [file, imports.map((specifier) => resolve(file, specifier))]
    })
  )
}

const imports = readImports()
const layerOf = (file: string) => file.split('/')[0]
const featureOf = (file: string) => file.split('/')[1]
const edges = Array.from(imports).flatMap(([from, targets]) => targets.map((to) => ({ from, to })))
const internal = edges.filter(({ to }) => imports.has(to))

/** The first cycle found, as a path that ends where it starts, or null. */
function findCycle(graph: Map<string, Set<string>>): string[] | null {
  const done = new Set<string>()

  const visit = (node: string, trail: string[]): string[] | null => {
    if (trail.includes(node)) return [...trail.slice(trail.indexOf(node)), node]
    if (done.has(node)) return null

    for (const next of Array.from(graph.get(node) ?? [])) {
      const cycle = visit(next, [...trail, node])
      if (cycle) return cycle
    }
    done.add(node)
    return null
  }

  for (const node of Array.from(graph.keys())) {
    const cycle = visit(node, [])
    if (cycle) return cycle
  }
  return null
}

function toGraph(pairs: Array<[string, string]>): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>()
  for (const [from, to] of pairs) graph.set(from, (graph.get(from) ?? new Set()).add(to))
  return graph
}

describe('architecture', () => {
  it('reads the source tree', () => {
    expect(imports.size).toBeGreaterThan(100)
    expect(internal.length).toBeGreaterThan(300)
  })

  it('puts every file in a known layer', () => {
    expect(Array.from(imports.keys()).filter((file) => !(layerOf(file) in MAY_IMPORT))).toEqual([])
  })

  it('imports only from the layers below', () => {
    const violations = internal
      .filter(({ from, to }) => layerOf(from) !== layerOf(to))
      .filter(({ from, to }) => !MAY_IMPORT[layerOf(from)]?.includes(layerOf(to)))
      .map(({ from, to }) => `${from} -> ${to}`)

    expect(violations).toEqual([])
  })

  it('talks to Supabase from the data layer only', () => {
    const violations = edges
      .filter(({ from }) => layerOf(from) !== 'data')
      .filter(({ to }) => to.startsWith('@supabase/') || /^data\/supabase(Client)?\.ts$/.test(to))
      .map(({ from, to }) => `${from} -> ${to}`)

    expect(violations).toEqual([])
  })

  it('keeps the server side of the public API out of the browser', () => {
    const violations = internal
      .filter(({ to }) => to === 'data/publicApi/reads.ts')
      .filter(({ from }) => !from.startsWith('app/api/'))
      .map(({ from, to }) => `${from} -> ${to}`)

    expect(violations).toEqual([])
  })

  it('keeps React and Next out of the domain', () => {
    const violations = edges
      .filter(({ from, to }) => layerOf(from) === 'domain' && !imports.has(to))
      .map(({ from, to }) => `${from} -> ${to}`)

    expect(violations).toEqual([])
  })

  it('has no import cycles between files', () => {
    expect(findCycle(toGraph(internal.map(({ from, to }) => [from, to])))).toBeNull()
  })

  it('has no import cycles between features', () => {
    const pairs = internal
      .filter(({ from, to }) => layerOf(from) === 'features' && layerOf(to) === 'features')
      .filter(({ from, to }) => featureOf(from) !== featureOf(to))
      .map(({ from, to }): [string, string] => [featureOf(from), featureOf(to)])

    expect(findCycle(toGraph(pairs))).toBeNull()
  })
})
