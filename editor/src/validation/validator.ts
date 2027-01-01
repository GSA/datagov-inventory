import type { ErrorObject } from 'ajv'
import { assemble } from '../catalog/assemble'
import type { CatalogGraph } from '../catalog/types'
import { validateDocument } from '../generated/validateDocument'
import { findDuplicateIdentifiers } from './duplicateIdentifiers'
import { duplicateIdentifierMessage, getFieldLabel, humanizeError } from './messages'
import type { CatalogValidationResult, ObjectValidationResult, ValidationError } from './types'

export const SCHEMA_VERSION = '3.0.0'

/** Each object's JSON Pointer in the assembled document, nested as `assemble` nests links. A shared object has several. */
export function pointersOf(catalog: CatalogGraph): Map<string, string> {
  const owners = new Map<string, string>()
  const visit = (id: string, pointer: string) => {
    owners.set(pointer, id)
    const object = catalog.objects.get(id)
    if (!object) return
    for (const [property, childIds] of Object.entries(object.links)) {
      const single = object.singleLinks.includes(property)
      childIds.forEach((childId, i) => visit(childId, single ? `${pointer}/${property}` : `${pointer}/${property}/${i}`))
    }
  }
  visit(catalog.rootId, '')
  return owners
}

/** The pointer of the deepest object holding `instancePath`. */
function ownerOf(instancePath: string, owners: Map<string, string>): string {
  let pointer = instancePath
  while (!owners.has(pointer)) pointer = pointer.slice(0, pointer.lastIndexOf('/'))
  return pointer
}

/** The value at a JSON Pointer in `document`. */
function valueAt(document: unknown, pointer: string): unknown {
  return pointer
    .split('/')
    .slice(1)
    .reduce<unknown>(
      (node, token) => (node as Record<string, unknown> | undefined)?.[token.replace(/~1/g, '/').replace(/~0/g, '~')],
      document,
    )
}

/** Ajv reports a failed anyOf/oneOf once per branch as well; at the same path only the anyOf/oneOf error says what went wrong. */
function withoutBranchErrors(errors: ErrorObject[]): ErrorObject[] {
  const composites = errors.filter((e) => e.keyword === 'anyOf' || e.keyword === 'oneOf')
  return errors.filter(
    (e) =>
      !composites.some(
        (c) => c !== e && e.instancePath === c.instancePath && e.schemaPath.startsWith(`${c.schemaPath}/`),
      ),
  )
}

const isComposite = (error: ErrorObject) => error.keyword === 'anyOf' || error.keyword === 'oneOf'
const isObjectOrArray = (value: unknown) => typeof value === 'object' && value !== null

/** The properties that would each satisfy one branch, when every branch failed only on a missing required property. */
function requiredAlternatives(composite: ErrorObject, errors: ErrorObject[]): string[] | undefined {
  const branches = new Map<string, ErrorObject[]>()
  for (const error of errors) {
    if (error.instancePath !== composite.instancePath || !error.schemaPath.startsWith(`${composite.schemaPath}/`)) continue
    const branch = error.schemaPath.slice(composite.schemaPath.length + 1).split('/')[0]
    branches.set(branch, [...(branches.get(branch) ?? []), error])
  }
  const failures = [...branches.values()]
  const onlyRequired =
    failures.length > 0 && failures.every(([only, ...rest]) => rest.length === 0 && only.keyword === 'required')
  return onlyRequired ? failures.map(([only]) => only.params.missingProperty) : undefined
}

/** An object's own anyOf/oneOf error names no field or value: it is dropped wherever a more specific error is at or under the object, and otherwise says which properties would satisfy it. */
function clarified(errors: ErrorObject[], document: unknown): ErrorObject[] {
  const kept = withoutBranchErrors(errors)
  return kept.flatMap((error) => {
    if (!isComposite(error) || !isObjectOrArray(valueAt(document, error.instancePath))) return [error]
    const moreSpecific = kept.some(
      (other) =>
        other !== error &&
        (other.instancePath.startsWith(`${error.instancePath}/`) ||
          (other.instancePath === error.instancePath && !isComposite(other))),
    )
    if (moreSpecific) return []
    const alternatives = requiredAlternatives(error, errors)
    return [alternatives ? { ...error, params: { ...error.params, alternatives } } : error]
  })
}

/** Validates the catalog as it would export, and gives each error to the object it is in, with a path relative to that object. */
export function validateCatalog(catalog: CatalogGraph): CatalogValidationResult {
  const owners = pointersOf(catalog)
  const errorsByObject = new Map<string, ValidationError[]>()

  const document = assemble(catalog).output
  if (!validateDocument(document)) {
    for (const error of clarified(validateDocument.errors ?? [], document)) {
      const pointer = ownerOf(error.instancePath, owners)
      const objectId = owners.get(pointer)!
      const humanized = humanizeError(
        { ...error, instancePath: error.instancePath.slice(pointer.length) },
        valueAt(document, error.instancePath),
      )
      errorsByObject.set(objectId, [...(errorsByObject.get(objectId) ?? []), humanized])
    }
  }

  for (const [objectId, { named, others }] of findDuplicateIdentifiers(catalog)) {
    const duplicate: ValidationError = {
      field: getFieldLabel('identifier'),
      message: duplicateIdentifierMessage(named.map(({ label }) => label), others),
      type: 'duplicate',
      severity: 'error',
      instancePath: '/identifier',
      schemaPath: '',
      related: named,
    }
    errorsByObject.set(objectId, [...(errorsByObject.get(objectId) ?? []), duplicate])
  }

  const timestamp = Date.now()
  const objectResults: ObjectValidationResult[] = Array.from(catalog.objects.values(), (object) => {
    const errors = errorsByObject.get(object.id) ?? []
    return {
      objectId: object.id,
      objectType: object.dcatClass,
      valid: errors.length === 0,
      errors,
      timestamp,
      schemaVersion: SCHEMA_VERSION,
    }
  })

  const errorSummary: Record<string, number> = {}
  for (const { objectType, errors } of objectResults) {
    if (errors.length > 0) errorSummary[objectType] = (errorSummary[objectType] ?? 0) + errors.length
  }

  return {
    valid: errorsByObject.size === 0,
    objectResults,
    errorSummary,
    totalErrors: objectResults.reduce((sum, result) => sum + result.errors.length, 0),
    timestamp,
    schemaVersion: SCHEMA_VERSION,
  }
}
