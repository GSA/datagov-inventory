import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('tab-local UI session', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.resetModules()
  })

  it('records having a catalog and remembers it after the module is reloaded', async () => {
    const session = await import('./uiSession')
    expect(session.readUiSession().hasHadCatalog).toBeUndefined()
    session.updateUiSession((current) => ({ ...current, hasHadCatalog: true }))
    expect(session.readUiSession().hasHadCatalog).toBe(true)
    vi.resetModules()
    expect((await import('./uiSession')).readUiSession().hasHadCatalog).toBe(true)
  })

  it('uses in-memory history when session storage is blocked', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    try {
      const session = await import('./uiSession')
      expect(session.readUiSession().hasHadCatalog).toBeUndefined()
      session.updateUiSession((current) => ({ ...current, hasHadCatalog: true }))
      expect(session.readUiSession().hasHadCatalog).toBe(true)
      expect(warning).toHaveBeenCalled()
    } finally {
      get.mockRestore()
      set.mockRestore()
      warning.mockRestore()
    }
  })

  it('rejects unsupported versions and invalid fields from storage', async () => {
    const session = await import('./uiSession')
    for (const value of [{ version: 2 }, { version: 1, hasHadCatalog: 'true' }, { version: 1, hasVisitedRoot: true }, { version: 1, unknown: true }]) {
      sessionStorage.setItem('datagov-inventory:ui-session', JSON.stringify(value))
      expect(session.readUiSession()).toEqual({ version: 1 })
      expect(sessionStorage.getItem('datagov-inventory:ui-session')).toBeNull()
    }
  })
})
