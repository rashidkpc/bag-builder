import { describe, expect, it } from 'vitest'
import { area } from './polygon'
import { zipperGaragePanel } from './garage'

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

describe('zipperGaragePanel', () => {
  it('fills the smaller region between the chord and the outline', () => {
    const panel = zipperGaragePanel(
      square,
      { x: 50, y: 0 }, // top edge
      { x: 100, y: 50 }, // right edge
    )
    expect(panel).not.toBeNull()
    if (!panel) return
    // Corner triangle: 50 × 50 / 2.
    expect(area(panel.polygon)).toBeCloseTo(1250, 6)
    expect(panel.polygon).toHaveLength(3)
  })

  it('also picks the small region regardless of point order', () => {
    const panel = zipperGaragePanel(
      square,
      { x: 100, y: 50 },
      { x: 50, y: 0 },
    )
    expect(panel).not.toBeNull()
    if (!panel) return
    expect(area(panel.polygon)).toBeCloseTo(1250, 6)
  })

  it('returns null when both points are on the same edge', () => {
    expect(
      zipperGaragePanel(square, { x: 20, y: 0 }, { x: 80, y: 0 }),
    ).toBeNull()
  })

  it('returns null for too few vertices', () => {
    expect(zipperGaragePanel([], { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull()
  })
})
