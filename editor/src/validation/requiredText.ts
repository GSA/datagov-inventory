import { getFormModel, type FormField } from '../schema'
import type { CatalogGraph } from '../catalog/types'
import type { CatalogValidationResult, ValidationError } from './types'

const requiredTextFieldsByClass = new Map<string, readonly FormField[]>()

function requiredTextFieldsOf(dcatClass: string): readonly FormField[] {
  let fields = requiredTextFieldsByClass.get(dcatClass)
  if (!fields) {
    fields = (getFormModel(dcatClass)?.fields ?? []).filter(
      (field) => field.required && field.type === 'string' && field.cardinality === 'single',
    )
    requiredTextFieldsByClass.set(dcatClass, fields)
  }
  return fields
}

export function isBlankRequiredText(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
}

/** Applies the form's nonblank rule for required text fields to results from the schema worker. */
export function addRequiredTextErrors(catalog: CatalogGraph, result: CatalogValidationResult): CatalogValidationResult {
  const objectResults = result.objectResults.map((objectResult) => {
    const object = catalog.objects.get(objectResult.objectId)
    if (!object) throw new Error(`Validated object ${objectResult.objectId} was not found in the catalog.`)
    const blankFields = requiredTextFieldsOf(object.dcatClass).filter((field) =>
      isBlankRequiredText(object.properties[field.name]),
    )
    if (blankFields.length === 0) return objectResult

    const errors = objectResult.errors.filter(
      (error) =>
        !blankFields.some(
          (field) =>
            error.field === field.label &&
            (error.instancePath === `/${field.name}` || (error.type === 'required' && error.instancePath === '')),
        ),
    )
    const requiredErrors: ValidationError[] = blankFields.map((field) => ({
      field: field.label,
      message: `${field.label} is required`,
      type: 'required',
      severity: 'error',
      instancePath: '',
      schemaPath: '',
    }))
    const nextErrors = [...errors, ...requiredErrors]
    return { ...objectResult, errors: nextErrors, valid: nextErrors.length === 0 }
  })

  const errorSummary: Record<string, number> = {}
  let totalErrors = 0
  for (const { objectType, errors } of objectResults) {
    totalErrors += errors.length
    if (errors.length > 0) errorSummary[objectType] = (errorSummary[objectType] ?? 0) + errors.length
  }

  return { ...result, objectResults, valid: totalErrors === 0, totalErrors, errorSummary }
}
