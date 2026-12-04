import { SEAM_ALLOWANCE_MM } from '../model'
import type { Pt } from '../geometry/types'
import { nearestOnBoundary } from '../geometry/hit'
import { perimeterStation, type PatternMark } from './marks'
import { offsetPolygonMm } from './offset'
import { pieceDimensions } from './dimensions'
import type {
  PatternGroup,
  PatternNotch,
  PatternPiece,
  PatternExcessZone,
  PatternPlacementGuide,
  PatternSpecialSeam,
} from './types'

const SA = SEAM_ALLOWANCE_MM

export function cutFor(seam: Pt[], name: string): Pt[] {
  const cut = offsetPolygonMm(seam, SA)
  if (!cut) {
    throw new Error(`Could not add the ${SA} mm seam allowance to ${name}.`)
  }
  return cut
}

export function markAtPoint(
  point: Pt,
  polygon: Pt[],
  marks: PatternMark[],
): PatternMark | null {
  const station = perimeterStation(polygon, point)
  if (station == null) return null
  return (
    marks.find(
      (mark) =>
        mark.kind === 'perimeter' &&
        mark.stationMm != null &&
        Math.abs(mark.stationMm - station) <= 0.5,
    ) ?? null
  )
}

export function placementsForPiece(
  piece: Pt[],
  guides: PatternPlacementGuide[],
  toleranceMm = 1.5,
): PatternPlacementGuide[] {
  return guides.filter((guide) => {
    const hit = nearestOnBoundary(piece, guide.point)
    return hit != null && hit.dist <= toleranceMm
  })
}

export function mirrorPoint(point: Pt, axisX: number): Pt {
  return { x: 2 * axisX - point.x, y: point.y }
}

export function mirrorPolygon(poly: Pt[], axisX: number): Pt[] {
  return poly.map((point) => mirrorPoint(point, axisX))
}

export function mirrorPiece(piece: PatternPiece, axisX: number): PatternPiece {
  const seam = mirrorPolygon(piece.seam, axisX)
  const cut = mirrorPolygon(piece.cut, axisX)
  return {
    ...piece,
    seam,
    cut,
    notches: piece.notches.map((notch) => ({
      ...notch,
      point: mirrorPoint(notch.point, axisX),
      direction: { x: -notch.direction.x, y: notch.direction.y },
      cornerDirection: notch.cornerDirection
        ? { x: -notch.cornerDirection.x, y: notch.cornerDirection.y }
        : undefined,
    })),
    placements: piece.placements.map((placement) => ({
      ...placement,
      point: mirrorPoint(placement.point, axisX),
      normal: { x: -placement.normal.x, y: placement.normal.y },
      footprints: placement.footprints.map((footprint) =>
        mirrorPolygon(footprint, axisX),
      ),
    })),
    specialSeams: piece.specialSeams.map((seamMark) => ({
      ...seamMark,
      a: mirrorPoint(seamMark.a, axisX),
      b: mirrorPoint(seamMark.b, axisX),
    })),
    excessZones: piece.excessZones?.map((zone) => ({
      ...zone,
      polygon: mirrorPolygon(zone.polygon, axisX),
    })),
    mirrored: true,
    notes: [...piece.notes, 'Mirror-reversed horizontally for the far side.'],
    dimensions: pieceDimensions(cut),
  }
}

export function makePiece(args: {
  id: string
  name: string
  group: PatternGroup
  colorKey?: string
  seam: Pt[]
  notches: PatternNotch[]
  placements?: PatternPlacementGuide[]
  specialSeams?: PatternSpecialSeam[]
  excessZones?: PatternExcessZone[]
  notes?: string[]
  cut?: Pt[]
  quantity?: number
}): PatternPiece {
  const cut = args.cut ?? cutFor(args.seam, args.name)
  return {
    id: args.id,
    name: args.name,
    group: args.group,
    quantity: args.quantity ?? 1,
    material: 'Fabric',
    colorKey: args.colorKey,
    seam: args.seam,
    cut,
    notches: args.notches,
    placements: args.placements ?? [],
    specialSeams: args.specialSeams ?? [],
    ...(args.excessZones ? { excessZones: args.excessZones } : {}),
    mirrored: false,
    notes: args.notes ?? [],
    dimensions: pieceDimensions(cut),
  }
}
