import { describe, expect, it } from 'vitest'
import { getAdvancedNetworkSearchEntries } from './advanced-network-search'

describe('advanced-network-search (deduplicated from General Coco Client Network)', () => {
  it('keeps Node.js download mirror search keywords while removing duplicated proxy keywords', () => {
    const entries = getAdvancedNetworkSearchEntries()
    expect(entries).toHaveLength(1)

    const entry = entries[0]
    expect(entry.keywords).toContain('mirror')
    expect(entry.keywords).toContain('nodejs')
    expect(entry.keywords).not.toContain('http_proxy')
    expect(entry.keywords).not.toContain('https_proxy')
    expect(entry.keywords).not.toContain('no_proxy')
    expect(entry.keywords).not.toContain('bypass')
  })
})
