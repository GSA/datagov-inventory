import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('tab-local UI session', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.resetModules()
  })

  it('dismisses Start and remembers it after the module is reloaded', async () => {
    const session = await import('./uiSession')
    expect(session.readUiSession().startPageDismissed).toBeUndefined()
    session.dismissSessionStartPage()
    expect(session.readUiSession().startPageDismissed).toBe(true)
    vi.resetModules()
    expect((await import('./uiSession')).readUiSession().startPageDismissed).toBe(true)
  })

  it('keeps Start dismissed in memory when session storage is blocked', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    try {
      const session = await import('./uiSession')
      expect(session.readUiSession().startPageDismissed).toBeUndefined()
      session.dismissSessionStartPage()
      expect(session.readUiSession().startPageDismissed).toBe(true)
      expect(get).toHaveBeenCalledTimes(1)
      expect(warning).toHaveBeenCalledTimes(2)
    } finally {
      get.mockRestore()
      set.mockRestore()
      warning.mockRestore()
    }
  })

  it('does not rewrite a Start-page dismissal that is already recorded', async () => {
    const session = await import('./uiSession')
    const set = vi.spyOn(Storage.prototype, 'setItem')
    try {
      session.dismissSessionStartPage()
      session.dismissSessionStartPage()
      expect(set).toHaveBeenCalledTimes(1)
      vi.resetModules()
      ;(await import('./uiSession')).dismissSessionStartPage()
      expect(set).toHaveBeenCalledTimes(1)
    } finally {
      set.mockRestore()
    }
  })

  it.each([{ version: 1 }, { version: 1, startPageDismissed: false }])(
    'keeps Start dismissed when only writes fail with stored state %j', async (stored) => {
      sessionStorage.setItem('datagov-inventory:ui-session', JSON.stringify(stored))
      const session = await import('./uiSession')
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('Storage is full', 'QuotaExceededError')
      })
      try {
        session.dismissSessionStartPage()
        expect(session.readUiSession().startPageDismissed).toBe(true)
        session.dismissSessionStartPage()
        expect(session.readUiSession().startPageDismissed).toBe(true)
        expect(set).toHaveBeenCalledTimes(1)
        expect(warning).toHaveBeenCalledTimes(1)
        expect(JSON.parse(sessionStorage.getItem('datagov-inventory:ui-session')!)).toEqual(stored)
      } finally {
        set.mockRestore()
        warning.mockRestore()
      }
    },
  )

  it('reads storage lazily once and returns independent copies of memory', async () => {
    const session = await import('./uiSession')
    const get = vi.spyOn(Storage.prototype, 'getItem')
    try {
      expect(get).not.toHaveBeenCalled()
      const first = session.readUiSession()
      first.startPageDismissed = true
      expect(session.readUiSession()).toEqual({ version: 1 })
      session.dismissSessionStartPage()
      expect(session.readUiSession().startPageDismissed).toBe(true)
      expect(get).toHaveBeenCalledTimes(1)
    } finally {
      get.mockRestore()
    }
  })

  it('does not observe external storage changes until the module is reloaded', async () => {
    const session = await import('./uiSession')
    expect(session.readUiSession()).toEqual({ version: 1 })
    sessionStorage.setItem('datagov-inventory:ui-session', JSON.stringify({ version: 1, startPageDismissed: true }))
    expect(session.readUiSession()).toEqual({ version: 1 })
    vi.resetModules()
    const reloaded = await import('./uiSession')
    expect(reloaded.readUiSession().startPageDismissed).toBe(true)
    sessionStorage.clear()
    expect(reloaded.readUiSession().startPageDismissed).toBe(true)
    vi.resetModules()
    expect((await import('./uiSession')).readUiSession()).toEqual({ version: 1 })
  })

  it.each([{ version: 2 }, { version: 1, startPageDismissed: 'true' }, { version: 1, unknown: true }])(
    'rejects unsupported versions and invalid fields from storage: %j', async (value) => {
      sessionStorage.setItem('datagov-inventory:ui-session', JSON.stringify(value))
      const session = await import('./uiSession')
      expect(session.readUiSession()).toEqual({ version: 1 })
      expect(sessionStorage.getItem('datagov-inventory:ui-session')).toBeNull()
    },
  )
})
