import { describe, expect, it } from 'vitest'
import { area } from './polygon'
import {
  buildPieces,
  findSplitTarget,
  nearestOnPieceBoundaries,
  splitCellKey,
  splitCellOwner,
  splitPolygon,
} from './pieces'
import type { Piece } from './pieces'

const rectangle = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 50 },
  { x: 0, y: 50 },
]

const upper: Piece = {
  key: 'upper',
  polygon: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 10 },
    { x: 0, y: 10 },
  ],
}

const main: Piece = {
  key: 'panel',
  polygon: [
    { x: 0, y: 10 },
    { x: 100, y: 10 },
    { x: 100, y: 50 },
    { x: 0, y: 50 },
  ],
}

describe('splitPolygon', () => {
  it('cuts a rectangle and makes the smaller side the new piece', () => {
    const split = splitPolygon(rectangle, { x: 25, y: 0 }, { x: 25, y: 50 })
    expect(split).not.toBeNull()
    if (!split) return

    expect(split.a.x).toBeCloseTo(25, 6)
    expect(split.b.x).toBeCloseTo(25, 6)
    expect(area(split.newSide)).toBeCloseTo(25 * 50, 6)
    expect(area(split.keptSide)).toBeCloseTo(75 * 50, 6)
    expect(area(split.newSide) + area(split.keptSide)).toBeCloseTo(100 * 50, 6)
    expect(split.newSideNormal.x).toBeCloseTo(-1, 6)
    expect(split.newSideNormal.y).toBeCloseTo(0, 6)
  })

  it('projects off-boundary points onto the polygon', () => {
    const split = splitPolygon(rectangle, { x: 25, y: -10 }, { x: 25, y: 60 })
    expect(split).not.toBeNull()
    if (!split) return
    expect(split.a.y).toBeCloseTo(0, 6)
    expect(split.b.y).toBeCloseTo(50, 6)
  })

  it('rejects two points on the same edge', () => {
    expect(splitPolygon(rectangle, { x: 10, y: 0 }, { x: 20, y: 0 })).toBeNull()
  })
})

describe('findSplitTarget', () => {
  it('targets the piece that contains the chord', () => {
    const target = findSplitTarget([upper, main], { x: 25, y: 0 }, { x: 25, y: 10 })
    expect(target).not.toBeNull()
    expect(target?.target.key).toBe('upper')
    expect(target ? area(target.split.newSide) : 0).toBeCloseTo(250, 6)
  })

  it('targets the main piece', () => {
    const target = findSplitTarget([upper, main], { x: 0, y: 20 }, { x: 50, y: 50 })
    expect(target).not.toBeNull()
    expect(target?.target.key).toBe('panel')
  })

  it('splits the upper piece from the zipper line to the top edge', () => {
    const target = findSplitTarget([upper, main], { x: 25, y: 10 }, { x: 25, y: 0 })
    expect(target).not.toBeNull()
    expect(target?.target.key).toBe('upper')
  })

  it('splits the main piece from the zipper line to the bottom edge', () => {
    const target = findSplitTarget([upper, main], { x: 25, y: 10 }, { x: 25, y: 50 })
    expect(target).not.toBeNull()
    expect(target?.target.key).toBe('panel')
  })

  it('rejects a split that crosses the zipper seam', () => {
    const target = findSplitTarget([upper, main], { x: 25, y: 0 }, { x: 25, y: 50 })
    expect(target).toBeNull()
  })

  it('rejects a split along the zipper seam', () => {
    const target = findSplitTarget([upper, main], { x: 10, y: 10 }, { x: 90, y: 10 })
    expect(target).toBeNull()
  })
})

describe('buildPieces', () => {
  it('keeps the zipper pieces when there are no split features', () => {
    const { pieces, applied } = buildPieces([upper, main], [])
    expect(applied).toHaveLength(0)
    expect(pieces).toHaveLength(2)
    expect(pieces.reduce((sum, piece) => sum + area(piece.polygon), 0)).toBeCloseTo(5000, 6)
  })

  it('splits exactly one piece and keeps the parent key on the other side', () => {
    const { pieces, applied } = buildPieces(
      [upper, main],
      [{ id: 's1', points: [{ x: 50, y: 0 }, { x: 50, y: 10 }] }],
    )

    expect(applied).toHaveLength(1)
    expect(applied[0].segments).toHaveLength(1)
    expect(pieces).toHaveLength(3)
    expect(pieces.map((piece) => piece.key).sort()).toEqual(['panel', 's1', 'upper'])
    expect(new Set(pieces.map((piece) => piece.key)).size).toBe(pieces.length)
    expect(pieces.reduce((sum, piece) => sum + area(piece.polygon), 0)).toBeCloseTo(5000, 6)
  })

  it('can split a piece created by an earlier split', () => {
    const { pieces } = buildPieces(
      [upper, main],
      [
        { id: 's1', points: [{ x: 50, y: 10 }, { x: 50, y: 50 }] },
        { id: 's2', points: [{ x: 75, y: 10 }, { x: 75, y: 50 }] },
      ],
    )

    expect(pieces).toHaveLength(4)
    expect(pieces.map((piece) => piece.key).sort()).toEqual(['panel', 's1', 's2', 'upper'])
    expect(new Set(pieces.map((piece) => piece.key)).size).toBe(pieces.length)
    expect(pieces.reduce((sum, piece) => sum + area(piece.polygon), 0)).toBeCloseTo(5000, 6)
  })

  it('preserves a split created before the zipper and cuts both zipper pieces', () => {
    const { pieces, applied } = buildPieces(
      [upper, main],
      [{ id: 's1', points: [{ x: 25, y: 0 }, { x: 25, y: 50 }] }],
      1.5,
      rectangle,
    )

    expect(applied).toHaveLength(1)
    expect(applied[0].segments).toHaveLength(2)
    expect(pieces).toHaveLength(4)
    expect(pieces.map((piece) => piece.key).sort()).toEqual([
      'panel',
      's1',
      's1:cell:1',
      'upper',
    ])
    expect(new Set(pieces.map((piece) => piece.key)).size).toBe(pieces.length)
    expect(pieces.reduce((sum, piece) => sum + area(piece.polygon), 0)).toBeCloseTo(5000, 6)

    const primary = pieces.find((piece) => piece.key === 's1')
    const extra = pieces.find((piece) => piece.key === 's1:cell:1')
    expect(primary ? area(primary.polygon) : 0).toBeCloseTo(1000, 6)
    expect(extra ? area(extra.polygon) : 0).toBeCloseTo(250, 6)
  })

  it('uses a stored side normal to keep the coloured side consistent', () => {
    const { pieces } = buildPieces(
      [upper, main],
      [
        {
          id: 's1',
          points: [{ x: 25, y: 0 }, { x: 25, y: 50 }],
          side: { x: 1, y: 0 },
        },
      ],
      1.5,
      rectangle,
    )

    // The normal points right, so the right-hand cells are the new side.
    const right = pieces.find((piece) => piece.key === 's1')
    expect(right).not.toBeUndefined()
    if (!right) return
    const xs = right.polygon.map((p) => p.x)
    expect(Math.min(...xs)).toBeCloseTo(25, 6)
    expect(Math.max(...xs)).toBeCloseTo(100, 6)
  })
})

describe('split cell keys', () => {
  it('round-trips a derived cell key to its feature owner', () => {
    expect(splitCellKey('abc', 2)).toBe('abc:cell:2')
    expect(splitCellOwner('abc:cell:2')).toBe('abc')
    expect(splitCellOwner('abc')).toBeNull()
    expect(splitCellOwner('abc:lace')).toBeNull()
  })
})

describe('nearestOnPieceBoundaries', () => {
  it('snaps to a shared seam as well as the outer outline', () => {
    const hit = nearestOnPieceBoundaries([upper, main], { x: 50, y: 12 })
    expect(hit).not.toBeNull()
    expect(hit?.point.y).toBeCloseTo(10, 6)
  })
})
