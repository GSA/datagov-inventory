import { describe, it, expect } from 'vitest'

describe('Validation Messages', () => {
  describe('formatFieldPath', () => {
    it('should format JSON pointer to readable path', async () => {
      const { formatFieldPath } = await import('./messages')

      expect(formatFieldPath('/title')).toBe('Title')
      expect(formatFieldPath('/description')).toBe('Description')
      expect(formatFieldPath('/distribution/0/accessURL')).toBe('Distribution 1 → Access URL')
    })

    it('should handle array indices', async () => {
      const { formatFieldPath } = await import('./messages')

      expect(formatFieldPath('/distribution/0')).toBe('Distribution 1')
      expect(formatFieldPath('/distribution/5/format')).toBe('Distribution 6 → Format')
    })

    it('should handle nested paths', async () => {
      const { formatFieldPath } = await import('./messages')

      expect(formatFieldPath('/contactPoint/hasEmail')).toBe('Contact point → Email')
    })
  })

  describe('getFieldLabel', () => {
    it('should label a property as its field in the form does', async () => {
      const { getFieldLabel } = await import('./messages')

      expect(getFieldLabel('title')).toBe('Title')
      expect(getFieldLabel('description')).toBe('Description')
      expect(getFieldLabel('keyword')).toBe('Keyword')
      expect(getFieldLabel('fn')).toBe('Full name')
      expect(getFieldLabel('spatialResolutionInMeters')).toBe('Spatial resolution in meters')
    })

    it('should label DCAT-US 3.0 property names, which have no prefix', async () => {
      const { getFieldLabel } = await import('./messages')

      expect(getFieldLabel('title')).toBe('Title')
      expect(getFieldLabel('contactPoint')).toBe('Contact point')
      expect(getFieldLabel('downloadURL')).toBe('Download URL')
    })

    it('should handle unknown properties gracefully', async () => {
      const { getFieldLabel } = await import('./messages')

      expect(getFieldLabel('someUnknownProperty')).toBe('Some unknown property')
      expect(getFieldLabel('legacyURLField')).toBe('Legacy URL field')
    })
  })

  describe('humanizeError', () => {
    it('should humanize required field error', async () => {
      const { humanizeError } = await import('./messages')

      const error = {
        keyword: 'required',
        instancePath: '',
        schemaPath: '#/required',
        params: { missingProperty: 'title' },
        message: "must have required property 'title'"
      }

      const humanized = humanizeError(error)

      expect(humanized.field).toBe('Title')
      expect(humanized.message).toContain('required')
      expect(humanized.severity).toBe('error')
    })

    it('should humanize type error', async () => {
      const { humanizeError } = await import('./messages')

      const error = {
        keyword: 'type',
        instancePath: '/title',
        schemaPath: '#/properties/title/type',
        params: { type: 'string' },
        message: 'must be string'
      }

      const humanized = humanizeError(error)

      expect(humanized.field).toBe('Title')
      expect(humanized.message).toContain('must be text')
      expect(humanized.type).toBe('type')
    })

    it('should humanize pattern error', async () => {
      const { humanizeError } = await import('./messages')

      const error = {
        keyword: 'pattern',
        instancePath: '/hasEmail',
        schemaPath: '#/properties/hasEmail/pattern',
        params: { pattern: '^mailto:' },
        message: 'must match pattern "^mailto:"'
      }

      const humanized = humanizeError(error)

      expect(humanized.field).toBe('Email')
      expect(humanized.message).toContain('format')
    })

    it('should leave messages as plain text for React to escape', async () => {
      const { humanizeError } = await import('./messages')

      const error = {
        keyword: 'const',
        instancePath: '/title',
        schemaPath: '#/properties/title/const',
        params: { allowedValue: 'Fish & Chips' },
        message: 'must be equal to constant'
      }

      expect(humanizeError(error).message).toBe('must be equal to constant: Fish & Chips')
    })

    it('should quote the entered value in an accepted-form error', async () => {
      const { humanizeError } = await import('./messages')

      const error = {
        keyword: 'anyOf',
        instancePath: '/modified',
        schemaPath: '#/properties/modified/anyOf',
        params: {},
        message: 'must match a schema in anyOf'
      }

      const humanized = humanizeError(error, 'bug')

      expect(humanized.field).toBe('Modified')
      expect(humanized.message).toBe('"bug" is not in an accepted form')
    })

    it.each([
      ['type', { type: 'string' }, 5, '"5" must be text'],
      ['pattern', { pattern: '^mailto:' }, 'bug', '"bug" must match the expected format'],
      ['oneOf', {}, 'bug', '"bug" is not in an accepted form'],
      ['format', { format: 'uri' }, 'bug', '"bug" must be a valid uri'],
      ['minLength', { limit: 5 }, 'bug', '"bug" must be at least 5 characters'],
      ['maxLength', { limit: 2 }, 'bug', '"bug" must be no more than 2 characters'],
      ['enum', { allowedValues: ['daily', 'weekly'] }, 'bug', '"bug" must be one of: daily, weekly'],
      ['const', { allowedValue: 'Dataset' }, 'bug', '"bug" must be equal to constant: Dataset'],
    ])('should quote the entered value in a %s error', async (keyword, params, value, expected) => {
      const { humanizeError } = await import('./messages')

      const error = { keyword, instancePath: '/title', schemaPath: `#/properties/title/${keyword}`, params }

      expect(humanizeError(error, value).message).toBe(expected)
    })

    it('should cut a value longer than 60 characters with an ellipsis', async () => {
      const { humanizeError } = await import('./messages')

      const error = { keyword: 'anyOf', instancePath: '/modified', schemaPath: '#/properties/modified/anyOf', params: {} }

      expect(humanizeError(error, 'a'.repeat(100)).message).toBe(`"${'a'.repeat(59)}…" is not in an accepted form`)
      expect(humanizeError(error, 'b'.repeat(60)).message).toBe(`"${'b'.repeat(60)}" is not in an accepted form`)
    })

    it('should list the alternatives when an object needs one of several properties', async () => {
      const { humanizeError } = await import('./messages')

      const error = {
        keyword: 'anyOf',
        instancePath: '',
        schemaPath: '#/anyOf',
        params: { alternatives: ['startDate', 'endDate'] },
      }

      expect(humanizeError(error, {}).message).toBe('must have at least one of: Start date, End date')
    })

    it('should not quote a value in a required field error', async () => {
      const { humanizeError } = await import('./messages')

      const error = { keyword: 'required', instancePath: '', schemaPath: '#/required', params: { missingProperty: 'title' } }

      expect(humanizeError(error, { description: 'No title' }).message).toBe('Title is required')
    })

    it('should not quote an object or array, where no single value is to blame', async () => {
      const { humanizeError } = await import('./messages')

      const anyOf = { keyword: 'anyOf', instancePath: '', schemaPath: '#/anyOf', params: {} }
      const type = { keyword: 'type', instancePath: '', schemaPath: '#/type', params: { type: 'array' } }

      expect(humanizeError(anyOf, { fn: 'Data Team' }).message).toBe('is not in an accepted form')
      expect(humanizeError(type, {}).message).toBe('must be array')
      expect(humanizeError(anyOf, ['a', 'b']).message).toBe('is not in an accepted form')
    })

    it('should read as today when no value is given', async () => {
      const { humanizeError } = await import('./messages')

      const error = { keyword: 'anyOf', instancePath: '/modified', schemaPath: '#/properties/modified/anyOf', params: {} }

      expect(humanizeError(error).message).toBe('is not in an accepted form')
    })
  })

  describe('duplicateIdentifierMessage', () => {
    it('names one other dataset', async () => {
      const { duplicateIdentifierMessage } = await import('./messages')

      expect(duplicateIdentifierMessage(['B'], 1)).toBe('Identifier is also used by 1 other dataset: B')
    })

    it('names several other datasets', async () => {
      const { duplicateIdentifierMessage } = await import('./messages')

      expect(duplicateIdentifierMessage(['B', 'C'], 2)).toBe('Identifier is also used by 2 other datasets: B, C')
    })

    it('says how many more when the list is cut', async () => {
      const { duplicateIdentifierMessage } = await import('./messages')

      expect(duplicateIdentifierMessage(['B', 'C'], 5)).toBe('Identifier is also used by 5 other datasets: B, C and 3 more')
    })
  })
})
