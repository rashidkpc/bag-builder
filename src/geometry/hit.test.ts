import { describe, expect, it } from 'vitest'
import { findEdgeHit, nearestOnBoundary, projectOnSegment } from './hit'

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

describe('projectOnSegment', () => {
  it('projects onto the interior of a segment', () => {
    const p = projectOnSegment({ x: 50, y: 10 }, { x: 0, y: 0 }, { x: 100, y: 0 })
    expect(p).toEqual({ x: 50, y: 0 })
  })

  it('clamps to the endpoints', () => {
    expect(projectOnSegment({ x: -20, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toEqual({
      x: 0,
      y: 0,
    })
    expect(projectOnSegment({ x: 200, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toEqual({
      x: 100,
      y: 0,
    })
  })
})

describe('findEdgeHit', () => {
  it('detects the edge under a click and returns the projected point', () => {
    const hit = findEdgeHit(square, { x: 50, y: 8 }, 1)
    expect(hit?.edge).toBe(0)
    expect(hit?.point).toEqual({ x: 50, y: 0 })
  })

  it('returns null when the click is far from every edge', () => {
    expect(findEdgeHit(square, { x: 50, y: 50 }, 1)).toBeNull()
  })

  it('ignores hits too close to a vertex', () => {
    // 2 px from the corner at (0,0): inside the min-endpoint margin.
    expect(findEdgeHit(square, { x: 2, y: 0 }, 1)).toBeNull()
  })

  it('respects zoom: a hit that is far in world units can be close on screen', () => {
    // 20 world units away, but zoomed 4x => 80 screen px: no hit.
    expect(findEdgeHit(square, { x: 50, y: 20 }, 4)).toBeNull()
    // Same offset at 1x => 20 screen px: also beyond 12px.
    expect(findEdgeHit(square, { x: 50, y: 20 }, 1)).toBeNull()
    // 5 world units at 1x => 5 screen px: hit.
    expect(findEdgeHit(square, { x: 50, y: 5 }, 1)?.edge).toBe(0)
  })

  it('finds the nearest boundary point regardless of distance', () => {
    const hit = nearestOnBoundary(square, { x: 50, y: 30 })
    expect(hit?.edge).toBe(0)
    expect(hit?.point).toEqual({ x: 50, y: 0 })
    expect(nearestOnBoundary([], { x: 0, y: 0 })).toBeNull()
  })

  it('treats a two-point polygon as a single segment', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]
    const hit = findEdgeHit(line, { x: 50, y: 3 }, 1)
    expect(hit?.edge).toBe(0)
    expect(hit?.point).toEqual({ x: 50, y: 0 })
  })
})
