/**
 * chartHelpers · FUNCTION-FOLD-1: free-text group keys from an external system fold on case and
 * whitespace into one bucket, labelled by the most frequent spelling; the drill filter compares
 * through the same fold so a segment click finds every spelling.
 */
import { describe, it, expect } from 'vitest'
import { groupAndCount, foldLabelKey, topN } from './chartHelpers'

const rows = (...positions: (string | null)[]) => positions.map((position, i) => ({ id: i, position }))

describe('foldLabelKey', () => {
  it('trims, collapses inner whitespace and ignores case', () => {
    expect(foldLabelKey('  Helpende   Plus ')).toBe('helpende plus')
    expect(foldLabelKey('Verpleegkundige Niveau 4 ')).toBe(foldLabelKey('verpleegkundige  niveau 4'))
  })
})

describe('groupAndCount folds spellings', () => {
  it('counts case and whitespace variants as one bucket named after the most frequent spelling', () => {
    const grouped = groupAndCount(rows('Helpende Plus', 'Helpende plus', 'Helpende Plus', 'Helpende Plus ', 'Helpende'), r => r.position)
    expect(grouped).toEqual({ 'Helpende Plus': 4, Helpende: 1 })
  })

  it('keeps the first-seen spelling on a tie and puts empty keys under the unknown label', () => {
    const grouped = groupAndCount(rows('verpleegkundige niveau 5', 'Verpleegkundige Niveau 5', null, ''), r => r.position, 'Unknown')
    expect(grouped).toEqual({ 'verpleegkundige niveau 5': 2, Unknown: 2 })
  })

  it('topN inherits the fold', () => {
    expect(topN(rows('Den Haag', 'den haag', 'Utrecht'), r => r.position as string, 10, 'Unknown')).toEqual([{ name: 'Den Haag', value: 2 }, { name: 'Utrecht', value: 1 }])
  })
})
