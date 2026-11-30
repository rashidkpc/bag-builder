import type { Pt } from './types'

export function distance(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Lengths of every edge of the (closed) polygon, in input units. */
export function edgeLengths(pts: Pt[]): number[] {
  const n = pts.length
  if (n < 2) return []
  const out: number[] = []
  for (let i = 0; i < n; i++) out.push(distance(pts[i], pts[(i + 1) % n]))
  return out
}

export function edgeLength(pts: Pt[], i: number): number {
  const n = pts.length
  if (n < 2) return 0
  const a = pts[((i % n) + n) % n]
  const b = pts[(((i + 1) % n) + n) % n]
  return distance(a, b)
}

export function perimeter(pts: Pt[]): number {
  return edgeLengths(pts).reduce((sum, l) => sum + l, 0)
}

/** Signed shoelace area. Sign encodes winding order in the current coordinate system. */
export function signedArea(pts: Pt[]): number {
  const n = pts.length
  if (n < 3) return 0
  let sum = 0
  for (let i = 0; i < n; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

export function area(pts: Pt[]): number {
  return Math.abs(signedArea(pts))
}

/**
 * Interior angle at each vertex, in degrees (0–360). Reflex vertices report > 180.
 * Works for either winding order because the turn sign and signed area share a
 * coordinate convention.
 */
export function interiorAngles(pts: Pt[]): number[] {
  const n = pts.length
  if (n < 3) return []
  const sign = signedArea(pts) >= 0 ? 1 : -1
  return pts.map((cur, i) => {
    const prev = pts[(i - 1 + n) % n]
    const next = pts[(i + 1) % n]
    const ax = cur.x - prev.x
    const ay = cur.y - prev.y
    const bx = next.x - cur.x
    const by = next.y - cur.y
    const cross = ax * by - ay * bx
    const dot = ax * bx + ay * by
    const turn = (Math.atan2(cross, dot) * 180) / Math.PI
    return 180 - sign * turn
  })
}

export function scaleToMm(pts: Pt[], mmPerPx: number): Pt[] {
  return pts.map((p) => ({ x: p.x * mmPerPx, y: p.y * mmPerPx }))
}

export function centroid(pts: Pt[]): Pt {
  const n = pts.length
  if (n === 0) return { x: 0, y: 0 }
  if (n < 3) {
    const sum = pts.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 })
    return { x: sum.x / n, y: sum.y / n }
  }
  const a = signedArea(pts)
  if (Math.abs(a) < 1e-9) {
    const sum = pts.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 })
    return { x: sum.x / n, y: sum.y / n }
  }
  let cx = 0
  let cy = 0
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % n]
    const f = p.x * q.y - q.x * p.y
    cx += (p.x + q.x) * f
    cy += (p.y + q.y) * f
  }
  return { x: cx / (6 * a), y: cy / (6 * a) }
}

/**
 * Index of the edge likely to be the bag's top edge (along the top tube).
 * In image coordinates y grows downward, so the top edge has the smallest
 * midpoint y.
 */
export function topMostEdgeIndex(pts: Pt[]): number {
  const n = pts.length
  if (n < 2) return 0
  let best = 0
  let bestY = Number.POSITIVE_INFINITY
  for (let i = 0; i < n; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    const midY = (a.y + b.y) / 2
    if (midY < bestY) {
      bestY = midY
      best = i
    }
  }
  return best
}

/**
 * Slope angle of each edge relative to horizontal, in degrees.
 * Positive means the edge rises to the right (visual, y-up); range (-90, 90].
 */
export function edgeAnglesFromHorizontal(pts: Pt[]): number[] {
  const n = pts.length
  if (n < 2) return []
  return pts.map((a, i) => {
    const b = pts[(i + 1) % n]
    let deg = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI
    while (deg <= -90) deg += 180
    while (deg > 90) deg -= 180
    return deg
  })
}

/**
 * Signed turn from the previous edge to each edge of the closed polygon, in
 * degrees. Positive means the outline turns clockwise on screen (y grows
 * downward); negative means counter-clockwise. Range (-180, 180].
 *
 * Edge `i` runs from point `i` to point `i + 1`; the first edge's previous
 * neighbour is the closing edge from the last point back to the first.
 */
export function edgeAnglesFromPrevious(pts: Pt[]): number[] {
  const n = pts.length
  if (n < 2) return []
  return pts.map((a, i) => {
    const b = pts[(i + 1) % n]
    const prev = pts[(i - 1 + n) % n]
    // Previous edge: prev -> a. Current edge: a -> b.
    const px = a.x - prev.x
    const py = a.y - prev.y
    const cx = b.x - a.x
    const cy = b.y - a.y
    const cross = px * cy - py * cx
    const dot = px * cx + py * cy
    let deg = (Math.atan2(cross, dot) * 180) / Math.PI
    // atan2 can return -180 for a straight reversal; keep the range (-180, 180].
    if (deg <= -180) deg += 360
    if (deg > 180) deg -= 360
    return deg
  })
}

/** Ray-casting point-in-polygon test. Points exactly on the boundary are unspecified. */
export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    const straddles = a.y > p.y !== b.y > p.y
    if (straddles && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

/** Millimetres per pixel, derived from one measured edge. */
export function mmPerPxFromEdge(pts: Pt[], edge: number, lengthMm: number): number | null {
  if (pts.length < 2) return null
  if (!Number.isInteger(edge) || edge < 0 || edge >= pts.length) return null
  const px = edgeLength(pts, edge)
  if (!(px > 0) || !(lengthMm > 0)) return null
  return lengthMm / px
}
