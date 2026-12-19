import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS build script
import { render } from '../scripts/api-docs.mjs'

describe('API reference', () => {
  it('is up to date with the routes (run npm run api:docs)', () => {
    expect(readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8')).toBe(render())
  })
})
