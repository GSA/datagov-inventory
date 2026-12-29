import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Label, Select, TextInput } from '@trussworks/react-uswds'
import { Link, useNavigate } from '@tanstack/react-router'
import type { CatalogGraph, CatalogObject } from './catalog/types'
import { usesOf } from './catalog/uses'
import { classLabel } from './labels'
import { creatableClasses } from './links'
import { editorPath } from './objectRoute'
import { useCatalog } from './session'
import { revealSelected } from './revealSelected'
import { FILTER_LIMIT, count, labelOf } from './tree'
import { filterTypeGroups, typeGroups, type TypeGroup } from './typeGroups'

/**
 * Every object in the catalog once, in groups by type that open and close. A flat list of links, so it uses the page's
 * own tab order, and a group opens when the open object is in it or the filter matches in it.
 */
export function TypeList({
  catalog,
  pathFor,
  selectedId,
}: {
  catalog: CatalogGraph
  /** Canonical editor path for an object id in this catalog. */
  pathFor: (objectId: string) => string
  selectedId: string
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => groupsOf(catalog, selectedId))
  // Opening another object opens its group, adjusted while rendering as CatalogTree does for the objects above it.
  const [expandedTo, setExpandedTo] = useState(selectedId)
  if (expandedTo !== selectedId) {
    setExpandedTo(selectedId)
    const selectedClass = catalog.objects.get(selectedId)?.dcatClass
    if (selectedClass !== undefined && !expanded.has(selectedClass)) setExpanded(new Set([...expanded, selectedClass]))
  }
  const [filter, setFilter] = useState('')
  const needle = useDeferredValue(filter.trim().toLowerCase())
  const all = useMemo(() => typeGroups(catalog), [catalog])
  const found = useMemo(() => (needle ? filterTypeGroups(all, needle, FILTER_LIMIT) : undefined), [all, needle])
  const groups = found?.groups ?? all
  const uses = usesOf(catalog)
  const pane = useRef<HTMLDivElement>(null)
  const { open: workspace, createDetachedObject } = useCatalog()
  const navigate = useNavigate()
  const [newClass, setNewClass] = useState('Organization')

  const create = () => {
    const id = createDetachedObject(newClass)
    if (id === undefined || !workspace) return
    return navigate({ to: '/editor/$', params: { _splat: editorPath(workspace, { id, dcatClass: newClass }) } })
  }

  useEffect(() => {
    if (needle) pane.current?.scrollTo(0, 0)
    else revealSelected(pane.current)
  }, [needle])
  useEffect(() => {
    revealSelected(pane.current)
  }, [selectedId])

  const toggle = (dcatClass: string) => {
    const next = new Set(expanded)
    if (!next.delete(dcatClass)) next.add(dcatClass)
    setExpanded(next)
  }

  return (
    <>
      <Label htmlFor="type-filter" className="margin-top-0">
        Filter by title or name
      </Label>
      {/* Not type="search": USWDS floats those, and a float before a long list makes every change lay out all its rows. */}
      <TextInput id="type-filter" name="type-filter" type="text" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <p role="status" className="margin-y-1">
        {found &&
          (found.matches > FILTER_LIMIT
            ? `${count(found.matches)} objects match. Showing the first ${FILTER_LIMIT}: type more to narrow them down.`
            : found.matches === 0
              ? 'No objects match. Try part of a title or name.'
              : `${count(found.matches)} ${found.matches === 1 ? 'object matches' : 'objects match'}.`)}
      </p>
      {found?.matches !== 0 && (
        <div className="catalog-tree" ref={pane}>
          <ul className="type-list">
            {groups.map((group) => (
              <TypeGroupItem
                key={group.dcatClass}
                group={group}
                open={found !== undefined || expanded.has(group.dcatClass)}
                onToggle={toggle}
                pathFor={pathFor}
                selectedId={selectedId}
                rootId={catalog.rootId}
                uses={uses}
              />
            ))}
          </ul>
        </div>
      )}
      <div className="type-create">
        <Label htmlFor="type-create-class" className="margin-top-0">
          Object type
        </Label>
        <Select id="type-create-class" name="type-create-class" value={newClass} onChange={(e) => setNewClass(e.target.value)}>
          {creatableClasses().map((dcatClass) => (
            <option key={dcatClass} value={dcatClass}>
              {classLabel(dcatClass)}
            </option>
          ))}
        </Select>
        <Button type="button" outline className="margin-top-1" onClick={create}>
          Create new
        </Button>
      </div>
    </>
  )
}

const groupsOf = (catalog: CatalogGraph, id: string): ReadonlySet<string> => {
  const dcatClass = catalog.objects.get(id)?.dcatClass
  return new Set(dcatClass === undefined ? [] : [dcatClass])
}

function TypeGroupItem({
  group,
  open,
  onToggle,
  pathFor,
  selectedId,
  rootId,
  uses,
}: {
  group: TypeGroup
  open: boolean
  onToggle: (dcatClass: string) => void
  pathFor: (objectId: string) => string
  selectedId: string
  rootId: string
  uses: ReturnType<typeof usesOf>
}) {
  const listId = `type-group-${group.dcatClass}`
  return (
    <li>
      <h3 className="type-list__heading">
        <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => onToggle(group.dcatClass)}>
          <span className="type-list__toggle" aria-hidden="true" />
          {`${group.label} (${count(group.objects.length)})`}
        </button>
      </h3>
      {open && (
        <ul id={listId} className="type-list__items">
          {group.objects.map((object) => (
            <TypeItem
              key={object.id}
              object={object}
              path={pathFor(object.id)}
              selected={object.id === selectedId}
              places={uses.get(object.id)?.length ?? 0}
              isRoot={object.id === rootId}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/** One object: a link to it, then "Shared · N places" for an object several places use, or "Not linked yet" for one none use. */
const TypeItem = memo(function TypeItem({
  object,
  path,
  selected,
  places,
  isRoot,
}: {
  object: CatalogObject
  path: string
  selected: boolean
  places: number
  isRoot: boolean
}) {
  const label = labelOf(object)
  return (
    <li>
      <Link to="/editor/$" params={{ _splat: path }} aria-current={selected ? 'page' : undefined}>
        <bdi className="catalog-tree__label" title={label}>
          {label}
        </bdi>
        {places > 1 && <span className="catalog-tree__shared">{` Shared · ${count(places)} places`}</span>}
        {places === 0 && !isRoot && <span className="catalog-tree__shared">{' Not linked yet'}</span>}
      </Link>
    </li>
  )
})
