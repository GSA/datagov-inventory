import { fieldGroupLabels } from './labels'

export type FieldGroupKey = keyof typeof fieldGroupLabels

/** Fields people look for first: an object's name and description, which stay in view above the groups. */
export const LEAD_FIELDS = ['title', 'name', 'fn', 'prefLabel', 'label', 'description']
export const UNGROUPED: ReadonlySet<string> = new Set(LEAD_FIELDS)

/** Each group's properties, by name alone, so a property sits in the same group in every class. */
const MEMBERS: Record<Exclude<FieldGroupKey, 'other'>, readonly string[]> = {
  contents: ['dataset', 'datasetSeries', 'service', 'catalog', 'record', 'seriesMember'],
  about: [
    'keyword', 'theme', 'themeTaxonomy', 'category', 'subject', 'language', 'landingPage', 'homepage', 'page', 'image',
    'sample', 'scopeNote', 'purpose', 'status', 'abstract', 'bibliographicCitation', 'identifier', 'otherIdentifier',
    'notation', 'altLabel', 'inScheme', 'schemaAgency', 'definition',
  ],
  people: [
    'contactPoint', 'publisher', 'creator', 'corporateCreator', 'contributor', 'rightsHolder', 'qualifiedAttribution',
    'wasAttributedTo', 'hadRole', 'agent', 'subOrganizationOf', 'address', 'hasEmail', 'tel', 'given-name',
    'family-name', 'organization-name', 'street-address', 'locality', 'region', 'postal-code', 'country-name',
  ],
  files: [
    'distribution', 'metadataDistribution', 'accessURL', 'downloadURL', 'accessService', 'endpointURL',
    'endpointDescription', 'servesDataset', 'mediaType', 'format', 'byteSize', 'compressFormat', 'packageFormat',
    'characterEncoding', 'checksum', 'representationTechnique',
  ],
  dates: [
    'created', 'issued', 'modified', 'inventoried', 'accrualPeriodicity', 'version', 'versionNotes', 'hasVersion',
    'hasCurrentVersion', 'previousVersion', 'first', 'last', 'replaces', 'startDate', 'endDate',
  ],
  coverage: ['spatial', 'temporal', 'spatialResolutionInMeters', 'temporalResolution', 'bbox', 'centroid', 'geometry'],
  access: [
    'accessRights', 'license', 'rights', 'accessRestriction', 'cuiRestriction', 'useRestriction', 'liabilityStatement',
    'availability', 'restrictionNote', 'restrictionStatus', 'specificRestriction', 'cuiBannerMarking',
    'designationIndicator', 'requiredIndicatorPerAuthority',
  ],
  related: [
    'relation', 'hasPart', 'isReferencedBy', 'qualifiedRelation', 'source', 'conformsTo', 'supportedSchema',
    'describedBy', 'provenance', 'wasGeneratedBy', 'wasUsedBy', 'hasQualityMeasurement', 'primaryTopic',
    'isMeasurementOf', 'inDimension', 'expectedDataType', 'value', 'unitMeasure', 'algorithm', 'checksumValue',
  ],
}

const groupByProperty = new Map<string, FieldGroupKey>(
  Object.entries(MEMBERS).flatMap(([key, properties]) => properties.map((property) => [property, key as FieldGroupKey])),
)

/** A property's group; one the groups don't name, such as a field a new schema release adds, is in Other fields. */
export function groupOf(property: string): FieldGroupKey {
  return groupByProperty.get(property) ?? 'other'
}

/** Fields in their groups, in display order, each keeping the fields' own order; empty groups are left out. */
export function groupFields<T>(items: readonly T[], nameOf: (item: T) => string): { key: FieldGroupKey; items: T[] }[] {
  return (Object.keys(fieldGroupLabels) as FieldGroupKey[])
    .map((key) => ({ key, items: items.filter((item) => groupOf(nameOf(item)) === key) }))
    .filter((group) => group.items.length > 0)
}
