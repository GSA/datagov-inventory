import { afterEach, describe, expect, it, vi } from 'vitest'
import { acquireCatalogEditLock, CatalogEditLockUnavailableError } from './CatalogEditLock'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('acquireCatalogEditLock', () => {
  it('fails closed outside a secure context', async () => {
    vi.stubGlobal('isSecureContext', false)
    vi.stubGlobal('navigator', { locks: { request: vi.fn() } })

    await expect(acquireCatalogEditLock('catalog-1')).rejects.toBeInstanceOf(CatalogEditLockUnavailableError)
  })

  it('fails closed when Web Locks are unavailable', async () => {
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('navigator', { locks: undefined })

    await expect(acquireCatalogEditLock('catalog-1')).rejects.toBeInstanceOf(CatalogEditLockUnavailableError)
  })
})
