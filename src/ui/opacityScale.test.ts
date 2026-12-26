import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import resolveConfig from 'tailwindcss/resolveConfig'
import { expect, it } from 'vitest'
import tailwindConfig from '../../tailwind.config'

// A step missing from the scale is not an error anywhere: the class is simply
// left out of the stylesheet and the element has no colour.
it('uses only opacity steps that Tailwind generates', () => {
  const steps = Object.keys(resolveConfig(tailwindConfig).theme?.opacity ?? {})
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx'))

  const missing = files.flatMap((file) =>
    Array.from(readFileSync(join('src', file), 'utf8').matchAll(/\b(?:bg|text|border|from|via|to|ring)-[a-z-]+\/(\d+)\b/g))
      .filter((match) => !steps.includes(match[1]))
      .map((match) => `${file}: ${match[0]}`)
  )

  expect(files.length).toBeGreaterThan(50)
  expect(missing).toEqual([])
})
