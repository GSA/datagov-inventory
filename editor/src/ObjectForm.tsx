import { useState, useEffect, useRef, type ReactNode } from 'react'
import { Accordion, Label, TextInput, Textarea, Button, Alert, AlertHeading, AlertText } from '@trussworks/react-uswds'
import { Link, useRouterState } from '@tanstack/react-router'
import type { CatalogObject, CatalogWorkspace } from './catalog/types'
import { useCatalog, useEditCopy } from './session'
import { classLabel, fieldGroupLabels, fieldLabel } from './labels'
import { count, labelOf } from './tree'
import { editorPath } from './objectRoute'
import type { FormModel, FormField } from './schema'
import { usesOf, type Use } from './catalog/uses'
import { rowId } from './links'
import { LinkField } from './LinkField'
import { useValidation } from './validation/useValidation'
import { ValidationStatusBadge } from './validation/ValidationStatusBadge'
import { useValidationContext } from './validation/useValidationContext'
import { ValidationDisclaimer } from './validation/ValidationDisclaimer'
import { getFieldLabel } from './validation/messages'
import type { ValidationError } from './validation/types'
import { Fold, type HeadingLevel } from './Fold'
import { FOLD_OVER, useFold } from './useFold'
import { groupFields, LEAD_FIELDS, UNGROUPED, type FieldGroupKey } from './fieldGroups'

interface ObjectFormProps {
  object: CatalogObject
  model: FormModel
  /** The object the breadcrumb leads up to, if any: "Back to …" the same object is shown on phones only. */
  parentId?: string
}

export function ObjectForm({ object, model, parentId }: ObjectFormProps) {
  const { updateObject, open } = useCatalog()
  const notice = useRouterState({ select: s => s.location.state.notice })
  const [formState, setFormState] = useState(object.properties)
  const { validateObject, getObjectState, getObjectErrors, isReady, catalogSummary } = useValidation()
  const {
    markStale,
    getObjectFormFeedback,
    markFieldVisited,
    markFieldPending,
    clearPendingFieldChanges,
    revealAllObjectErrors,
  } = useValidationContext()
  const [isValidating, setIsValidating] = useState(false)
  const [localPendingFieldChanges, setLocalPendingFieldChanges] = useState<Set<string>>(() => new Set())

  const validationState = getObjectState(object.id)
  const validationErrors = getObjectErrors(object.id)
  const formFeedback = getObjectFormFeedback(object.id)
  const visitedFields = formFeedback.visitedFields
  const pendingFieldChanges = new Set([...formFeedback.pendingFieldChanges, ...localPendingFieldChanges])
  const showAllErrors = formFeedback.showAllErrors

  useEffect(() => {
    setFormState(object.properties)
  }, [object.id, object.properties])

  useEffect(() => {
    setLocalPendingFieldChanges(new Set())
  }, [object.id])

  useEffect(() => {
    if (validationState !== 'stale') {
      clearPendingFieldChanges(object.id)
      setLocalPendingFieldChanges(new Set())
    }
  }, [object.id, validationState, clearPendingFieldChanges])

  const handleValidate = async () => {
    revealAllObjectErrors(object.id)
    setIsValidating(true)
    try {
      await validateObject(object.id)
    } catch (error) {
      console.error('Validation failed:', error)
    } finally {
      setIsValidating(false)
    }
  }

  const handleFieldChange = (fieldName: string, value: unknown) => {
    setFormState(prev => ({ ...prev, [fieldName]: value }))
    setLocalPendingFieldChanges(prev => new Set(prev).add(fieldName))
  }

  /**
   * Saves a field. A change that saves at once (a removed value, a chosen option) passes the new value: formState in
   * this render still holds the old one, which would put the removed or replaced value back.
   */
  const handleFieldBlur = (fieldName: string, value: unknown = formState[fieldName]) => {
    markFieldVisited(object.id, fieldName)
    if (Object.is(object.properties[fieldName], value)) {
      clearPendingFieldChanges(object.id, fieldName)
      setLocalPendingFieldChanges(prev => {
        if (!prev.has(fieldName)) return prev
        const next = new Set(prev)
        next.delete(fieldName)
        return next
      })
      return
    }
    markFieldPending(object.id, fieldName)
    updateObject(object.id, { properties: { [fieldName]: value } })
    markStale(object.id)
  }

  useEffect(() => {
    if (validationState === 'stale' && isReady) {
      let validationStarted = false
      const validate = () => {
        if (validationStarted) return
        validationStarted = true
        validateObject(object.id).catch((error) => {
          validationStarted = false
          console.error('Auto-revalidation failed:', error)
        })
      }
      const revalidateOnReturn = () => {
        if (document.visibilityState === 'visible') {
          clearTimeout(timer)
          validate()
        }
      }
      const timer = setTimeout(validate, 2000)
      document.addEventListener('visibilitychange', revalidateOnReturn)
      window.addEventListener('focus', revalidateOnReturn)

      return () => {
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', revalidateOnReturn)
        window.removeEventListener('focus', revalidateOnReturn)
      }
    }
  }, [validationState, isReady, object.id, validateObject])

  // A class field can also hold strings (a Concept or Identifier given as text), which decompose keeps as properties.
  // An empty list ([]) in a class field holds no text: it shows as the field's (empty) objects instead.
  const holdsText = (f: FormField) =>
    f.type === 'string' || (!!f.allowedClasses && isText(object.properties[f.name]) && !emptyList(object.properties[f.name]))
  const fields = byImportance(model.fields)
  const textFields = fields.filter(f => !f.name.startsWith('@') && holdsText(f) && f.cardinality === 'single' && !f.allowedValues)
  const multiFields = fields.filter(f => !f.name.startsWith('@') && holdsText(f) && f.cardinality === 'multiple')
  const controlledFields = fields.filter(f => !f.name.startsWith('@') && f.type === 'string' && f.allowedValues)
  // A class field holding text shows as a text field above; anything else as written (null, a mixed list) is left
  // alone, with no pick or create.
  const linkFields = fields.filter(f => !f.name.startsWith('@') && f.allowedClasses && f.allowedClasses.length > 0 && (object.properties[f.name] === undefined || emptyList(object.properties[f.name])))
  // Required fields first, whatever their kind, so a form opens on what it must have; then the rest by kind.
  const kinds = [
    ...textFields.map(field => ({ kind: 'text' as const, field })),
    ...multiFields.map(field => ({ kind: 'multi' as const, field })),
    ...controlledFields.map(field => ({ kind: 'controlled' as const, field })),
    ...linkFields.map(field => ({ kind: 'link' as const, field })),
  ]
  const required = kinds.filter(({ field }) => field.required)
  const optional = kinds.filter(({ field }) => !field.required)
  const ordered = [...required, ...optional]
  // A long form keeps its required and lead fields in view and folds the rest into groups by meaning.
  const lead = optional.filter(({ field }) => UNGROUPED.has(field.name))
  const rest = optional.filter(({ field }) => !UNGROUPED.has(field.name))
  const groups = rest.length > FOLD_OVER ? groupFields(rest, ({ field }) => field.name) : undefined
  const showAllValidationErrors =
    showAllErrors ||
    (!!open && catalogSummary?.catalogId === open.id && catalogSummary.catalog === open.catalog)
  const unknownProperties = Object.entries(object.properties).filter(
    ([key]) => !model.fields.some(f => f.name === key)
  )

  /** One field, as its kind shows it. */
  const renderField = (
    kind: (typeof ordered)[number]['kind'],
    field: FormField,
    fieldError?: ValidationError,
    headingLevel?: HeadingLevel,
  ) => {
    switch (kind) {
      case 'text':
        return (
          <TextField
            key={field.name}
            field={field}
            value={formState[field.name]}
            error={fieldError?.message}
            onChange={value => handleFieldChange(field.name, value)}
            onBlur={() => handleFieldBlur(field.name)}
          />
        )
      case 'multi':
        return (
          <MultiValueField
            key={`${object.id} ${field.name}`}
            field={field}
            value={formState[field.name]}
            error={fieldError}
            headingLevel={headingLevel}
            onChange={value => handleFieldChange(field.name, value)}
            onBlur={value => handleFieldBlur(field.name, value)}
          />
        )
      case 'controlled':
        return (
          <ControlledValueField
            key={field.name}
            field={field}
            value={formState[field.name]}
            error={fieldError?.message}
            onChange={value => {
              handleFieldChange(field.name, value)
              handleFieldBlur(field.name, value)
            }}
          />
        )
      case 'link':
        return (
          open && (
            <LinkField
              key={`${object.id} ${field.name}`}
              field={field}
              object={object}
              open={open}
              error={fieldError}
              headingLevel={headingLevel}
            />
          )
        )
    }
  }

  /** The schema check's first message about a field: its value, a value in its list, or the field missing. */
  const errorMatchesField = (error: (typeof validationErrors)[number], fieldName: string) =>
    error.instancePath === `/${fieldName}` ||
    error.instancePath.startsWith(`/${fieldName}/`) ||
    (error.type === 'required' && error.instancePath === '' && error.field === getFieldLabel(fieldName)) ||
    error.field.toLowerCase() === fieldName.split(':')[1]?.toLowerCase()

  const getFieldError = (fieldName: string) => {
    if (pendingFieldChanges.has(fieldName)) return undefined
    if (!showAllValidationErrors && !visitedFields.has(fieldName)) return undefined
    return validationErrors.find(error => errorMatchesField(error, fieldName))
  }

  const visibleValidationErrors: Pick<ValidationError, 'field' | 'message'>[] = [
    ...validationErrors
      .filter(error =>
        !fields.some(({ name }) => pendingFieldChanges.has(name) && errorMatchesField(error, name)) &&
        (showAllValidationErrors ||
          fields.some(({ name }) => visitedFields.has(name) && errorMatchesField(error, name)))
      )
      .map(({ field, message }) => ({ field, message })),
  ]
  const visibleValidationState =
    visibleValidationErrors.length > 0
      ? validationState === 'idle' || validationState === 'valid' || validationState === 'invalid'
        ? 'invalid'
        : validationState
      : validationState === 'invalid'
        ? 'valid'
        : validationState

  // One width (a USWDS tablet, 40rem) for fields, hints, rows and rules, so lines stay readable on a wide screen.
  return (
    <form aria-label={`Edit ${labelOf(object)}`} className="object-form maxw-tablet">
      {/*
        The header, one block under a rule: what this is, the way back, whether it is valid, and where else it is used
        when it is shared. Only what changes the edit shows; the breadcrumb above already says where it is.
      */}
      <div className="padding-bottom-2 border-bottom-1px border-base-lighter">
        {/* The class beside the title, outside the heading, so the heading is the object's name alone. */}
        <div className="display-flex flex-wrap flex-align-baseline">
          {/* The note on a new object or a copy is read with the heading that focus moves to. */}
          <h2 id="detail-heading" tabIndex={-1} aria-describedby={notice ? 'object-notice' : undefined} className="margin-top-1 margin-bottom-0 margin-right-1">
            {labelOf(object)}
          </h2>
          <span className="text-base-dark">{classLabel(object.dcatClass)}</span>
        </div>
        {open && <BackTo object={object} open={open} parentId={parentId} />}

        {/* The badge and its button on one line, even on a phone, where USWDS buttons are otherwise full width. */}
        <div className="display-flex flex-wrap flex-align-center margin-top-2">
          <ValidationStatusBadge state={visibleValidationState} errorCount={visibleValidationErrors.length} />
          {isReady && (
            <Button
              type="button"
              onClick={handleValidate}
              outline
              disabled={isValidating}
              className="width-auto margin-y-0"
              aria-label={`Validate ${labelOf(object)}`}
            >
              {isValidating ? 'Validating...' : 'Validate'}
            </Button>
          )}
        </div>

        {visibleValidationErrors.length > 0 && (
          <Alert type="error" role="alert" aria-live="polite" className="margin-top-2">
            <AlertHeading level="h3">
              {visibleValidationErrors.length === 1
                ? 'Fix this error'
                : `Fix these ${count(visibleValidationErrors.length)} errors`}
            </AlertHeading>
            <ul className="usa-list margin-y-1">
              {visibleValidationErrors.map((error, idx) => (
                <li key={idx}>
                  <strong>{error.field}:</strong> {error.message}
                </li>
              ))}
            </ul>
            {/* In the alert's own ink, not the hint's grey, which is too faint on its background. */}
            <ValidationDisclaimer className="font-sans-2xs margin-top-1 margin-bottom-0" />
          </Alert>
        )}
        {open && <UsedIn object={object} open={open} />}
      </div>

      {fields.some(f => f.required) && (
        <p className="usa-hint margin-top-2 margin-bottom-0">
          Required fields are marked with an asterisk (<abbr title="required" className="usa-hint--required">*</abbr>).
        </p>
      )}
      {(groups ? [...required, ...lead] : ordered).map(({ kind, field }, index, shown) => {
        const fieldError = getFieldError(field.name)
        const rendered = renderField(kind, field, fieldError)
        // A rule between the required fields and the rest.
        return index > 0 && !field.required && shown[index - 1].field.required ? (
          <div key={field.name} className="margin-top-4 padding-top-1 border-top-1px border-base-lighter">
            {rendered}
          </div>
        ) : (
          rendered
        )
      })}
      {groups?.map(group => (
        <FieldGroup
          key={`${object.id} ${group.key}`}
          groupKey={group.key}
          count={group.items.length}
          filled={group.items.some(({ field }) => hasValue(object, field.name))}
          error={group.items.map(({ field }) => getFieldError(field.name)).find(Boolean)}
        >
          {group.items.map(({ kind, field }) => renderField(kind, field, getFieldError(field.name), 'h4'))}
        </FieldGroup>
      ))}

      {unknownProperties.length > 0 && (
        <OtherProperties key={object.id} properties={unknownProperties} dcatClass={object.dcatClass} />
      )}
    </form>
  )
}

function hasValue(object: CatalogObject, property: string): boolean {
  const value = object.properties[property]
  return (object.links[property]?.length ?? 0) > 0 || !(value === undefined || value === '' || emptyList(value))
}

const emptyList = (value: unknown) => Array.isArray(value) && value.length === 0

interface FieldGroupProps {
  groupKey: FieldGroupKey
  count: number
  /** Whether any of its fields holds a value, which opens it. */
  filled: boolean
  /** The schema check's first error in any of its fields; a new one opens it. */
  error?: ValidationError
  children: ReactNode
}

/** A long form's related optional fields under one toggle, folded while they are all empty. */
function FieldGroup({ groupKey, count, filled, error, children }: FieldGroupProps) {
  const fold = useFold(true, { opened: filled, revealOn: error })
  const headingId = `group-${groupKey}-heading`
  return (
    <div role="group" aria-labelledby={headingId} className="margin-top-2">
      <Fold
        {...fold}
        id={`group-${groupKey}`}
        level="h3"
        headingClassName="margin-y-0"
        count={count}
        title={<span id={headingId}>{fieldGroupLabels[groupKey]}</span>}
      >
        {children}
      </Fold>
    </div>
  )
}

/** Properties the schema doesn't define, shown read-only, folded when there are many. */
function OtherProperties({ properties, dcatClass }: { properties: [string, unknown][]; dcatClass: string }) {
  const fold = useFold(properties.length > FOLD_OVER)
  return (
    <section aria-labelledby="other-props-heading" className="margin-top-4">
      <Fold
        {...fold}
        id="other-props-list"
        level="h3"
        count={properties.length}
        title={<span id="other-props-heading">Other properties</span>}
        details={
          <p className="text-base-dark">
            The DCAT-US 3.0 schema does not define these for {classLabel(dcatClass)}. They are preserved as-is.
          </p>
        }
      >
        {properties.map(([key, value]) => (
          <div key={key} className="margin-top-2">
            <Label htmlFor={`unknown-${key}`}>{key}</Label>
            <div id={`unknown-${key}`} className="usa-input height-auto padding-1 text-base-darker bg-base-lightest">
              {typeof value === 'string' ? value : JSON.stringify(value)}
            </div>
          </div>
        ))}
      </Fold>
    </section>
  )
}

/** Required fields first, then within each the lead fields, then the schema's order (the sort is stable). */
function byImportance(fields: readonly FormField[]): FormField[] {
  const lead = (f: FormField) => (LEAD_FIELDS.includes(f.name) ? LEAD_FIELDS.indexOf(f.name) : LEAD_FIELDS.length)
  return [...fields].sort((a, b) => Number(b.required) - Number(a.required) || lead(a) - lead(b))
}

/** Free-text properties that hold sentences or paragraphs, so they get a multi-line box even when empty. */
const LONG_TEXT = new Set([
  'description',
  'abstract',
  'scopeNote',
  'versionNotes',
  'liabilityStatement',
  'purpose',
  'definition',
  'restrictionNote',
  'bibliographicCitation',
])

interface TextFieldProps {
  field: FormField
  value: unknown
  /** The schema check's message for this field, shown the USWDS way: between the hint and the input. */
  error?: string
  onChange: (value: unknown) => void
  onBlur: () => void
}

function isText(value: unknown): boolean {
  return typeof value === 'string' || (Array.isArray(value) && value.every(item => typeof item === 'string'))
}

/** The USWDS error pattern: a form group with a red bar, the message under the hint, and the input outlined in red. */
function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null
  return (
    <span id={id} className="usa-error-message" role="alert">
      {error}
    </span>
  )
}

const groupClass = (error?: string) => (error ? 'usa-form-group usa-form-group--error margin-top-3' : 'margin-top-3')
const describedBy = (...ids: (string | undefined)[]) => ids.filter(Boolean).join(' ') || undefined

function TextField({ field, value, error, onChange, onBlur }: TextFieldProps) {
  const inputId = `field-${field.name}`
  const helpId = field.helpText ? `${inputId}-help` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  // Decided once: switching from an input to a textarea while typing past 100 characters would lose focus.
  const [isTextarea] = useState(() => LONG_TEXT.has(field.name) || (typeof value === 'string' && value.length > 100))

  return (
    <div className={groupClass(error)}>
      <Label htmlFor={inputId} error={!!error}>
        {field.label}
        {field.required && <abbr title="required" className="usa-hint usa-hint--required"> *</abbr>}
      </Label>
      {field.helpText && (
        <div id={helpId} className="usa-hint">
          {field.helpText}
        </div>
      )}

      <FieldError id={`${inputId}-error`} error={error} />
      {isTextarea ? (
        <Textarea
          id={inputId}
          className="height-15"
          name={field.name}
          value={typeof value === 'string' ? value : ''}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          error={!!error}
          aria-describedby={describedBy(helpId, errorId)}
        />
      ) : (
        <TextInput
          id={inputId}
          name={field.name}
          type="text"
          value={typeof value === 'string' ? value : ''}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          validationStatus={error ? 'error' : undefined}
          aria-describedby={describedBy(helpId, errorId)}
        />
      )}
    </div>
  )
}

interface MultiValueFieldProps {
  field: FormField
  value: unknown
  /** The schema check's first error for this field; a new one opens the list. */
  error?: ValidationError
  headingLevel?: HeadingLevel
  onChange: (value: unknown) => void
  /** Saves the field: the values typed so far, or `value` when a change saves at once. */
  onBlur: (value?: unknown) => void
}

function MultiValueField({ field, value, error, headingLevel = 'h3', onChange, onBlur }: MultiValueFieldProps) {
  // A string-or-list field (e.g. language) may hold one string.
  const items = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])
  // Decided once, like the textarea: a toggle coming or going as values are added or removed would move the list.
  const [long] = useState(() => items.length > FOLD_OVER)
  const fold = useFold(long, { revealOn: error })
  const headingId = `field-${field.name}-heading`
  const message = error?.message

  const handleAdd = () => {
    onChange([...items, ''])
    fold.reveal()
  }

  const handleRemove = (index: number) => {
    const remaining = items.filter((_, i) => i !== index)
    onChange(remaining)
    onBlur(remaining)

    setTimeout(() => {
      const nextInput = inputRefs.current[Math.min(index, items.length - 2)]
      nextInput?.focus()
    }, 50)
  }

  const handleChange = (index: number, newValue: string) => {
    const updated = [...items]
    updated[index] = newValue
    onChange(updated)
  }

  return (
    <section aria-labelledby={headingId} className="margin-top-4 padding-top-3 border-top-1px border-base-lighter">
      <Fold
        {...fold}
        id={`field-${field.name}-list`}
        level={headingLevel}
        headingClassName="font-sans-md margin-y-0"
        count={items.length}
        title={
          <span id={headingId}>
            {field.label}
            {field.required && <abbr title="required" className="usa-hint usa-hint--required"> *</abbr>}
          </span>
        }
        details={
          <>
            {field.helpText && (
              <p className="usa-hint margin-top-05 margin-bottom-0">{field.helpText}</p>
            )}
            <FieldError id={`field-${field.name}-error`} error={message} />
            {field.required && items.length === 0 && !message && (
              <Alert type="warning" slim className="margin-top-1">
                <AlertText>This required field has no values</AlertText>
              </Alert>
            )}
          </>
        }
      >
        <ul className="usa-list usa-list--unstyled margin-top-1">
          {items.map((item, index) => (
            <li key={index} className="display-flex flex-align-center margin-top-1">
              <TextInput
                ref={el => { inputRefs.current[index] = el }}
                id={`field-${field.name}-${index}`}
                name={`${field.name}-${index}`}
                type="text"
                value={typeof item === 'string' ? item : ''}
                onChange={e => handleChange(index, e.target.value)}
                onBlur={() => onBlur()}
                validationStatus={message ? 'error' : undefined}
                className="flex-fill margin-top-0 margin-right-1"
                aria-label={`${field.label} ${index + 1}`}
                aria-describedby={message ? `field-${field.name}-error` : undefined}
              />
              <Button
                type="button"
                onClick={() => handleRemove(index)}
                unstyled
                className="usa-button--secondary"
                aria-label={`Remove ${field.label} ${index + 1}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      </Fold>
      <Button type="button" onClick={handleAdd} outline className="margin-top-2">
        Add {field.label.toLowerCase()}
      </Button>
    </section>
  )
}

interface ControlledValueFieldProps {
  field: FormField
  value: unknown
  error?: string
  onChange: (value: unknown) => void
}

function ControlledValueField({ field, value, error, onChange }: ControlledValueFieldProps) {
  const inputId = `field-${field.name}`
  const helpId = field.helpText ? `${inputId}-help` : undefined
  const errorId = error ? `${inputId}-error` : undefined

  return (
    <div className={groupClass(error)}>
      <Label htmlFor={inputId} error={!!error}>
        {field.label}
        {field.required && <abbr title="required" className="usa-hint usa-hint--required"> *</abbr>}
      </Label>
      {field.helpText && (
        <div id={helpId} className="usa-hint">
          {field.helpText}
        </div>
      )}

      <FieldError id={`${inputId}-error`} error={error} />
      <select
        id={inputId}
        name={field.name}
        value={typeof value === 'string' ? value : ''}
        onChange={e => onChange(e.target.value)}
        aria-describedby={describedBy(helpId, errorId)}
        className={error ? 'usa-select usa-input--error' : 'usa-select'}
      >
        <option value="">- Select -</option>
        {field.allowedValues?.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Places listed at most: a contact can be used by thousands of datasets. */
const USES_SHOWN = 50

/**
 * The places that link to an object (#25), the one the user came from first, so its "Back to …" and "Edit a copy"
 * are at hand among many; and a link to each, which returns focus to the object's row there.
 */
function placesOf(object: CatalogObject, open: CatalogWorkspace, from: string | undefined) {
  const catalog = open.catalog
  const all = usesOf(catalog).get(object.id) ?? []
  const uses = [...all.filter(use => use.parentId === from), ...all.filter(use => use.parentId !== from)]
  const parentOf = (use: Use) => catalog.objects.get(use.parentId)!
  const place = (use: Use) => (
    <>
      <bdi>{labelOf(parentOf(use))}</bdi> › {fieldLabel(use.property)}
    </>
  )
  const linkTo = (use: Use, children: ReactNode, className = 'usa-link') => (
    <Link
      to="/editor/$"
      params={{
        _splat: editorPath(open, parentOf(use)),
      }}
      state={{ focus: rowId(use.property, object.id) }}
      className={className}
    >
      {children}
    </Link>
  )
  return { uses, parentOf, place, linkTo }
}

/**
 * The notice from Create new or a copy, then "Back to" the place the user came from. Back is the one way back on a
 * phone, where the breadcrumb is hidden. On wider screens it shows only where the breadcrumb doesn't lead the same
 * way: right after Create new or a copy, or for a shared object opened from another place than the breadcrumb's.
 */
function BackTo({ object, open, parentId }: { object: CatalogObject; open: CatalogWorkspace; parentId?: string }) {
  const { from, notice } = useRouterState({ select: s => s.location.state })
  if (object.id === open.catalog.rootId) return null
  const { uses, parentOf, linkTo } = placesOf(object, open, from)
  const back = uses[0]
  const sameAsBreadcrumb = !notice && back?.parentId === parentId
  return (
    <>
      {notice && (
        <Alert id="object-notice" type="info" slim className="margin-top-1 margin-bottom-0">
          <AlertText>{notice}</AlertText>
        </Alert>
      )}
      {back && (
        <p className={`margin-top-1 margin-bottom-0${sameAsBreadcrumb ? ' tablet:display-none' : ''}`}>
          {linkTo(
            back,
            <>
              <span aria-hidden="true">← </span>Back to <bdi>{labelOf(parentOf(back))}</bdi>
            </>,
          )}
        </p>
      )}
    </>
  )
}

/**
 * Where a shared object is used: the count and what it means are always in view; the places, each with "Edit a copy
 * for this one", fold away, since a contact can be used by hundreds of datasets. An object used in one place says
 * nothing here (the breadcrumb and Back show that place), and one used nowhere says so.
 */
function UsedIn({ object, open }: { object: CatalogObject; open: CatalogWorkspace }) {
  const editCopy = useEditCopy()
  const from = useRouterState({ select: s => s.location.state.from })
  if (object.id === open.catalog.rootId) return null

  const { uses, parentOf, place, linkTo } = placesOf(object, open, from)
  if (uses.length === 0) return <p className="text-base-dark margin-top-2 margin-bottom-0">Not used anywhere in this catalog.</p>
  if (uses.length === 1) return null
  return (
    <div role="group" aria-labelledby="used-in-heading" className="margin-top-2">
      <h3 id="used-in-heading" className="font-sans-sm margin-y-0">
        Used in {count(uses.length)} places
      </h3>
      <p className="text-base-dark margin-top-05 margin-bottom-1">
        Changes here apply to every place. To change one place only, edit a copy for it.
      </p>
      <Accordion
        bordered={false}
        items={[
          {
            id: 'used-in-places',
            title: 'Places and copy options',
            headingLevel: 'h4',
            expanded: false,
            content: (
              <>
                <ul className="usa-list usa-list--unstyled">
                  {uses.slice(0, USES_SHOWN).map(use => (
                    <li key={`${use.parentId} ${use.property}`} className="margin-bottom-1">
                      {linkTo(use, place(use))}{' '}
                      <Button
                        type="button"
                        unstyled
                        className="margin-left-1"
                        onClick={() => editCopy(parentOf(use), use.property, object)}
                        aria-label={`Edit a copy for this one: ${labelOf(parentOf(use))} › ${fieldLabel(use.property)}`}
                      >
                        Edit a copy for this one
                      </Button>
                    </li>
                  ))}
                </ul>
                {uses.length > USES_SHOWN && <p className="text-base-dark">… and {count(uses.length - USES_SHOWN)} more.</p>}
              </>
            ),
          },
        ]}
      />
    </div>
  )
}
