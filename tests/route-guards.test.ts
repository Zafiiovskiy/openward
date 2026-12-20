import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const route = (path: string) => readFileSync(new URL(`../server/api/${path}`, import.meta.url), 'utf8')

describe('routes a key must never reach', () => {
  // A key that could set its person's PIN or password, or switch to them, would get a full
  // session: patient data and the permissions keys never have.
  it.each(['auth/pin.post.ts', 'auth/first-login.post.ts', 'auth/switch.post.ts'])('%s is for a person only', (path) => {
    expect(route(path)).toMatch(/person: true/)
  })
})
