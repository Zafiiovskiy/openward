import { describe, expect, it } from 'vitest'
import { apiErrors, firstError } from '../app/utils/api'

const pinError = { field: 'pin', code: 'invalid_pin', message: 'Неправильний PIN.' }

describe('errors from the API', () => {
  it('reads the errors at the top of the body, and the nested shape of servers not yet updated', () => {
    expect(apiErrors({ name: 'FetchError', response: {}, data: { errors: [pinError] } })).toEqual([pinError])
    const older = { name: 'FetchError', response: {}, data: { data: { errors: [pinError] } } }
    expect(apiErrors(older)).toEqual([pinError])
    expect(firstError(older)).toBe('Неправильний PIN.')
  })

  it('shows a dropped connection as such, and anything else as the generic words', () => {
    expect(apiErrors({ name: 'FetchError' })[0]).toMatchObject({ code: 'offline' })
    expect(firstError(new Error('boom'))).toBe(firstError({}))
    expect(firstError({})).not.toBe('')
  })
})
