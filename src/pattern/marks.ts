import type { Pt } from '../geometry/types'
import {
  distance,
  edgeLengths,
  pointInPolygon,
} from '../geometry/polygon'
import { nearestOnBoundary } from '../geometry/hit'
import type {
  PatternMarkSource,
  PatternNotch,
} from './types'

export interface PatternMark {
  id: string
  point: Pt
  kind: 'perimeter' | 'seam'
  stationMm?: number
  source: PatternMarkSource
  sources: PatternMarkSource[]
  label: string
  detail?: string
}

export interface MarkSeed {
  point: Pt
  source: PatternMarkSource
  detail?: string
}

const DEFAULT_TOLERANCE_MM = 1.5

export const MARK_SOURCE_LABELS: Record<PatternMarkSource, string> = {
  outline: 'Corner notch',
  zipper: 'Zipper end',
  garage: 'Garage endpoint',
  split: 'Split endpoint',
  velcro: 'Velcro strap',
  lace: 'Lace-on tabs',
  'hydration-port': 'Hydration port',
}

const MARK_SOURCE_PRIORITY: Record<PatternMarkSource, number> = {
  'hydration-port': 7,
  velcro: 6,
  lace: 5,
  zipper: 4,
  garage: 3,
  split: 2,
  outline: 1,
}

export const MARK_PREFIX: Record<PatternMarkSource, string> = {
  velcro: 'V',
  lace: 'L',
  zipper: 'Z',
  garage: 'G',
  split: 'S',
  'hydration-port': 'H',
  outline: 'C',
}

function addSource(mark: PatternMark, source: PatternMarkSource): void {
  if (mark.sources.includes(source)) return
  mark.sources.push(source)
  if (MARK_SOURCE_PRIORITY[source] > MARK_SOURCE_PRIORITY[mark.source]) {
    mark.source = source
    mark.label = MARK_SOURCE_LABELS[source]
  }
}

function cumulativeStations(poly: Pt[]): number[] {
  const lengths = edgeLengths(poly)
  const out: number[] = []
  let total = 0
  for (const length of lengths) {
    out.push(total)
    total += length
  }
  return out
}

/** Distance along the polygon perimeter to the nearest boundary point. */
export function perimeterStation(
  poly: Pt[],
  point: Pt,
  toleranceMm = DEFAULT_TOLERANCE_MM,
): number | null {
  if (poly.length < 2) return null
  const hit = nearestOnBoundary(poly, point)
  if (!hit || hit.dist > toleranceMm) return null
  const starts = cumulativeStations(poly)
  const edgeStart = poly[hit.edge]
  return (starts[hit.edge] ?? 0) + distance(edgeStart, hit.point)
}

/**
 * Unit direction pointing away from the piece interior at the nearest boundary
 * point. This is the direction a notch is cut into the seam allowance.
 */
export function outwardNormalAt(poly: Pt[], point: Pt): Pt {
  const hit = nearestOnBoundary(poly, point)
  if (!hit) return { x: 0, y: -1 }
  const a = poly[hit.edge]
  const b = poly[(hit.edge + 1) % poly.length]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  let normal = { x: -dy / len, y: dx / len }
  const probe = {
    x: hit.point.x + normal.x * 0.01,
    y: hit.point.y + normal.y * 0.01,
  }
  if (pointInPolygon(probe, poly)) {
    normal = { x: -normal.x, y: -normal.y }
  }
  return normal
}

/**
 * Outward angle bisector at an outline corner. The two adjacent edges are
 * sampled away from the vertex so the result is symmetrical to both edges,
 * rather than following just the nearest edge's normal.
 */
export function cornerBisectorAt(poly: Pt[], point: Pt): Pt | null {
  if (poly.length < 3) return null
  let index = 0
  let best = Number.POSITIVE_INFINITY
  for (let i = 0; i < poly.length; i++) {
    const d = distance(poly[i], point)
    if (d < best) {
      best = d
      index = i
    }
  }
  if (!(best <= DEFAULT_TOLERANCE_MM)) return null

  const vertex = poly[index]
  const prev = poly[(index - 1 + poly.length) % poly.length]
  const next = poly[(index + 1) % poly.length]
  const previousNormal = outwardNormalAt(poly, {
    x: (prev.x + vertex.x) / 2,
    y: (prev.y + vertex.y) / 2,
  })
  const nextNormal = outwardNormalAt(poly, {
    x: (vertex.x + next.x) / 2,
    y: (vertex.y + next.y) / 2,
  })
  const sum = {
    x: previousNormal.x + nextNormal.x,
    y: previousNormal.y + nextNormal.y,
  }
  const length = Math.hypot(sum.x, sum.y)
  if (!(length > 1e-6)) return null
  return { x: sum.x / length, y: sum.y / length }
}

/**
 * Turn raw feature/vertex points into matching perimeter and seam marks.
 * Feature marks use V/L/Z/G/S prefixes, corner notches use C, and the strip's
 * loop seam uses E.
 */
export function buildPatternMarks(
  polygon: Pt[],
  seeds: MarkSeed[],
  toleranceMm = DEFAULT_TOLERANCE_MM,
): PatternMark[] {
  const perimeter: PatternMark[] = []
  const seam: PatternMark[] = []

  const makeMark = (
    point: Pt,
    kind: 'perimeter' | 'seam',
    seed: MarkSeed,
    stationMm?: number,
  ): PatternMark => ({
    id: '',
    point: { ...point },
    kind,
    stationMm,
    source: seed.source,
    sources: [seed.source],
    label: MARK_SOURCE_LABELS[seed.source],
    detail: seed.detail,
  })

  for (const seed of seeds) {
    const station = perimeterStation(polygon, seed.point, toleranceMm)
    if (station != null) {
      const existing = perimeter.find(
        (mark) =>
          mark.stationMm != null && Math.abs(mark.stationMm - station) <= 0.5,
      )
      if (existing) {
        addSource(existing, seed.source)
        if (seed.detail && !existing.detail) existing.detail = seed.detail
        continue
      }
      perimeter.push(makeMark(seed.point, 'perimeter', seed, station))
      continue
    }

    const existing = seam.find((mark) => distance(mark.point, seed.point) <= 0.5)
    if (existing) {
      addSource(existing, seed.source)
      if (seed.detail && !existing.detail) existing.detail = seed.detail
      continue
    }
    seam.push(makeMark(seed.point, 'seam', seed))
  }

  perimeter.sort((a, b) => (a.stationMm ?? 0) - (b.stationMm ?? 0))
  seam.sort((a, b) => a.point.x - b.point.x || a.point.y - b.point.y)

  const counters = new Map<string, number>()
  for (const mark of [...perimeter, ...seam]) {
    const prefix = MARK_PREFIX[mark.source]
    const next = (counters.get(prefix) ?? 0) + 1
    counters.set(prefix, next)
    mark.id = `${prefix}${next}`
  }

  return [...perimeter, ...seam]
}

/** Marks whose points lie on the supplied piece boundary. */
export function notchesForPiece(
  piece: Pt[],
  marks: PatternMark[],
  toleranceMm = DEFAULT_TOLERANCE_MM,
): PatternNotch[] {
  const notches: PatternNotch[] = []
  for (const mark of marks) {
    const hit = nearestOnBoundary(piece, mark.point)
    if (!hit || hit.dist > toleranceMm) continue
    notches.push({
      id: mark.id,
      point: hit.point,
      direction: outwardNormalAt(piece, hit.point),
      cornerDirection:
        mark.source === 'outline'
          ? cornerBisectorAt(piece, hit.point) ?? undefined
          : undefined,
      kind: mark.kind,
      source: mark.source,
      label: mark.label,
      detail: mark.detail,
      stationMm: mark.stationMm,
    })
  }
  return notches
}

/**
 * Notches along the two long edges of the perimeter strip. `startStationMm` is
 * the bag-perimeter station where the strip's ends meet; `perimeterMm` is the
 * closed loop length, which is shorter than the strip when a hydration port
 * adds an overlap.
 */
/**
 * Notches for one arc of the perimeter strip. Unlike {@link stripNotches},
 * marks outside the supplied station range are omitted instead of wrapping
 * onto the piece. Used when a strip covers only part of the bag perimeter.
 */
export function stripNotchesInArc(
  marks: PatternMark[],
  seamInsetMm: number,
  stripLengthMm: number,
  stripWidthMm: number,
  startStationMm: number,
  perimeterMm: number,
): PatternNotch[] {
  if (!(perimeterMm > 0)) return []
  const out: PatternNotch[] = []
  for (const mark of marks) {
    if (mark.stationMm == null) continue
    let rel = mark.stationMm - startStationMm
    while (rel < 0) rel += perimeterMm
    while (rel >= perimeterMm) rel -= perimeterMm
    // A mark a hair before the start is the same transverse seam.
    if (rel > perimeterMm - 0.5) rel = 0
    if (rel > stripLengthMm + 0.5) continue
    const x = seamInsetMm + rel
    out.push({
      id: mark.id,
      point: { x, y: seamInsetMm },
      direction: { x: 0, y: -1 },
      kind: 'perimeter',
      source: mark.source,
      label: mark.label,
      detail: mark.detail,
      stationMm: mark.stationMm,
    })
    out.push({
      id: mark.id,
      point: { x, y: seamInsetMm + stripWidthMm },
      direction: { x: 0, y: 1 },
      kind: 'perimeter',
      source: mark.source,
      label: mark.label,
      detail: mark.detail,
      stationMm: mark.stationMm,
    })
  }
  return out
}

export function stripNotches(
  marks: PatternMark[],
  seamInsetMm: number,
  stripLengthMm: number,
  stripWidthMm: number,
  startStationMm = 0,
  perimeterMm = stripLengthMm,
  startOffsetMm = 0,
): PatternNotch[] {
  const out: PatternNotch[] = []
  const wrap = (station: number): number => {
    if (!(perimeterMm > 0)) return station
    let rel = station
    while (rel < 0) rel += perimeterMm
    while (rel > perimeterMm) rel -= perimeterMm
    return rel
  }
  const perimeterMarks = marks
    .filter((mark) => mark.stationMm != null)
    .sort((a, b) => (a.stationMm ?? 0) - (b.stationMm ?? 0))

  const left = startOffsetMm + seamInsetMm
  for (const mark of perimeterMarks) {
    const x = left + wrap((mark.stationMm ?? 0) - startStationMm)
    if (x < left - 0.5 || x > left + stripLengthMm + 0.5) continue

    out.push({
      id: mark.id,
      point: { x, y: seamInsetMm },
      direction: { x: 0, y: -1 },
      kind: 'perimeter',
      source: mark.source,
      label: mark.label,
      detail: mark.detail,
      stationMm: mark.stationMm,
    })
    out.push({
      id: mark.id,
      point: { x, y: seamInsetMm + stripWidthMm },
      direction: { x: 0, y: 1 },
      kind: 'perimeter',
      source: mark.source,
      label: mark.label,
      detail: mark.detail,
      stationMm: mark.stationMm,
    })
  }

  return out
}
