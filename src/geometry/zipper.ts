import type { Pt } from './types'
import { pointInPolygon, topMostEdgeIndex } from './polygon'

/** Default zipper inset from the top edge: 1 inch. */
export const ZIPPER_INSET_MM = 25.4

/** Default total tape width: a #8 YKK Vislon zipper. */
export const ZIPPER_WIDTH_MM = 33.3

/** Default fabric tab sewn to each end of the zipper tape: 15 mm. */
export const ZIPPER_END_FABRIC_MM = 15

/** Visible zipper width after hiding the standard seam allowance on each side. */
export function zipperVisibleWidthMm(
  widthMm: number,
  seamAllowanceMm: number,
): number {
  return Math.max(0, widthMm - 2 * Math.max(0, seamAllowanceMm))
}

export interface ZipperEnds {
  /** First point of the actual zipper teeth/tape. */
  teethStart: Pt
  /** Last point of the actual zipper teeth/tape. */
  teethEnd: Pt
  /** Length of the zipper between the two end fabric tabs. */
  teethLength: number
  /** Fabric tab length actually used at each end. */
  endFabric: number
}

/**
 * Shorten a zipper run by a fabric tab at each end so the tape and teeth don't
 * reach the panel edge. `endFabric` is in the same units as the points.
 */
export function zipperEnds(start: Pt, end: Pt, endFabric: number): ZipperEnds {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  if (!(length > 0)) {
    return { teethStart: start, teethEnd: end, teethLength: 0, endFabric: 0 }
  }

  const dir = { x: dx / length, y: dy / length }
  const requested = Number.isFinite(endFabric) ? Math.max(0, endFabric) : 0
  const fabric = Math.min(requested, length / 2)
  return {
    teethStart: {
      x: start.x + dir.x * fabric,
      y: start.y + dir.y * fabric,
    },
    teethEnd: {
      x: end.x - dir.x * fabric,
      y: end.y - dir.y * fabric,
    },
    teethLength: Math.max(0, length - 2 * fabric),
    endFabric: fabric,
  }
}

export interface ZipperSplit {
  /** The narrow band between the top edge and the zipper. */
  upper: Pt[]
  /** The rest of the panel, below the zipper. */
  main: Pt[]
  /** Centreline of the zipper tape. */
  zipper: { start: Pt; end: Pt; lengthMm: number }
  /** Fabric seam line along the upper edge of the visible zipper. */
  upperSeam: { start: Pt; end: Pt }
  /** Fabric seam line along the lower edge of the visible zipper. */
  lowerSeam: { start: Pt; end: Pt }
}

/** The edge a zipper is measured from and its inward direction. */
export interface ZipperReference {
  /** Index of the topmost outline edge. */
  edge: number
  /** Unit vector along the reference edge. */
  dir: Pt
  /** Unit normal pointing into the panel. */
  normal: Pt
  /** Midpoint of the reference edge. */
  origin: Pt
}

function sub(a: Pt, b: Pt): Pt {
  return { x: a.x - b.x, y: a.y - b.y }
}

function dot(a: Pt, b: Pt): number {
  return a.x * b.x + a.y * b.y
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function dedupe(poly: Pt[], eps = 1e-9): Pt[] {
  const out: Pt[] = []
  for (const p of poly) {
    const last = out[out.length - 1]
    if (!last || dist(last, p) > eps) out.push(p)
  }
  if (out.length > 1 && dist(out[0], out[out.length - 1]) <= eps) out.pop()
  return out
}

/** Keep the part of `poly` where dot(p - origin, normal) <= 0. */
export function clipHalfPlane(poly: Pt[], origin: Pt, normal: Pt): Pt[] {
  if (poly.length < 3) return []
  const out: Pt[] = []
  const inside = (p: Pt) => dot(sub(p, origin), normal) <= 1e-9
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i]
    const next = poly[(i + 1) % poly.length]
    const curIn = inside(cur)
    const nextIn = inside(next)
    if (curIn) out.push(cur)
    if (curIn !== nextIn) {
      const dc = dot(sub(cur, origin), normal)
      const dn = dot(sub(next, origin), normal)
      const t = dc / (dc - dn)
      out.push({ x: cur.x + t * (next.x - cur.x), y: cur.y + t * (next.y - cur.y) })
    }
  }
  return dedupe(out)
}

/**
 * The chord of the line through `origin` (direction `dir`, normal `normal`)
 * that contains `origin`, clipped to `poly`.
 */
function chordThrough(
  poly: Pt[],
  origin: Pt,
  normal: Pt,
  dir: Pt,
): { start: Pt; end: Pt } | null {
  const hits: { t: number; p: Pt }[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const da = dot(sub(a, origin), normal)
    const db = dot(sub(b, origin), normal)
    if (da === 0 && db === 0) continue
    if (da * db <= 0) {
      const t = da / (da - db)
      if (t >= 0 && t <= 1) {
        const p = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
        const s = dot(sub(p, origin), dir)
        if (!hits.some((h) => Math.abs(h.t - s) < 1e-6)) hits.push({ t: s, p })
      }
    }
  }
  hits.sort((a, b) => a.t - b.t)
  for (let i = 0; i < hits.length - 1; i++) {
    if (hits[i].t <= 1e-6 && hits[i + 1].t >= -1e-6) {
      return { start: hits[i].p, end: hits[i + 1].p }
    }
  }
  return null
}

/**
 * Find the zipper's reference edge (the topmost outline edge) and the inward
 * normal, so an inset can be measured from it. Works in any units.
 */
export function zipperReference(poly: Pt[]): ZipperReference | null {
  const n = poly.length
  if (n < 3) return null

  const edge = topMostEdgeIndex(poly)
  const a = poly[edge]
  const b = poly[(edge + 1) % n]
  const ex = b.x - a.x
  const ey = b.y - a.y
  const edgeLen = Math.hypot(ex, ey)
  if (!(edgeLen > 0)) return null

  const dir = { x: ex / edgeLen, y: ey / edgeLen }
  const origin = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  let normal = { x: -dir.y, y: dir.x }
  // Point the normal toward the panel interior with a small probe just inside.
  const probe = Math.max(1e-6, edgeLen * 1e-3)
  if (!pointInPolygon({ x: origin.x + normal.x * probe, y: origin.y + normal.y * probe }, poly)) {
    normal = { x: -normal.x, y: -normal.y }
  }

  return { edge, dir, normal, origin }
}

/**
 * Signed inset of a point from the reference edge, measured along the inward
 * normal. Positive means below/inside the top edge. Same units as the polygon.
 */
export function zipperInsetAt(poly: Pt[], point: Pt): number | null {
  const ref = zipperReference(poly)
  if (!ref) return null
  return dot(sub(point, ref.origin), ref.normal)
}

function splitAt(
  poly: Pt[],
  ref: ZipperReference,
  inset: number,
  visibleWidth = 0,
): ZipperSplit | null {
  if (!(inset > 0)) return null

  const halfVisible = Math.max(0, visibleWidth) / 2
  const centre = {
    x: ref.origin.x + ref.normal.x * inset,
    y: ref.origin.y + ref.normal.y * inset,
  }
  const upperOrigin = {
    x: centre.x - ref.normal.x * halfVisible,
    y: centre.y - ref.normal.y * halfVisible,
  }
  const lowerOrigin = {
    x: centre.x + ref.normal.x * halfVisible,
    y: centre.y + ref.normal.y * halfVisible,
  }

  // The fabric seam lines sit at the edges of the visible zipper. The cut
  // pieces still overlap behind the tape because each carries a seam allowance.
  const upper = clipHalfPlane(poly, upperOrigin, ref.normal)
  const main = clipHalfPlane(poly, lowerOrigin, {
    x: -ref.normal.x,
    y: -ref.normal.y,
  })
  if (upper.length < 3 || main.length < 3) return null

  const zipper = chordThrough(poly, centre, ref.normal, ref.dir)
  const upperSeam = chordThrough(poly, upperOrigin, ref.normal, ref.dir)
  const lowerSeam = chordThrough(poly, lowerOrigin, ref.normal, ref.dir)
  if (!zipper || !upperSeam || !lowerSeam) return null

  return {
    upper,
    main,
    zipper: {
      start: zipper.start,
      end: zipper.end,
      lengthMm: dist(zipper.start, zipper.end),
    },
    upperSeam,
    lowerSeam,
  }
}

/**
 * Split a side panel with a zipper line `inset` inward from the topmost edge,
 * parallel to it. `visibleWidth` is the part of the zipper tape left exposed
 * between the two seam allowances; the fabric seam lines are placed that far
 * apart so the assembled panel keeps the original outline. Returns the upper
 * strip, main panel and zipper geometry, or null if the inset doesn't fit.
 */
export function zipperSplit(
  poly: Pt[],
  inset: number = ZIPPER_INSET_MM,
  visibleWidth = 0,
): ZipperSplit | null {
  const ref = zipperReference(poly)
  return ref ? splitAt(poly, ref, inset, visibleWidth) : null
}

/**
 * Nearest inset that still produces a valid split. Keeps a zipper visible
 * after the outline is edited (for example, when the panel becomes shallower
 * than the stored inset, or the stored inset is too close to the edge for the
 * visible zipper band).
 */
export function clampZipperInset(
  poly: Pt[],
  inset: number,
  visibleWidth = 0,
): number | null {
  const ref = zipperReference(poly)
  if (!ref || !(inset > 0)) return null
  if (splitAt(poly, ref, inset, visibleWidth)) return inset

  // Find the deepest centreline inset that still splits the panel, then keep
  // the visible zipper band inside that range.
  const xs = poly.map((point) => point.x)
  const ys = poly.map((point) => point.y)
  const searchLimit =
    Math.hypot(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    ) + 1
  let deepest = Math.max(1e-6, inset * 1e-4)
  if (!splitAt(poly, ref, deepest, 0)) return null
  let shallow = Math.max(deepest, searchLimit)
  for (let i = 0; i < 24; i++) {
    const mid = (deepest + shallow) / 2
    if (splitAt(poly, ref, mid, 0)) deepest = mid
    else shallow = mid
  }

  const halfVisible = Math.max(0, visibleWidth) / 2
  const minInset = halfVisible + 1e-6
  const deepestAllowed = deepest - halfVisible - 1e-6
  if (minInset > deepestAllowed) return null

  const candidate = Math.min(Math.max(inset, minInset), deepestAllowed)
  if (splitAt(poly, ref, candidate, visibleWidth)) return candidate

  let lo = minInset
  let hi = deepestAllowed
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2
    if (splitAt(poly, ref, mid, visibleWidth)) lo = mid
    else hi = mid
  }
  return splitAt(poly, ref, lo, visibleWidth) ? lo : null
}
