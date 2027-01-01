import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Alert, AlertHeading, AlertText, Button, ButtonGroup, Checkbox, Label, Select, TextInput } from '@trussworks/react-uswds'
import type { CatalogGraph, CatalogObject } from './catalog/types'
import { findValues, type ValueMatch } from './catalog/find'
import { replaceInValue, replaceValues } from './catalog/replace'
import { usesOf } from './catalog/uses'
import { classLabel, fieldLabel } from './labels'
import { FILTER_LIMIT, count, labelOf } from './tree'
import { useCatalog } from './session'
import { useValidationContext } from './validation/ValidationContext'

/** Longer values show their start until asked for all of it. */
const FOLD_LENGTH = 160

interface Entry {
  match: ValueMatch
  key: string
}

interface Search {
  find: string
  entries: Entry[]
  groups: [property: string, entries: Entry[]][]
}

const keyOf = ({ objectId, property, position }: ValueMatch) => `${objectId}\n${property}\n${position ?? ''}`
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`

function searchOf(catalog: CatalogGraph, find: string, property: string, dcatClass: string): Search {
  const matches = findValues(catalog, find, { property: property || undefined, dcatClass: dcatClass || undefined })
  const entries = matches.map((match) => ({ match, key: keyOf(match) }))
  const byProperty = new Map<string, Entry[]>()
  for (const entry of entries) {
    const group = byProperty.get(entry.match.property)
    if (group) group.push(entry)
    else byProperty.set(entry.match.property, [entry])
  }
  return { find, entries, groups: [...byProperty] }
}

/** The fields and classes a search can be limited to, as the catalog holds them. */
function scopesOf(catalog: CatalogGraph) {
  const fields = new Set<string>()
  const classes = new Set<string>()
  for (const object of catalog.objects.values()) {
    classes.add(object.dcatClass)
    for (const [property, value] of Object.entries(object.properties)) {
      if (!property.startsWith('@') && (typeof value === 'string' || Array.isArray(value))) fields.add(property)
    }
  }
  const sorted = (names: Set<string>, label: (name: string) => string) =>
    [...names].sort((a, b) => label(a).localeCompare(label(b)))
  return { fields: sorted(fields, fieldLabel), classes: sorted(classes, classLabel) }
}

function Value({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > FOLD_LENGTH
  return (
    <>
      <bdi className="replace-value">{long && !open ? `${text.slice(0, FOLD_LENGTH)}…` : text}</bdi>
      {long && (
        <button type="button" className="usa-button usa-button--unstyled margin-left-1" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </>
  )
}

interface MatchRowProps {
  entry: Entry
  object: CatalogObject
  find: string
  replacement: string
  places: number
  checked: boolean
  onToggle: (key: string) => void
}

const MatchRow = memo(function MatchRow({ entry, object, find, replacement, places, checked, onToggle }: MatchRowProps) {
  const { match, key } = entry
  const after = replaceInValue(match.value, find, replacement)
  return (
    <li className="margin-bottom-2">
      <Checkbox
        id={`match-${key}`}
        name={`match-${key}`}
        checked={checked}
        onChange={() => onToggle(key)}
        label={
          <>
            <bdi>{labelOf(object)}</bdi> › {fieldLabel(match.property)}
          </>
        }
      />
      {places > 1 && <p className="usa-hint margin-y-0 margin-left-4">{`Used in ${count(places)} places`}</p>}
      <p className="margin-y-0 margin-left-4">
        <span className="text-bold">Before </span>
        <Value text={match.value} />
      </p>
      <p className="margin-y-0 margin-left-4">
        <span className="text-bold">After </span>
        {after === '' ? (
          <em>{match.position === undefined ? 'Empty: the field will be removed' : 'Empty: the item will be removed'}</em>
        ) : (
          <Value text={after} />
        )}
      </p>
    </li>
  )
})

interface ReplacePaneProps {
  catalog: CatalogGraph
  onClose: () => void
}

/** Find and replace across the catalog: previews every match, and applies the checked ones as one change. */
export function ReplacePane({ catalog, onClose }: ReplacePaneProps) {
  const { updateObjects } = useCatalog()
  const { markStaleMany } = useValidationContext()
  const scopes = useMemo(() => scopesOf(catalog), [catalog])
  const [find, setFind] = useState('')
  const [replacement, setReplacement] = useState('')
  const [property, setProperty] = useState('')
  const [dcatClass, setDcatClass] = useState('')
  const [search, setSearch] = useState<Search>()
  const [message, setMessage] = useState('')
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set())
  const [shown, setShown] = useState<Record<string, number>>({})
  const [confirming, setConfirming] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const replaceButton = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)

  useEffect(() => heading.current?.focus(), [])
  useEffect(() => {
    if (confirming) document.getElementById('replace-confirm-heading')?.focus()
    else if (opened.current) replaceButton.current?.focus()
    opened.current = confirming
  }, [confirming])

  const uses = usesOf(catalog)
  const checked = useMemo(() => search?.entries.filter(({ key }) => !unchecked.has(key)) ?? [], [search, unchecked])
  const objectCount = useMemo(() => new Set(checked.map(({ match }) => match.objectId)).size, [checked])

  const toggle = useCallback((key: string) => {
    setUnchecked((previous) => {
      const next = new Set(previous)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }, [])

  const toggleGroup = (entries: Entry[], allChecked: boolean) => {
    setUnchecked((previous) => {
      const next = new Set(previous)
      for (const { key } of entries) {
        if (allChecked) next.add(key)
        else next.delete(key)
      }
      return next
    })
  }

  const handleFind = (event: FormEvent) => {
    event.preventDefault()
    setSearch(find === '' ? undefined : searchOf(catalog, find, property, dcatClass))
    setMessage(find === '' ? 'Type the text to find.' : '')
    setUnchecked(new Set())
    setShown({})
    setConfirming(false)
  }

  const handleReplace = () => {
    if (!search) return
    const { catalog: changed, changedIds } = replaceValues(catalog, checked.map(({ match }) => match), search.find, replacement)
    updateObjects(changed)
    markStaleMany(changedIds)
    setMessage(`Replaced ${plural(checked.length, 'value', 'values')} in ${plural(changedIds.length, 'object', 'objects')}.`)
    setSearch(undefined)
    setConfirming(false)
  }

  const status = search
    ? search.entries.length === 0
      ? 'No matches'
      : `${plural(search.entries.length, 'match', 'matches')} in ${plural(search.groups.length, 'field', 'fields')}`
    : message

  return (
    <section aria-labelledby="replace-heading">
      <h2 id="replace-heading" ref={heading} tabIndex={-1} className="margin-top-0">
        Find and replace
      </h2>
      <form onSubmit={handleFind} className="maxw-tablet">
        <Label htmlFor="replace-find">Find</Label>
        <TextInput id="replace-find" name="replace-find" type="text" value={find} onChange={(e) => setFind(e.target.value)} />
        <Label htmlFor="replace-with">Replace with</Label>
        <TextInput id="replace-with" name="replace-with" type="text" value={replacement} onChange={(e) => setReplacement(e.target.value)} />
        <Label htmlFor="replace-field">In field</Label>
        <Select id="replace-field" name="replace-field" value={property} onChange={(e) => setProperty(e.target.value)}>
          <option value="">All fields</option>
          {scopes.fields.map((name) => (
            <option key={name} value={name}>{fieldLabel(name)}</option>
          ))}
        </Select>
        <Label htmlFor="replace-class">In class</Label>
        <Select id="replace-class" name="replace-class" value={dcatClass} onChange={(e) => setDcatClass(e.target.value)}>
          <option value="">All classes</option>
          {scopes.classes.map((name) => (
            <option key={name} value={name}>{classLabel(name)}</option>
          ))}
        </Select>
        <ButtonGroup className="margin-top-2">
          <Button type="submit">Find</Button>
          <Button type="button" outline onClick={onClose}>Close</Button>
        </ButtonGroup>
      </form>
      <p role="status" className="margin-top-3 text-bold">{status}</p>
      {search && checked.length > 0 && (
        confirming ? (
          <Alert type="warning" className="margin-top-0">
            <AlertHeading level="h3" id="replace-confirm-heading" tabIndex={-1}>
              {`Replace ${plural(checked.length, 'value', 'values')} in ${plural(objectCount, 'object', 'objects')}?`}
            </AlertHeading>
            <AlertText>This changes every checked match, including the ones not shown.</AlertText>
            <ButtonGroup className="margin-top-2">
              <Button type="button" outline onClick={() => setConfirming(false)}>Cancel</Button>
              <Button type="button" onClick={handleReplace}>{`Replace ${plural(checked.length, 'value', 'values')}`}</Button>
            </ButtonGroup>
          </Alert>
        ) : (
          <Button ref={replaceButton} type="button" onClick={() => setConfirming(true)}>Replace</Button>
        )
      )}
      {search?.groups.map(([groupProperty, entries]) => {
        const uncheckedCount = entries.filter(({ key }) => unchecked.has(key)).length
        const visible = Math.min(shown[groupProperty] ?? FILTER_LIMIT, entries.length)
        const remaining = entries.length - visible
        return (
          <div key={groupProperty} id={`replace-group-${groupProperty}`} tabIndex={-1} className="margin-top-3">
            <Checkbox
              id={`group-${groupProperty}`}
              name={`group-${groupProperty}`}
              checked={uncheckedCount === 0}
              indeterminate={uncheckedCount > 0 && uncheckedCount < entries.length}
              onChange={() => toggleGroup(entries, uncheckedCount === 0)}
              label={<strong>{`${fieldLabel(groupProperty)} · ${plural(entries.length, 'match', 'matches')}`}</strong>}
            />
            <ul className="usa-list usa-list--unstyled margin-top-2">
              {entries.slice(0, visible).map((entry) => (
                <MatchRow
                  key={entry.key}
                  entry={entry}
                  object={catalog.objects.get(entry.match.objectId)!}
                  find={search.find}
                  replacement={replacement}
                  places={uses.get(entry.match.objectId)?.length ?? 0}
                  checked={!unchecked.has(entry.key)}
                  onToggle={toggle}
                />
              ))}
            </ul>
            {remaining > 0 && (
              <Button
                type="button"
                outline
                onClick={() => {
                  setShown((previous) => ({ ...previous, [groupProperty]: visible + FILTER_LIMIT }))
                  if (remaining <= FILTER_LIMIT) document.getElementById(`replace-group-${groupProperty}`)?.focus()
                }}
              >
                {`Show ${count(Math.min(FILTER_LIMIT, remaining))} more`}
              </Button>
            )}
          </div>
        )
      })}
    </section>
  )
}
