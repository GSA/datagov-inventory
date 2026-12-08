import type { IDBPDatabase, IDBPTransaction } from 'idb'

/**
 * Upgrades browser storage by one version, inside the upgrade transaction. Migration n (from 0) upgrades version n to
 * n + 1, so the database version is the number of migrations: append new ones and never change a released one.
 *
 * The transaction commits as soon as no request is pending, so a migration may only:
 * - create or delete stores and indexes;
 * - read, check, transform, write or delete records through `transaction`, awaiting only its requests and cursors.
 *
 * Never await a timer, `fetch`, another transaction, `transaction.done` or any other promise: the upgrade would commit
 * half-done, and the editor then refuses to open storage at that version. Saved records are untrusted: check each one's
 * shape and bounds before transforming it, and throw to abort the upgrade.
 */
export type Migration = (database: MigrationDatabase, transaction: MigrationTransaction) => void | Promise<void>

/** Migrations see stores as they were at their version, not as the current code types them. */
export type MigrationDatabase = IDBPDatabase<unknown>
export type MigrationTransaction = IDBPTransaction<unknown, string[], 'versionchange'>

/** Version 1 (#28). Names are literals so later code changes can't alter a released schema. */
const createCatalogStores: Migration = (database) => {
  database.createObjectStore('catalogs', { keyPath: 'id' })
  database.createObjectStore('metadataObjects', { keyPath: ['catalogId', 'id'] }).createIndex('catalogId', 'catalogId')
  database
    .createObjectStore('objectReferences', { keyPath: ['catalogId', 'parentId', 'property', 'ordinal'] })
    .createIndex('catalogId', 'catalogId')
}

export const MIGRATIONS: readonly Migration[] = [createCatalogStores]
