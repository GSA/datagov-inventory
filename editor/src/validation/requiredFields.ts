import type { CatalogValidationResult } from './types'

export interface MissingRequired {
  objectId: string
  objectType: string
  /** The labels of the required fields the object lacks, as its form shows them. */
  fields: string[]
}

/** The objects missing a required field at a catalog check, each with the fields it lacks. */
export function missingRequiredFields({ objectResults }: CatalogValidationResult): MissingRequired[] {
  return objectResults.flatMap(({ objectId, objectType, errors }) => {
    const fields = [...new Set(errors.filter((error) => error.type === 'required').map((error) => error.field))]
    return fields.length > 0 ? [{ objectId, objectType, fields }] : []
  })
}
