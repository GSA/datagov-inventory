import { describe, it, expect } from 'vitest'
import * as models from './generated/models'
import type { FormModel } from './schema'
import { fieldGroupLabels } from './labels'
import { groupFields, groupOf, UNGROUPED } from './fieldGroups'

const name = (property: string) => property

describe('groupFields', () => {
  it('puts fields in their groups, in the groups’ order, keeping each group’s field order', () => {
    expect(groupFields(['license', 'issued', 'contactPoint', 'modified'], name)).toEqual([
      { key: 'people', items: ['contactPoint'] },
      { key: 'dates', items: ['issued', 'modified'] },
      { key: 'access', items: ['license'] },
    ])
  })

  it('leaves out groups with no fields', () => {
    expect(groupFields(['keyword'], name).map((group) => group.key)).toEqual(['about'])
  })

  it('puts a property no group names in Other fields, last', () => {
    expect(groupFields(['newSchemaField', 'keyword'], name)).toEqual([
      { key: 'about', items: ['keyword'] },
      { key: 'other', items: ['newSchemaField'] },
    ])
  })

  it('groups by property name, so a property is in the same group in every class', () => {
    expect(groupOf('contactPoint')).toBe('people')
    expect(groupOf('accessURL')).toBe('files')
  })
})

describe('field groups', () => {
  it('give every field in the schema’s classes a named group', () => {
    const names = Object.values(models)
      .filter((model): model is FormModel => typeof model === 'object' && model !== null && 'fields' in model)
      .flatMap((model) => model.fields.map((field) => field.name))
      .filter((property) => !property.startsWith('@') && !UNGROUPED.has(property))
    expect([...new Set(names)].filter((property) => groupOf(property) === 'other')).toEqual([])
  })

  it('have a sentence-case label for every group', () => {
    for (const label of Object.values(fieldGroupLabels)) expect(label).toMatch(/^[A-Z][a-z ]+$/)
  })
})
