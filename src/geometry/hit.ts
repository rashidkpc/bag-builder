import type { Pt } from './types'

export interface EdgeHit {
  edge: number
  /** Closest point on the edge to the query point. */
  point: Pt
  /** Distance from the query point to that point, in world units. */
  dist: number
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Closest point on segment a→b to p (clamped to the segment). */
export function projectOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const len2 = abx * abx + aby * aby
  if (len2 === 0) return { x: a.x, y: a.y }
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2
  t = Math.max(0, Math.min(1, t))
  return { x: a.x + t * abx, y: a.y + t * aby }
}

/**
 * Find the polygon edge under a point, within `hitPx` screen pixels.
 *
 * `pxPerUnit` is the current zoom (screen pixels per world unit). Hits closer
 * than `minEndpointPx` to either endpoint are ignored so a click near a vertex
 * doesn't insert a near-duplicate point.
 */
export function findEdgeHit(
  poly: Pt[],
  p: Pt,
  pxPerUnit: number,
  hitPx = 12,
  minEndpointPx = 6,
): EdgeHit | null {
  const n = poly.length
  if (n < 2) return null
  // With two points the closing edge duplicates the only real segment.
  const edgeCount = n === 2 ? 1 : n
  let best: EdgeHit | null = null
  for (let i = 0; i < edgeCount; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    const point = projectOnSegment(p, a, b)
    const d = dist(p, point)
    if (!best || d < best.dist) best = { edge: i, point, dist: d }
  }
  if (!best || best.dist * pxPerUnit > hitPx) return null
  const a = poly[best.edge]
  const b = poly[(best.edge + 1) % n]
  if (Math.min(dist(best.point, a), dist(best.point, b)) * pxPerUnit < minEndpointPx) {
    return null
  }
  return best
}

export interface BoundaryHit {
  edge: number
  point: Pt
  /** Distance from the query point to the boundary point, in world units. */
  dist: number
}

/** Closest point on the polygon boundary, regardless of distance. */
export function nearestOnBoundary(poly: Pt[], p: Pt): BoundaryHit | null {
  const n = poly.length
  if (n < 2) return null
  const edgeCount = n === 2 ? 1 : n
  let best: BoundaryHit | null = null
  for (let i = 0; i < edgeCount; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    const point = projectOnSegment(p, a, b)
    const d = dist(p, point)
    if (!best || d < best.dist) best = { edge: i, point, dist: d }
  }
  return best
}
