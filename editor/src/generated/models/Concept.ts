import type { FormModel } from '../types'

export const ConceptModel: FormModel = {
  className: 'Concept',
  fields: [
{
      name: '@id',
      label: '@id',
      type: 'string',
      required: false,
      requirement: 'optional',
      cardinality: 'single',
    },
{
      name: '@type',
      label: '@type',
      type: 'string',
      required: false,
      requirement: 'optional',
      cardinality: 'single',
    },
{
      name: 'altLabel',
      label: 'Alternative label',
      type: 'string',
      required: false,
      requirement: 'optional',
      cardinality: 'single',
      helpText: 'Alternative label for a concept',
    },
{
      name: 'definition',
      label: 'Definition',
      type: 'string',
      required: false,
      requirement: 'optional',
      cardinality: 'single',
      helpText: 'Definition of the controlled vocabulary term',
    },
{
      name: 'inScheme',
      label: 'In scheme',
      type: 'object',
      required: false,
      requirement: 'optional',
      cardinality: 'single',
      helpText: 'Concept scheme defining this concept',
      allowedClasses: ['ConceptScheme'],
    },
{
      name: 'notation',
      label: 'Notation',
      type: 'string',
      required: false,
      requirement: 'optional',
      cardinality: 'multiple',
      helpText: 'List of abbreviations or codes from code lists for the Concept',
    },
{
      name: 'prefLabel',
      label: 'Preferred label',
      type: 'string',
      required: true,
      requirement: 'mandatory',
      cardinality: 'single',
      helpText: 'Preferred label for the term',
    }
  ],
}
