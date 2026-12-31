import { Fieldset, Radio } from '@trussworks/react-uswds'
import { count } from '../tree'
import { MissingRequiredFields } from './MissingRequiredFields'
import { ValidationSummary } from './ValidationSummary'

export type ResultsFilter = 'all' | 'required'

type SummaryProps = Parameters<typeof ValidationSummary>[0]
type RequiredProps = Parameters<typeof MissingRequiredFields>[0]

interface ValidationResultsProps {
  /** The element's id, for the button that hides and shows it. */
  id: string
  check: SummaryProps['catalogSummary']
  /** The catalog has changed since this check, in either view. */
  stale: boolean
  filter: ResultsFilter
  onFilterChange: (filter: ResultsFilter) => void
  errorObjects: SummaryProps['objectResults']
  requiredObjects: RequiredProps['objects']
  onNavigateToObject: (objectId: string) => void
}

const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`

/**
 * A catalog check's results, with a choice between all its errors and only the required fields it lacks. Both views
 * read the one check, so switching changes nothing but what is shown.
 */
export function ValidationResults({
  id,
  check,
  stale,
  filter,
  onFilterChange,
  errorObjects,
  requiredObjects,
  onNavigateToObject,
}: ValidationResultsProps) {
  const missing = requiredObjects.reduce((sum, object) => sum + object.fields.length, 0)
  const shown =
    filter === 'all'
      ? `${plural(check.totalErrors, 'error', 'errors')} shown`
      : missing === 0
        ? 'No required fields missing'
        : `${plural(missing, 'missing required field', 'missing required fields')} shown`

  return (
    <div id={id} className="margin-top-2">
      <h2 id={`${id}-heading`} tabIndex={-1} className="font-sans-md margin-bottom-1">
        Catalog validation results
      </h2>
      <Fieldset legend="Show" legendStyle="default" className="margin-top-0">
        <Radio
          id={`${id}-filter-all`}
          name={`${id}-filter`}
          label={`All errors (${count(check.totalErrors)})`}
          checked={filter === 'all'}
          onChange={() => onFilterChange('all')}
        />
        <Radio
          id={`${id}-filter-required`}
          name={`${id}-filter`}
          label={`Missing required fields (${count(missing)})`}
          checked={filter === 'required'}
          onChange={() => onFilterChange('required')}
        />
      </Fieldset>
      <div role="status" className="usa-sr-only">
        {shown}
      </div>
      {filter === 'all' ? (
        <ValidationSummary
          id={`${id}-errors`}
          catalogSummary={check}
          stale={stale}
          objectResults={errorObjects}
          onNavigateToObject={onNavigateToObject}
        />
      ) : (
        <>
          <p className="usa-hint margin-top-2 margin-bottom-0">
            Only missing required fields are shown. Other schema errors are not shown in this view.
          </p>
          <MissingRequiredFields
            id={`${id}-required`}
            timestamp={check.timestamp}
            stale={stale}
            objects={requiredObjects}
            onNavigateToObject={onNavigateToObject}
          />
        </>
      )}
    </div>
  )
}
