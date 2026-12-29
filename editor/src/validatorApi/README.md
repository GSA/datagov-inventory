# Data.gov validator check

"Check with Data.gov" sends the open catalog to the harvester's validator API, the authoritative DCAT-US validator
([ADR 0014](../../../docs/decisions/0014-browser-only-metadata-editor.md)), and shows what it returns. It sits beside the in-browser advisory check
(`src/validation/`) and is independent of it: its own state (`useValidatorApiCheck`), results region
(`ValidatorApiResults`) and screen-reader status. It shares only `assemble()`, to send the catalog as it would export,
and the busy-label timer `useDelayedFlag`. The export warning dialog still depends only on the advisory check.

## The request

`checkWithValidatorApi` in `client.ts`:

```
POST https://harvest.data.gov/api/v1/validate/document?schema=dcatus3.0%20catalog&fetch_method=paste
Content-Type: application/json
<the assembled catalog>
```

It is anonymous (`credentials: 'omit'`), and gives up after 30 s (`VALIDATOR_TIMEOUT_MS`), since CloudFront ends
requests at 30 s and the validator stops at 25 s. The catalog leaves the browser only when the user asks, and a hint
beside the button says where it goes. Leaving the catalog aborts the request without a result.

## Outcomes

| Response | Outcome | Shown |
|---|---|---|
| 200 with `validation_errors` and `validation_warnings` arrays | `checked` | "No errors found", or "Fix these N errors" listing each `path: message` |
| Other 4xx with a JSON `error`, or a 413 or 422 | `refused` | The validator's `{error}` message, or a general one for a 413 or 422 without one |
| 429 | `unavailable`, `rate-limited` | "Too many checks": too many requests, try again in a minute |
| 503 with a JSON `error` | `unavailable`, `busy` | "Validator busy", with the validator's own message |
| Other 5xx, other 4xx without a JSON `error` (proxy 401, 403, 404, 405), malformed 200 | `unavailable`, `server-error` | "Validator unavailable": down or having a problem |
| Network or CORS failure | `unavailable`, `unreachable` | "Could not connect": check your connection |
| Timeout | `unavailable`, `timed-out` | "Check timed out" |

Only `rate-limited` starts the cooldown. A 429 comes from the harvest proxy's WAF rate limit (10 POSTs per IP per minute). The proxy adds
`Access-Control-Allow-Origin` to it, so the browser can read it; without that header it would look like a network
failure. The block lifts about a minute after the last request, so after a 429 "Check with Data.gov" is `aria-disabled`
for a minute (`RATE_LIMIT_COOLDOWN_MS`) and its hint says to wait.

A catalog is valid only when a `checked` result has no errors; no failure is ever shown as a pass. DCAT-US 3.0 errors
come as `["", "$.path, message"]` and are split into the JSON path and message; errors with no path, such as duplicate
identifiers, are kept whole. Warnings are listed but never make the catalog invalid. `validation_incomplete` and
`warnings_incomplete` (the validator's 1,000-item caps) add a note that the list stopped at its limit. Any edit after a
check shows "Changed since last check".

## CSP

`connect-src https://harvest.data.gov` (`cf/security-headers.conf`) is the only connection a deployed editor may make.

The dev server (`npm run dev`) calls production too. To point it at `https://harvest-dev.data.gov`, put
`VITE_VALIDATOR_ORIGIN=https://harvest-dev.data.gov` in `.env.development.local` (git-ignored). `client.ts` reads it and
`vite.config.ts` puts it in the dev server's CSP. Builds and tests leave it unset, so they use production.
`harvest-dev.data.gov` is behind basic auth, so until its validate paths skip that, the browser's anonymous request gets
a 401 it cannot read and the dev editor shows "Could not connect".
