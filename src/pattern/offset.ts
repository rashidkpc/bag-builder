import * as ClipperLib from 'clipper-lib'
import { signedArea } from '../geometry/polygon'
import type { Pt } from '../geometry/types'

/** Clipper works in integers; 0.001 mm keeps pattern dimensions sub-0.01 mm. */
const CLIPPER_SCALE = 1000

function ensureCounterClockwise(poly: Pt[]): Pt[] {
  return signedArea(poly) >= 0 ? poly : [...poly].reverse()
}

function toPath(poly: Pt[]): ClipperLib.Path {
  return poly.map((p) => ({
    X: Math.round(p.x * CLIPPER_SCALE),
    Y: Math.round(p.y * CLIPPER_SCALE),
  }))
}

function fromPath(path: ClipperLib.Path): Pt[] {
  return path.map((p) => ({
    x: p.X / CLIPPER_SCALE,
    y: p.Y / CLIPPER_SCALE,
  }))
}

/**
 * Offset a simple polygon outward by `deltaMm` using miter joins. Returns the
 * largest resulting contour, or null when the offset produces no usable area.
 *
 * Pattern pieces are cut separately, so every leaf gets a full seam allowance
 * even where it shares a seam with another leaf.
 */
export function offsetPolygonMm(poly: Pt[], deltaMm: number): Pt[] | null {
  if (poly.length < 3 || !Number.isFinite(deltaMm)) return null
  if (!(deltaMm > 0)) return poly.map((p) => ({ ...p }))

  const source = ensureCounterClockwise(poly)
  const offset = new ClipperLib.ClipperOffset(2, 0.25)
  offset.AddPath(
    toPath(source),
    ClipperLib.JoinType.jtMiter,
    ClipperLib.EndType.etClosedPolygon,
  )

  const solution: ClipperLib.Paths = []
  offset.Execute(solution, deltaMm * CLIPPER_SCALE)
  if (!solution.length) return null

  let best: Pt[] | null = null
  let bestArea = 0
  for (const path of solution) {
    const candidate = fromPath(path)
    const candidateArea = Math.abs(signedArea(candidate))
    if (candidateArea > bestArea) {
      best = candidate
      bestArea = candidateArea
    }
  }

  if (!best || !(bestArea > 1e-9)) return null
  return ensureCounterClockwise(best)
}
