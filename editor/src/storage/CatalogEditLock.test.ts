import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  acquireCatalogEditLock,
  CATALOG_EDIT_LOCK_UNAVAILABLE_MESSAGE,
  CatalogEditLockUnavailableError,
} from './CatalogEditLock'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('acquireCatalogEditLock', () => {
  it('explains how to make catalog editing available', () => {
    expect(new CatalogEditLockUnavailableError().message).toBe(CATALOG_EDIT_LOCK_UNAVAILABLE_MESSAGE)
    expect(CATALOG_EDIT_LOCK_UNAVAILABLE_MESSAGE).toBe(
      'To edit a catalog, open this editor in an up-to-date version of Chrome at its https:// address, then try again.',
    )
  })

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
