const UI_SESSION_KEY = 'datagov-inventory:ui-session'
// Increment to reset stored UI state on the next app load; older versions are discarded, not migrated.
const UI_SESSION_VERSION = 1

/** Lightweight tab-local UI state; catalog content and identity are not stored here. */
export interface UiSession {
  version: typeof UI_SESSION_VERSION
  /**
   * Dismisses Start once the saved catalogs page finds a catalog in browser storage.
   * Once true, it stays true even after every catalog is deleted, so onboarding does not reappear.
   * Session storage preserves it across reloads; the in-memory fallback lasts only for this app instance.
   */
  startPageDismissed?: boolean
}

let sessionInMemory: UiSession | undefined

function isUiSession(value: unknown): value is UiSession {
  if (!value || typeof value !== 'object') return false
  const session = value as Record<string, unknown>
  return session.version === UI_SESSION_VERSION &&
    Object.keys(session).every((key) => key === 'version' || key === 'startPageDismissed') &&
    (session.startPageDismissed === undefined || typeof session.startPageDismissed === 'boolean')
}

export function readUiSession(): UiSession {
  if (sessionInMemory) return { ...sessionInMemory }
  sessionInMemory = { version: UI_SESSION_VERSION }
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

/** Dismisses Start once per tab; a failed write stays in memory without repeated write attempts. */
export function dismissSessionStartPage(): void {
  const current = readUiSession()
  if (current.startPageDismissed) return
  sessionInMemory = { ...current, startPageDismissed: true }
  try {
    sessionStorage.setItem(UI_SESSION_KEY, JSON.stringify(sessionInMemory))
  } catch (error) {
    console.warn('Could not save UI session; using in-memory state.', error instanceof Error ? error.name : 'StorageError')
  }
}
