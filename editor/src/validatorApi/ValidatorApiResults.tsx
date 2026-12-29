import { Alert, AlertHeading, AlertText } from '@trussworks/react-uswds'
import { count } from '../tree'
import { Fold } from '../Fold'
import { FOLD_OVER, useFold } from '../useFold'
import { UNAVAILABLE_HEADINGS } from './unavailableHeadings'
import type { ValidatorApiResult } from './types'

type Checked = Extract<ValidatorApiResult, { outcome: 'checked' }>

/** What the Data.gov validator said about the catalog, apart from the in-browser check's results. */
export function ValidatorApiResults({ result, stale }: { result: ValidatorApiResult; stale: boolean }) {
  return (
    <section aria-labelledby="data-gov-results-heading" className="margin-top-2">
      <h2 id="data-gov-results-heading" className="font-sans-md margin-bottom-1">
        Data.gov validator results
      </h2>
      {stale && <p className="text-bold margin-top-0">Changed since last check</p>}
      {result.outcome === 'checked' ? (
        <CheckedResults result={result} />
      ) : result.outcome === 'refused' ? (
        <Alert type="error" slim className="margin-top-1">
          <AlertText>{result.message}</AlertText>
        </Alert>
      ) : (
        <Alert type="warning" className="margin-top-1">
          <AlertHeading level="h3">{UNAVAILABLE_HEADINGS[result.reason]}</AlertHeading>
          <AlertText>
            {result.message} You can keep editing; your changes are still saved in this browser.
          </AlertText>
        </Alert>
      )}
    </section>
  )
}

function CheckedResults({ result }: { result: Checked }) {
  const { errors, warnings, errorsIncomplete, warningsIncomplete } = result
  const warningsFold = useFold(warnings.length > FOLD_OVER)
  return (
    <>
      {errors.length === 0 ? (
        <p className="margin-top-0">
          <span className="text-success-dark text-bold" aria-hidden="true">
            ✓
          </span>{' '}
          No errors found
        </p>
      ) : (
        <>
          <Alert type="error" className="margin-top-1">
            <AlertHeading level="h3">
              {errors.length === 1 ? 'Fix this error' : `Fix these ${count(errors.length)} errors`}
            </AlertHeading>
            {errorsIncomplete && <AlertText>The validator stopped at its limit. Fix these and check again.</AlertText>}
          </Alert>
          {/* Under the alert, not in it, where USWDS's alert body would make it wider than a phone. */}
          <ul className="usa-list text-break validator-api-results">
            {errors.map((error, index) => (
              <li key={index}>
                {error.path && `${error.path}: `}
                {error.message}
              </li>
            ))}
          </ul>
        </>
      )}
      {warnings.length > 0 && (
        <Fold
          {...warningsFold}
          id="data-gov-warnings"
          level="h3"
          headingClassName="font-sans-sm margin-bottom-0"
          title={warnings.length === 1 ? '1 warning' : `${count(warnings.length)} warnings`}
          details={<p className="margin-top-05">Warnings do not make the catalog invalid.</p>}
        >
          <ul className="usa-list text-break validator-api-results">
            {warnings.map((warning, index) => (
              <li key={index}>
                {warning.title && <bdi>{warning.title}: </bdi>}
                {warning.message}
              </li>
            ))}
          </ul>
          {warningsIncomplete && <p>The validator stopped listing warnings at its limit.</p>}
        </Fold>
      )}
      <p className="usa-hint font-sans-2xs">Checked by the Data.gov validator against DCAT-US 3.0.</p>
    </>
  )
}
