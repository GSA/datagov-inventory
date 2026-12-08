import type { CatalogWorkspace } from '../catalog/types'

/** Lightweight metadata used to discover working copies without reconstructing their graphs. */
export interface SavedCatalogSummary {
  id: string
  title: string
  sourceName: string
  objectCount: number
  createdAt: number
  updatedAt: number
}

/** Persistence boundary for identified catalog working copies. */
export interface CatalogRepository {
  /** Lists saved catalog, most recently saved first. */
  listCatalogs(): Promise<SavedCatalogSummary[]>

  /**
   * Stores a newly accepted working copy and its complete graph atomically. Fails if the
   * catalog identity already exists; callers should not open the editor until this resolves.
   */
  createCatalog(catalog: CatalogWorkspace): Promise<void>

  /**
   * Persists the latest state of an existing working copy atomically. Implementations may
   * update only changed graph records, but a successful resolution means the whole supplied
   * workspace is durable. Rejects with {@link CatalogStorageError} when it cannot be saved.
   */
  saveCatalog(catalog: CatalogWorkspace): Promise<void>

  /**
   * Reconstructs one complete working copy by stable catalog identity. Returns `undefined`
   * when no matching catalog exists, and rejects when storage is unavailable or invalid.
   */
  loadCatalog(id: string): Promise<CatalogWorkspace | undefined>

  /** Transactionally removes identified working copies; IDs already absent are ignored. */
  deleteCatalogs(ids: readonly string[]): Promise<void>

  /** Transactionally removes every working copy managed by this repository. */
  deleteAllCatalogs(): Promise<void>
}

/**
 * Stable categories for browser-storage failures.
 *
 * - `unavailable`: IndexedDB is unsupported or disabled.
 * - `quota`: the browser rejected a write because storage is full.
 * - `failed`: an otherwise unclassified IndexedDB request or transaction failed.
 * - `not-found`: a catalog being updated does not exist in browser storage.
 * - `invalid-data`: stored records do not form a complete, valid catalog graph.
 * - `upgrade-failed`: a migration could not upgrade the saved records, so the upgrade was rolled back.
 * - `upgrade-incomplete`: an upgrade committed before its migrations finished, so the saved records may be half-migrated.
 * - `outdated`: browser storage is a newer version than this code, upgraded by another tab or a later release.
 */
export type CatalogStorageErrorCode =
  | 'unavailable'
  | 'quota'
  | 'failed'
  | 'not-found'
  | 'invalid-data'
  | 'upgrade-failed'
  | 'upgrade-incomplete'
  | 'outdated'

export class CatalogStorageError extends Error {
  name = 'CatalogStorageError'
  constructor(readonly code: CatalogStorageErrorCode, message: string) {
    super(message)
  }
}
