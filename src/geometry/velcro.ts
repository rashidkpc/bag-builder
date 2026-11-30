import type { Pt } from './types'
import { pointInPolygon } from './polygon'
import { nearestOnBoundary } from './hit'

export interface VelcroMarker {
  edge: number
  /** Centre of the strap on the seam. */
  center: Pt
  /** Ends of the width-wise segment along the seam. */
  a: Pt
  b: Pt
  /** Unit normal pointing away from the bag interior. */
  normal: Pt
  /** Strap width along the seam. */
  width: number
  /** Outward depth of the strap, independent of its width. */
  depth: number
}

/**
 * A velcro strap sewn onto the body panel at `at`, `width` wide along the edge
 * and projecting `depth` outward. Inputs and outputs are in the same units (px
 * or mm).
 */
export function velcroMarker(
  poly: Pt[],
  at: Pt,
  width: number,
  depth: number,
): VelcroMarker | null {
  if (poly.length < 2 || !(width > 0) || !(depth > 0)) return null
  const hit = nearestOnBoundary(poly, at)
  if (!hit) return null

  const center = hit.point
  const aEdge = poly[hit.edge]
  const bEdge = poly[(hit.edge + 1) % poly.length]
  const ex = bEdge.x - aEdge.x
  const ey = bEdge.y - aEdge.y
  const len = Math.hypot(ex, ey)
  if (!(len > 0)) return null

  const dir = { x: ex / len, y: ey / len }
  const half = width / 2
  const a = { x: center.x - dir.x * half, y: center.y - dir.y * half }
  const b = { x: center.x + dir.x * half, y: center.y + dir.y * half }

  let normal = { x: -dir.y, y: dir.x }
  const probe = { x: center.x + normal.x, y: center.y + normal.y }
  if (pointInPolygon(probe, poly)) {
    normal = { x: -normal.x, y: -normal.y }
  }

  return { edge: hit.edge, center, a, b, normal, width, depth }
}

/** Rectangle corners: seam edge a→b, then outward to b'→a'. */
export function velcroCorners(marker: VelcroMarker): Pt[] {
  const depth = marker.depth
  const outerA = {
    x: marker.a.x + marker.normal.x * depth,
    y: marker.a.y + marker.normal.y * depth,
  }
  const outerB = {
    x: marker.b.x + marker.normal.x * depth,
    y: marker.b.y + marker.normal.y * depth,
  }
  return [marker.a, marker.b, outerB, outerA]
}
