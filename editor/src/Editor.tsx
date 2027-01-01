import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Accordion, Alert, AlertHeading, AlertText, Button, ButtonGroup, Icon } from '@trussworks/react-uswds'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import type { CatalogObject, CatalogWorkspace } from './catalog/types'
import { getFormModel } from './schema'
import { useCatalog, usePageTitle } from './session'
import { findParentLinks } from './catalog/edit'
import { CatalogTree } from './CatalogTree'
import { ObjectForm } from './ObjectForm'
import { ReplacePane } from './ReplacePane'
import { classLabel, fieldLabel, saveStatusLabels } from './labels'
import { ancestorIds, count, labelOf, parentsOf } from './tree'
import { editorAddress, editorPath } from './objectRoute'
import { useValidation } from './validation/useValidation'
import { ValidationSummary } from './validation/ValidationSummary'
import { CatalogCheckStatus } from './validation/CatalogCheckStatus'
import { useDelayedFlag } from './validation/useDelayedFlag'
import { ExportWarningDialog } from './validation/ExportWarningDialog'
import { storageErrorHelp, type StorageErrorHelp } from './storageErrorHelp'
import { StorageOpenDelayNotice } from './StorageOpenDelayNotice'
import { FOLD_OVER } from './useFold'
import { useValidatorApiCheck } from './validatorApi/useValidatorApiCheck'
import { ValidatorApiResults } from './validatorApi/ValidatorApiResults'
import { UNAVAILABLE_STATUSES } from './validatorApi/unavailableHeadings'
import {
  CATALOG_EDIT_LOCK_UNAVAILABLE_MESSAGE,
  CatalogEditLockUnavailableError,
} from './storage/CatalogEditLock'
import type { ValidatorApiResult } from './validatorApi/types'
import { useRequiredFieldsCheck } from './validation/useRequiredFieldsCheck'
import { MissingRequiredFields } from './validation/MissingRequiredFields'
import type { MissingRequired } from './validation/requiredFields'

function dataGovStatusOf(result: ValidatorApiResult) {
  if (result.outcome === 'unavailable') return UNAVAILABLE_STATUSES[result.reason]
  if (result.outcome === 'refused') return 'Data.gov validator: could not check this catalog.'
  const errors = result.errors.length
  return `Data.gov validator: ${errors ? `${count(errors)} ${errors === 1 ? 'error' : 'errors'}` : 'no errors'} found.`
}

function requiredStatusOf(missing: MissingRequired[]) {
  const fields = missing.reduce((sum, object) => sum + object.fields.length, 0)
  if (fields === 0) return 'No required fields are missing.'
  return `${count(fields)} required ${fields === 1 ? 'field is' : 'fields are'} missing.`
}

/** A link to an object. */
function ObjectLink({
  object,
  open,
  children,
  ...props
}: {
  object: CatalogObject
  open: CatalogWorkspace
  children: ReactNode
  className?: string
}) {
  return (
    <Link
      to="/editor/$"
      params={{ _splat: editorPath(open, object) }}
      activeOptions={{ exact: true }}
      data-paged-item
      {...props}
    >
      {children}
    </Link>
  )
}

/**
 * The objects above the open one, from the catalog down. Followed through links, never guessed from the opaque id.
 */
function Breadcrumb({
  object,
  open,
  parents,
}: {
  object: CatalogObject
  open: CatalogWorkspace
  parents: Map<string, string[]>
}) {
  const ancestors = ancestorIds(object.id, parents).map((id) => open.catalog.objects.get(id)!)
  if (ancestors.length === 0) return null
  return (
    // Hidden on phones, where USWDS shows only its last link, "← parent", beside the form's own "← Back to …".
    <nav className="usa-breadcrumb padding-top-0 display-none tablet:display-block" aria-label="Where this object is">
      <ol className="usa-breadcrumb__list">
        {ancestors.map((ancestor) => (
          <li key={ancestor.id} className="usa-breadcrumb__list-item">
            <ObjectLink object={ancestor} open={open} className="usa-breadcrumb__link">
              <bdi>{labelOf(ancestor)}</bdi>
            </ObjectLink>
          </li>
        ))}
        <li className="usa-breadcrumb__list-item usa-current" aria-current="page">
          <bdi>{labelOf(object)}</bdi>
        </li>
      </ol>
    </nav>
  )
}

/** Delete an object from the open catalog after confirmation. */
function DeleteObject({ object, open }: { object: CatalogObject; open: CatalogWorkspace }) {
  const { deleteObject } = useCatalog()
  const catalog = open.catalog
  const navigate = useNavigate()
  const [parentReferences, setParentReferences] = useState<{ key: string; parentLabel: string; fieldLabel: string }[]>()
  const deleteButton = useRef<HTMLButtonElement>(null)
  const confirming = parentReferences !== undefined
  // Focus starts on the confirmation heading and returns to Delete when the object is kept.
  const opened = useRef(false)
  useEffect(() => {
    if (confirming) document.getElementById('delete-heading')?.focus()
    else if (opened.current) deleteButton.current?.focus()
    opened.current = confirming
  }, [confirming])

  const handleDeleteClick = () => {
    const parentLinks = findParentLinks(catalog, object.id)

    setParentReferences(
      parentLinks.map((link) => {
        const parent = catalog.objects.get(link.parentId)!
        return { key: `${link.parentId} ${link.property} ${link.position}`, parentLabel: labelOf(parent), fieldLabel: fieldLabel(link.property) }
      }),
    )
  }

  const handleConfirmDelete = () => {
    const firstParentId = findParentLinks(catalog, object.id)[0]?.parentId ?? catalog.rootId
    // Navigate to catalog root if deleted object was shared
    const destination = parentReferences && parentReferences.length > 1 ? catalog.rootId : firstParentId
    deleteObject(object.id)
    setParentReferences(undefined)
    navigate({ to: '/editor/$', params: { _splat: editorPath(open, catalog.objects.get(destination)!) } })
  }

  const placeList = parentReferences && (
    <ul className="usa-list">
      {parentReferences.map((reference) => (
        <li key={reference.key}><bdi>{reference.parentLabel}</bdi> › {reference.fieldLabel}</li>
      ))}
    </ul>
  )

  return (
    <div className="maxw-tablet margin-top-5 padding-top-3 border-top-1px border-base-lighter">
      {confirming ? (
        <Alert type="warning" className="margin-top-0">
          <AlertHeading level="h3" id="delete-heading" tabIndex={-1}>
            {parentReferences.length > 1 ? 'Delete this shared object?' : 'Delete this object?'}
          </AlertHeading>
          {parentReferences.length > 1 ? (
            <>
              <AlertText><strong><bdi>{labelOf(object)}</bdi></strong> is used in {count(parentReferences.length)} places:</AlertText>
              {/* Folded when there are many, as "Used in" folds them; the line above gives the count. */}
              {parentReferences.length > FOLD_OVER ? (
                <Accordion
                  bordered={false}
                  items={[{ id: 'delete-places', title: 'Places', headingLevel: 'h4', expanded: false, content: placeList }]}
                />
              ) : (
                placeList
              )}
              <AlertText>Deleting it removes it from all of them.</AlertText>
            </>
          ) : (
            <AlertText><strong><bdi>{labelOf(object)}</bdi></strong> is not used anywhere else in this catalog.</AlertText>
          )}

          <ButtonGroup className="margin-top-2">
            <Button type="button" outline onClick={() => setParentReferences(undefined)}>
              Keep object
            </Button>
            <Button type="button" secondary onClick={handleConfirmDelete}>
              {parentReferences.length > 1 ? `Delete from all ${count(parentReferences.length)} places` : 'Delete object'}
            </Button>
          </ButtonGroup>
        </Alert>
      ) : (
        <Button ref={deleteButton} type="button" onClick={handleDeleteClick} secondary>
          Delete object
        </Button>
      )}
    </div>
  )
}

/** The catalog root is deleted with its whole catalog, on the Saved catalogs page, which needs working storage. */
function DeleteCatalogHelp() {
  const { saveError } = useCatalog()
  if (saveError) return null
  return (
    <div className="maxw-tablet margin-top-5 padding-top-3 border-top-1px border-base-lighter">
      <p className="margin-y-0">
        To delete this whole catalog, go to{' '}
        <Link to="/" className="usa-link">
          Saved catalogs
        </Link>
        .
      </p>
    </div>
  )
}

function ObjectDetail({
  object,
  open,
  parents,
}: {
  object: CatalogObject
  open: CatalogWorkspace
  parents: Map<string, string[]>
}) {
  const model = getFormModel(object.dcatClass)
  const deletion =
    object.id === open.catalog.rootId ? <DeleteCatalogHelp /> : <DeleteObject object={object} open={open} />

  if (!model) {
    return (
      <section aria-labelledby="detail-heading">
        <Breadcrumb object={object} open={open} parents={parents} />
        <h2 id="detail-heading" tabIndex={-1}>
          {labelOf(object)}
        </h2>
        <p>No form model available for {classLabel(object.dcatClass)}</p>
        {deletion}
      </section>
    )
  }

  return (
    <>
      <Breadcrumb object={object} open={open} parents={parents} />
      <ObjectForm object={object} model={model} parentId={ancestorIds(object.id, parents).pop()} />
      {deletion}
    </>
  )
}

/** The editor for the open catalog: what it holds on the left, the object at this address on the right. */
function CatalogView({ open, id }: { open: CatalogWorkspace; id: string }) {
  const { objects, rootId } = open.catalog
  const root = objects.get(rootId)!
  const object = objects.get(id)
  const parents = useMemo(() => parentsOf(open.catalog), [open.catalog])
  const { saveStatus, saveError } = useCatalog()
  const [exportStatus, setExportStatus] = useState<{ type: 'success' | 'error'; message: string }>()
  const [showExportWarning, setShowExportWarning] = useState(false)
  // The object the pane was opened at: choosing another object in the tree shows that object's form instead.
  const [replacingAt, setReplacingAt] = useState<string>()
  const showReplace = replacingAt === id
  const { validateCatalog, catalogSummary, isReady } = useValidation()
  // The last check of this catalog. Any change since (an edit, link, create, copy or delete) makes a new graph,
  // so comparing the two is enough to tell it is out of date.
  const check = catalogSummary?.catalogId === open.id ? catalogSummary : undefined
  const checkIsStale = check !== undefined && check.catalog !== open.catalog
  // Whether a check's errors are listed: the user's choice, kept across checks.
  const [showValidationSummary, setShowValidationSummary] = useState(true)
  const [isValidatingCatalog, setIsValidatingCatalog] = useState(false)
  // Most checks finish before a person would notice (a 3,000-dataset catalog in about 0.2 s), so the button says
  // "Validating…" only if a check runs past 400 ms, and then for at least 500 ms, so it neither flashes nor blinks.
  const showValidating = useDelayedFlag(isValidatingCatalog, 400, 500)
  const [validationResult, setValidationResult] = useState('')
  const dataGov = useValidatorApiCheck(open.catalog)
  const showChecking = useDelayedFlag(dataGov.checking, 400, 500)
  const [dataGovStatus, setDataGovStatus] = useState('')
  const required = useRequiredFieldsCheck(open.catalog)
  const showRequiredChecking = useDelayedFlag(required.checking, 400, 500)
  const [showRequiredFields, setShowRequiredFields] = useState(false)
  const [requiredStatus, setRequiredStatus] = useState('')
  const navigate = useNavigate()
  const openObject = (objectId: string) => {
    navigate({ to: '/editor/$', params: { _splat: editorPath(open, objects.get(objectId)!) } })
  }

  usePageTitle(object ? `${labelOf(object)} (${classLabel(object.dcatClass)})` : 'Not found')

  const handleValidateCatalog = async () => {
    // Ignores clicks while busy instead of disabling the button, which would take focus from it.
    if (isValidatingCatalog || showValidating) return
    setIsValidatingCatalog(true)
    setValidationResult('')
    try {
      const { totalErrors } = await validateCatalog()
      setValidationResult(
        `Validation finished: ${totalErrors ? `${count(totalErrors)} ${totalErrors === 1 ? 'error' : 'errors'}` : 'no errors'} found.`,
      )
    } catch (error) {
      console.error('Catalog validation failed:', error)
      setValidationResult('Validation could not finish. Try again.')
    } finally {
      setIsValidatingCatalog(false)
    }
  }

  const handleCheckWithDataGov = async () => {
    if (dataGov.checking || showChecking || dataGov.coolingDown) return
    setDataGovStatus('')
    try {
      setDataGovStatus(dataGovStatusOf(await dataGov.check()))
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error
    }
  }

  const handleRequiredFields = async () => {
    if (required.checking || showRequiredChecking) return
    if (showRequiredFields) {
      setShowRequiredFields(false)
      return
    }
    setRequiredStatus('')
    try {
      setRequiredStatus(requiredStatusOf(await required.check()))
      setShowRequiredFields(true)
    } catch (error) {
      console.error('Required fields check failed:', error)
      setRequiredStatus('The required fields check could not finish. Try again.')
    }
  }

  function initiateExport() {
    if (check && !check.valid) {
      setShowExportWarning(true)
      return
    }
    performExport()
  }

  async function performExport() {
    setExportStatus(undefined)
    setShowExportWarning(false)

    try {
      const { assemble } = await import('./catalog/assemble')
      const result = assemble(open.catalog)
      const text = JSON.stringify(result.output, null, 2)
      const blob = new Blob([text], { type: 'application/json' })

      const output = result.output as Record<string, unknown>
      const title = typeof output.title === 'string' && output.title ? output.title : open.sourceName.replace(/\.json$/i, '')
      const catalogTitle = title
        .replace(/[/\\:*?"<>|]/g, '-')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .toLowerCase()
      const date = new Date().toISOString().slice(0, 10)
      const filename = `${catalogTitle}-${date}.json`

      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.click()
      URL.revokeObjectURL(url)

      let message = 'Catalog exported successfully'
      if (check && !check.valid) {
        message += ` (with ${check.totalErrors} validation ${check.totalErrors === 1 ? 'error' : 'errors'})`
      }
      if (result.sharedObjects.length > 0) {
        message += `. Note: ${result.sharedObjects.length} shared ${result.sharedObjects.length === 1 ? 'object was' : 'objects were'} duplicated at each reference point (DCAT-US 3.0 has no reference format).`
      }

      setExportStatus({ type: 'success', message })
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      setExportStatus({
        type: 'error',
        message: `Export failed: ${message}`,
      })
    }
  }

  return (
    <>
      <SavedCatalogsLink />
      <h1 tabIndex={-1} className="text-break margin-bottom-0">
        <bdi>{labelOf(root)}</bdi>
      </h1>
      <p className="margin-top-1 text-base-dark">
        From <bdi>{open.sourceName}</bdi> · {count(objects.size)} {objects.size === 1 ? 'object' : 'objects'}
        {/* Kept on one line, so a phone never splits the count from what it counts. */}
        {open.merged ? (
          <>
            {' '}
            ·{' '}
            <span className="text-no-wrap">
              {count(open.merged)} identical {open.merged === 1 ? 'copy' : 'copies'} merged
            </span>
          </>
        ) : null}
      </p>
      {/* The actions, and the last check's status beside them (under them, on a phone). */}
      <div className="display-flex flex-wrap flex-align-center margin-top-105">
        {/* ButtonGroup wraps each child in an item, so the optional button is left out of the list rather than rendered as false. */}
        {/* In a row that wraps, even on phones, where USWDS would stack four full-width buttons above the tree. */}
        <ButtonGroup className="catalog-actions flex-row flex-wrap margin-right-2">
          {[
            <Button key="export" type="button" onClick={initiateExport}>
              Export catalog
            </Button>,
            ...(isReady
              ? [
                  <Button
                    key="validate"
                    type="button"
                    onClick={handleValidateCatalog}
                    aria-disabled={showValidating || undefined}
                    outline
                  >
                    {/* Both labels hold the space, so the button keeps its width. */}
                    <span className="stacked-labels">
                      <span className={showValidating ? 'stacked-labels__off' : undefined}>Validate catalog</span>
                      <span className={showValidating ? undefined : 'stacked-labels__off'}>Validating…</span>
                    </span>
                  </Button>,
                ]
              : []),
            ...(required.isReady
              ? [
                  <Button
                    key="required-fields"
                    type="button"
                    onClick={handleRequiredFields}
                    aria-disabled={showRequiredChecking || undefined}
                    aria-expanded={showRequiredFields}
                    aria-controls={showRequiredFields ? 'required-fields' : undefined}
                    outline
                  >
                    <span className="stacked-labels">
                      <span className={showRequiredChecking || showRequiredFields ? 'stacked-labels__off' : undefined}>
                        Show missing required fields
                      </span>
                      <span className={!showRequiredChecking && showRequiredFields ? undefined : 'stacked-labels__off'}>
                        Hide missing required fields
                      </span>
                      <span className={showRequiredChecking ? undefined : 'stacked-labels__off'}>Checking…</span>
                    </span>
                  </Button>,
                ]
              : []),
            <Button
              key="replace"
              type="button"
              onClick={() => setReplacingAt(showReplace ? undefined : id)}
              aria-expanded={showReplace}
              aria-controls={showReplace ? 'replace-heading' : undefined}
              outline
            >
              Find and replace
            </Button>,
            <Button
              key="data-gov"
              type="button"
              onClick={handleCheckWithDataGov}
              aria-disabled={showChecking || dataGov.coolingDown || undefined}
              aria-describedby="data-gov-hint"
              outline
            >
              <span className="stacked-labels">
                <span className={showChecking ? 'stacked-labels__off' : undefined}>Check with Data.gov</span>
                <span className={showChecking ? undefined : 'stacked-labels__off'}>Checking…</span>
              </span>
            </Button>,
          ]}
        </ButtonGroup>
        {check && (
          <CatalogCheckStatus
            totalErrors={check.totalErrors}
            timestamp={check.timestamp}
            stale={checkIsStale}
            resultsShown={showValidationSummary}
            resultsId="validation-results"
            onToggleResults={() => setShowValidationSummary((shown) => !shown)}
          />
        )}
      </div>
      <p id="data-gov-hint" className="usa-hint margin-top-1 margin-bottom-0">
        {dataGov.coolingDown
          ? 'Wait a minute, then check with Data.gov again.'
          : 'Check with Data.gov sends this catalog to the Data.gov validator at harvest.data.gov.'}
      </p>
      {/* One polite announcement when a slow check starts, and one when any check ends; never a progress bar in the page.
          An out-of-date result is cleared, which announces nothing, so it is not read later as current. */}
      <p role="status" className="usa-sr-only">
        {isValidatingCatalog && showValidating ? 'Validating catalog…' : checkIsStale ? '' : validationResult}
      </p>
      <div role="status" className="usa-sr-only">
        {dataGov.checking && showChecking ? 'Checking with Data.gov…' : dataGov.stale ? '' : dataGovStatus}
      </div>
      <div role="status" className="usa-sr-only">
        {required.checking && showRequiredChecking ? 'Checking required fields…' : required.stale ? '' : requiredStatus}
      </div>
      {check && !check.valid && showValidationSummary && (
        <ValidationSummary
          id="validation-results"
          catalogSummary={check}
          stale={checkIsStale}
          // Labels as they are now, of the objects that had errors at the check and still exist.
          objectResults={check.objectsWithErrors.flatMap(({ objectId, objectType, errors }) => {
            const object = objects.get(objectId)
            return object ? [{ objectId, objectType, errors, label: labelOf(object) }] : []
          })}
          onNavigateToObject={openObject}
        />
      )}
      {showRequiredFields && required.missing && (
        <MissingRequiredFields
          id="required-fields"
          timestamp={required.timestamp!}
          stale={required.stale}
          // Labels as they are now, of the objects missing fields at the check that still exist.
          objects={required.missing.flatMap(({ objectId, objectType, fields }) => {
            const object = objects.get(objectId)
            return object ? [{ objectId, objectType, fields, label: labelOf(object) }] : []
          })}
          onNavigateToObject={openObject}
        />
      )}
      {dataGov.result && <ValidatorApiResults result={dataGov.result} stale={dataGov.stale} />}
      {check && (
        <ExportWarningDialog
          isOpen={showExportWarning}
          catalogSummary={check}
          onCancel={() => setShowExportWarning(false)}
          onExport={performExport}
        />
      )}
      {exportStatus && (
        <Alert
          id="export-status"
          type={exportStatus.type === 'success' ? 'success' : 'error'}
          role="status"
          className="margin-top-2"
        >
          {/* In AlertText, not bare: USWDS leaves room for the icon only beside the alert body's child elements. */}
          <AlertText>{exportStatus.message}</AlertText>
        </Alert>
      )}
      <div className="grid-row grid-gap-lg margin-top-3">
        <div className="editor-nav tablet:grid-col-5 desktop:grid-col-4">
          <div className="display-flex flex-row flex-wrap flex-align-center">
            <h2 id="tree-heading" className="font-sans-md margin-y-0 margin-right-1">
              Catalog contents
            </h2>
            <span className="save-status text-base-dark display-flex flex-align-center">
              {/* Keep the icon slot the same size so saving does not move the tree below this row. */}
              <span aria-hidden="true" className="display-inline-flex flex-align-center flex-justify-center flex-none width-3 height-3 margin-right-05">
                {saveStatus === 'saved' && (
                  <Icon.Check aria-hidden="true" focusable={false} size={3} className="text-success-dark" />
                )}
                {saveStatus === 'error' && (
                  <Icon.Close aria-hidden="true" focusable={false} size={3} className="text-error-dark" />
                )}
              </span>
              {saveStatusLabels[saveStatus]}
            </span>
          </div>
          {saveError && (
            <Alert type="error" slim role="alert" className="margin-top-0">
              <AlertText>
                Your latest changes could not be saved in this browser. {storageErrorHelp(saveError)?.guidance ?? saveError.message}
              </AlertText>
            </Alert>
          )}
          <nav aria-labelledby="tree-heading" className="catalog-tree-panel">
            <CatalogTree
              catalog={open.catalog}
              pathFor={(objectId) => editorPath(open, open.catalog.objects.get(objectId)!)}
              parents={parents}
              selectedId={id}
            />
          </nav>
        </div>
        <div className="tablet:grid-col-7 desktop:grid-col-8 margin-top-4 tablet:margin-top-0 tablet:padding-top-2">
          {showReplace ? (
            <ReplacePane catalog={open.catalog} onClose={() => setReplacingAt(undefined)} />
          ) : object ? (
            <ObjectDetail key={object.id} object={object} open={open} parents={parents} />
          ) : (
            <>
              <h2 id="detail-heading" tabIndex={-1} className="margin-top-0">
                Nothing at this address
              </h2>
              <p>This catalog has no object here. The link may be from another catalog.</p>
              <ObjectLink object={root} open={open} className="usa-link">
                Open the catalog
              </ObjectLink>
            </>
          )}
        </div>
      </div>
    </>
  )
}

function SavedCatalogsLink() {
  return (
    <Link to="/" className="usa-link display-inline-flex flex-align-center gap-05 margin-top-1">
      <Icon.ArrowBack aria-hidden="true" focusable={false} size={3} />
      Saved catalogs
    </Link>
  )
}

/** A well-formed catalog address with no matching catalog in this browser's storage. */
function CatalogNotFound() {
  const heading = useRef<HTMLHeadingElement>(null)
  usePageTitle('Catalog not found')
  useEffect(() => heading.current?.focus(), [])
  return (
    <>
      <SavedCatalogsLink />
      <h1 ref={heading} tabIndex={-1}>Catalog not found in this browser</h1>
      <p>
        This address identifies a specific catalog, but it is not available in this browser. It may belong to another
        browser or device, or its site data may have been cleared.
      </p>
    </>
  )
}

const STORAGE_UNAVAILABLE: StorageErrorHelp = {
  heading: 'Browser storage unavailable',
  guidance: 'Reload the page or import a recovery copy.',
}

function CatalogStorageUnavailable({ error }: { error: unknown }) {
  const { heading, guidance } = storageErrorHelp(error) ?? STORAGE_UNAVAILABLE
  usePageTitle(heading)
  return (
    <>
      <SavedCatalogsLink />
      <h1 tabIndex={-1}>{heading}</h1>
      <p>The editor could not read this catalog from browser storage. {guidance}</p>
    </>
  )
}

function CatalogAlreadyBeingEdited({ onRetry }: { onRetry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null)
  usePageTitle('Catalog already being edited')
  useEffect(() => heading.current?.focus(), [])
  return (
    <>
      <SavedCatalogsLink />
      <h1 ref={heading} tabIndex={-1}>Catalog already being edited</h1>
      <Alert type="warning" role="alert">
        <AlertText>This catalog is already being edited in another tab. Close that editor before editing here.</AlertText>
      </Alert>
      <ButtonGroup className="margin-top-2">
        <Button type="button" onClick={onRetry}>Try again</Button>
      </ButtonGroup>
    </>
  )
}

function CatalogEditingUnavailable() {
  const heading = useRef<HTMLHeadingElement>(null)
  usePageTitle('Catalog editing unavailable')
  useEffect(() => heading.current?.focus(), [])
  return (
    <>
      <SavedCatalogsLink />
      <h1 ref={heading} tabIndex={-1}>Catalog editing unavailable</h1>
      <Alert type="error" role="alert">
        <AlertText>{CATALOG_EDIT_LOCK_UNAVAILABLE_MESSAGE}</AlertText>
      </Alert>
    </>
  )
}

function RestoreCatalog({ catalogId }: { catalogId: string }) {
  const { restoreAndOpen, storageOpenDelayed } = useCatalog()
  const [state, setState] = useState<'loading' | 'locked' | 'missing' | 'unavailable' | { error: unknown }>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    restoreAndOpen(catalogId).then(
      (result) => {
        if (active && result !== 'opened') setState(result === 'locked' ? 'locked' : 'missing')
      },
      (error: unknown) => {
        if (!active) return
        setState(error instanceof CatalogEditLockUnavailableError ? 'unavailable' : { error })
      },
    )
    return () => {
      active = false
    }
  }, [attempt, catalogId, restoreAndOpen])
  if (state === 'loading') {
    return (
      <>
        <p role="status">Loading catalog…</p>
        <StorageOpenDelayNotice delayed={storageOpenDelayed} />
      </>
    )
  }
  if (state === 'locked') {
    return (
      <CatalogAlreadyBeingEdited
        onRetry={() => {
          setState('loading')
          setAttempt((current) => current + 1)
        }}
      />
    )
  }
  if (state === 'unavailable') return <CatalogEditingUnavailable />
  if (typeof state === 'object') return <CatalogStorageUnavailable error={state.error} />
  return <CatalogNotFound />
}

/** An `/editor/...` path that does not contain a valid catalog/object identity. */
function InvalidEditorAddress() {
  usePageTitle('Invalid editor address')
  return (
    <>
      <SavedCatalogsLink />
      <h1 tabIndex={-1}>Invalid editor address</h1>
      <p>This editor address is incomplete or malformed.</p>
    </>
  )
}

export default function Editor() {
  const { open } = useCatalog()
  const { _splat } = useParams({ from: '/editor/$' })

  if (!_splat) return <InvalidEditorAddress />

  const address = editorAddress(_splat)
  if (!address) return <InvalidEditorAddress />

  // The catalog token in the URL is authoritative. If it differs from the in-memory catalog, restore the requested
  // catalog instead of rendering the current one; then resolve the optional object id within that restored catalog.
  if (!open || address.catalogId !== open.id) return <RestoreCatalog catalogId={address.catalogId} />

  const object = address.objectId ? open.catalog.objects.get(address.objectId) : undefined
  if (object && address.objectType !== object.dcatClass.toLowerCase()) return <InvalidEditorAddress />

  return <CatalogView key={open.id} open={open} id={address.objectId ?? open.catalog.rootId} />
}
