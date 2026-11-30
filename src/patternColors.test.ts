import { describe, expect, it } from 'vitest'
import {
  DEFAULT_COLORS,
  PANEL_KEY,
  UPPER_KEY,
  ZIPPER_KEY,
  laceCordColorKey,
  patternColorFor,
  patternColorLabel,
} from './patternColors'
import type { BagFeature } from './model'

function feature(patch: Partial<BagFeature> & Pick<BagFeature, 'id' | 'kind'>): BagFeature {
  return { points: [], ...patch }
}

describe('pattern colour targets', () => {
  it('uses the built-in colours for the side panel, upper strip and zipper', () => {
    expect(patternColorFor(PANEL_KEY, [], {})).toBe(DEFAULT_COLORS[PANEL_KEY])
    expect(patternColorFor(UPPER_KEY, [], {})).toBe(DEFAULT_COLORS[UPPER_KEY])
    expect(patternColorFor(ZIPPER_KEY, [], {})).toBe(DEFAULT_COLORS[ZIPPER_KEY])
  })

  it('prefers a saved colour for the clicked leaf or feature', () => {
    expect(patternColorFor(PANEL_KEY, [], { [PANEL_KEY]: '#123456' })).toBe('#123456')
    expect(patternColorFor('garage', [feature({ id: 'garage', kind: 'zipper-garage' })], {
      garage: '#abcdef',
    })).toBe('#abcdef')
  })

  it('falls back from a split cell to its owning feature', () => {
    const split = feature({ id: 'split', kind: 'split-piece' })
    expect(patternColorFor('split:cell:1', [split], { split: '#00aa00' })).toBe('#00aa00')
    expect(patternColorFor('split:cell:1', [split], {})).toBe(
      DEFAULT_COLORS['split-piece'],
    )
  })

  it('lets a lace cord inherit the tabs colour until it is set separately', () => {
    const lace = feature({ id: 'lace', kind: 'lace-on' })
    const key = laceCordColorKey(lace.id)
    expect(patternColorFor(key, [lace], { lace: '#ea580c' })).toBe('#ea580c')
    expect(patternColorFor(key, [lace], { [key]: '#111111' })).toBe('#111111')
  })

  it('labels leaf pieces and features for the picker', () => {
    const split = feature({ id: 'split', kind: 'split-piece' })
    const lace = feature({ id: 'lace', kind: 'lace-on' })
    expect(patternColorLabel(PANEL_KEY, [])).toBe('Side panel')
    expect(patternColorLabel(UPPER_KEY, [])).toBe('Upper strip')
    expect(patternColorLabel(ZIPPER_KEY, [])).toBe('Zipper')
    expect(patternColorLabel('split:cell:2', [split])).toBe('Split piece')
    expect(patternColorLabel(laceCordColorKey(lace.id), [lace])).toBe('Lace')
    expect(patternColorLabel(lace.id, [lace])).toBe('Tabs')
  })
})
