import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, AlertHeading, AlertText, Button, ButtonGroup, Icon } from '@trussworks/react-uswds'
import { Link } from '@tanstack/react-router'
import { useCatalog, usePageTitle } from './session'
import { catalogPath } from './objectRoute'
import type { SavedCatalogSummary } from './storage/CatalogRepository'
import StartPage from './StartPage'
import { readUiSession, updateUiSession } from './storage/uiSession'

type CatalogsState =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; catalogs: SavedCatalogSummary[] }

const count = (value: number, noun: string) => `${value.toLocaleString('en-US')} ${value === 1 ? noun : `${noun}s`}`

function CatalogSummary({ catalog, confirming, deleting, onRequestDelete, onCancelDelete, onConfirmDelete }: {
  catalog: SavedCatalogSummary
  confirming?: boolean
  deleting?: boolean
  onRequestDelete?: () => void
  onCancelDelete?: () => void
  onConfirmDelete?: () => void
}) {
  const keepCatalogButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (confirming) keepCatalogButton.current?.focus()
  }, [confirming])
  return (
    <li className="saved-catalog saved-catalog--compact padding-y-2 border-top-1px border-base-lighter">
      <div className="saved-catalog__row">
        <div className="flex-1 minw-0">
          <div className="saved-catalog__heading">
            <h2 className="font-heading-md margin-y-0 text-break">
              <Link to="/editor/$" params={{ _splat: catalogPath(catalog.id) }} className="usa-link">
                <bdi>{catalog.title}</bdi>
              </Link>
            </h2>
          </div>
          <p className="saved-catalog__metadata margin-y-05 text-base-dark text-break">
            From <bdi>{catalog.sourceName}</bdi> · {count(catalog.objectCount, 'object')}
            {' · '}Created {new Date(catalog.createdAt).toLocaleString()}
            {' · '}Last saved {new Date(catalog.updatedAt).toLocaleString()}
          </p>
        </div>
        {onRequestDelete && !confirming && (
          <Button
            type="button"
            outline
            className="saved-catalog__action catalog-delete-outline"
            title={`Delete ${catalog.title}`}
            aria-label={`Delete ${catalog.title}`}
            onClick={onRequestDelete}
          >
            <Icon.Delete aria-hidden="true" focusable={false} size={3} />
          </Button>
        )}
      </div>
      {confirming && (
            <Alert type="warning" className="margin-top-2">
              <h3 id={`delete-catalog-heading-${catalog.id}`} className="usa-alert__heading text-break">
                Delete <bdi>{catalog.title}</bdi>?
              </h3>
              <AlertText>This removes the working data from this browser. This cannot be undone.</AlertText>
              <ButtonGroup className="catalog-actions margin-top-2">
                {[
                  <Button key="keep" ref={keepCatalogButton} type="button" outline aria-describedby={`delete-catalog-heading-${catalog.id}`} onClick={onCancelDelete}>Keep catalog</Button>,
                  <Button key="delete" type="button" secondary aria-disabled={deleting || undefined} onClick={() => { if (!deleting) onConfirmDelete?.() }}>
                    {deleting ? 'Deleting…' : 'Delete catalog'}
                  </Button>,
                ]}
              </ButtonGroup>
            </Alert>
      )}
    </li>
  )
}

export default function CatalogsPage() {
  usePageTitle('Saved catalogs')
  const { listCatalogs, deleteCatalogs, deleteAllCatalogs } = useCatalog()
  const [state, setState] = useState<CatalogsState>({ status: 'loading' })
  const [hasHadCatalog, setHasHadCatalog] = useState(() => Boolean(readUiSession().hasHadCatalog))
  const [confirm, setConfirm] = useState<{ type: 'catalog'; id: string } | { type: 'all' }>()
  const [result, setResult] = useState<string>()
  const [actionError, setActionError] = useState<Error>()
  const [deleting, setDeleting] = useState(false)
  const keepCatalogsButton = useRef<HTMLButtonElement>(null)

  const load = useCallback(() => {
     setState({ status: 'loading' })
     void listCatalogs().then(
        (catalogs) => {
          if (catalogs.length > 0) {
            updateUiSession((current) => ({ ...current, hasHadCatalog: true }))
            setHasHadCatalog(true)
          }
          setState({ status: 'ready', catalogs })
        },
       (error) => setState({ status: 'error', error: error instanceof Error ? error : new Error(String(error)) }),
     )
  }, [listCatalogs])

  useEffect(load, [load])

  useEffect(() => {
    if (confirm?.type === 'all') keepCatalogsButton.current?.focus()
  }, [confirm])

  const remove = async () => {
    const ids = confirm?.type === 'all' && state.status === 'ready'
      ? state.catalogs.map(({ id }) => id)
      : confirm?.type === 'catalog' ? [confirm.id] : []
    if (!confirm || ids.length === 0) return
    setDeleting(true)
    setActionError(undefined)
    try {
      if (confirm.type === 'all') await deleteAllCatalogs()
      else await deleteCatalogs(ids)
      setResult(`${count(ids.length, 'catalog')} ${ids.length === 1 ? 'was' : 'were'} deleted from this browser.`)
      setConfirm(undefined)
      load()
    } catch (error) {
      setActionError(error instanceof Error ? error : new Error(String(error)))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      {!hasHadCatalog && !result && state.status === 'ready' && state.catalogs.length === 0 ? <StartPage /> : (
        <>
          <div className="catalog-page-heading">
            <h1 tabIndex={-1} className="margin-y-0">Saved catalogs</h1>
            <Link to="/import" className="usa-button margin-0">Add a catalog</Link>
          </div>
          <Alert type="info" slim className="margin-y-3 width-full maxw-tablet-lg">
            <AlertText>
              Your catalogs are saved only in this browser, on this device. Export backups in case your browser data is cleared.{' '}
              <Link to="/help" hash="catalog-storage" state={{ focus: 'catalog-storage' }} className="usa-link">
                More about catalog storage
              </Link>
            </AlertText>
          </Alert>
        </>
      )}
      {result && <Alert type="success" slim role="status"><AlertText>{result}</AlertText></Alert>}
      {actionError && <Alert type="error" slim role="alert"><AlertText>Catalogs could not be deleted. {actionError.message}</AlertText></Alert>}
      {state.status === 'ready' && state.catalogs.length === 0 && (hasHadCatalog || result) && (
        <p>No catalogs are saved in this browser.</p>
      )}

      {state.status === 'loading' && <p role="status">Checking this browser for saved catalogs…</p>}
      {state.status === 'error' && (
        <Alert type="error" role="alert">
          <AlertHeading level="h2">Saved catalogs are unavailable</AlertHeading>
          <AlertText>The editor could not read browser storage. Reload the page to try again.</AlertText>
        </Alert>
      )}
      {state.status === 'ready' && state.catalogs.length > 0 && (
        <>
          <section className="margin-top-2" aria-label="Saved catalogs">
            <div className="catalog-list-toolbar">
              <span className="catalog-list-toolbar__count text-bold font-sans-md">{count(state.catalogs.length, 'catalog')}</span>
              <div className="catalog-list-toolbar__summary">
                {!confirm && <Button type="button" outline className="catalog-delete-outline" onClick={() => setConfirm({ type: 'all' })}>Delete all catalogs</Button>}
              </div>
            </div>
            {confirm?.type === 'all' && (
              <Alert type="warning" className="margin-y-2">
                <h2 id="delete-all-catalogs-heading" className="usa-alert__heading">
                  Delete all catalogs?
                </h2>
                <AlertText>
                  This clears every catalog saved in this browser for this editor. This cannot be undone.
                </AlertText>
                <ButtonGroup className="catalog-actions margin-top-2">
                  {[
                    <Button key="keep" ref={keepCatalogsButton} type="button" outline aria-describedby="delete-all-catalogs-heading" onClick={() => setConfirm(undefined)}>Keep catalogs</Button>,
                    <Button key="delete" type="button" secondary aria-disabled={deleting || undefined} onClick={() => { if (!deleting) void remove() }}>
                      {deleting ? 'Deleting…' : 'Delete all catalogs'}
                    </Button>,
                  ]}
                </ButtonGroup>
              </Alert>
            )}
            <ul className="add-list-reset border-bottom-1px border-base-lighter">
              {state.catalogs.map((catalog) => (
                <CatalogSummary
                  key={catalog.id}
                  catalog={catalog}
                  confirming={confirm?.type === 'catalog' && confirm.id === catalog.id}
                  deleting={deleting}
                  onRequestDelete={() => setConfirm({ type: 'catalog', id: catalog.id })}
                  onCancelDelete={() => setConfirm(undefined)}
                  onConfirmDelete={() => void remove()}
                />
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  )
}
