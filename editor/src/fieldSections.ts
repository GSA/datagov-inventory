import { LEAD_FIELDS } from './fieldGroups'
import { requirementSectionLabels } from './labels'

export type RequirementLevel = keyof typeof requirementSectionLabels

const LEVELS = Object.keys(requirementSectionLabels) as RequirementLevel[]

const leadIndex = (name: string) => (LEAD_FIELDS.includes(name) ? LEAD_FIELDS.indexOf(name) : LEAD_FIELDS.length)

/**
 * Fields in their requirement sections, as the DCAT-US 3.0 documentation lists them: required, recommended, then
 * optional, each alphabetical by property name, with the name and description first. Empty sections are left out.
 */
export function sectionFields<T>(
  items: readonly T[],
  nameOf: (item: T) => string,
  levelOf: (item: T) => RequirementLevel,
): { level: RequirementLevel; items: T[] }[] {
  return LEVELS.map((level) => ({
    level,
    items: items
      .filter((item) => levelOf(item) === level)
      .sort(
        (a, b) =>
          leadIndex(nameOf(a)) - leadIndex(nameOf(b)) ||
          nameOf(a).localeCompare(nameOf(b), 'en', { sensitivity: 'base' }),
      ),
  })).filter((section) => section.items.length > 0)
}
