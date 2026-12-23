import { createContext } from 'react'
import type { ValidationResult, ValidationState } from './types'
import type { CatalogGraph } from '../catalog/types'

/** The last catalog check. */
export interface CatalogSummary {
  valid: boolean
  totalErrors: number
  errorSummary: Record<string, number>
  timestamp: number
  schemaVersion: string
  /** The workspace checked, and its catalog as it was: any change makes a new graph, so the check is out of date. */
  catalogId: string
  catalog: CatalogGraph
  /** The objects with errors at the check, so its list matches its counts whatever is checked later. */
  objectsWithErrors: Array<{ objectId: string; objectType: string; errors: number }>
}

export interface ObjectFormFeedback {
  visitedFields: ReadonlySet<string>
  pendingFieldChanges: ReadonlySet<string>
  showAllErrors: boolean
}

export const EMPTY_OBJECT_FORM_FEEDBACK: ObjectFormFeedback = {
  visitedFields: new Set(),
  pendingFieldChanges: new Set(),
  showAllErrors: false,
}

export interface ValidationContextValue {
  validationState: ValidationState
  objectValidations: Map<string, ValidationResult>
  staleObjects: Set<string>
  catalogSummary: CatalogSummary | null
  setValidationState: (state: ValidationState) => void
  setObjectValidation: (objectId: string, result: ValidationResult) => void
  /** Stores many results in one update: calling `setObjectValidation` per object copies the map each time, O(n²). */
  setObjectValidationResults: (results: Array<ValidationResult & { objectId: string }>) => void
  markStale: (objectId: string) => void
  setCatalogSummary: (summary: CatalogSummary | null) => void
  getObjectState: (objectId: string) => ValidationState
  getObjectErrors: (objectId: string) => ValidationResult['errors']
  getObjectFormFeedback: (objectId: string) => ObjectFormFeedback
  markFieldVisited: (objectId: string, fieldName: string) => void
  markFieldPending: (objectId: string, fieldName: string) => void
  clearPendingFieldChanges: (objectId: string, fieldName?: string) => void
  revealAllObjectErrors: (objectId: string) => void
  clearAll: () => void
}

export const ValidationContext = createContext<ValidationContextValue | undefined>(undefined)
