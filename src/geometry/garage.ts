import type { Pt } from './types'
import { area } from './polygon'
import { nearestOnBoundary } from './hit'

export interface GaragePanel {
  /** Region enclosed by the chord and the outline (the smaller side). */
  polygon: Pt[]
  /** Chord endpoints, projected onto the outline. */
  a: Pt
  b: Pt
}

/**
 * The zipper-garage panel for a chord between two outline points. Picks the
 * smaller of the two regions the chord divides the outline into.
 */
export function zipperGaragePanel(poly: Pt[], p1: Pt, p2: Pt): GaragePanel | null {
  const n = poly.length
  if (n < 3) return null

  const h1 = nearestOnBoundary(poly, p1)
  const h2 = nearestOnBoundary(poly, p2)
  if (!h1 || !h2) return null
  if (h1.edge === h2.edge) return null

  const a = h1.point
  const b = h2.point

  // Walk forward (increasing edge index) from a's edge to b's edge.
  const forward: Pt[] = [a]
  let edge = h1.edge
  let guard = 0
  while (edge !== h2.edge && guard <= n) {
    forward.push(poly[(edge + 1) % n])
    edge = (edge + 1) % n
    guard++
  }
  if (edge !== h2.edge) return null
  forward.push(b)

  // Walk backward (decreasing edge index) to b's edge.
  const backward: Pt[] = [a]
  edge = h1.edge
  guard = 0
  while (edge !== h2.edge && guard <= n) {
    backward.push(poly[edge])
    edge = (edge - 1 + n) % n
    guard++
  }
  if (edge !== h2.edge) return null
  backward.push(b)

  const panel = area(forward) <= area(backward) ? forward : backward
  if (area(panel) <= 1e-9) return null
  return { polygon: panel, a, b }
}
