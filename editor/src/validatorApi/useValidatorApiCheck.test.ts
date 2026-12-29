import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { CatalogGraph } from '../catalog/types'
import { checkWithValidatorApi, RATE_LIMITED_MESSAGE, SERVER_ERROR_MESSAGE } from './client'
import { RATE_LIMIT_COOLDOWN_MS, useValidatorApiCheck } from './useValidatorApiCheck'

vi.mock('../catalog/assemble', () => ({ assemble: () => ({ output: {} }) }))
vi.mock('./client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./client')>()),
  checkWithValidatorApi: vi.fn(),
}))

const catalog = {} as CatalogGraph
const rateLimited = { outcome: 'unavailable', reason: 'rate-limited', message: RATE_LIMITED_MESSAGE } as const

describe('useValidatorApiCheck', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.mocked(checkWithValidatorApi).mockReset()
  })

  it('cools down for a minute after the validator rate limits a check', async () => {
    vi.mocked(checkWithValidatorApi).mockResolvedValue(rateLimited)
    const { result } = renderHook(() => useValidatorApiCheck(catalog))

    await act(() => result.current.check())
    expect(result.current.coolingDown).toBe(true)

    act(() => vi.advanceTimersByTime(RATE_LIMIT_COOLDOWN_MS - 1))
    expect(result.current.coolingDown).toBe(true)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current.coolingDown).toBe(false)
  })

  it.each(['busy', 'server-error', 'unreachable', 'timed-out'] as const)('does not cool down when %s', async (reason) => {
    vi.mocked(checkWithValidatorApi).mockResolvedValue({ outcome: 'unavailable', reason, message: SERVER_ERROR_MESSAGE })
    const { result } = renderHook(() => useValidatorApiCheck(catalog))

    await act(() => result.current.check())
    expect(result.current.coolingDown).toBe(false)
  })

  it('stops the cooldown timer when the editor closes', async () => {
    vi.mocked(checkWithValidatorApi).mockResolvedValue(rateLimited)
    const { result, unmount } = renderHook(() => useValidatorApiCheck(catalog))

    await act(() => result.current.check())
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
