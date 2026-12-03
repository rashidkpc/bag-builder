import { describe, expect, it } from 'vitest'
import type { BagFeature } from '../model'
import type { Pt } from './types'
import {
  buildTopTubeLayout,
  defaultTopTubeZipperSpan,
  topTubeArcMidpoint,
  topTubeArcPoints,
  topTubePullEnd,
  topTubeSpan,
  topTubeSpanPortion,
} from './topTube'

const square: Pt[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

const zipper = (points: Pt[]): BagFeature => ({
  id: 'zip',
  kind: 'perimeter-zipper',
  points,
})

describe('top tube zipper spans', () => {
  it('defaults to the topmost edge', () => {
    expect(defaultTopTubeZipperSpan(square)).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ])
  })

  it('measures a one-side span and counts the sides', () => {
    const span = topTubeSpan(square, zipper([{ x: 0, y: 0 }, { x: 100, y: 0 }]))
    expect(span).not.toBeNull()
    expect(span!.length).toBeCloseTo(100, 6)
    expect(span!.sideCount).toBe(1)
    expect(span!.startStation).toBeCloseTo(0, 6)
    expect(span!.endStation).toBeCloseTo(100, 6)
  })

  it('covers multiple continuous sides', () => {
    const span = topTubeSpan(square, zipper([{ x: 0, y: 0 }, { x: 100, y: 100 }]))
    expect(span).not.toBeNull()
    expect(span!.length).toBeCloseTo(200, 6)
    expect(span!.sideCount).toBe(2)
  })

  it('returns the outline points and midpoint along the span', () => {
    const span = topTubeSpan(square, zipper([{ x: 0, y: 0 }, { x: 100, y: 100 }]))
    expect(topTubeArcPoints(square, span)).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ])
    expect(topTubeArcMidpoint(square, span)).toEqual({ x: 100, y: 0 })
  })

  it('takes a portion of the span from either end for a garage', () => {
    const span = topTubeSpan(square, zipper([{ x: 0, y: 0 }, { x: 100, y: 0 }]))
    expect(topTubeSpanPortion(square, span, 'start', 40)).toEqual([
      { x: 0, y: 0 },
      { x: 40, y: 0 },
    ])
    expect(topTubeSpanPortion(square, span, 'end', 40)).toEqual([
      { x: 100, y: 0 },
      { x: 60, y: 0 },
    ])
  })

  it('puts a pull tab opposite the garage', () => {
    const garageAtStart: BagFeature[] = [
      {
        id: 'garage',
        kind: 'perimeter-zipper-garage',
        points: [],
        garageEnd: 'start',
      },
    ]
    expect(topTubePullEnd(garageAtStart)).toBe('end')
    expect(
      topTubePullEnd([
        {
          id: 'pull',
          kind: 'perimeter-zipper-pull',
          points: [],
          pullEnd: 'end',
        },
      ]),
    ).toBe('end')
    expect(topTubePullEnd([])).toBe('start')
  })

  it('rejects empty and degenerate spans', () => {
    expect(topTubeSpan(square, zipper([{ x: 0, y: 0 }, { x: 0, y: 0 }]))).toBeNull()
    expect(topTubeSpan(square, zipper([{ x: 50, y: 300 }]))).toBeNull()
  })

  it('adds the reference-line scale to the layout', () => {
    const layout = buildTopTubeLayout(square, [
      zipper([{ x: 0, y: 0 }, { x: 100, y: 0 }]),
    ], { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 })
    expect(layout.mmPerPx).toBeCloseTo(5, 6)
    expect(layout.span?.length).toBeCloseTo(100, 6)
  })
})
