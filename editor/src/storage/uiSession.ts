const UI_SESSION_KEY = 'datagov-inventory:ui-session'

/** Lightweight tab-local UI state; catalog content and identity are not stored here. */
export interface UiSession {
  version: 1
  /**
   * True once this tab has successfully saved, opened, or found a catalog in browser storage.
   * Used to control whether root shows the onboarding page or the saved catalogs page.
   * Once true, it stays true even after every catalog is deleted, so onboarding does not reappear.
   * Session storage preserves it across reloads; the in-memory fallback lasts only for this app instance.
   */
  hasHadCatalog?: boolean
}

let sessionInMemory: UiSession = { version: 1 }

function isUiSession(value: unknown): value is UiSession {
  if (!value || typeof value !== 'object') return false
  const session = value as Record<string, unknown>
  return session.version === 1 &&
    Object.keys(session).every((key) => key === 'version' || key === 'hasHadCatalog') &&
    (session.hasHadCatalog === undefined || typeof session.hasHadCatalog === 'boolean')
}

export function readUiSession(): UiSession {
  try {
    const stored = sessionStorage.getItem(UI_SESSION_KEY)
    if (stored) {
      const value: unknown = JSON.parse(stored)
      if (isUiSession(value)) sessionInMemory = value
      else sessionStorage.removeItem(UI_SESSION_KEY)
    }
  } catch (error) {
    console.warn('Could not read UI session; using in-memory state.', error instanceof Error ? error.name : 'StorageError')
  }
  return { ...sessionInMemory }
}

export function updateUiSession(update: (current: UiSession) => UiSession): void {
  const next = update(readUiSession())
  if (!isUiSession(next)) throw new Error('Invalid UI session state.')
  sessionInMemory = { ...next }
  try {
    sessionStorage.setItem(UI_SESSION_KEY, JSON.stringify(sessionInMemory))
  } catch (error) {
    console.warn('Could not save UI session; using in-memory state.', error instanceof Error ? error.name : 'StorageError')
  }
}
