import type { ValidatorApiError, ValidatorApiResult, ValidatorApiWarning } from './types'

export const VALIDATOR_ORIGIN = 'https://harvest.data.gov'
export const VALIDATE_URL = `${VALIDATOR_ORIGIN}/api/v1/validate/document?schema=dcatus3.0%20catalog&fetch_method=paste`
/** CloudFront ends requests at 30 s; the validator gives up at 25 s. */
export const VALIDATOR_TIMEOUT_MS = 30_000

export const UNAVAILABLE_MESSAGE = 'The Data.gov validator could not be reached. Try again later.'
export const RATE_LIMITED_MESSAGE = 'The Data.gov validator is getting too many requests. Try again in a minute.'
export const NOT_CHECKED_MESSAGE = 'The Data.gov validator could not check this catalog.'

const PATH_AND_MESSAGE = /^(\$\S*), ([\s\S]*)$/

class MalformedResponse extends Error {}

interface Options {
  fetch?: typeof globalThis.fetch
  /** Cancels the check: the promise rejects with the signal's reason instead of returning a result. */
  signal?: AbortSignal
  timeoutMs?: number
}

/** Checks a DCAT-US 3.0 catalog with the Data.gov validator. Every failure is a result, never a pass. */
export async function checkWithValidatorApi(document: unknown, options: Options = {}): Promise<ValidatorApiResult> {
  const { fetch = globalThis.fetch, signal, timeoutMs = VALIDATOR_TIMEOUT_MS } = options
  signal?.throwIfAborted()
  const request = new AbortController()
  const timer = setTimeout(() => request.abort(), timeoutMs)
  const cancel = () => request.abort(signal?.reason)
  signal?.addEventListener('abort', cancel)
  try {
    const response = await fetch(VALIDATE_URL, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(document),
      signal: request.signal,
    })
    return await resultOf(response)
  } catch (error) {
    if (signal?.aborted) throw signal.reason
    if (!(error instanceof MalformedResponse)) console.warn('Data.gov validator request failed:', error)
    return { outcome: 'unavailable', message: UNAVAILABLE_MESSAGE }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

async function resultOf(response: Response): Promise<ValidatorApiResult> {
  if (response.status === 429) return { outcome: 'unavailable', message: RATE_LIMITED_MESSAGE, rateLimited: true }
  if (response.status >= 500) return { outcome: 'unavailable', message: UNAVAILABLE_MESSAGE }
  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) return { outcome: 'refused', message: refusalOf(body) }
  return checkedOf(body)
}

function refusalOf(body: unknown): string {
  const error = isRecord(body) ? body.error : undefined
  return typeof error === 'string' && error ? error : NOT_CHECKED_MESSAGE
}

function checkedOf(body: unknown): ValidatorApiResult {
  if (!isRecord(body) || !Array.isArray(body.validation_errors) || !Array.isArray(body.validation_warnings)) {
    throw new MalformedResponse()
  }
  return {
    outcome: 'checked',
    errors: body.validation_errors.map(errorOf),
    warnings: body.validation_warnings.map(warningOf),
    errorsIncomplete: body.validation_incomplete === true,
    warningsIncomplete: body.warnings_incomplete === true,
  }
}

function errorOf(entry: unknown): ValidatorApiError {
  if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[1] !== 'string') throw new MalformedResponse()
  const match = PATH_AND_MESSAGE.exec(entry[1])
  return match ? { path: match[1], message: match[2] } : { message: entry[1] }
}

function warningOf(entry: unknown): ValidatorApiWarning {
  if (!isRecord(entry) || typeof entry.message !== 'string') throw new MalformedResponse()
  return {
    recordType: typeof entry.record_type === 'string' ? entry.record_type : '',
    title: typeof entry.title === 'string' ? entry.title : null,
    message: entry.message,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
