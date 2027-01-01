import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  GovBanner,
  Header,
  Identifier,
  IdentifierGov,
  IdentifierIdentity,
  IdentifierLink,
  IdentifierLinkItem,
  IdentifierLinks,
  IdentifierLogo,
  IdentifierLogos,
  IdentifierMasthead,
  NavMenuButton,
  PrimaryNav,
  SiteAlert,
  Title,
} from '@trussworks/react-uswds'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
  useRouter,
} from '@tanstack/react-router'
import { CatalogContext, RestoreResult, SaveStatus, useCatalog } from './session'
import { AutosaveQueue } from './storage/AutosaveQueue'
import type { CatalogGraph, CatalogObject, CatalogWorkspace } from './catalog/types'
import { catalogGraphsEqual } from './catalog/equality'
import { keepIndex } from './catalog/uses'
import {
  copyFor,
  createDetached,
  createLinked,
  deleteObject,
  linkObject,
  removeLink,
  updateObject as updateCatalogObject,
} from './catalog/edit'
import { ValidationProvider, useValidationContext } from './validation/ValidationContext'
import ImportPage from './ImportPage'
import Editor from './Editor'
import CatalogsPage from './CatalogsPage'
import Help from './Help'
import { IndexedDbCatalogRepository } from './storage/IndexedDbCatalogRepository'
import { acquireCatalogEditLock, type CatalogEditLease } from './storage/CatalogEditLock'
import { CatalogStorageError } from './storage/CatalogRepository'
import { useUnsavedChangesWarning } from './useUnsavedChangesWarning'
import { editorAddress } from './objectRoute'

const catalogStorage = new IndexedDbCatalogRepository()
const CATALOG_DELETION_CHANNEL = 'datagov-inventory-catalog-deletions'

type CatalogDeletionMessage =
  | { type: 'catalogs-deleted'; ids: string[] }
  | { type: 'all-catalogs-deleted' }

function isCatalogDeletionMessage(value: unknown): value is CatalogDeletionMessage {
  if (!value || typeof value !== 'object' || !('type' in value)) return false
  if (value.type === 'all-catalogs-deleted') return true
  return value.type === 'catalogs-deleted' &&
    'ids' in value &&
    Array.isArray(value.ids) &&
    value.ids.every((id) => typeof id === 'string')
}

function catalogIdAtPath(pathname: string) {
  const editorPrefix = '/editor/'
  return pathname.startsWith(editorPrefix)
    ? editorAddress(pathname.slice(editorPrefix.length))?.catalogId
    : undefined
}

const GSA_REQUIRED_LINKS = [
  { label: 'About GSA', href: 'https://www.gsa.gov/about-gsa' },
  { label: 'Accessibility statement', href: 'https://www.gsa.gov/website-information/accessibility-statement' },
  { label: 'FOIA requests', href: 'https://www.gsa.gov/reference/freedom-of-information-act-foia' },
  {
    label: 'No FEAR Act data',
    href: 'https://www.gsa.gov/reference/civil-rights-programs/the-no-fear-act',
  },
  { label: 'Office of the Inspector General', href: 'https://www.gsaig.gov' },
  { label: 'Performance reports', href: 'https://www.gsa.gov/about-gsa/newsroom/budget-and-performance' },
  { label: 'Privacy policy', href: 'https://www.gsa.gov/website-information/website-policies#privacy' },
]

/**
 * The page frame. When the path changes, focus moves to the new page's main heading, or within the editor to the
 * object's heading, so keyboard and screen-reader users land on what changed (#30). An object opened from the
 * catalog tree keeps focus in the tree, so the user can keep moving through it (#23).
 */
function Layout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const router = useRouter()
  const { leaveEditor, prepareToLeaveEditor } = useCatalog()
  useEffect(
    () =>
      router.history.block({
        enableBeforeUnload: false,
        blockerFn: async ({ currentLocation, nextLocation }) => {
          const currentCatalogId = catalogIdAtPath(currentLocation.pathname)
          if (!currentCatalogId || currentCatalogId === catalogIdAtPath(nextLocation.pathname)) return false
          try {
            await prepareToLeaveEditor()
            return false
          } catch {
            return true
          }
        },
      }),
    [prepareToLeaveEditor, router],
  )
  useEffect(
    () =>
      router.subscribe('onRendered', ({ fromLocation, toLocation, pathChanged }) => {
        if (!fromLocation || !pathChanged) return
        const inEditor = (path: string) => path.startsWith('/editor')
        const object = inEditor(fromLocation.pathname) && inEditor(toLocation.pathname)
        if (inEditor(fromLocation.pathname) && !inEditor(toLocation.pathname)) {
          void leaveEditor().catch((error) => {
            console.error('Could not save changes and release catalog editing ownership:', error)
          })
        }
        if (document.activeElement?.closest('[role="tree"]')) return
        const { focus } = toLocation.state
        ;((focus && document.getElementById(focus)) ||
          (object && document.getElementById('detail-heading')) ||
          document.querySelector('h1'))?.focus()
      }),
    [leaveEditor, router],
  )
  const close = () => setMenuOpen(false)

  return (
    <>
      <GovBanner />
      {/* Every page says this is an alpha, and where to read its limits and give feedback (#32). */}
      <SiteAlert variant="info" slim aria-label="Alpha">
        <p className="usa-alert__text">
          <strong>Alpha:</strong> an early test version.{' '}
          <Link to="/help" className="usa-link" onClick={close}>
            Limits and feedback
          </Link>
        </p>
      </SiteAlert>
      <Header basic showMobileOverlay={menuOpen}>
        <div className="usa-nav-container">
          <div className="usa-navbar">
            <Title>
              <Link to="/" onClick={close}>
                Inventory Editor
              </Link>
            </Title>
            <NavMenuButton label="Menu" onClick={() => setMenuOpen(!menuOpen)} />
          </div>
          <PrimaryNav
            aria-label="Primary"
            mobileExpanded={menuOpen}
            onToggleMobileNav={close}
            items={[
              <Link
                key="catalogs"
                to="/"
                className="usa-nav__link"
                activeProps={{ className: 'usa-current' }}
                onClick={close}
              >
                <span>Saved catalogs</span>
              </Link>,
              <Link
                key="help"
                to="/help"
                className="usa-nav__link"
                activeProps={{ className: 'usa-current' }}
                onClick={close}
              >
                <span>Help</span>
              </Link>,
            ]}
          />
        </div>
      </Header>
      <main id="main-content" className="grid-container-widescreen padding-bottom-8">
        <Outlet />
      </main>
      <footer>
        <Identifier>
          <IdentifierMasthead aria-label="Agency identifier">
            <IdentifierLogos>
              <IdentifierLogo href="https://www.gsa.gov/">
                <img className="usa-identifier__logo-img" src="/gsa-seal-white.svg" alt="GSA seal" />
              </IdentifierLogo>
            </IdentifierLogos>
            <IdentifierIdentity domain="inventory.data.gov">
              Powered by the <IdentifierLink href="https://www.gsa.gov/">U.S. General Services Administration</IdentifierLink>
            </IdentifierIdentity>
          </IdentifierMasthead>
          <IdentifierLinks navProps={{ 'aria-label': 'Important links' }}>
            {GSA_REQUIRED_LINKS.map(({ label, href }) => (
              <IdentifierLinkItem key={href}>
                <IdentifierLink href={href}>{label}</IdentifierLink>
              </IdentifierLinkItem>
            ))}
          </IdentifierLinks>
          <IdentifierGov aria-label="U.S. government information and services">
            <div className="usa-identifier__usagov-description">Looking for U.S. government information and services?</div>
            <IdentifierLink href="https://www.usa.gov/">Visit USA.gov</IdentifierLink>
          </IdentifierGov>
        </Identifier>
      </footer>
    </>
  )
}

function NotFound() {
  return (
    <>
      <h1 tabIndex={-1}>Page not found</h1>
      <p>
        <Link to="/">Go to the start page</Link>
      </p>
    </>
  )
}

const root = createRootRoute({ component: Layout, notFoundComponent: NotFound })
const routeTree = root.addChildren([
  createRoute({ getParentRoute: () => root, path: '/', component: CatalogsPage }),
  createRoute({
    getParentRoute: () => root,
    path: 'import',
    component: ImportPage,
  }),
  // Every valid editor address begins with an identity-bearing catalog UUID token; bare /editor is invalid.
  createRoute({
    getParentRoute: () => root,
    path: 'editor/$',
    component: Editor,
  }),
  createRoute({ getParentRoute: () => root, path: 'help', component: Help }),
])

const router = createRouter({ routeTree })

/** What a link can pass to the page it opens, without putting it in the address (#25). */
declare module '@tanstack/history' {
  interface HistoryState {
    /** The object the user came from, so "Back to …" returns there when the object is used in several places. */
    from?: string
    /** The id of the element to focus instead of the heading: the row "Back to …" returns to. */
    focus?: string
    /** A note to show on the page that opens: that the object was just created or copied. */
    notice?: string
  }
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

function AppContent() {
  const { catalogSummary, setCatalogSummary } = useValidationContext()
  const catalogSummaryRef = useRef(catalogSummary)
  catalogSummaryRef.current = catalogSummary
  const [open, setOpen] = useState<CatalogWorkspace>()
  const openRef = useRef(open)
  openRef.current = open
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved')
  const [saveError, setSaveError] = useState<Error>()
  const autosaveQueue = useRef(new AutosaveQueue<CatalogWorkspace>((catalog) => catalogStorage.saveCatalog(catalog)))
  const hasUnsavedChangesRef = useRef(false)
  const catalogGeneration = useRef(0)
  const activeEditLease = useRef<{ id: string; lease: CatalogEditLease } | undefined>(undefined)
  const deletionChannel = useRef<BroadcastChannel | undefined>(undefined)
  const pendingRestores = useRef(new Map<string, Promise<RestoreResult>>())
  const ownershipTransitions = useRef(Promise.resolve())
  useUnsavedChangesWarning(hasUnsavedChangesRef)
  const storageOpenDelayed = useSyncExternalStore(catalogStorage.subscribeToStorageOpenDelay, catalogStorage.isStorageOpenDelayed)

  /**
   * Sets the open catalog (which could be no catalog) and resets save state.
   * Call only after a successful storage operation, not for in-memory edits.
   */
  const installDurableCatalog = useCallback((catalog: CatalogWorkspace | undefined) => {
    catalogGeneration.current++
    hasUnsavedChangesRef.current = false
    setOpen(catalog)
    setSaveError(undefined)
    setSaveStatus('saved')
  }, [])

  /**
   * Waits until the current catalog's latest snapshot is durable before switching catalogs.
   * A failed final save rejects the switch so the in-memory unsaved catalog is not discarded.
   */
  const flushAutosave = useCallback(() => autosaveQueue.current.flush(), [])

  const runOwnershipTransition = useCallback(<T,>(transition: () => Promise<T>): Promise<T> => {
    const operation = ownershipTransitions.current.then(transition)
    ownershipTransitions.current = operation.then(() => undefined, () => undefined)
    return operation
  }, [])

  const releaseCurrentCatalog = useCallback(async () => {
    const active = activeEditLease.current
    if (!active) return
    await flushAutosave()
    await active.lease.release()
    if (activeEditLease.current === active) {
      activeEditLease.current = undefined
      installDurableCatalog(undefined)
    }
  }, [flushAutosave, installDurableCatalog])

  const leaveEditor = useCallback(() => runOwnershipTransition(releaseCurrentCatalog), [
    releaseCurrentCatalog,
    runOwnershipTransition,
  ])
  const prepareToLeaveEditor = useCallback(
    () => runOwnershipTransition(flushAutosave),
    [flushAutosave, runOwnershipTransition],
  )

  const invalidateDeletedCatalogs = useCallback((ids?: readonly string[]) => runOwnershipTransition(async () => {
    const active = activeEditLease.current
    const currentOpen = openRef.current
    const wasOpenDeleted = !!currentOpen && (!ids || ids.includes(currentOpen.id))
    const activeWasDeleted = !!active && (!ids || ids.includes(active.id))
    if (!wasOpenDeleted && !activeWasDeleted) return

    installDurableCatalog(undefined)
    await autosaveQueue.current.discardPendingAndWait()
    if (activeWasDeleted) {
      await active.lease.release()
      if (activeEditLease.current === active) activeEditLease.current = undefined
    }
  }), [installDurableCatalog, runOwnershipTransition])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(CATALOG_DELETION_CHANNEL)
    deletionChannel.current = channel
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!isCatalogDeletionMessage(data)) return
      const ids = data.type === 'catalogs-deleted' ? data.ids : undefined
      void invalidateDeletedCatalogs(ids).catch((error) => {
        console.error('Could not close the editor after catalog deletion:', error)
      })
    }
    return () => {
      channel.close()
      if (deletionChannel.current === channel) deletionChannel.current = undefined
    }
  }, [invalidateDeletedCatalogs])

  const announceCatalogDeletion = useCallback((message: CatalogDeletionMessage) => {
    try {
      deletionChannel.current?.postMessage(message)
    } catch (error) {
      console.error('Could not notify other tabs about catalog deletion:', error)
    }
  }, [])

  const createAndOpen = useCallback((catalog: CatalogWorkspace) => runOwnershipTransition(async () => {
    await releaseCurrentCatalog()
    const lease = await acquireCatalogEditLock(catalog.id)
    if (!lease) throw new Error('This catalog is already being edited in another tab.')
    try {
      await catalogStorage.createCatalog(catalog)
      activeEditLease.current = { id: catalog.id, lease }
      installDurableCatalog(catalog)
    } catch (error) {
      await lease.release()
      throw error
    }
  }), [installDurableCatalog, releaseCurrentCatalog, runOwnershipTransition])

  const restoreAndOpen = useCallback((id: string): Promise<RestoreResult> => {
    const pending = pendingRestores.current.get(id)
    if (pending) return pending

    const restore = async (): Promise<RestoreResult> => {
      if (activeEditLease.current?.id === id && openRef.current?.id === id) return 'opened'
      await releaseCurrentCatalog()
      const lease = await acquireCatalogEditLock(id)
      if (!lease) return 'locked'
      try {
        const catalog = await catalogStorage.loadCatalog(id)
        if (!catalog) {
          await lease.release()
          return 'not-found'
        }
        const previousCheck = catalogSummaryRef.current
        if (
          previousCheck?.catalogId === catalog.id &&
          catalogGraphsEqual(previousCheck.catalog, catalog.catalog)
        ) {
          setCatalogSummary({ ...previousCheck, catalog: catalog.catalog })
        }
        activeEditLease.current = { id, lease }
        installDurableCatalog(catalog)
        return 'opened'
      } catch (error) {
        await lease.release()
        throw error
      }
    }

    const operation = runOwnershipTransition(restore)
    pendingRestores.current.set(id, operation)
    void operation.finally(() => {
      if (pendingRestores.current.get(id) === operation) pendingRestores.current.delete(id)
    }).catch(() => {})
    return operation
  }, [installDurableCatalog, releaseCurrentCatalog, runOwnershipTransition, setCatalogSummary])

  const listCatalogs = useCallback(() => catalogStorage.listCatalogs(), [])

  const deleteCatalogs = useCallback(async (ids: readonly string[]) => {
    const deletesOpenCatalog = !!open && ids.includes(open.id)
    if (deletesOpenCatalog) await autosaveQueue.current.discardPendingAndWait()
    await catalogStorage.deleteCatalogs(ids)
    const active = activeEditLease.current
    if (active && ids.includes(active.id)) {
      await active.lease.release()
      if (activeEditLease.current === active) activeEditLease.current = undefined
    }
    if (deletesOpenCatalog) installDurableCatalog(undefined)
    announceCatalogDeletion({ type: 'catalogs-deleted', ids: [...new Set(ids)] })
  }, [open, installDurableCatalog, announceCatalogDeletion])

  const deleteAllCatalogs = useCallback(async () => {
    await autosaveQueue.current.discardPendingAndWait()
    await catalogStorage.deleteAllCatalogs()
    const active = activeEditLease.current
    if (active) {
      await active.lease.release()
      if (activeEditLease.current === active) activeEditLease.current = undefined
    }
    installDurableCatalog(undefined)
    announceCatalogDeletion({ type: 'all-catalogs-deleted' })
  }, [installDurableCatalog, announceCatalogDeletion])

  const autosave = useCallback((catalog: CatalogWorkspace) => {
    const generation = catalogGeneration.current
    hasUnsavedChangesRef.current = true
    setSaveStatus('saving')
    setSaveError(undefined)
    autosaveQueue.current.enqueue(catalog)
    void autosaveQueue.current.flush().then(
      () => {
        if (catalogGeneration.current === generation) {
          hasUnsavedChangesRef.current = false
          setSaveStatus('saved')
        }
      },
      (error) => {
        if (catalogGeneration.current === generation) {
          if (error instanceof CatalogStorageError && error.code === 'not-found') {
            void invalidateDeletedCatalogs([catalog.id]).catch((invalidationError) => {
              console.error('Could not close the editor after its catalog was deleted:', invalidationError)
            })
            return
          }
          setSaveError(error instanceof Error ? error : new Error(String(error)))
          setSaveStatus('error')
        }
      },
    )
  }, [invalidateDeletedCatalogs])

  /**
   * All in-memory edits must use this path so the changed workspace is queued for autosave.
   */
  const installEdit = useCallback((catalog: CatalogWorkspace) => {
    setOpen(catalog)
    autosave(catalog)
  }, [autosave])

  const updateObject = useCallback((id: string, updates: Partial<CatalogObject>) => {
    if (!open) return
    const catalog = updateCatalogObject(open.catalog, id, updates)
    // Nothing changed, so the catalog keeps its identity, and a catalog check stays current.
    if (catalog === open.catalog) return
    // Saving a field's text leaves every link as it was, so the usage index stays valid.
    if (!updates.links) keepIndex(open.catalog.objects, catalog.objects)
    installEdit({ ...open, catalog })
  }, [installEdit, open])

  const updateObjects = useCallback((catalog: CatalogGraph) => {
    if (!open || catalog === open.catalog) return
    keepIndex(open.catalog.objects, catalog.objects)
    installEdit({ ...open, catalog })
  }, [installEdit, open])

  const handleRemoveLink = useCallback((parentId: string, property: string, childId: string) => {
    if (!open) return

    const { catalog } = removeLink(open.catalog, parentId, property, childId)
    installEdit({ ...open, catalog })
  }, [installEdit, open])

  const handleDeleteObject = useCallback((id: string) => {
    if (!open) return

    const { catalog } = deleteObject(open.catalog, id)
    installEdit({ ...open, catalog })
  }, [installEdit, open])

  const handleLinkObject = useCallback((parentId: string, property: string, childId: string, single: boolean) => {
    if (!open) return
    const catalog = linkObject(open.catalog, parentId, property, childId, single)
    installEdit({ ...open, catalog })
  }, [installEdit, open])

  const handleCreateObject = useCallback((parentId: string, property: string, dcatClass: string, single: boolean) => {
    if (!open) return undefined
    const { catalog, id } = createLinked(open.catalog, parentId, property, dcatClass, single)
    installEdit({ ...open, catalog })
    return id
  }, [installEdit, open])

  const handleCreateDetachedObject = useCallback((dcatClass: string) => {
    if (!open) return undefined
    const { catalog, id } = createDetached(open.catalog, dcatClass)
    installEdit({ ...open, catalog })
    return id
  }, [installEdit, open])

  const handleCopyObject = useCallback((parentId: string, property: string, targetId: string) => {
    if (!open) return undefined
    const { catalog, id } = copyFor(open.catalog, parentId, property, targetId)
    installEdit({ ...open, catalog })
    return id
  }, [installEdit, open])

  return (
    <CatalogContext.Provider value={{
      open,
      createAndOpen,
      restoreAndOpen,
      prepareToLeaveEditor,
      leaveEditor,
      listCatalogs,
      deleteCatalogs,
      deleteAllCatalogs,
      updateObject,
      updateObjects,
      removeLink: handleRemoveLink,
      deleteObject: handleDeleteObject,
      linkObject: handleLinkObject,
      createObject: handleCreateObject,
      createDetachedObject: handleCreateDetachedObject,
      copyObject: handleCopyObject,
      saveStatus,
      saveError,
      storageOpenDelayed,
    }}>
      <RouterProvider router={router} />
    </CatalogContext.Provider>
  )
}

export default function App() {
  return (
    <ValidationProvider>
      <AppContent />
    </ValidationProvider>
  )
}
