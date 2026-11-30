import { describe, expect, it } from 'vitest'
import { area, signedArea } from '../geometry/polygon'
import { offsetPolygonMm } from './offset'

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

describe('offsetPolygonMm', () => {
  it('expands a square by the requested allowance on every side', () => {
    const result = offsetPolygonMm(square, 10)
    expect(result).toBeTruthy()
    const xs = result!.map((p) => p.x)
    const ys = result!.map((p) => p.y)
    expect(Math.min(...xs)).toBeCloseTo(-10, 6)
    expect(Math.max(...xs)).toBeCloseTo(110, 6)
    expect(Math.min(...ys)).toBeCloseTo(-10, 6)
    expect(Math.max(...ys)).toBeCloseTo(110, 6)
    expect(area(result!)).toBeCloseTo(120 * 120, 3)
    expect(signedArea(result!)).toBeGreaterThan(0)
  })

  it('handles a concave outline without collapsing', () => {
    const lShape = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 100 },
      { x: 0, y: 100 },
    ]
    const result = offsetPolygonMm(lShape, 10)
    expect(result).toBeTruthy()
    expect(area(result!)).toBeGreaterThan(area(lShape))
  })
})
