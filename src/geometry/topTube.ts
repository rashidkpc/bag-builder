import type { BagFeature, ReferenceLine } from '../model'
import { mmPerPxFromReferenceLine } from '../model'
import type { Pt } from './types'
import {
  distance,
  edgeLengths,
  perimeter,
  topMostEdgeIndex,
} from './polygon'
import { nearestOnBoundary } from './hit'

export interface TopTubeSpan {
  start: Pt
  end: Pt
  points: [Pt, Pt]
  startStation: number
  endStation: number
  /** Length along the perimeter from start to end, in the polygon's units. */
  length: number
  /** Number of outline sides covered by the span. */
  sideCount: number
}

/**
 * The zipper end a pull tab uses. It is always opposite the garage; without a
 * garage the feature's own saved end is used, defaulting to the start.
 */
export function topTubePullEnd(features: BagFeature[]): 'start' | 'end' {
  const garage = features.find(
    (feature) => feature.kind === 'perimeter-zipper-garage',
  )
  if (garage?.garageEnd === 'start') return 'end'
  if (garage?.garageEnd === 'end') return 'start'
  const pull = features.find(
    (feature) => feature.kind === 'perimeter-zipper-pull',
  )
  return pull?.pullEnd ?? 'start'
}

export interface TopTubeLayout {
  polygon: Pt[]
  mmPerPx: number | null
  zipperFeature: BagFeature | null
  span: TopTubeSpan | null
}

function mod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus
}

function inForwardArc(
  station: number,
  start: number,
  end: number,
  total: number,
): boolean {
  if (!(total > 0)) return false
  const span = mod(end - start, total)
  const offset = mod(station - start, total)
  return offset <= span + 1e-6
}

/** Vertex stations around the closed polygon, indexed by vertex. */
function vertexStations(poly: Pt[]): number[] {
  const lengths = edgeLengths(poly)
  const out: number[] = []
  let total = 0
  for (const length of lengths) {
    out.push(total)
    total += length
  }
  return out
}

function stationOf(poly: Pt[], point: Pt): number | null {
  if (poly.length < 2) return null
  const hit = nearestOnBoundary(poly, point)
  if (!hit || hit.dist > 1.5) return null
  const stations = vertexStations(poly)
  return (stations[hit.edge] ?? 0) + distance(poly[hit.edge], hit.point)
}

/** The outline span for a perimeter zipper feature. */
export function topTubeSpan(
  poly: Pt[],
  feature: BagFeature | null | undefined,
): TopTubeSpan | null {
  if (!feature || feature.kind !== 'perimeter-zipper') return null
  const [a, b] = feature.points
  if (!a || !b || poly.length < 3) return null

  const total = perimeter(poly)
  if (!(total > 0)) return null
  const startStation = stationOf(poly, a)
  const endStation = stationOf(poly, b)
  if (startStation == null || endStation == null) return null

  const length = mod(endStation - startStation, total)
  if (!(length > 1e-6) || length >= total - 1e-6) return null

  const lengths = edgeLengths(poly)
  let cumulative = 0
  let sideCount = 0
  for (const edgeLength of lengths) {
    const mid = cumulative + edgeLength / 2
    if (inForwardArc(mid, startStation, endStation, total)) sideCount += 1
    cumulative += edgeLength
  }

  return {
    start: a,
    end: b,
    points: [a, b],
    startStation,
    endStation,
    length,
    sideCount,
  }
}

/** Default zipper span: the endpoints of the topmost outline edge. */
export function defaultTopTubeZipperSpan(poly: Pt[]): [Pt, Pt] | null {
  if (poly.length < 3) return null
  const edge = topMostEdgeIndex(poly)
  return [poly[edge], poly[(edge + 1) % poly.length]]
}

/**
 * Outline points from the start to the end of the span, including any outline
 * vertices in between. Used to draw the zipper along the side profile.
 */
export function topTubeArcPoints(
  poly: Pt[],
  span: TopTubeSpan | null,
): Pt[] {
  if (!span || poly.length < 3) return []
  const total = perimeter(poly)
  if (!(total > 0)) return []

  const stations = vertexStations(poly)
  const vertices = poly
    .map((point, index) => ({
      point,
      offset: mod((stations[index] ?? 0) - span.startStation, total),
    }))
    .filter(
      (entry) =>
        entry.offset > 1e-6 && entry.offset < span.length - 1e-6,
    )
    .sort((a, b) => a.offset - b.offset)
    .map((entry) => entry.point)

  return [span.start, ...vertices, span.end]
}

/**
 * The part of the zipper span within `length` of one end. Used to preview a
 * zipper garage flap from the chosen end.
 */
export function topTubeSpanPortion(
  poly: Pt[],
  span: TopTubeSpan | null,
  from: 'start' | 'end',
  length: number,
): Pt[] {
  const arc = topTubeArcPoints(poly, span)
  if (arc.length < 2) return arc
  const points = from === 'start' ? arc : [...arc].reverse()
  if (!(length > 0)) return [points[0]]

  const out: Pt[] = [points[0]]
  let remaining = length
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1]
    const current = points[i]
    const segment = distance(previous, current)
    if (remaining <= segment) {
      const t = segment > 0 ? remaining / segment : 0
      out.push({
        x: previous.x + (current.x - previous.x) * t,
        y: previous.y + (current.y - previous.y) * t,
      })
      return out
    }
    out.push(current)
    remaining -= segment
  }
  return out
}

/** Point at the middle of the span, measured along the outline. */
export function topTubeArcMidpoint(
  poly: Pt[],
  span: TopTubeSpan | null,
): Pt | null {
  const points = topTubeArcPoints(poly, span)
  if (points.length === 0) return null
  if (points.length === 1) return points[0]

  let remaining = span ? span.length / 2 : 0
  for (let i = 1; i < points.length; i++) {
    const segment = distance(points[i - 1], points[i])
    if (remaining <= segment) {
      const t = segment > 0 ? remaining / segment : 0
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t,
      }
    }
    remaining -= segment
  }
  return points[points.length - 1]
}

export function buildTopTubeLayout(
  polygon: Pt[],
  features: BagFeature[],
  referenceLine: ReferenceLine | null,
): TopTubeLayout {
  const mmPerPx = mmPerPxFromReferenceLine(referenceLine)
  const zipperFeature =
    features.find((feature) => feature.kind === 'perimeter-zipper') ?? null
  return {
    polygon,
    mmPerPx,
    zipperFeature,
    span: topTubeSpan(polygon, zipperFeature),
  }
}
