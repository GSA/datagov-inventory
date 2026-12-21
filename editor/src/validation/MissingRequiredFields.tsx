import { Accordion, Alert, AlertHeading } from '@trussworks/react-uswds'
import { classLabel } from '../labels'
import { count } from '../tree'
import { FOLD_OVER } from '../useFold'
import { ValidationDisclaimer } from './ValidationDisclaimer'

interface MissingRequiredFieldsProps {
  /** The element's id, for the button that hides and shows it. */
  id: string
  /** When the check ran: a new check starts with its own folds. */
  timestamp: number
  /** The catalog has changed since this check, so the list may be out of date. */
  stale: boolean
  /** The objects missing a required field, each with its title or name and the fields' labels. */
  objects: Array<{ objectId: string; label: string; objectType: string; fields: string[] }>
  onNavigateToObject: (objectId: string) => void
}

const fieldCount = (objects: MissingRequiredFieldsProps['objects']) =>
  objects.reduce((sum, object) => sum + object.fields.length, 0)

/** The required fields the catalog is missing, by class, with a link to each object. Worded like `ValidationSummary`. */
export function MissingRequiredFields({ id, timestamp, stale, objects, onNavigateToObject }: MissingRequiredFieldsProps) {
  const total = fieldCount(objects)
  const classes = [...new Set(objects.map((object) => object.objectType))]
  const heading =
    total === 0
      ? 'No required fields missing'
      : total === 1
        ? 'Fill in this required field'
        : `Fill in these ${count(total)} required fields`

  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="margin-top-2">
      <Alert type={total === 0 ? 'success' : 'error'} className="margin-top-0">
        {/* Both headings hold the space, so the list doesn't move when the catalog changes. */}
        <AlertHeading level="h2" id={`${id}-heading`} className="font-sans-md stacked-labels">
          <span className={stale ? 'stacked-labels__off' : undefined}>{heading}</span>
          <span className={stale ? undefined : 'stacked-labels__off'}>The catalog has changed since this check</span>
        </AlertHeading>
        <ValidationDisclaimer className="font-sans-2xs margin-top-1 margin-bottom-0" />
      </Alert>
      {total > 0 && (
        <Accordion
          key={timestamp}
          bordered
          multiselectable
          className="margin-top-1"
          items={classes.map((type) => {
            const inClass = objects.filter((object) => object.objectType === type)
            const fields = fieldCount(inClass)
            return {
              id: `${id}-${type}`,
              headingLevel: 'h3',
              expanded: inClass.length <= FOLD_OVER,
              title: `${count(fields)} ${classLabel(type)} ${fields === 1 ? 'field' : 'fields'}`,
              content: (
                <ul className="usa-list usa-list--unstyled">
                  {inClass.map((object) => (
                    <li key={object.objectId}>
                      <button
                        type="button"
                        onClick={() => onNavigateToObject(object.objectId)}
                        className="usa-button usa-button--unstyled text-left"
                      >
                        <bdi>{object.label}</bdi>
                      </button>
                      : {object.fields.join(', ')}
                    </li>
                  ))}
                </ul>
              ),
            }
          })}
        />
      )}
    </section>
  )
}
