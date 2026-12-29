import { afterEach, describe, it, expect, vi } from 'vitest'
import {
  checkWithValidatorApi,
  VALIDATE_URL,
  NOT_CHECKED_MESSAGE,
  RATE_LIMITED_MESSAGE,
  SERVER_ERROR_MESSAGE,
  TIMED_OUT_MESSAGE,
  UNREACHABLE_MESSAGE,
} from './client'

type Fetch = typeof globalThis.fetch

const catalog = { '@type': 'Catalog', dataset: [] }

function respond(status: number, body: unknown, contentType = 'application/json') {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return vi.fn<Fetch>().mockResolvedValue(new Response(text, { status, headers: { 'Content-Type': contentType } }))
}

const checked = (body: object) =>
  respond(200, { validation_errors: [], validation_warnings: [], issue_summary: [], ...body })

const hangUntilAborted = () =>
  vi.fn<Fetch>(
    (_, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))),
  )

describe('checkWithValidatorApi', () => {
  it('posts the catalog to the DCAT-US 3.0 document endpoint without credentials', async () => {
    const fetch = checked({})
    await checkWithValidatorApi(catalog, { fetch })

    expect(VALIDATE_URL).toBe(
      'https://harvest.data.gov/api/v1/validate/document?schema=dcatus3.0%20catalog&fetch_method=paste',
    )
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe(VALIDATE_URL)
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' } })
    expect(JSON.parse(init!.body as string)).toEqual(catalog)
  })

  it('reports a catalog with no errors as checked and valid', async () => {
    expect(await checkWithValidatorApi(catalog, { fetch: checked({}) })).toEqual({
      outcome: 'checked',
      errors: [],
      warnings: [],
      errorsIncomplete: false,
      warningsIncomplete: false,
    })
  })

  it('splits each DCAT-US 3.0 error into its JSON path and message', async () => {
    const fetch = checked({
      validation_errors: [
        ['', "$.dataset[0], 'title' is a required property"],
        ['', "$, 'dataset' is a required property"],
      ],
    })
    const result = await checkWithValidatorApi(catalog, { fetch })
    expect(result.outcome === 'checked' && result.errors).toEqual([
      { path: '$.dataset[0]', message: "'title' is a required property" },
      { path: '$', message: "'dataset' is a required property" },
    ])
  })

  it('keeps a duplicate-identifier error, which has no path, whole', async () => {
    const fetch = checked({ validation_errors: [['abc', "Duplicate identifier 'abc' found"]] })
    const result = await checkWithValidatorApi(catalog, { fetch })
    expect(result.outcome === 'checked' && result.errors).toEqual([{ message: "Duplicate identifier 'abc' found" }])
  })

  it('returns warnings, which do not make the catalog invalid', async () => {
    const fetch = checked({
      validation_warnings: [
        {
          identifier: 'abc',
          record_type: 'dataset',
          warning_type: 'invalid_spatial',
          message: 'Spatial value could not be resolved',
          title: 'Air quality',
        },
      ],
    })
    const result = await checkWithValidatorApi(catalog, { fetch })
    expect(result).toMatchObject({
      outcome: 'checked',
      errors: [],
      warnings: [{ recordType: 'dataset', title: 'Air quality', message: 'Spatial value could not be resolved' }],
    })
  })

  it('says when the validator stopped at its error or warning limit', async () => {
    const fetch = checked({ validation_incomplete: true, warnings_incomplete: true })
    expect(await checkWithValidatorApi(catalog, { fetch })).toMatchObject({
      errorsIncomplete: true,
      warningsIncomplete: true,
    })
  })

  it("passes on the validator's reason when it refuses a catalog", async () => {
    const fetch = respond(422, { error: 'This catalog took too long to check.' })
    expect(await checkWithValidatorApi(catalog, { fetch })).toEqual({
      outcome: 'refused',
      message: 'This catalog took too long to check.',
    })
  })

  it('refuses with a general message when a refusal has no JSON reason', async () => {
    const fetch = respond(413, '<html>413 Request Entity Too Large</html>', 'text/html')
    expect(await checkWithValidatorApi(catalog, { fetch })).toEqual({ outcome: 'refused', message: NOT_CHECKED_MESSAGE })
  })

  it("refuses with a general message when the validator's own 422 has no error", async () => {
    const fetch = respond(422, { message: 'Validation error', detail: { json: { schema: ['Missing data'] } } })
    expect(await checkWithValidatorApi(catalog, { fetch })).toEqual({ outcome: 'refused', message: NOT_CHECKED_MESSAGE })
  })

  it.each([
    [401, '<html>401 Authorization Required</html>', 'text/html'],
    [403, '<html>403 Forbidden</html>', 'text/html'],
    [404, { message: 'Not Found' }, 'application/json'],
    [405, '<html>405 Not Allowed</html>', 'text/html'],
  ])('reports a %i that is not the validator speaking as a server error', async (status, body, type) => {
    expect(await checkWithValidatorApi(catalog, { fetch: respond(status, body, type) })).toEqual({
      outcome: 'unavailable',
      reason: 'server-error',
      message: SERVER_ERROR_MESSAGE,
    })
  })

  it('reports rate limiting with its own reason', async () => {
    expect(await checkWithValidatorApi(catalog, { fetch: respond(429, '') })).toEqual({
      outcome: 'unavailable',
      reason: 'rate-limited',
      message: RATE_LIMITED_MESSAGE,
    })
  })

  it("reports the proxy's JSON rate-limit block as rate limiting, not unreachable", async () => {
    const fetch = respond(429, {
      error: 'Unusual activity detected from your network. Please wait a few minutes and try again.',
    })
    expect(await checkWithValidatorApi(catalog, { fetch })).toMatchObject({
      reason: 'rate-limited',
      message: RATE_LIMITED_MESSAGE,
    })
  })

  it("passes on the validator's own message when it is busy", async () => {
    const message = 'The validator is busy with another large catalog. Please try again in a minute.'
    expect(await checkWithValidatorApi(catalog, { fetch: respond(503, { error: message }) })).toEqual({
      outcome: 'unavailable',
      reason: 'busy',
      message,
    })
  })

  it.each([500, 502, 503, 504])('reports a %i without a reason as a server error', async (status) => {
    const fetch = respond(status, '<html>Bad Gateway</html>', 'text/html')
    expect(await checkWithValidatorApi(catalog, { fetch })).toEqual({
      outcome: 'unavailable',
      reason: 'server-error',
      message: SERVER_ERROR_MESSAGE,
    })
  })

  it('reports a 500 with a JSON error as a server error, not busy', async () => {
    expect(await checkWithValidatorApi(catalog, { fetch: respond(500, { error: 'internal detail' }) })).toEqual({
      outcome: 'unavailable',
      reason: 'server-error',
      message: SERVER_ERROR_MESSAGE,
    })
  })

  it('reports a network or CORS failure as unreachable', async () => {
    const fetch = vi.fn<Fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await checkWithValidatorApi(catalog, { fetch })).toEqual({
      outcome: 'unavailable',
      reason: 'unreachable',
      message: UNREACHABLE_MESSAGE,
    })
  })

  it.each([
    ['not JSON', 'oops'],
    ['missing errors', JSON.stringify({ validation_warnings: [] })],
    ['an error that is not a pair', JSON.stringify({ validation_errors: [['only one']], validation_warnings: [] })],
    ['a warning without a message', JSON.stringify({ validation_errors: [], validation_warnings: [{ title: null }] })],
  ])('reports a 200 with %s as a server error, never as valid', async (_, body) => {
    expect(await checkWithValidatorApi(catalog, { fetch: respond(200, body) })).toEqual({
      outcome: 'unavailable',
      reason: 'server-error',
      message: SERVER_ERROR_MESSAGE,
    })
  })

  it('reports a request that runs past the timeout as timed out', async () => {
    expect(await checkWithValidatorApi(catalog, { fetch: hangUntilAborted(), timeoutMs: 10 })).toEqual({
      outcome: 'unavailable',
      reason: 'timed-out',
      message: TIMED_OUT_MESSAGE,
    })
  })

  it('rejects with an AbortError, not a result, when the caller cancels', async () => {
    const controller = new AbortController()
    const check = checkWithValidatorApi(catalog, { fetch: hangUntilAborted(), signal: controller.signal })
    controller.abort()
    await expect(check).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('validator origin', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('is production unless the build sets one', () => {
    expect(VALIDATE_URL).toMatch(/^https:\/\/harvest\.data\.gov\/api\/v1\/validate\/document\?/)
  })

  it('follows VITE_VALIDATOR_ORIGIN so development can use the development validator', async () => {
    vi.stubEnv('VITE_VALIDATOR_ORIGIN', 'https://harvest-dev.data.gov')
    vi.resetModules()
    const { VALIDATE_URL: url } = await import('./client')
    expect(url).toMatch(/^https:\/\/harvest-dev\.data\.gov\/api\/v1\/validate\/document\?/)
  })
})
