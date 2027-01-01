import { createContext, useContext, useEffect } from 'react'
import { useNavigate } from '@tanstack/react-router'
import type { CatalogGraph, CatalogObject, CatalogWorkspace } from './catalog/types'
import { usesOf } from './catalog/uses'
import { useValidationContext } from './validation/ValidationContext'
import { count, isolate, labelOf } from './tree'
import { editorPath } from './objectRoute'
import type { SavedCatalogSummary } from './storage/CatalogRepository'

export type SaveStatus = 'saved' | 'saving' | 'error'
export type RestoreResult = 'opened' | 'not-found' | 'locked'

export interface CatalogContextValue {
  /** The working copy open in this tab, if any. */
  open?: CatalogWorkspace
  /** Persists a newly accepted workspace, then opens it only after the write succeeds. */
  createAndOpen: (catalog: CatalogWorkspace) => Promise<void>
  /** Loads and opens a workspace by stable id, or reports that browser storage has no match. */
  restoreAndOpen: (id: string) => Promise<RestoreResult>
  /** Confirms the latest autosave before navigation leaves the current catalog. */
  prepareToLeaveEditor: () => Promise<void>
  /** Saves outstanding edits and releases this tab's ownership when it leaves the editor. */
  leaveEditor: () => Promise<void>
  /** Lists all working copies saved by this editor in this browser. */
  listCatalogs: () => Promise<SavedCatalogSummary[]>
  /** Deletes the identified browser-local working copies. */
  deleteCatalogs: (ids: readonly string[]) => Promise<void>
  /** Deletes every browser-local working copy. */
  deleteAllCatalogs: () => Promise<void>
  /** Updates an existing object and queues the changed workspace for autosave. */
  updateObject: (id: string, updates: Partial<CatalogObject>) => void
  /** Installs a graph with many changed objects as one edit, and queues one autosave. Links must be as they were. */
  updateObjects: (catalog: CatalogGraph) => void
  /** Removes one object reference, retains the detached object, and queues autosave. */
  removeLink: (parentId: string, property: string, childId: string) => void
  /** Deletes an object as graph rules allow and queues autosave. */
  deleteObject: (id: string) => void
  /** Adds an existing object to a field and queues autosave. `single` means the field holds one object, not a list. */
  linkObject: (parentId: string, property: string, childId: string, single: boolean) => void
  /** Creates and links a UUID-identified object, returns its id, and queues autosave. */
  createObject: (parentId: string, property: string, dcatClass: string, single: boolean) => string | undefined
  /** Creates a UUID-identified object that no field links to, returns its id, and queues autosave. */
  createDetachedObject: (dcatClass: string) => string | undefined
  /** Copies a shared object for one parent, returns the copy's id, and queues autosave. */
  copyObject: (parentId: string, property: string, targetId: string) => string | undefined
  /** Current persistence state of the latest in-memory working copy. */
  saveStatus: SaveStatus
  /** Failure from the latest autosave attempt, when `saveStatus` is `error`. */
  saveError?: Error
  /** Whether opening browser storage is taking longer than usual. */
  storageOpenDelayed: boolean
}

export const CatalogContext = createContext<CatalogContextValue | undefined>(undefined)

export function useCatalog(): CatalogContextValue {
  const catalog = useContext(CatalogContext)
  if (!catalog) throw new Error('useCatalog must be used within CatalogContext.Provider.')
  return catalog
}

/** Names the page in the browser tab and history, as each route changes (#30). */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | Inventory Editor`
  }, [title])
}

/**
 * "Edit a copy for this one" (#25): puts a copy of the shared `original` in its place in `parent`'s `property`, and
 * opens the copy with a note saying so.
 */
export function useEditCopy() {
  const { open, copyObject } = useCatalog()
  const { markStale } = useValidationContext()
  const navigate = useNavigate()
  return (parent: CatalogObject, property: string, original: CatalogObject) => {
    const id = copyObject(parent.id, property, original.id)
    if (!id || !open) return
    const others = (usesOf(open.catalog).get(original.id)?.length ?? 1) - 1
    markStale(parent.id)
    const rest = others === 1 ? 'The other place still uses' : `The other ${count(others)} places still use`
    navigate({
      to: '/editor/$',
      params: { _splat: editorPath(open, { id, dcatClass: original.dcatClass }) },
      state: {
        from: parent.id,
        notice: `This is a copy of ${isolate(labelOf(original))} for ${isolate(labelOf(parent))} only. ${rest} the original.`,
      },
    })
  }
}
