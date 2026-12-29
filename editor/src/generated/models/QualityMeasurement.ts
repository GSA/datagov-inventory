import type { FormModel } from '../types'

export const QualityMeasurementModel: FormModel = {
  className: 'QualityMeasurement',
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
      name: 'isMeasurementOf',
      label: 'Is measurement of',
      type: 'object',
      required: true,
      requirement: 'mandatory',
      cardinality: 'single',
      helpText: 'The metric being observed',
      allowedClasses: ['Metric'],
    },
{
      name: 'value',
      label: 'Value',
      type: 'string',
      required: true,
      requirement: 'mandatory',
      cardinality: 'single',
      helpText: 'The value computed by metric',
    },
{
      name: 'unitMeasure',
      label: 'Unit measure',
      type: 'string',
      required: false,
      requirement: 'optional',
      cardinality: 'single',
      helpText: 'Unit of measure associated with the value',
    }
  ],
}
