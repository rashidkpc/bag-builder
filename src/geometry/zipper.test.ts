import { describe, expect, it } from 'vitest'
import { area, perimeter } from './polygon'
import {
  ZIPPER_INSET_MM,
  ZIPPER_WIDTH_MM,
  clampZipperInset,
  zipperEnds,
  zipperInsetAt,
  zipperReference,
  zipperSplit,
  zipperVisibleWidthMm,
} from './zipper'
import { SEAM_ALLOWANCE_MM } from '../model'

const rectangle = [
  { x: 0, y: 0 },
  { x: 150, y: 0 },
  { x: 150, y: 50 },
  { x: 0, y: 50 },
]

describe('zipperVisibleWidthMm', () => {
  it('shows a #8 Vislon as about 13.3 mm after 10 mm allowances', () => {
    expect(zipperVisibleWidthMm(ZIPPER_WIDTH_MM, SEAM_ALLOWANCE_MM)).toBeCloseTo(13.3, 6)
  })

  it('never returns a negative visible width', () => {
    expect(zipperVisibleWidthMm(15, SEAM_ALLOWANCE_MM)).toBe(0)
  })
})

describe('zipperEnds', () => {
  it('leaves the requested fabric length at each end', () => {
    const ends = zipperEnds({ x: 0, y: 0 }, { x: 100, y: 0 }, 15)
    expect(ends.teethStart.x).toBeCloseTo(15, 6)
    expect(ends.teethStart.y).toBeCloseTo(0, 6)
    expect(ends.teethEnd.x).toBeCloseTo(85, 6)
    expect(ends.teethEnd.y).toBeCloseTo(0, 6)
    expect(ends.teethLength).toBeCloseTo(70, 6)
    expect(ends.endFabric).toBeCloseTo(15, 6)
  })

  it('clamps the end fabric when the run is too short', () => {
    const ends = zipperEnds({ x: 0, y: 0 }, { x: 20, y: 0 }, 15)
    expect(ends.endFabric).toBeCloseTo(10, 6)
    expect(ends.teethLength).toBeCloseTo(0, 6)
    expect(ends.teethStart.x).toBeCloseTo(10, 6)
    expect(ends.teethEnd.x).toBeCloseTo(10, 6)
  })

  it('does not add fabric to a zero-length run', () => {
    const ends = zipperEnds({ x: 5, y: 5 }, { x: 5, y: 5 }, 15)
    expect(ends.endFabric).toBe(0)
    expect(ends.teethLength).toBe(0)
    expect(ends.teethStart).toEqual({ x: 5, y: 5 })
    expect(ends.teethEnd).toEqual({ x: 5, y: 5 })
  })
})

describe('zipperReference', () => {
  it('anchors to the topmost edge with an inward normal', () => {
    const ref = zipperReference(rectangle)
    expect(ref).not.toBeNull()
    if (!ref) return
    expect(ref.edge).toBe(0)
    expect(ref.origin.x).toBeCloseTo(75, 6)
    expect(ref.origin.y).toBeCloseTo(0, 6)
    expect(ref.normal.x).toBeCloseTo(0, 6)
    expect(ref.normal.y).toBeCloseTo(1, 6)
  })
})

describe('zipperInsetAt', () => {
  it('measures the perpendicular inset from the top edge', () => {
    expect(zipperInsetAt(rectangle, { x: 30, y: 20 })).toBeCloseTo(20, 6)
    expect(zipperInsetAt(rectangle, { x: 0, y: 25 })).toBeCloseTo(25, 6)
    expect(zipperInsetAt(rectangle, { x: 150, y: 25 })).toBeCloseTo(25, 6)
    expect(zipperInsetAt(rectangle, { x: 30, y: -5 })).toBeCloseTo(-5, 6)
  })
})

describe('clampZipperInset', () => {
  it('returns the requested inset when it fits', () => {
    expect(clampZipperInset(rectangle, 10)).toBeCloseTo(10, 6)
  })

  it('pulls an over-deep inset back to the largest that fits', () => {
    const inset = clampZipperInset(rectangle, 100)
    expect(inset).not.toBeNull()
    if (inset == null) return
    expect(inset).toBeGreaterThan(40)
    expect(inset).toBeLessThan(50)
    expect(zipperSplit(rectangle, inset)).not.toBeNull()
  })
})

describe('zipperSplit', () => {
  it('splits a rectangle into a 1-inch strip and the remainder', () => {
    const split = zipperSplit(rectangle, ZIPPER_INSET_MM)
    expect(split).not.toBeNull()
    if (!split) return
    expect(split.zipper.lengthMm).toBeCloseTo(150, 6)
    expect(area(split.upper)).toBeCloseTo(150 * ZIPPER_INSET_MM, 6)
    expect(area(split.main)).toBeCloseTo(150 * (50 - ZIPPER_INSET_MM), 6)
    expect(area(split.upper) + area(split.main)).toBeCloseTo(area(rectangle), 6)
  })

  it('reports the perimeter of each piece', () => {
    const split = zipperSplit(rectangle, ZIPPER_INSET_MM)
    expect(split).not.toBeNull()
    if (!split) return
    // 150 + 25.4 + 150 + 25.4
    expect(perimeter(split.upper)).toBeCloseTo(350.8, 6)
  })

  it('trims the line to the panel when the sides converge', () => {
    const trapezoid = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 80, y: 40 },
      { x: 20, y: 40 },
    ]
    const split = zipperSplit(trapezoid, 10)
    expect(split).not.toBeNull()
    if (!split) return
    // Parallel line 10 mm down spans x = 5..95 => 90 mm.
    expect(split.zipper.lengthMm).toBeCloseTo(90, 6)
    expect(area(split.upper) + area(split.main)).toBeCloseTo(area(trapezoid), 6)
  })

  it('returns null when the inset is deeper than the panel', () => {
    const shallow = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 20 },
      { x: 0, y: 20 },
    ]
    expect(zipperSplit(shallow, ZIPPER_INSET_MM)).toBeNull()
  })

  it('splits a slanted top edge along its own direction', () => {
    // Top edge slopes up to the right; the line should stay parallel to it.
    const slanted = [
      { x: 0, y: 40 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 90 },
    ]
    const split = zipperSplit(slanted, 10)
    expect(split).not.toBeNull()
    if (!split) return
    expect(area(split.upper) + area(split.main)).toBeCloseTo(area(slanted), 4)
    // Parallel to the top edge, so it has the top edge's length.
    expect(split.zipper.lengthMm).toBeCloseTo(Math.hypot(100, 40), 4)
  })
})
