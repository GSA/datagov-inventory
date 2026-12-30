import { describe, expect, it } from 'vitest'
import { UNAVAILABLE_STATUSES } from './unavailableHeadings'

describe('UNAVAILABLE_STATUSES', () => {
  it.each([
    ['rate-limited', 'Data.gov validator: too many checks. Try again in a minute.'],
    ['busy', 'Data.gov validator: busy. Try again in a minute.'],
    ['server-error', 'Data.gov validator: down or having a problem. Try again later.'],
    ['unreachable', 'Data.gov validator: could not connect. Check your internet connection.'],
    ['timed-out', 'Data.gov validator: took too long to answer. Try again later.'],
  ] as const)('announces %s in its own words', (reason, status) => {
    expect(UNAVAILABLE_STATUSES[reason]).toBe(status)
  })
})
