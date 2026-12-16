const LOCK_PREFIX = 'datagov-inventory-editor:catalog:'
export const CATALOG_EDIT_LOCK_UNAVAILABLE_MESSAGE =
  'To edit a catalog, open this editor in an up-to-date version of Chrome at its https:// address, then try again.'

export class CatalogEditLockUnavailableError extends Error {
  constructor() {
    super(CATALOG_EDIT_LOCK_UNAVAILABLE_MESSAGE)
    this.name = 'CatalogEditLockUnavailableError'
  }
}

export interface CatalogEditLease {
  release(): Promise<void>
}

/** Acquires a nonblocking, exclusive lock for one catalog and holds it until its lease is released. */
export async function acquireCatalogEditLock(catalogId: string): Promise<CatalogEditLease | undefined> {
  if (!globalThis.isSecureContext || typeof navigator === 'undefined' || !navigator.locks) {
    throw new CatalogEditLockUnavailableError()
  }

  let releaseLock!: () => void
  const held = new Promise<void>((resolve) => {
    releaseLock = resolve
  })

  let acquiredResolve!: (acquired: boolean) => void
  let acquiredReject!: (error: unknown) => void
  const acquired = new Promise<boolean>((resolve, reject) => {
    acquiredResolve = resolve
    acquiredReject = reject
  })

  const request = navigator.locks.request(
    `${LOCK_PREFIX}${catalogId}`,
    { mode: 'exclusive', ifAvailable: true },
    (lock) => {
      acquiredResolve(lock !== null)
      return lock ? held : undefined
    },
  )
  void request.catch(acquiredReject)

  if (!(await acquired)) {
    await request
    return undefined
  }

  let released = false
  return {
    async release() {
      if (!released) {
        released = true
        releaseLock()
      }
      await request
    },
  }
}
