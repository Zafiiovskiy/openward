import { describe, expect, it } from 'vitest'
import { apiErrors, firstError } from '../app/utils/api'

describe('errors from the API', () => {
  it('shows the first error the server gave, a dropped connection as such, and anything else as the generic words', () => {
    const refused = { name: 'FetchError', response: {}, data: { data: { errors: [{ field: 'pin', code: 'invalid_pin', message: 'Неправильний PIN.' }] } } }
    expect(apiErrors(refused)).toEqual([{ field: 'pin', code: 'invalid_pin', message: 'Неправильний PIN.' }])
    expect(firstError(refused)).toBe('Неправильний PIN.')
    expect(apiErrors({ name: 'FetchError' })[0]).toMatchObject({ code: 'offline' })
    expect(firstError(new Error('boom'))).toBe(firstError({}))
    expect(firstError({})).not.toBe('')
  })
})
