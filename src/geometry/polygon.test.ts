import { describe, expect, it } from 'vitest'
import {
  area,
  centroid,
  edgeAnglesFromHorizontal,
  edgeAnglesFromPrevious,
  edgeLengths,
  interiorAngles,
  mmPerPxFromEdge,
  perimeter,
  pointInPolygon,
  scaleToMm,
  signedArea,
  topMostEdgeIndex,
} from './polygon'

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

describe('edgeLengths / perimeter', () => {
  it('measures all four sides of a square', () => {
    expect(edgeLengths(square)).toEqual([100, 100, 100, 100])
    expect(perimeter(square)).toBe(400)
  })
})

describe('area', () => {
  it('computes shoelace area and sign by winding', () => {
    expect(Math.abs(signedArea(square))).toBe(10000)
    expect(area(square)).toBe(10000)
    const reversed = [...square].reverse()
    expect(Math.sign(signedArea(reversed))).toBe(-Math.sign(signedArea(square)))
    expect(area(reversed)).toBe(10000)
  })
})

describe('interiorAngles', () => {
  it('reports 90° for every corner of a square, either winding', () => {
    for (const pts of [square, [...square].reverse()]) {
      const angles = interiorAngles(pts)
      expect(angles).toHaveLength(4)
      for (const a of angles) expect(a).toBeCloseTo(90, 6)
    }
  })

  it('reports a reflex angle on a concave shape', () => {
    // L-shape (image coordinates); vertex index 3 at (1,1) is reflex.
    const l = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: 4 },
      { x: 0, y: 4 },
    ]
    const angles = interiorAngles(l)
    expect(angles[3]).toBeCloseTo(270, 6)
  })
})

describe('centroid', () => {
  it('finds the centre of a square', () => {
    const c = centroid(square)
    expect(c.x).toBeCloseTo(50, 6)
    expect(c.y).toBeCloseTo(50, 6)
  })
})

describe('topMostEdgeIndex', () => {
  it('picks the edge with the smallest y (the top edge)', () => {
    expect(topMostEdgeIndex(square)).toBe(0)
    // Reversed winding moves the top edge to a different index but it is still
    // the edge with the smallest midpoint y.
    const reversed = [...square].reverse()
    const idx = topMostEdgeIndex(reversed)
    const a = reversed[idx]
    const b = reversed[(idx + 1) % reversed.length]
    expect((a.y + b.y) / 2).toBe(0)
  })
})

describe('edgeAnglesFromHorizontal', () => {
  it('reports each edge slope relative to horizontal', () => {
    const angles = edgeAnglesFromHorizontal(square)
    expect(angles[0]).toBeCloseTo(0, 6) // horizontal
    expect(Math.abs(angles[1])).toBeCloseTo(90, 6) // vertical
    expect(angles[2]).toBeCloseTo(0, 6)
    expect(Math.abs(angles[3])).toBeCloseTo(90, 6)
  })

  it('signs slopes by whether they rise to the right', () => {
    const upRight = edgeAnglesFromHorizontal([
      { x: 0, y: 0 },
      { x: 100, y: -100 },
      { x: 0, y: -100 },
    ])
    expect(upRight[0]).toBeCloseTo(45, 6)

    const downRight = edgeAnglesFromHorizontal([
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ])
    expect(downRight[0]).toBeCloseTo(-45, 6)
  })
})

describe('edgeAnglesFromPrevious', () => {
  it('reports the signed turn around the closed outline', () => {
    // In photo/screen coordinates this square is traced clockwise, so every
    // corner turns +90°, including the closing edge back to the start.
    for (const angle of edgeAnglesFromPrevious(square)) {
      expect(angle).toBeCloseTo(90, 6)
    }
  })

  it('flips the sign when the outline is reversed', () => {
    const reversed = [...square].reverse()
    for (const angle of edgeAnglesFromPrevious(reversed)) {
      expect(angle).toBeCloseTo(-90, 6)
    }
  })

  it('reports a straight continuation as zero', () => {
    const withCollinearPoint = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]
    expect(edgeAnglesFromPrevious(withCollinearPoint)[1]).toBeCloseTo(0, 6)
  })
})

describe('pointInPolygon', () => {
  it('detects inside and outside points', () => {
    expect(pointInPolygon({ x: 50, y: 50 }, square)).toBe(true)
    expect(pointInPolygon({ x: 150, y: 50 }, square)).toBe(false)
    expect(pointInPolygon({ x: -1, y: 50 }, square)).toBe(false)
  })
})

describe('calibration + scaling', () => {
  it('derives mm/px from a measured edge', () => {
    // Edge 0 is 100 px and represents 500 mm.
    expect(mmPerPxFromEdge(square, 0, 500)).toBe(5)
  })

  it('rejects invalid calibration input', () => {
    expect(mmPerPxFromEdge(square, 0, 0)).toBeNull()
    expect(mmPerPxFromEdge(square, 9, 500)).toBeNull()
    expect(mmPerPxFromEdge([], 0, 500)).toBeNull()
  })

  it('scales coordinates and areas', () => {
    const mm = scaleToMm(square, 5)
    expect(mm[2]).toEqual({ x: 500, y: 500 })
    expect(area(mm)).toBe(250000)
  })
})
