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

/** `rate-limited`: the validator's rate limit blocked this browser; it lifts about a minute after the last request. */
export type UnavailableReason = 'rate-limited' | 'busy' | 'server-error' | 'unreachable' | 'timed-out'

export type ValidatorApiResult =
  | {
      outcome: 'checked'
      errors: ValidatorApiError[]
      warnings: ValidatorApiWarning[]
      errorsIncomplete: boolean
      warningsIncomplete: boolean
    }
  | { outcome: 'refused'; message: string }
  | { outcome: 'unavailable'; reason: UnavailableReason; message: string }
