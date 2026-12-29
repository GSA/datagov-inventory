import { describe, it, expect } from 'vitest'
import { sectionFields } from './fieldSections'
import { requirementSectionHints, requirementSectionLabels } from './labels'

type Level = 'mandatory' | 'recommended' | 'optional'
const field = (name: string, requirement: Level) => ({ name, requirement })
const sections = (fields: ReturnType<typeof field>[]) =>
  sectionFields(fields, (f) => f.name, (f) => f.requirement).map((section) => [section.level, section.items.map((f) => f.name)])

describe('sectionFields', () => {
  it('puts mandatory, then recommended, then optional fields', () => {
    expect(sections([field('keyword', 'optional'), field('identifier', 'mandatory'), field('theme', 'recommended')])).toEqual([
      ['mandatory', ['identifier']],
      ['recommended', ['theme']],
      ['optional', ['keyword']],
    ])
  })

  it('leaves out sections with no fields', () => {
    expect(sections([field('algorithm', 'mandatory'), field('checksumValue', 'mandatory')]).map(([level]) => level)).toEqual([
      'mandatory',
    ])
  })

  it('orders a section alphabetically by property name, ignoring case', () => {
    expect(
      sections([field('modified', 'recommended'), field('conformsTo', 'recommended'), field('Issued', 'recommended')])[0][1],
    ).toEqual(['conformsTo', 'Issued', 'modified'])
  })

  it('puts the lead fields first in their section, in lead order, then the rest alphabetically', () => {
    expect(
      sections([
        field('accessRights', 'optional'),
        field('description', 'optional'),
        field('title', 'optional'),
        field('catalog', 'optional'),
      ])[0][1],
    ).toEqual(['title', 'description', 'accessRights', 'catalog'])
  })

  it('does not move a lead field out of its own section', () => {
    expect(sections([field('title', 'mandatory'), field('description', 'optional')])).toEqual([
      ['mandatory', ['title']],
      ['optional', ['description']],
    ])
  })
})

describe('requirement section labels', () => {
  it('have a sentence-case label and a hint for every level', () => {
    for (const level of ['mandatory', 'recommended', 'optional'] as const) {
      expect(requirementSectionLabels[level]).toMatch(/^[A-Z][a-z ]+$/)
      expect(requirementSectionHints[level]).toMatch(/^DCAT-US 3\.0 .+\.$/)
    }
  })
})
