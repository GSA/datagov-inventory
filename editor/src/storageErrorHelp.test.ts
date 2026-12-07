import { describe, expect, it } from 'vitest'
import { CatalogStorageError } from './storage/CatalogRepository'
import { storageErrorHelp } from './storageErrorHelp'

describe('storageErrorHelp', () => {
  it('tells the user what to do about an upgrade problem', () => {
    expect(storageErrorHelp(new CatalogStorageError('outdated', 'Outdated.'))).toEqual({
      heading: 'Reload to use the newer editor',
      guidance: expect.stringMatching(/newer version.*export/is),
    })
    expect(storageErrorHelp(new CatalogStorageError('upgrade-failed', 'Failed.'))).toEqual({
      heading: 'Keep your saved browser data',
      guidance: expect.stringMatching(/could not be upgraded.*don't clear this site's data/s),
    })
    expect(storageErrorHelp(new CatalogStorageError('upgrade-incomplete', 'Incomplete.'))).toEqual({
      heading: 'Saved browser data may be incomplete',
      guidance: expect.stringMatching(/may be incomplete.*will not retry/s),
    })
  })

  it('has no help for other errors', () => {
    expect(storageErrorHelp(new CatalogStorageError('quota', 'Browser storage is full.'))).toBeUndefined()
    expect(storageErrorHelp(new Error('Something else'))).toBeUndefined()
  })
})
