import { CatalogStorageError, type CatalogStorageErrorCode } from './storage/CatalogRepository'

export interface StorageErrorHelp {
  heading: string
  guidance: string
}

const HELP: Partial<Record<CatalogStorageErrorCode, StorageErrorHelp>> = {
  outdated: {
    heading: 'Reload to use the newer editor',
    guidance:
      'Browser storage was updated by a newer version of the editor, perhaps in another tab. Export any open catalog ' +
      'to keep your latest changes, then reload this page.',
  },
  'upgrade-failed': {
    heading: 'Keep your saved browser data',
    guidance:
      'The catalogs saved in this browser could not be upgraded for this version of the editor. They have not been ' +
      "changed or deleted. Reload the page to try again. If it still fails, don't clear this site's data, which " +
      'deletes them, and work from your last exported catalog file.',
  },
  'upgrade-incomplete': {
    heading: 'Saved browser data may be incomplete',
    guidance:
      'The browser storage update failed after changes were committed. Your saved catalogs may be incomplete or ' +
      "inconsistent. Reloading will not retry the failed update. Keep any exported catalog files, and don't clear " +
      "this site's browser data, which deletes saved catalogs.",
  },
}

/** What the user can do about a storage error, when the editor knows. */
export const storageErrorHelp = (error: unknown): StorageErrorHelp | undefined =>
  error instanceof CatalogStorageError ? HELP[error.code] : undefined
