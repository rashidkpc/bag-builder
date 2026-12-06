import {
  HYDRATION_PORT_OVERLAP_MM,
  PADDING_NARROWER_MM,
  PADDING_THICKNESS_MM,
  SEAM_ALLOWANCE_MM,
  STRIP_EXCESS_MM,
  VELCRO_STRAP_HEIGHT_MM,
} from '../model'
import type { BagFeature, ReferenceLine } from '../model'
import { referenceLineComplete } from '../model'
import type { UnitSystem } from '../lib/units'
import { formatLength } from '../lib/units'
import type { Pt } from '../geometry/types'
import { buildBagLayout } from '../geometry/bag'
import { buildPieces } from '../geometry/pieces'
import { nearestOnBoundary } from '../geometry/hit'
import { distance, perimeter, scaleToMm } from '../geometry/polygon'
import {
  ZIPPER_END_FABRIC_MM,
  ZIPPER_WIDTH_MM,
  zipperEnds,
  zipperVisibleWidthMm,
} from '../geometry/zipper'
import { zipperGaragePanel } from '../geometry/garage'
import {
  velcroCorners,
  velcroMarker,
  type VelcroMarker,
} from '../geometry/velcro'
import {
  LACE_MARGIN_MM,
  LACE_TAB_LENGTH_MM,
  LACE_TAB_LOOP_MM,
  LACE_TAB_WIDTH_MM,
  LACE_TARGET_SPACING_MM,
  laceCordPath,
  laceOnLayout,
  type LaceOnLayout,
} from '../geometry/lace'
import { PANEL_KEY, UPPER_KEY, patternColorFor } from '../patternColors'
import { offsetPolygonMm } from './offset'
import { boundsOf } from './dimensions'
import {
  makePiece,
  markAtPoint,
  mirrorPiece,
  mirrorPoint,
  mirrorPolygon,
  placementsForPiece,
} from './shared'
import {
  FABRIC_WIDTH_MM,
  estimateFabricLayout,
  type FabricPieceSize,
} from './fabricEstimate'
import {
  buildPatternMarks,
  notchesForPiece,
  perimeterStation,
  stripNotches,
  type MarkSeed,
} from './marks'
import type {
  AssemblyStep,
  PatternBomItem,
  PatternBuildResult,
  PatternDocument,
  PatternPiece,
  PatternPlacementGuide,
  PatternSpecialSeam,
} from './types'

const FAR_PANEL_KEY = 'far-panel'
const SA = SEAM_ALLOWANCE_MM
/** Extra binding length for the ends where the two inner seams meet. */
const EDGE_BINDING_OVERLAP_MM = 100
/** Turning gap used when the bag has no zipper opening. */
const TURNING_GAP_MM = 100

interface VelcroGuideData {
  point: Pt
  widthMm: number
  marker: VelcroMarker
  detail: string
  markId?: string
  stationMm?: number
}

interface LaceGuideData {
  point: Pt
  layout: LaceOnLayout
  detail: string
  targetSpacingMm: number
  tabWidthMm: number
  cordLengthMm: number
  markId?: string
  stationMm?: number
}

export interface BuildPatternInput {
  polygon: Pt[]
  features: BagFeature[]
  referenceLine: ReferenceLine | null
  thicknessMm: number
  velcroWidthMm: number
  mirrorSplitsToFarSide: boolean
  patternColors?: Record<string, string>
  units?: UnitSystem
}

function fail(error: string): PatternBuildResult {
  return { ok: false, error }
}

function isOutlinePoint(polygon: Pt[], point: Pt, tolerance = 1.5): boolean {
  const hit = nearestOnBoundary(polygon, point)
  return hit != null && hit.dist <= tolerance
}

/**
 * Portions of a straight segment that lie along the boundary of a polygon.
 * Used to label the zipper seam on the leaf pieces that touch it.
 */
function lineOverlapSegments(
  poly: Pt[],
  a: Pt,
  b: Pt,
  toleranceMm = 0.15,
): { a: Pt; b: Pt }[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  if (!(length > 0)) return []
  const dir = { x: dx / length, y: dy / length }
  const intervals: { lo: number; hi: number }[] = []

  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const perp = (pt: Pt) =>
      Math.abs((pt.x - a.x) * dir.y - (pt.y - a.y) * dir.x)
    if (perp(p) > toleranceMm || perp(q) > toleranceMm) continue

    const tp = (p.x - a.x) * dir.x + (p.y - a.y) * dir.y
    const tq = (q.x - a.x) * dir.x + (q.y - a.y) * dir.y
    let lo = Math.max(0, Math.min(tp, tq))
    const hi = Math.min(length, Math.max(tp, tq))
    if (hi - lo <= 0.5) continue

    intervals.push({ lo, hi })
  }

  intervals.sort((a, b) => a.lo - b.lo)
  const merged: { lo: number; hi: number }[] = []
  for (const interval of intervals) {
    const last = merged[merged.length - 1]
    if (last && interval.lo <= last.hi + toleranceMm) {
      last.hi = Math.max(last.hi, interval.hi)
    } else {
      merged.push({ ...interval })
    }
  }

  return merged.map((interval) => ({
    a: { x: a.x + dir.x * interval.lo, y: a.y + dir.y * interval.lo },
    b: { x: a.x + dir.x * interval.hi, y: a.y + dir.y * interval.hi },
  }))
}

/**
 * Build the flat, sewable pieces for the current project. Dimensions are in
 * millimetres and every fabric piece carries the global seam allowance.
 */
export function buildPatternDocument(input: BuildPatternInput): PatternBuildResult {
  const {
    polygon,
    features,
    referenceLine,
    thicknessMm,
    velcroWidthMm,
    mirrorSplitsToFarSide,
    patternColors = {},
    units = 'metric',
  } = input
  const len = (mm: number) => formatLength(mm, units)

  if (polygon.length < 3) return fail('Draw the bag outline before generating pieces.')
  if (!referenceLineComplete(referenceLine)) {
    return fail('Draw and measure the reference line before generating pieces.')
  }
  if (!(thicknessMm > 0)) return fail('Set a bag thickness greater than 0 first.')

  const hasZipper = features.some((feature) => feature.kind === 'zipper')
  const hasHydrationPort = features.some(
    (feature) => feature.kind === 'hydration-port' && feature.points.length >= 1,
  )
  const missingRequirements: string[] = []
  if (!hasZipper) missingRequirements.push('a zipper')
  if (!hasHydrationPort) missingRequirements.push('a hydration port')
  if (missingRequirements.length > 0) {
    return fail(
      `Add ${missingRequirements.join(' and ')} before generating pattern pieces. Both are required for every bag.`,
    )
  }

  try {
    const layout = buildBagLayout(polygon, features, referenceLine)
    const mmPerPx = layout.mmPerPx
    if (!mmPerPx) {
      return fail('Draw and measure the reference line before generating pieces.')
    }
    if (!layout.zipper) {
      return fail(
        'The zipper could not be placed on this outline. Move the zipper or adjust the bag shape and try again.',
      )
    }

    const polygonMm = scaleToMm(polygon, mmPerPx)
    const zipperMm = layout.zipper
      ? {
          start: {
            x: layout.zipper.zipper.start.x * mmPerPx,
            y: layout.zipper.zipper.start.y * mmPerPx,
          },
          end: {
            x: layout.zipper.zipper.end.x * mmPerPx,
            y: layout.zipper.zipper.end.y * mmPerPx,
          },
          upperSeam: {
            start: {
              x: layout.zipper.upperSeam.start.x * mmPerPx,
              y: layout.zipper.upperSeam.start.y * mmPerPx,
            },
            end: {
              x: layout.zipper.upperSeam.end.x * mmPerPx,
              y: layout.zipper.upperSeam.end.y * mmPerPx,
            },
          },
          lowerSeam: {
            start: {
              x: layout.zipper.lowerSeam.start.x * mmPerPx,
              y: layout.zipper.lowerSeam.start.y * mmPerPx,
            },
            end: {
              x: layout.zipper.lowerSeam.end.x * mmPerPx,
              y: layout.zipper.lowerSeam.end.y * mmPerPx,
            },
          },
        }
      : null
    const tapeWidthMm = layout.zipperFeature?.widthMm ?? ZIPPER_WIDTH_MM
    const visibleWidthMm = zipperVisibleWidthMm(tapeWidthMm, SA)
    const endFabricMm = Math.max(
      0,
      layout.zipperFeature?.endFabricMm ?? ZIPPER_END_FABRIC_MM,
    )
    const zipperRun = zipperMm
      ? zipperEnds(zipperMm.start, zipperMm.end, endFabricMm)
      : null
    const zipperLengthMm = zipperRun?.teethLength ?? 0
    const fittedEndFabricMm = zipperRun?.endFabric ?? 0

    const hydrationPortFeature =
      features.find(
        (feature) => feature.kind === 'hydration-port' && feature.points.length >= 1,
      ) ?? null
    const hydrationPortMm = hydrationPortFeature
      ? {
          x: hydrationPortFeature.points[0].x * mmPerPx,
          y: hydrationPortFeature.points[0].y * mmPerPx,
        }
      : null

    const appliedSplitsMm = layout.appliedSplits.map((split) => ({
      id: split.id,
      segments: split.segments.map((segment) => ({
        a: { x: segment.a.x * mmPerPx, y: segment.a.y * mmPerPx },
        b: { x: segment.b.x * mmPerPx, y: segment.b.y * mmPerPx },
      })),
    }))

    const garages = features
      .filter((feature) => feature.kind === 'zipper-garage' && feature.points.length >= 2)
      .map((feature) => {
        const a = {
          x: feature.points[0].x * mmPerPx,
          y: feature.points[0].y * mmPerPx,
        }
        const b = {
          x: feature.points[1].x * mmPerPx,
          y: feature.points[1].y * mmPerPx,
        }
        return {
          feature,
          panel: zipperGaragePanel(polygonMm, a, b),
        }
      })

    const velcroFeatures = features.filter(
      (feature) => feature.kind === 'velcro-strap' && feature.points.length >= 1,
    )
    const laceFeatures = features.filter(
      (feature) => feature.kind === 'lace-on' && feature.points.length >= 1,
    )

    const velcroData: VelcroGuideData[] = []
    for (const feature of velcroFeatures) {
      const point = {
        x: feature.points[0].x * mmPerPx,
        y: feature.points[0].y * mmPerPx,
      }
      const widthMm = feature.widthMm ?? velcroWidthMm
      const marker = velcroMarker(
        polygonMm,
        point,
        widthMm,
        VELCRO_STRAP_HEIGHT_MM,
      )
      if (!marker) continue
      velcroData.push({
        point: marker.center,
        widthMm,
        marker,
        detail: `${len(widthMm)} wide · ${len(VELCRO_STRAP_HEIGHT_MM)} exposed`,
      })
    }

    const laceData: LaceGuideData[] = []
    for (const feature of laceFeatures) {
      const point = {
        x: feature.points[0].x * mmPerPx,
        y: feature.points[0].y * mmPerPx,
      }
      const targetSpacing = feature.spacingMm ?? LACE_TARGET_SPACING_MM
      const tabWidthMm = feature.widthMm ?? LACE_TAB_WIDTH_MM
      const laceLayout = laceOnLayout(polygonMm, point, {
        margin: LACE_MARGIN_MM,
        tabWidth: tabWidthMm,
        targetSpacing,
        depth: tabWidthMm,
      })
      if (!laceLayout) continue
      const cordPoints = laceCordPath(laceLayout)
      let cordLengthMm = 0
      for (let i = 1; i < cordPoints.length; i++) {
        cordLengthMm += distance(cordPoints[i - 1], cordPoints[i])
      }
      laceData.push({
        point,
        layout: laceLayout,
        detail: `${laceLayout.tabs.length} tabs · ${len(tabWidthMm)} wide · target ${len(targetSpacing)}, actual ${len(laceLayout.spacing)} centre-to-centre`,
        targetSpacingMm: targetSpacing,
        tabWidthMm,
        cordLengthMm,
      })
    }

    const seeds: MarkSeed[] = polygonMm.map((point) => ({
      point,
      source: 'outline',
    }))
    if (zipperMm) {
      seeds.push({ point: zipperMm.start, source: 'zipper' })
      seeds.push({ point: zipperMm.end, source: 'zipper' })
    }
    if (hydrationPortMm) {
      seeds.push({ point: hydrationPortMm, source: 'hydration-port' })
    }
    for (const split of appliedSplitsMm) {
      for (const segment of split.segments) {
        seeds.push({ point: segment.a, source: 'split' })
        seeds.push({ point: segment.b, source: 'split' })
      }
    }
    for (const garage of garages) {
      if (!garage.panel) continue
      seeds.push({ point: garage.panel.a, source: 'garage' })
      seeds.push({ point: garage.panel.b, source: 'garage' })
    }
    for (const data of velcroData) {
      seeds.push({ point: data.point, source: 'velcro', detail: data.detail })
    }
    for (const data of laceData) {
      seeds.push({ point: data.point, source: 'lace', detail: data.detail })
    }

    const marks = buildPatternMarks(polygonMm, seeds)
    for (const data of velcroData) {
      const mark = markAtPoint(data.point, polygonMm, marks)
      data.markId = mark?.id
      data.stationMm = mark?.stationMm
    }
    for (const data of laceData) {
      const mark = markAtPoint(data.point, polygonMm, marks)
      data.markId = mark?.id
      data.stationMm = mark?.stationMm
    }

    const placementGuides: PatternPlacementGuide[] = [
      ...velcroData.map((data) => ({
        id: data.markId ?? 'V?',
        kind: 'velcro' as const,
        label: 'Velcro strap',
        detail: data.detail,
        point: data.point,
        normal: data.marker.normal,
        footprints: [velcroCorners(data.marker)],
        stationMm: data.stationMm,
      })),
      ...laceData.flatMap((data) =>
        data.layout.tabs.map((tab) => ({
          id: data.markId ?? 'L?',
          kind: 'lace' as const,
          label: 'Lace-on tabs',
          detail: data.detail,
          point: tab.center,
          normal: data.layout.normal,
          footprints: [tab.corners],
          stationMm: perimeterStation(polygonMm, tab.center) ?? data.stationMm,
        })),
      ),
    ]
    const pieces: PatternPiece[] = []

    let cameraSplit = 0
    layout.pieces.forEach((piece, index) => {
      const seam = scaleToMm(piece.polygon, mmPerPx)
      const name =
        piece.key === PANEL_KEY
          ? 'Main panel'
          : piece.key === UPPER_KEY
            ? 'Upper strip'
            : `Split piece ${++cameraSplit}`
      const id = `A${index + 1}`
      const zipperSeams = zipperMm
        ? [
            ...lineOverlapSegments(
              seam,
              zipperMm.upperSeam.start,
              zipperMm.upperSeam.end,
            ),
            ...lineOverlapSegments(
              seam,
              zipperMm.lowerSeam.start,
              zipperMm.lowerSeam.end,
            ),
          ].map(
            (segment) =>
              ({
                kind: 'zipper',
                a: segment.a,
                b: segment.b,
                label: 'Zipper seam',
              }) satisfies PatternSpecialSeam,
          )
        : []
      const notes: string[] = []
      if (zipperSeams.length > 0) {
        notes.push(
          `Zipper seam: ${len(tapeWidthMm)} tape, ${len(visibleWidthMm)} visible.`,
        )
      }
      pieces.push(
        makePiece({
          id,
          name,
          group: 'camera',
          colorKey: piece.key,
          seam,
          notches: notchesForPiece(seam, marks),
          placements: placementsForPiece(seam, placementGuides),
          specialSeams: zipperSeams,
          notes,
        }),
      )
    })

    const mirroredSplits = layout.splitInputs.filter(
      (split) =>
        split.points.length >= 2 &&
        isOutlinePoint(polygon, split.points[0]) &&
        isOutlinePoint(polygon, split.points[1]),
    )
    const excludedSplits = layout.splitInputs.length - mirroredSplits.length
    const bagBounds = boundsOf(polygonMm)
    const mirrorAxisX = (bagBounds.minX + bagBounds.maxX) / 2
    const farPiecesPx = mirrorSplitsToFarSide
      ? buildPieces(
          [{ key: FAR_PANEL_KEY, polygon }],
          mirroredSplits,
          1.5,
          polygon,
        ).pieces
      : [{ key: FAR_PANEL_KEY, polygon }]

    const farNotes: string[] = []
    if (!mirrorSplitsToFarSide && layout.splitInputs.length > 0) {
      farNotes.push('Split seams are camera-side only.')
    }
    if (mirrorSplitsToFarSide && excludedSplits > 0) {
      farNotes.push(
        `${excludedSplits} split${excludedSplits === 1 ? '' : 's'} touching the zipper or another internal seam remain${excludedSplits === 1 ? 's' : ''} camera-side only.`,
      )
    }

    let farSplit = 0
    farPiecesPx.forEach((piece, index) => {
      const seam = scaleToMm(piece.polygon, mmPerPx)
      const name =
        piece.key === FAR_PANEL_KEY
          ? 'Far-side panel'
          : `Far-side split ${++farSplit}`
      pieces.push(
        mirrorPiece(
          makePiece({
            id: `B${index + 1}`,
            name,
            group: 'far',
            colorKey:
              piece.key === FAR_PANEL_KEY ? PANEL_KEY : piece.key,
            seam,
            notches: notchesForPiece(seam, marks),
            placements: placementsForPiece(seam, placementGuides),
            notes: farNotes,
            }),
          mirrorAxisX,
        ),
      )
    })

    const perimeterMm = perimeter(polygonMm)
    const paddingWidthMm = thicknessMm - PADDING_NARROWER_MM
    const hasPadding = paddingWidthMm > 0
    const hydrationPortStationMm = hydrationPortMm
      ? perimeterStation(polygonMm, hydrationPortMm)
      : null
    if (hydrationPortMm && hydrationPortStationMm == null) {
      return fail(
        'The hydration port must sit on the bag outline. Move it onto an edge and try again.',
      )
    }
    const hydrationOverlapMm = hydrationPortMm ? HYDRATION_PORT_OVERLAP_MM : 0
    const stripLengthMm = perimeterMm + hydrationOverlapMm
    const stripStartX = STRIP_EXCESS_MM + SA
    const stripEndX = stripStartX + stripLengthMm
    const stripCutRight = stripEndX + SA + STRIP_EXCESS_MM
    const stripCutWidth = thicknessMm + 2 * SA
    const stripSeam: Pt[] = [
      { x: stripStartX, y: SA },
      { x: stripEndX, y: SA },
      { x: stripEndX, y: SA + thicknessMm },
      { x: stripStartX, y: SA + thicknessMm },
    ]
    const stripCut: Pt[] = [
      { x: 0, y: 0 },
      { x: stripCutRight, y: 0 },
      { x: stripCutRight, y: stripCutWidth },
      { x: 0, y: stripCutWidth },
    ]
    const excessZones = [
      {
        label: 'EXCESS',
        polygon: [
          { x: 0, y: 0 },
          { x: STRIP_EXCESS_MM, y: 0 },
          { x: STRIP_EXCESS_MM, y: stripCutWidth },
          { x: 0, y: stripCutWidth },
        ],
      },
      {
        label: 'EXCESS',
        polygon: [
          { x: stripCutRight - STRIP_EXCESS_MM, y: 0 },
          { x: stripCutRight, y: 0 },
          { x: stripCutRight, y: stripCutWidth },
          { x: stripCutRight - STRIP_EXCESS_MM, y: stripCutWidth },
        ],
      },
    ]
    pieces.push(
      makePiece({
        id: 'S1',
        name: 'Perimeter strip',
        group: 'strip',
        colorKey: PANEL_KEY,
        seam: stripSeam,
        cut: stripCut,
        quantity: 2,
        excessZones,
        notches: stripNotches(
          marks,
          SA,
          stripLengthMm,
          thicknessMm,
          hydrationPortStationMm ?? 0,
          perimeterMm,
          STRIP_EXCESS_MM,
        ),
        notes: [
          'Top long edge joins the camera-side panel; bottom long edge joins the far side.',
          'Notches run across both long edges.',
          'Cut two strips from this piece: one outer strip and one inner strip. The inner strip can be a different fabric; it acts as a lining.',
          `Both ends include a ${len(STRIP_EXCESS_MM)} excess zone beyond the seam allowance, marked with cross-hatching. Cut through it and trim the excess when you close the strip at the hydration port.`,
          'Padding may be several sections, especially pieces cut to the length of each side. It is only needed where the bag touches frame tubes, but extra padding elsewhere adds optional structure.',
          'Sew the inner and outer strips good sides together at one short end, fold so the bad sides face, glue the padding between them, then stitch around the assembly with a smaller seam allowance before joining it to the panels.',
          hydrationPortMm
            ? `Leave the short ends open; start and finish at the hydration port and close the loop with the ${len(HYDRATION_PORT_OVERLAP_MM)} folded overlap while sewing the zipper-side seam.`
            : 'Leave the short ends open; join them while sewing the camera-side seam.',
          ...(hydrationPortMm
            ? [
                `The ${len(HYDRATION_PORT_OVERLAP_MM)} overlap is included at the hydration-port join.`,
              ]
            : []),
        ],
      }),
    )

    garages.forEach((garage, index) => {
      if (!garage.panel) return
      pieces.push(
        makePiece({
          id: `G${index + 1}`,
          name: garages.length === 1 ? 'Zipper garage' : `Zipper garage ${index + 1}`,
          group: 'garage',
          colorKey: garage.feature.id,
          seam: garage.panel.polygon,
          notches: notchesForPiece(garage.panel.polygon, marks),
          specialSeams: [
            {
              kind: 'free-edge',
              a: garage.panel.a,
              b: garage.panel.b,
              label: 'Free edge',
            },
          ],
          notes: [
            `Free edge along the chord: turn under ${len(SA)} and leave it unsewn; sew the garage to the panel with a smaller seam allowance so the perimeter seam can catch the free edge later.`,
          ],
        }),
      )
    })

    if (zipperMm && fittedEndFabricMm > 0) {
      const tabSeam: Pt[] = [
        { x: 0, y: 0 },
        { x: fittedEndFabricMm, y: 0 },
        { x: fittedEndFabricMm, y: tapeWidthMm },
        { x: 0, y: tapeWidthMm },
      ]
      // The long edges sit flush with the zipper tape, so they get no seam
      // allowance. Only the two ends are extended for sewing.
      const tabCut: Pt[] = [
        { x: -SA, y: 0 },
        { x: fittedEndFabricMm + SA, y: 0 },
        { x: fittedEndFabricMm + SA, y: tapeWidthMm },
        { x: -SA, y: tapeWidthMm },
      ]
      pieces.push(
        makePiece({
          id: 'F1',
          name: 'Zipper end fabric',
          group: 'zipper',
          colorKey: PANEL_KEY,
          seam: tabSeam,
          cut: tabCut,
          notches: [],
          quantity: 2,
          notes: [
            `Cut size: ${len(fittedEndFabricMm + 2 * SA)} × ${len(tapeWidthMm)}; finished tab: ${len(fittedEndFabricMm)} × ${len(tapeWidthMm)}.`,
            'No seam allowance on the long edges; they match the tape width. The seam allowance is on the two short ends.',
            'With good sides together, sew one tab to each end of the zipper tape, turn the tab right side out and topstitch.',
          ],
        }),
      )
    }

    const edgeBindingLengthMm = 2 * perimeterMm + EDGE_BINDING_OVERLAP_MM

    for (const piece of pieces) {
      piece.color = patternColorFor(
        piece.colorKey ?? PANEL_KEY,
        features,
        patternColors,
      )
    }

    // Rough fabric estimate by colour: lay out each group's cut bounding boxes
    // as shelves within 1524 mm-wide fabric.
    const fabricGroups = new Map<
      string,
      { sizes: FabricPieceSize[]; names: Set<string> }
    >()
    for (const piece of pieces) {
      const color = patternColorFor(
        piece.colorKey ?? PANEL_KEY,
        features,
        patternColors,
      )
      const group =
        fabricGroups.get(color) ?? { sizes: [], names: new Set<string>() }
      const bounds = boundsOf(piece.cut)
      group.sizes.push({
        widthMm: bounds.width,
        heightMm: bounds.height,
        quantity: piece.quantity,
      })
      group.names.add(piece.name)
      fabricGroups.set(color, group)
    }
    const fabricRows: { lengthMm: number; item: PatternBomItem }[] = []
    for (const [color, group] of fabricGroups) {
      const layout = estimateFabricLayout(group.sizes)
      if (!layout) continue
      fabricRows.push({
        lengthMm: layout.lengthMm,
        item: {
          name: 'Fabric estimate',
          quantity: 1,
          color,
          detail: `Cut a piece about ${len(layout.widthMm)} wide × ${len(
            layout.lengthMm,
          )} long from ${len(FABRIC_WIDTH_MM)} wide fabric. Pieces: ${[
            ...group.names,
          ].join(', ')}.${layout.fitsWidth ? '' : ' One or more pieces are wider than the fabric; use a wider fabric or add a join.'}`,
        },
      })
    }
    fabricRows.sort((a, b) => b.lengthMm - a.lengthMm)
    const fabricItems = fabricRows.map((row) => row.item)

    const bom: PatternBomItem[] = [...fabricItems]
    if (hasPadding) {
      bom.push({
        name: 'Foam padding',
        quantity: 1,
        detail: `${len(PADDING_THICKNESS_MM)} thick, ${len(paddingWidthMm)} wide × ${len(perimeterMm)} long; ${len(PADDING_NARROWER_MM)} narrower than the ${len(thicknessMm)} bag depth. Several sections are fine, especially pieces cut to the length of each side. Padding is only needed where the bag touches frame tubes, but extra padding elsewhere adds optional structure.`,
      })
    }
    bom.push({
      name: 'Edge binding',
      quantity: 1,
      detail: `Approx. ${len(edgeBindingLengthMm)} (2 × ${len(perimeterMm)} panel seams + ${len(EDGE_BINDING_OVERLAP_MM)} overlap) to bind both inner panel seams.`,
    })
    if (zipperMm) {
      const openingMm = distance(zipperMm.start, zipperMm.end)
      bom.push({
        name: 'Zipper',
        quantity: 1,
        detail: `${len(tapeWidthMm)} tape, ${len(zipperLengthMm)} long in a ${len(openingMm)} opening. Order at least ${len(zipperLengthMm + 50)}.`,
      })
    }

    velcroData.forEach((data, index) => {
      bom.push({
        name: velcroData.length === 1 ? 'Velcro strap' : `Velcro strap ${index + 1}`,
        quantity: 2,
        detail: `${data.detail}${data.markId ? `, placed at ${data.markId}` : ''}. One strap on each side panel.`,
      })
    })

    laceData.forEach((data, index) => {
      const tabsPerPanel = data.layout.tabs.length
      const totalTabs = tabsPerPanel * 2
      const webbingLengthMm = totalTabs * LACE_TAB_LENGTH_MM
      bom.push({
        name:
          laceData.length === 1
            ? 'Lace-on webbing tabs'
            : `Lace-on webbing tabs ${index + 1}`,
        quantity: totalTabs,
        detail: `${len(LACE_TAB_LENGTH_MM)} long × ${len(data.tabWidthMm)} wide each; ${tabsPerPanel} per side panel (${totalTabs} total). Need ${len(webbingLengthMm)} of webbing, cut into ${totalTabs} × ${len(LACE_TAB_LENGTH_MM)} pieces. Fold each in half to a ${len(LACE_TAB_LOOP_MM)} loop; ${len(SA)} seam allowance leaves a ${len(LACE_TAB_LOOP_MM - SA)} loop for the lace. Target ${len(data.targetSpacingMm)}, actual ${len(data.layout.spacing)} centre-to-centre${data.markId ? `, placed at ${data.markId}` : ''}.`,
      })
      bom.push({
        name: laceData.length === 1 ? 'Lace cord' : `Lace cord ${index + 1}`,
        quantity: 1,
        detail: `Approx. ${len(data.cordLengthMm * 2)} for ${tabsPerPanel} tabs on each side panel.`,
      })
    })

    const notes = [
      `Cut lines include a ${len(SA)} seam allowance; dashed lines are seam lines.`,
      'Velcro, lace and the zipper are BOM items. Dashed velcro/lace guides are placement references, not cut lines.',
      'Placement guides are repeated on both side panels; hardware quantities include both sides.',
      'Far-side pieces are mirror-reversed horizontally so they can be cut with the fabric right side up.',
      `Fabric estimates assume ${len(1524)}-wide fabric, allow pieces to be rotated, and leave about ${len(13)} between pieces. Actual amounts depend on grain direction and how you nest the pieces; if in doubt, cut the pattern pieces and arrange them on a table to get your own estimate.`,
      'The perimeter strip estimate includes both outer and inner strips in the side-panel colour; if you line it with a different fabric, treat that portion separately.',
    ]
    if (hydrationPortMm) {
      notes.push(
        `Hydration port: the perimeter strip starts at the port and overlaps by ${len(HYDRATION_PORT_OVERLAP_MM)} at the join. The strip seam is ${len(stripLengthMm)} for the ${len(perimeterMm)} perimeter.`,
      )
    }
    if (zipperMm) {
      const openingMm = distance(zipperMm.start, zipperMm.end)
      notes.push(
        `The two zipper seam lines sit ${len(visibleWidthMm)} apart at the edges of the visible zipper. The tape is centred between them; the ${len(SA)} allowances on both pieces hide behind the tape.`,
      )
      if (fittedEndFabricMm > 0) {
        notes.push(
          `The zipper itself is ${len(zipperLengthMm)} long in a ${len(openingMm)} opening. Sew a ${len(fittedEndFabricMm)} × ${len(tapeWidthMm)} fabric tab to each end. Cut the tab flush with the tape's long edges (no seam allowance there).`,
        )
      }
    } else {
      notes.push(
        layout.zipperFeature
          ? 'The zipper feature could not be applied to this outline.'
          : 'No zipper feature: the camera-side panel is one piece.',
      )
    }
    if (mirrorSplitsToFarSide) {
      notes.push('Outline-to-outline split seams are mirrored onto the far side.')
    } else if (layout.splitInputs.length > 0) {
      notes.push(
        'Split seams are camera-side only. Enable Mirror splits to far side to repeat them.',
      )
    }
    if (mirrorSplitsToFarSide && excludedSplits > 0) {
      notes.push(
        `${excludedSplits} split${excludedSplits === 1 ? '' : 's'} touching the zipper or another internal seam remain${excludedSplits === 1 ? 's' : ''} camera-side only.`,
      )
    }
    if (garages.some((garage) => garage.panel)) {
      notes.push(
        `Zipper garage free edge: turn under ${len(SA)} and leave it unsewn. Sew the garage to the panel with a smaller seam allowance so the perimeter seam can catch the free edge later. The side panel is cut underneath the overlay.`,
      )
    }
    if (!hasPadding) {
      notes.push(
        `Bag depth is ${len(PADDING_NARROWER_MM)} or less, so there is no room for the foam padding.`,
      )
    }
    notes.push(
      `Edge binding: allow about ${len(edgeBindingLengthMm)} to bind both inner panel seams.`,
    )

    const cameraPieces = pieces.filter((piece) => piece.group === 'camera')
    const farPieces = pieces.filter((piece) => piece.group === 'far')
    const splitPieces = [...cameraPieces, ...farPieces].filter((piece) =>
      /split/i.test(piece.name),
    )
    const zipperPieces = pieces.filter((piece) =>
      piece.specialSeams.some((seam) => seam.kind === 'zipper'),
    )
    const endFabricPieces = pieces.filter((piece) => piece.group === 'zipper')
    const garagePieces = pieces.filter((piece) => piece.group === 'garage')
    const stripPiece = pieces.find((piece) => piece.group === 'strip') ?? null
    const velcroIds = Array.from(
      new Set(
        velcroData
          .map((data) => data.markId)
          .filter((id): id is string => Boolean(id)),
      ),
    )
    const laceIds = Array.from(
      new Set(
        laceData
          .map((data) => data.markId)
          .filter((id): id is string => Boolean(id)),
      ),
    )
    const velcroBomNames = bom
      .filter((item) => item.name.startsWith('Velcro'))
      .map((item) => item.name)
    const laceTabBomNames = bom
      .filter((item) => item.name.startsWith('Lace-on webbing'))
      .map((item) => item.name)
    const hardwareIds = [...velcroIds, ...laceIds]
    const cameraSplitSeams = appliedSplitsMm.flatMap(
      (split) => split.segments,
    )
    const farSplitSeams = mirrorSplitsToFarSide
      ? cameraSplitSeams.map((segment) => ({
          a: mirrorPoint(segment.a, mirrorAxisX),
          b: mirrorPoint(segment.b, mirrorAxisX),
        }))
      : []
    const cameraPlacements = cameraPieces.flatMap(
      (piece) => piece.placements,
    )
    const farPlacements = farPieces.flatMap((piece) => piece.placements)
    const farOutline = mirrorPolygon(polygonMm, mirrorAxisX)
    const farHydrationPort = hydrationPortMm
      ? mirrorPoint(hydrationPortMm, mirrorAxisX)
      : null
    const cameraCutOutline = offsetPolygonMm(polygonMm, SA) ?? polygonMm
    const farCutOutline = offsetPolygonMm(farOutline, SA) ?? farOutline
    const zipperLine = zipperMm
      ? { a: zipperMm.start, b: zipperMm.end }
      : null
    const garagePanelPolygon =
      garages.find((garage) => garage.panel)?.panel?.polygon ?? null
    const splitPanels = [
      {
        label: 'Camera side',
        outline: polygonMm,
        cutOutline: cameraCutOutline,
        seams: cameraSplitSeams,
        placements: [],
        zipper: null,
        garage: null,
        hydrationPort: hydrationPortMm,
      },
      {
        label: 'Far side',
        outline: farOutline,
        cutOutline: farCutOutline,
        seams: farSplitSeams,
        placements: [],
        zipper: null,
        garage: null,
        hydrationPort: farHydrationPort,
      },
    ]
    const zipperPanels = [
      { ...splitPanels[0], zipper: zipperLine },
      splitPanels[1],
    ]
    const garagePanels = [
      { ...zipperPanels[0], garage: garagePanelPolygon },
      zipperPanels[1],
    ]
    const markedPanels = [
      { ...garagePanels[0], placements: cameraPlacements },
      { ...garagePanels[1], placements: farPlacements },
    ]

    const assembly: AssemblyStep[] = [
      {
        id: 'test-fit',
        title: 'Test-fit the non-zipper side',
        summary:
          'Print the far-side pattern at 100%, trim off the seam allowance for the test fit and check the paper panel on the frame before cutting fabric.',
        instructions: [
          `Print the far-side pages from the pattern PDF at 100% actual size and check the ${len(50)} scale bar.`,
          `Cut out the far-side pieces, then trim off the ${len(10)} seam allowance along the dashed seam line so the paper matches the finished bag size.`,
          'Tape the trimmed pieces together and test the paper panel on the frame in its final position.',
          'A bit too small is better than a bit too big. When perfectly flat the paper should not overlap the frame tubes. It may be helpful to tape or glue the pattern to cardboard for this step. If the fit needs changing, adjust the bag outline in the app, regenerate the pattern and print a new test panel.',
        ],
        pieceIds: farPieces.map((piece) => piece.id),
        bomItems: [],
        hardwareIds: [],
        diagram: 'test-fit',
      },
      {
        id: 'cut',
        title: 'Cut the fabric pieces',
        summary:
          `Tape the pattern pieces together, cut the fabric and piece the outer and inner perimeter strips if needed. The strip pattern includes ${len(STRIP_EXCESS_MM)} of excess at each end.`,
        instructions: [
          `Tape all pattern pages together and cut the required fabric pieces in the quantities shown. Keep the ${len(10)} seam allowance on the solid cut line.`,
          `The length shown under the perimeter strip diagram is the cut length: ${len(stripCutRight)}. It includes the ${len(SA)} seam allowance and the ${len(STRIP_EXCESS_MM)} excess at each end; the length between the seam lines is ${len(stripLengthMm)}, including any hydration-port overlap. The strip width is ${len(stripCutWidth)} cut: ${len(thicknessMm)} finished plus ${len(SA)} seam allowance on each long edge.`,
          'If your fabric is not long or wide enough to cut the perimeter strip in one piece, cut several sections and sew them together until both the outer and inner strips are long enough.',
          'The inner and outer perimeter strips must be continuous at this point.',
          `The perimeter strip pattern already includes ${len(STRIP_EXCESS_MM)} of excess beyond the seam allowance at each end, marked with cross-hatching. You only need to keep that excess on the end you will sew last; on the other end, cut along the edge of the cross-hatched zone, leaving the seam allowance. The excess on the last end gives you room to adjust the final overlap. If you are very confident in your measuring and sewing, you can trim both ends back to the seam-allowance line and skip the excess entirely. Trim any remaining excess when you close the loop${hydrationPortMm ? ' at the hydration port' : ''}.`,
          'Cut the padding. It can be several pieces because it will be glued to the fabric.',
          'Transfer the notches.',
          `The perimeter strip pattern is really just a guide: you do not need to cut the strip from the pattern. Measure the required width and length and cut the fabric directly. Nothing gets sewn directly to the strip pattern edge anyway, so it does not need to match the paper exactly.`,
        ],
        pieceIds: pieces.map((piece) => piece.id),
        bomItems: [
          ...(hasPadding ? ['Foam padding'] : []),
          'Edge binding',
        ],
        hardwareIds: [],
        diagram: 'cut',
      },
    ]

    if (splitPieces.length > 0) {
      assembly.push({
        id: 'split-seams',
        title: 'Sew and topstitch the splits',
        summary: 'Join the split body pieces back together, press the seams and topstitch them before installing the zipper.',
        instructions: [
          `Lay out the camera-side split pieces${mirrorSplitsToFarSide ? ' and the mirrored far-side split pieces' : ''}.`,
          `With right sides together, sew each split seam with a ${len(10)} allowance, matching the split notch IDs.`,
          'Press each seam open so the panel lies flat.',
          'Topstitch along both sides of each split seam.',
        ],
        pieceIds: [...cameraPieces, ...farPieces].map((piece) => piece.id),
        bomItems: [],
        hardwareIds: [],
        diagram: 'split',
        panels: splitPanels,
      })
    }

    if (zipperMm) {
      assembly.push({
        id: 'zipper-ends',
        title: 'Assemble the Zipper',
        summary:
          fittedEndFabricMm > 0
            ? 'Extend the zipper tape with a fabric tab at each end, using the tab seam as a stop, then dry-fit it to the upper and lower pieces before cutting.'
            : 'Install the pull and close the zipper, with the pull around the middle of the tape.',
        instructions: [
          ...(fittedEndFabricMm > 0
            ? [
                'In this step we are "extending" the zipper tape a little at each end and using the seam that joins each fabric tab to the tape to create a stop. Without these fabric extensions, the perimeter strip would have to be sewn with the zipper in it and the zipper ends bound, which would be bulky, hard to sew and look bad.',
              ]
            : []),
          `Before cutting the zipper tape, do a dry assembly with the tape and the two pieces it will join (the upper and lower camera-side pieces). Check that the tape ${fittedEndFabricMm > 0 ? `plus a ${len(fittedEndFabricMm)} tab at each end ` : ''}matches the ${len(distance(zipperMm.start, zipperMm.end))} opening, then cut the tape to ${len(zipperLengthMm)}.`,
          'Make sure the zipper pull is installed on the zipper tape.',
          'The zipper should be fully closed, with the pull somewhere around the middle of the tape.',
          ...(fittedEndFabricMm > 0
            ? [
                `Take one ${len(fittedEndFabricMm + 2 * SA)} × ${len(tapeWidthMm)} end-fabric tab (${len(fittedEndFabricMm)} finished length plus ${len(SA)} seam allowance at each short end). Place the good side of the tab against the good side of the zipper tape at one end. Sew across the end, turn the tab right side out and topstitch. Repeat at the other end.`,
              ]
            : []),
        ],
        pieceIds: endFabricPieces.map((piece) => piece.id),
        bomItems: ['Zipper'],
        hardwareIds: [],
        diagram: 'zipper-ends',
      })

      assembly.push({
        id: 'zipper',
        title: 'Install the zipper',
        summary:
          'Sew the assembled zipper between the upper and lower camera-side pieces, topstitch it and compare the panel with the far-side pattern.',
        instructions: [
          'Before sewing, check the zipper orientation so that the pull finishes inside the garage added in the next step.',
          'Sew one side of the zipper tape to the upper piece, then the other side to the lower piece. Work from the same end so the pieces stay aligned.',
          `If your zipper tape is ${len(tapeWidthMm)} wide and you have used ${len(SA)} seam allowances, there should now be ${len(visibleWidthMm)} of zipper showing.`,
          'Topstitch along both sides of the zipper.',
          'Compare the assembled camera side with the far-side pattern; the outlines should be the same size.',
        ],
        pieceIds: zipperPieces.map((piece) => piece.id),
        bomItems: ['Zipper'],
        hardwareIds: [],
        diagram: 'zipper',
        panels: zipperPanels,
      })
    }

    if (garagePieces.length > 0) {
      assembly.push({
        id: 'garage',
        title: 'Add the zipper garage',
        summary: 'Turn under the free edge, sew the garage down with a smaller seam allowance and leave the free edge unsewn for the perimeter seam.',
        instructions: [
          `Turn the free edge of the garage under by ${len(SA)} and press and stitch.`,
          'Place the garage right side up over the zipper end, matching its notches to the panel.',
          `Sew the garage to the panel with a smaller seam allowance than the final ${len(10)} join.`,
          'Leave the free edge unsewn, obviously',
        ],
        pieceIds: garagePieces.map((piece) => piece.id),
        newPieceIds: garagePieces.map((piece) => piece.id),
        bomItems: [],
        hardwareIds: [],
        diagram: 'garage',
        panels: garagePanels,
      })
    }

    const markIds = Array.from(
      new Set([...hardwareIds, ...(hydrationPortMm ? ['H1'] : [])]),
    )
    assembly.push({
      id: 'mark',
      title: 'Mark the hardware and strip checkpoints',
      summary:
        hardwareIds.length > 0
          ? 'Mark the hardware positions and corner notches on the bad side of both side panels and the perimeter strip.'
          : 'Mark the strip corner notches and checkpoints on the bad side of both side panels and the perimeter strip.',
      instructions: [
        hardwareIds.length > 0
          ? `On the bad side of both side panels, mark every ${hardwareIds.join(' / ')} position.`
          : 'On the bad side of both side panels, check the notches and any placement marks.',
        'On the bad side of the inner strip, mark the matching hardware positions and every corner notch.',
        ...(hydrationPortMm
          ? [
              'Mark the hydration-port end and the overlap so the strip ends line up when you close the loop.',
            ]
          : []),
        'Transfer the notches to the inner strip and foam as needed.',
      ],
      pieceIds: [
        ...cameraPieces.map((piece) => piece.id),
        ...farPieces.map((piece) => piece.id),
        ...(stripPiece ? [stripPiece.id] : []),
      ],
      bomItems: [],
      hardwareIds: markIds,
      diagram: 'mark',
      panels: markedPanels,
    })

    if (velcroData.length > 0 || laceData.length > 0) {
      const hardwareLabels = [
        ...(velcroData.length > 0 ? ['velcro straps'] : []),
        ...(laceData.length > 0 ? ['lace tabs'] : []),
      ]
      const hardwareInstructions: string[] = [
        'All velcro and lace tabs will sit on the good side of the fabric, pointing inward. There should be nothing that extends beyond the edges of the fabric.',
      ]
      if (laceData.length > 0) {
        let laceMarkLabel = 'the lace mark'
        if (laceIds.length === 1) {
          laceMarkLabel = `an ${laceIds[0]} mark`
        } else if (laceIds.length > 1) {
          laceMarkLabel = `the ${laceIds.join(' / ')} marks`
        }
        hardwareInstructions.push(
          `Cut each lace tab to ${len(LACE_TAB_LENGTH_MM)}. Fold it in half. With the folded edge toward the bag centre and the free ends pointing outward, tack each lace loop at ${laceMarkLabel}. Use a smaller seam allowance as you'll go over these again when sewing the perimeter strip. When the bag is complete the ${len(LACE_TAB_LOOP_MM)} loop loses ${len(SA)} to the seam allowance, leaving a ${len(LACE_TAB_LOOP_MM - SA)} loop for the lace.`,
        )
      }
      if (velcroData.length > 0) {
        hardwareInstructions.push(
          'For velcro, orient the two side panels differently. With each panel good side up, sew the camera-side strap with the hook (rough) side up, and sew the non-camera-side strap with the loop (soft) side down. When the bag is mounted, this keeps the hook side facing away from clothing; any exposed velcro is the softer loop side.',
        )
      }
      assembly.push({
        id: 'hardware',
        title: 'Attach the body hardware',
        summary: `Sew the ${hardwareLabels.join(' and ')} to both side panels at the marked positions.`,
        instructions: hardwareInstructions,
        pieceIds: [...cameraPieces, ...farPieces].map((piece) => piece.id),
        bomItems: [...velcroBomNames, ...laceTabBomNames],
        hardwareIds,
        diagram: 'hardware',
        panels: markedPanels,
      })
    }

    assembly.push({
      id: 'strip',
      title: hasPadding ? 'Build the padded perimeter strip' : 'Build the perimeter strip',
      summary: hasPadding
        ? 'Place the good sides of the outer perimeter strip and inner perimeter strip together, sew one short end, fold the bad sides together, then glue the foam padding between them into a sandwich and stitch around the assembly with a smaller seam allowance.'
        : 'Place the good sides of the outer perimeter strip and inner perimeter strip together, sew one short end, fold the bad sides together and stitch around the assembly with a smaller seam allowance.',
      instructions: [
        hasPadding
          ? 'The inner and outer strips must be continuous at this point, if you needed to sew several pieces together to get the required length, that should be done. The padding may be several pieces as it will be glued in.'
          : 'The inner and outer strips must be continuous at this point, if you needed to sew several pieces together to get the required length, that should be done.',
        `Place the good sides of the inner and outer perimeter strips together and sew them together across one short end with a ${len(10)} seam allowance.`,
        'Fold the joined strips apart so their bad (wrong) sides face each other.',
        ...(hasPadding
          ? [
              `Using spray glue or rubber cement, glue the ${len(PADDING_THICKNESS_MM)} foam padding between the two strips. The foam should be centred and butted up against the sewn edge. You will end up with a long unpadded tail. This is fine; it will mostly be trimmed when you close the loop.`,
            ]
          : []),
        `Run a stitch around the assembly with a smaller seam allowance than the final ${len(10)} join.`,
        hydrationPortMm
          ? 'Leave the other short end open. The loop is closed at the H1 hydration port while sewing the zipper side.'
          : 'Leave the other short end open. The loop is closed while sewing the zipper side.',
      ],
      pieceIds: stripPiece ? [stripPiece.id] : [],
      bomItems: [
        ...(hasPadding ? ['Foam padding'] : []),
      ],
      hardwareIds: hydrationPortMm ? ['H1'] : [],
      diagram: 'strip',
    })

    assembly.push({
      id: 'join-camera',
      title: zipperMm
        ? 'Join the zipper side and close the strip'
        : 'Join the camera side and close the strip',
      summary: hydrationPortMm
        ? 'Start at the hydration port, join the camera-side panel to the top edge and close the strip with a folded overlap.'
        : `Sew the camera-side panel to the top long edge of the ${hasPadding ? 'padded strip' : 'perimeter strip'} and join the strip ends.`,
      instructions: [
        `Place the camera-side panel and the ${hasPadding ? 'padded strip' : 'perimeter strip'} right sides together.`,
        hydrationPortMm
          ? 'Align the panel and strip at the H1 hydration-port mark and start sewing there.'
          : 'Align the panel and strip at the marked strip join and start sewing there.',
        'Match every notch around the perimeter.',
        ...(hydrationPortMm
          ? [
              'Sew in the direction that leaves the top-tube section for last when the hydration port is at the head tube.',
              `When you return to the port, trim the strip to leave about ${len(20)}: fold ${len(10)} under and overlap the starting end by about ${len(10)}. Instead of folding the end under, you can finish the raw trimmed edge with a short piece of binding.`,
              'Finish sewing the end down over the start. This closes the strip loop and puts the overlap at the hydration port. Note that you won\'t sew across the short side of the strip at any point when assembling the bag with a hydration port, as that would close the port.',
            ]
          : [
              `Sew the full seam with a ${len(10)} allowance and join the strip ends at the marked join.`,
            ]),
        ...(zipperMm
          ? []
          : [
              'Work steadily around the perimeter; the notches keep the panel aligned.',
            ]),
      ],
      pieceIds: [
        ...cameraPieces.map((piece) => piece.id),
        ...(stripPiece ? [stripPiece.id] : []),
      ],
      bomItems: [],
      hardwareIds: hydrationPortMm ? ['H1'] : [],
      diagram: 'join-camera',
      panels: [markedPanels[0]],
    })

    assembly.push({
      id: 'join-far',
      title: 'Join the far side to the assembled camera side',
      summary: `Sew the far-side panel to the bottom long edge of the now-closed ${hasPadding ? 'padded strip' : 'perimeter strip'}.`,
      instructions: [
        `${hydrationPortMm ? 'The strip is now a closed loop, aside from the opening for the hydration port.' : 'The strip is now a closed loop.'} Place the far-side panel and the ${hasPadding ? 'padded strip' : 'perimeter strip'} right sides together.`,
        hydrationPortMm
          ? 'Start sewing at the bottom of the hydration port, working your way around the perimeter and matching every notch.'
          : 'Start sewing at the marked strip join, working your way around the perimeter and matching every notch.',
        zipperMm
          ? `Sew the full seam with a ${len(10)} allowance, ensuring hardware and notches align as you go, backstitching at both ends.`
          : `Sew the seam but leave a ${len(TURNING_GAP_MM)} turning gap. Backstitch on both sides of the gap.`,
      ],
      pieceIds: [
        ...farPieces.map((piece) => piece.id),
        ...(stripPiece ? [stripPiece.id] : []),
      ],
      bomItems: [],
      hardwareIds: [],
      diagram: 'join-far',
      panels: [markedPanels[0], markedPanels[1]],
    })

    assembly.push({
      id: 'turn',
      title: 'Turn the bag right side out and test-fit it',
      summary: 'Turn the bag through the zipper opening and check the fit on the bike before binding.',
      instructions: [
        zipperMm
          ? 'Open the zipper fully and turn the bag right side out through the opening.'
          : 'Turn the bag right side out through the turning gap.',
        'Push out the corners and check that the hardware aligns well.',
        'Check the fit on the bike now. Fix anything that is not right before binding.',
      ],
      pieceIds: [],
      bomItems: [],
      hardwareIds: [],
    })

    assembly.push({
      id: 'bind',
      title: 'Bind the inner seams',
      summary:
        'Turn the bag back inside out, trim the excess seam allowance even, bind the raw edges and turn the bag right side out.',
      instructions: [
        'Turn the bag back inside out.',
        'Trim the excess seam allowance so both panel-to-strip seams are even.',
        'Bind the raw edges.',
        ...(zipperMm
          ? []
          : [
              'Leave the turning gap open while binding, then fold its edges in and slip-stitch it closed.',
            ]),
        'Turn the bag right side out.',
      ],
      pieceIds: [],
      bomItems: ['Edge binding'],
      hardwareIds: [],
    })

    const construction = assembly.map((step) => step.summary)

    const document: PatternDocument = {
      bagType: 'frame',
      pieces,
      bom,
      construction,
      assembly,
      notes,
      seamAllowanceMm: SA,
      thicknessMm,
      mirrorSplitsToFarSide,
      zipper: zipperMm
        ? {
            tapeWidthMm,
            visibleWidthMm,
            openingMm: distance(zipperMm.start, zipperMm.end),
            zipperLengthMm,
            endFabricMm: fittedEndFabricMm,
          }
        : null,
    }
    return { ok: true, document }
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Could not generate the pattern pieces.')
  }
}
