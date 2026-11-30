import type { Pt } from './types'
import { area, pointInPolygon } from './polygon'
import { nearestOnBoundary } from './hit'
import { clipHalfPlane } from './zipper'

/** A fabric piece of the side panel. `key` is also its pattern-colour key. */
export interface Piece {
  key: string
  polygon: Pt[]
}

/** The result of cutting one piece with a chord. */
export interface PieceSplit {
  /** Chord endpoints, on the piece boundary. */
  a: Pt
  b: Pt
  /** The side that takes the split feature's colour by default. */
  newSide: Pt[]
  /** The side that keeps the parent piece's key. */
  keptSide: Pt[]
  /** Unit normal pointing into `newSide`. */
  newSideNormal: Pt
}

export interface SplitFeatureInput {
  id: string
  points: Pt[]
  /**
   * Stored unit normal pointing into the feature's new side. New features set
   * this; old saved features fall back to their original body split.
   */
  side?: Pt
}

export interface AppliedSplit {
  id: string
  /** Chord segments of the seam, one per face it crossed. */
  segments: { a: Pt; b: Pt }[]
}

export interface PiecesResult {
  /** The final leaf pieces. Every key is unique. */
  pieces: Piece[]
  /** Splits that were valid and applied, in feature order. */
  applied: AppliedSplit[]
}

export interface SplitTarget {
  target: Piece
  split: PieceSplit
}

export interface PieceBoundaryHit {
  point: Pt
  dist: number
  pieceKey: string
}

const AREA_EPS = 1e-6
const CELL_SEP = ':cell:'

/**
 * Extra new-side cells of one split feature get derived keys. The largest new
 * cell keeps the feature id itself; the rest are `${featureId}:cell:1`, etc.
 * They fall back to the feature's colour until individually recoloured.
 */
export function splitCellKey(featureId: string, index: number): string {
  return `${featureId}${CELL_SEP}${index}`
}

/** Owner feature id for a derived split-cell key, or null. */
export function splitCellOwner(key: string): string | null {
  const at = key.indexOf(CELL_SEP)
  return at > 0 ? key.slice(0, at) : null
}

function sub(a: Pt, b: Pt): Pt {
  return { x: a.x - b.x, y: a.y - b.y }
}

function dot(a: Pt, b: Pt): number {
  return a.x * b.x + a.y * b.y
}

function normalize(v: Pt): Pt | null {
  const len = Math.hypot(v.x, v.y)
  if (!(len > 1e-9)) return null
  return { x: v.x / len, y: v.y / len }
}

/**
 * Split a polygon with a chord between two points. Both points are projected
 * onto the polygon boundary. The smaller side is `newSide`.
 */
export function splitPolygon(poly: Pt[], p1: Pt, p2: Pt): PieceSplit | null {
  if (poly.length < 3) return null
  const h1 = nearestOnBoundary(poly, p1)
  const h2 = nearestOnBoundary(poly, p2)
  if (!h1 || !h2) return null
  return splitAt(poly, h1.point, h2.point, h1.edge, h2.edge)
}

function splitAt(poly: Pt[], a: Pt, b: Pt, edgeA: number, edgeB: number): PieceSplit | null {
  // Two points on the same edge produce a chord along the seam, not a cut.
  if (edgeA === edgeB) return null

  const dir = normalize(sub(b, a))
  if (!dir) return null

  const normal = { x: -dir.y, y: dir.x }
  const side1 = clipHalfPlane(poly, a, normal)
  const side2 = clipHalfPlane(poly, a, { x: -normal.x, y: -normal.y })
  if (side1.length < 3 || side2.length < 3) return null

  const area1 = area(side1)
  const area2 = area(side2)
  if (area1 <= AREA_EPS || area2 <= AREA_EPS) return null

  const useSide1 = area1 <= area2
  return {
    a,
    b,
    newSide: useSide1 ? side1 : side2,
    keptSide: useSide1 ? side2 : side1,
    // side1 is dot <= 0, so -normal points into it; side2 is the reverse.
    newSideNormal: useSide1
      ? { x: -normal.x, y: -normal.y }
      : normal,
  }
}

/**
 * Find the one current piece whose boundary contains both points and whose
 * interior contains the chord. This is the "draw a split on one piece" rule.
 * Returns null when the points span a seam.
 */
export function findSplitTarget(
  pieces: Piece[],
  p1: Pt,
  p2: Pt,
  tolerance = 1.5,
): SplitTarget | null {
  let best: SplitTarget | null = null
  let bestDist = Number.POSITIVE_INFINITY

  for (const piece of pieces) {
    if (piece.polygon.length < 3) continue
    const h1 = nearestOnBoundary(piece.polygon, p1)
    const h2 = nearestOnBoundary(piece.polygon, p2)
    if (!h1 || !h2) continue
    if (h1.dist > tolerance || h2.dist > tolerance) continue

    const split = splitAt(piece.polygon, h1.point, h2.point, h1.edge, h2.edge)
    if (!split) continue

    const mid = { x: (split.a.x + split.b.x) / 2, y: (split.a.y + split.b.y) / 2 }
    if (!pointInPolygon(mid, piece.polygon)) continue

    const total = h1.dist + h2.dist
    if (total < bestDist) {
      best = { target: piece, split }
      bestDist = total
    }
  }

  return best
}

interface LineChord {
  a: Pt
  b: Pt
  /** Parameter positions along the line direction. */
  s0: number
  s1: number
}

/** Line/face intersections that lie inside the face, as chord intervals. */
function lineFaceChords(poly: Pt[], origin: Pt, normal: Pt): LineChord[] {
  const n = poly.length
  if (n < 3) return []

  const dir = { x: -normal.y, y: normal.x }
  const hits: { s: number; p: Pt }[] = []

  for (let i = 0; i < n; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    const da = dot(sub(a, origin), normal)
    const db = dot(sub(b, origin), normal)
    if (Math.abs(da) <= 1e-9 && Math.abs(db) <= 1e-9) continue
    if (da * db <= 0) {
      const denom = da - db
      const t = Math.abs(denom) <= 1e-12 ? 0 : da / denom
      if (t >= -1e-9 && t <= 1 + 1e-9) {
        const p = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
        const s = dot(sub(p, origin), dir)
        if (!hits.some((h) => Math.abs(h.s - s) < 1e-7)) hits.push({ s, p })
      }
    }
  }

  hits.sort((a, b) => a.s - b.s)
  const chords: LineChord[] = []
  for (let i = 0; i < hits.length - 1; i++) {
    const s0 = hits[i].s
    const s1 = hits[i + 1].s
    if (s1 - s0 <= 1e-7) continue
    const mid = {
      x: origin.x + dir.x * ((s0 + s1) / 2),
      y: origin.y + dir.y * ((s0 + s1) / 2),
    }
    if (!pointInPolygon(mid, poly)) continue
    chords.push({ a: hits[i].p, b: hits[i + 1].p, s0, s1 })
  }
  return chords
}

function splitFace(
  poly: Pt[],
  linePoint: Pt,
  normal: Pt,
  chord: LineChord,
): PieceSplit | null {
  // -normal keeps the side the normal points into.
  const newSide = clipHalfPlane(poly, linePoint, { x: -normal.x, y: -normal.y })
  const keptSide = clipHalfPlane(poly, linePoint, normal)
  if (newSide.length < 3 || keptSide.length < 3) return null
  if (area(newSide) <= AREA_EPS || area(keptSide) <= AREA_EPS) return null
  return { a: chord.a, b: chord.b, newSide, keptSide, newSideNormal: normal }
}

function nearBoundary(poly: Pt[], p: Pt, tolerance: number): boolean {
  const hit = nearestOnBoundary(poly, p)
  return hit != null && hit.dist <= tolerance
}

function alignToLine(side: Pt, normal: Pt): Pt {
  return dot(side, normal) >= 0 ? normal : { x: -normal.x, y: -normal.y }
}

/**
 * Resolve a split feature's new-side normal. A feature created now stores it.
 * Older features fall back to their original whole-body split when both
 * points are on the body outline, otherwise to the single current target.
 */
function resolveNormal(
  feature: SplitFeatureInput,
  pieces: Piece[],
  body: Pt[] | undefined,
  tolerance: number,
): Pt | null {
  const p1 = feature.points[0]
  const p2 = feature.points[1]
  const dir = normalize(sub(p2, p1))
  if (!dir) return null
  const normal = { x: -dir.y, y: dir.x }

  if (feature.side) {
    const d = dot(feature.side, normal)
    if (Math.abs(d) > 1e-9) {
      return d >= 0 ? normal : { x: -normal.x, y: -normal.y }
    }
  }

  if (body && body.length >= 3 && nearBoundary(body, p1, tolerance) && nearBoundary(body, p2, tolerance)) {
    const whole = splitPolygon(body, p1, p2)
    if (whole) return alignToLine(whole.newSideNormal, normal)
  }

  const target = findSplitTarget(pieces, p1, p2, tolerance)
  if (target) return alignToLine(target.split.newSideNormal, normal)

  if (body && body.length >= 3) {
    const whole = splitPolygon(body, p1, p2)
    if (whole) return alignToLine(whole.newSideNormal, normal)
  }

  return normal
}

/**
 * Apply split-piece features in order to the base pieces. The zipper is the
 * root seam: its upper/main faces are the base pieces. A split normally cuts
 * one face, but if a zipper is added later and crosses it, the split cuts every
 * face it crosses. The seam survives as multiple collinear segments.
 *
 * The largest new-side cell keeps the feature id as its colour key; additional
 * new-side cells get derived keys. The kept side always keeps the parent key.
 */
export function buildPieces(
  base: Piece[],
  features: SplitFeatureInput[],
  tolerance = 1.5,
  body?: Pt[],
): PiecesResult {
  let pieces = base.filter(
    (piece) => piece.polygon.length >= 3 && area(piece.polygon) > AREA_EPS,
  )
  const applied: AppliedSplit[] = []

  for (const feature of features) {
    if (feature.points.length < 2) continue
    const p1 = feature.points[0]
    const p2 = feature.points[1]

    const normal = resolveNormal(feature, pieces, body, tolerance)
    if (!normal) continue

    const lineDir = { x: -normal.y, y: normal.x }
    const endS = dot(sub(p2, p1), lineDir)
    const featureMin = Math.min(0, endS)
    const featureMax = Math.max(0, endS)
    if (featureMax - featureMin <= 1e-7) continue

    const cuts: { face: Piece; split: PieceSplit; chords: LineChord[] }[] = []
    for (const face of pieces) {
      const chords = lineFaceChords(face.polygon, p1, normal)
      const overlapping = chords.filter(
        (chord) =>
          Math.min(chord.s1, featureMax) - Math.max(chord.s0, featureMin) > 1e-7,
      )
      if (!overlapping.length) continue
      const split = splitFace(face.polygon, p1, normal, overlapping[0])
      if (!split) continue
      cuts.push({ face, split, chords: overlapping })
    }
    if (!cuts.length) continue

    const keyFor = new Map<object, string>()
    const ordered = [...cuts].sort(
      (a, b) => area(b.split.newSide) - area(a.split.newSide),
    )
    ordered.forEach((cut, index) => {
      keyFor.set(cut, index === 0 ? feature.id : splitCellKey(feature.id, index))
    })

    const next: Piece[] = []
    for (const face of pieces) {
      const cut = cuts.find((entry) => entry.face === face)
      if (!cut) {
        next.push(face)
        continue
      }
      next.push({ key: face.key, polygon: cut.split.keptSide })
      next.push({ key: keyFor.get(cut) ?? feature.id, polygon: cut.split.newSide })
    }
    pieces = next

    applied.push({
      id: feature.id,
      segments: cuts.flatMap((cut) => cut.chords.map((chord) => ({ a: chord.a, b: chord.b }))),
    })
  }

  return { pieces, applied }
}

/** Closest point on any piece boundary, including internal seams. */
export function nearestOnPieceBoundaries(
  pieces: Piece[],
  p: Pt,
): PieceBoundaryHit | null {
  let best: PieceBoundaryHit | null = null
  for (const piece of pieces) {
    const hit = nearestOnBoundary(piece.polygon, p)
    if (!hit) continue
    if (!best || hit.dist < best.dist) {
      best = { point: hit.point, dist: hit.dist, pieceKey: piece.key }
    }
  }
  return best
}
