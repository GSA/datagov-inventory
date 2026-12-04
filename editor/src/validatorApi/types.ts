export interface ValidatorApiError {
  /** The JSON path the validator reports, absent for errors about the whole catalog such as duplicate identifiers. */
  path?: string
  message: string
}

export interface ValidatorApiWarning {
  recordType: string
  title: string | null
  message: string
}

export type ValidatorApiResult =
  | {
      outcome: 'checked'
      errors: ValidatorApiError[]
      warnings: ValidatorApiWarning[]
      errorsIncomplete: boolean
      warningsIncomplete: boolean
    }
  | { outcome: 'refused'; message: string }
  | { outcome: 'unavailable'; message: string }
