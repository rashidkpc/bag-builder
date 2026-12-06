import {
  PULL_TAB_FINISHED_MM,
  PULL_TAB_LENGTH_MM,
  PULL_TAB_WIDTH_MM,
  SEAM_ALLOWANCE_MM,
  TOP_TUBE_ZIPPER_GARAGE_MM,
  VELCRO_STRAP_HEIGHT_MM,
  mmPerPxFromReferenceLine,
  referenceLineComplete,
} from '../model'
import type { BagFeature, ReferenceLine } from '../model'
import type { UnitSystem } from '../lib/units'
import { formatLength } from '../lib/units'
import type { Pt } from '../geometry/types'
import { perimeter, scaleToMm } from '../geometry/polygon'
import { topTubePullEnd, topTubeSpan } from '../geometry/topTube'
import { ZIPPER_WIDTH_MM, zipperVisibleWidthMm } from '../geometry/zipper'
import {
  velcroCorners,
  velcroMarker,
  type VelcroMarker,
} from '../geometry/velcro'
import {
  buildPatternMarks,
  notchesForPiece,
  stripNotchesInArc,
  type MarkSeed,
} from './marks'
import {
  makePiece,
  markAtPoint,
  mirrorPiece,
  mirrorPolygon,
  placementsForPiece,
} from './shared'
import { offsetPolygonMm } from './offset'
import { boundsOf } from './dimensions'
import {
  FABRIC_WIDTH_MM,
  estimateFabricLayout,
  type FabricPieceSize,
} from './fabricEstimate'
import { PANEL_KEY, patternColorFor } from '../patternColors'
import type {
  AssemblyPanelDiagram,
  AssemblyStep,
  PatternBomItem,
  PatternBuildResult,
  PatternDocument,
  PatternPiece,
  PatternPlacementGuide,
} from './types'

const SA = SEAM_ALLOWANCE_MM
const EDGE_BINDING_OVERLAP_MM = 100

export interface BuildTopTubePatternInput {
  polygon: Pt[]
  features: BagFeature[]
  referenceLine: ReferenceLine | null
  thicknessMm: number
  velcroWidthMm: number
  patternColors?: Record<string, string>
  units?: UnitSystem
}

interface VelcroGuideData {
  point: Pt
  widthMm: number
  marker: VelcroMarker
  detail: string
  markId?: string
  stationMm?: number
}

function fail(error: string): PatternBuildResult {
  return { ok: false, error }
}

function scalePoint(point: Pt, mmPerPx: number): Pt {
  return { x: point.x * mmPerPx, y: point.y * mmPerPx }
}

/**
 * Build the pieces for a top tube bag. The side panels are whole; the gusset is
 * a zip panel made from two half-width strips joined by the zipper and a
 * separate bottom panel closing the loop.
 */
export function buildTopTubePatternDocument(
  input: BuildTopTubePatternInput,
): PatternBuildResult {
  const {
    polygon,
    features,
    referenceLine,
    thicknessMm,
    velcroWidthMm,
    patternColors = {},
    units = 'metric',
  } = input
  const len = (mm: number) => formatLength(mm, units)

  if (polygon.length < 3) return fail('Draw the bag outline before generating pieces.')
  if (!referenceLineComplete(referenceLine)) {
    return fail('Draw and measure the reference line before generating pieces.')
  }
  if (!(thicknessMm > 0)) return fail('Set a bag width greater than 0 first.')

  const zipperFeature =
    features.find((feature) => feature.kind === 'perimeter-zipper') ?? null
  if (!zipperFeature || zipperFeature.points.length < 2) {
    return fail('Add a perimeter zipper before generating pattern pieces.')
  }

  try {
    const mmPerPx = mmPerPxFromReferenceLine(referenceLine)
    if (!mmPerPx) {
      return fail('Draw and measure the reference line before generating pieces.')
    }

    const polygonMm = scaleToMm(polygon, mmPerPx)
    const spanPoints: [Pt, Pt] = [
      scalePoint(zipperFeature.points[0], mmPerPx),
      scalePoint(zipperFeature.points[1], mmPerPx),
    ]
    const span = topTubeSpan(polygonMm, {
      ...zipperFeature,
      points: spanPoints,
    })
    if (!span) {
      return fail(
        'The zipper span must cover a continuous run of bag sides. Drag its ends and try again.',
      )
    }

    const perimeterMm = perimeter(polygonMm)
    const zipLengthMm = span.length
    const bottomLengthMm = perimeterMm - zipLengthMm
    const halfWidthMm = thicknessMm / 2
    if (!(zipLengthMm > 0) || !(bottomLengthMm > 0) || !(halfWidthMm > 0)) {
      return fail('The zipper span leaves no room for the zip and bottom panels.')
    }

    const tapeWidthMm = zipperFeature.widthMm ?? ZIPPER_WIDTH_MM
    if (thicknessMm <= tapeWidthMm) {
      return fail(
        `The bag width (${len(thicknessMm)}) must be wider than the zipper tape (${len(tapeWidthMm)}) so the tape fits on the zip panel.`,
      )
    }
    const visibleWidthMm = zipperVisibleWidthMm(tapeWidthMm, SA)

    const garageFeature =
      features.find((feature) => feature.kind === 'perimeter-zipper-garage') ??
      null
    const garageLengthMm = Math.max(
      1,
      garageFeature?.garageLengthMm ?? TOP_TUBE_ZIPPER_GARAGE_MM,
    )
    const garageEnd =
      garageFeature?.garageEnd ??
      (garageFeature?.points[0] &&
      Math.hypot(
        garageFeature.points[0].x - zipperFeature.points[0].x,
        garageFeature.points[0].y - zipperFeature.points[0].y,
      ) <=
        Math.hypot(
          garageFeature.points[0].x - zipperFeature.points[1].x,
          garageFeature.points[0].y - zipperFeature.points[1].y,
        )
        ? 'start'
        : 'end')

    const pullFeature =
      features.find((feature) => feature.kind === 'perimeter-zipper-pull') ??
      null
    const pullEnd = topTubePullEnd(features)
    const pullWidthMm = pullFeature?.widthMm ?? PULL_TAB_WIDTH_MM

    const velcroFeatures = features.filter(
      (feature) => feature.kind === 'velcro-strap' && feature.points.length >= 1,
    )
    const velcroData: VelcroGuideData[] = []
    for (const feature of velcroFeatures) {
      const point = scalePoint(feature.points[0], mmPerPx)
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

    const seeds: MarkSeed[] = polygonMm.map((point) => ({
      point,
      source: 'outline',
    }))
    seeds.push({ point: span.start, source: 'zipper' })
    seeds.push({ point: span.end, source: 'zipper' })
    for (const data of velcroData) {
      seeds.push({ point: data.point, source: 'velcro', detail: data.detail })
    }

    const marks = buildPatternMarks(polygonMm, seeds)
    for (const data of velcroData) {
      const mark = markAtPoint(data.point, polygonMm, marks)
      data.markId = mark?.id
      data.stationMm = mark?.stationMm
    }

    const placementGuides: PatternPlacementGuide[] = velcroData.map((data) => ({
      id: data.markId ?? 'V?',
      kind: 'velcro' as const,
      label: 'Velcro strap',
      detail: data.detail,
      point: data.point,
      normal: data.marker.normal,
      footprints: [velcroCorners(data.marker)],
      stationMm: data.stationMm,
    }))

    const bagBounds = boundsOf(polygonMm)
    const mirrorAxisX = (bagBounds.minX + bagBounds.maxX) / 2

    const cameraPanel = makePiece({
      id: 'A1',
      name: 'Camera-side panel',
      group: 'camera',
      colorKey: PANEL_KEY,
      seam: polygonMm,
      notches: notchesForPiece(polygonMm, marks),
      placements: placementsForPiece(polygonMm, placementGuides),
      notes: [
        'Whole side panel. The zipper is on the gusset, not on this panel.',
      ],
    })

    const farPanel = mirrorPiece(
      makePiece({
        id: 'B1',
        name: 'Far-side panel',
        group: 'far',
        colorKey: PANEL_KEY,
        seam: polygonMm,
        notches: notchesForPiece(polygonMm, marks),
        placements: placementsForPiece(polygonMm, placementGuides),
        notes: [
          'Whole side panel. The zipper is on the gusset, not on this panel.',
        ],
      }),
      mirrorAxisX,
    )

    const stripMarks = marks.filter(
      (mark) => mark.source === 'outline' || mark.source === 'zipper',
    )

    const zipSeam: Pt[] = [
      { x: SA, y: SA },
      { x: SA + zipLengthMm, y: SA },
      { x: SA + zipLengthMm, y: SA + halfWidthMm },
      { x: SA, y: SA + halfWidthMm },
    ]
    const zipCut: Pt[] = [
      { x: 0, y: 0 },
      { x: zipLengthMm + 2 * SA, y: 0 },
      { x: zipLengthMm + 2 * SA, y: halfWidthMm + 2 * SA },
      { x: 0, y: halfWidthMm + 2 * SA },
    ]
    const zipNotches = stripNotchesInArc(
      stripMarks,
      SA,
      zipLengthMm,
      halfWidthMm,
      span.startStation,
      perimeterMm,
    )
    const zipperSeamMark = {
      kind: 'zipper' as const,
      a: { x: SA, y: SA + halfWidthMm },
      b: { x: SA + zipLengthMm, y: SA + halfWidthMm },
      label: 'Zipper seam',
    }
    const zipNotes = [
      'Cut one for each side of the zipper. The long edge marked as the zipper seam joins the zipper tape.',
      'The short ends join the bottom panel at the two transverse gusset seams.',
    ]

    const zipCamera = makePiece({
      id: 'S1',
      name: 'Zip panel strip (camera side)',
      group: 'zip-strip',
      colorKey: PANEL_KEY,
      seam: zipSeam,
      cut: zipCut,
      notches: zipNotches,
      specialSeams: [zipperSeamMark],
      notes: zipNotes,
    })
    const zipFar = makePiece({
      id: 'S2',
      name: 'Zip panel strip (far side)',
      group: 'zip-strip',
      colorKey: PANEL_KEY,
      seam: zipSeam,
      cut: zipCut,
      notches: zipNotches,
      specialSeams: [zipperSeamMark],
      notes: zipNotes,
    })

    const bottomSeam: Pt[] = [
      { x: SA, y: SA },
      { x: SA + bottomLengthMm, y: SA },
      { x: SA + bottomLengthMm, y: SA + thicknessMm },
      { x: SA, y: SA + thicknessMm },
    ]
    const bottomCut: Pt[] = [
      { x: 0, y: 0 },
      { x: bottomLengthMm + 2 * SA, y: 0 },
      { x: bottomLengthMm + 2 * SA, y: thicknessMm + 2 * SA },
      { x: 0, y: thicknessMm + 2 * SA },
    ]
    const bottomStrip = makePiece({
      id: 'S3',
      name: 'Bottom panel strip',
      group: 'strip',
      colorKey: PANEL_KEY,
      seam: bottomSeam,
      cut: bottomCut,
      notches: stripNotchesInArc(
        stripMarks,
        SA,
        bottomLengthMm,
        thicknessMm,
        span.endStation,
        perimeterMm,
      ),
      notes: [
        'Bottom panel. Its two long edges join the side panels and its short ends join the zip panel at the transverse seams.',
      ],
    })

    const garagePiece = garageFeature
      ? makePiece({
          id: 'G1',
          name: 'Zipper garage',
          group: 'garage',
          colorKey: garageFeature.id,
          seam: [
            { x: SA, y: SA },
            { x: SA + garageLengthMm, y: SA },
            { x: SA + garageLengthMm, y: SA + tapeWidthMm },
            { x: SA, y: SA + tapeWidthMm },
          ],
          cut: [
            { x: 0, y: 0 },
            { x: garageLengthMm + 2 * SA, y: 0 },
            { x: garageLengthMm + 2 * SA, y: tapeWidthMm + 2 * SA },
            { x: 0, y: tapeWidthMm + 2 * SA },
          ],
          notches: [],
          specialSeams: [
            {
              kind: 'free-edge',
              a: { x: SA + garageLengthMm, y: SA },
              b: { x: SA + garageLengthMm, y: SA + tapeWidthMm },
              label: 'Free edge',
            },
          ],
          notes: [
            `Covers the ${garageEnd} end of the zipper. The attached short end sits at the zipper end; turn under the free short edge and the two long edges, then topstitch three sides and leave the free end open for the pull.`,
          ],
        })
      : null

    const pieces: PatternPiece[] = [
      cameraPanel,
      farPanel,
      zipCamera,
      zipFar,
      bottomStrip,
      ...(garagePiece ? [garagePiece] : []),
    ]

    for (const piece of pieces) {
      piece.color = patternColorFor(
        piece.colorKey ?? PANEL_KEY,
        features,
        patternColors,
      )
    }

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

    const edgeBindingLengthMm = 2 * perimeterMm + EDGE_BINDING_OVERLAP_MM
    const bom: PatternBomItem[] = fabricRows.map((row) => row.item)
    bom.push({
      name: 'Edge binding',
      quantity: 1,
      detail: `Approx. ${len(edgeBindingLengthMm)} (2 × ${len(perimeterMm)} panel seams + ${len(EDGE_BINDING_OVERLAP_MM)} overlap) to bind both inner panel seams.`,
    })
    bom.push({
      name: 'Zipper',
      quantity: 1,
      detail: `${len(tapeWidthMm)} tape, ${len(zipLengthMm)} opening. Order at least ${len(zipLengthMm + 2 * SA + 50)}. The tape ends are caught in the two seams joining the zip and bottom panels.`,
    })
    if (pullFeature) {
      bom.push({
        name: 'Zipper pull tab',
        quantity: 1,
        detail: `${len(PULL_TAB_LENGTH_MM + 2 * SA)} long × ${len(pullWidthMm)} wide nylon webbing, folded in half to a ${len(PULL_TAB_FINISHED_MM)} tab. Sew the raw ends into the seam at the ${pullEnd} end of the zipper, opposite the garage.`,
      })
    }
    velcroData.forEach((data, index) => {
      bom.push({
        name: velcroData.length === 1 ? 'Velcro strap' : `Velcro strap ${index + 1}`,
        quantity: 2,
        detail: `${data.detail}${data.markId ? `, placed at ${data.markId}` : ''}. One strap on each side panel.`,
      })
    })

    const velcroIds = Array.from(
      new Set(
        velcroData
          .map((data) => data.markId)
          .filter((id): id is string => Boolean(id)),
      ),
    )
    const velcroBomNames = bom
      .filter((item) => item.name.startsWith('Velcro'))
      .map((item) => item.name)

    const zipperPieceIds = [zipCamera.id, zipFar.id]
    const stripPieceIds = [bottomStrip.id, ...zipperPieceIds]
    const cameraPieces = [cameraPanel]
    const farPieces = [farPanel]

    const cameraPlacements = cameraPanel.placements
    const farPlacements = farPanel.placements
    const farOutline = mirrorPolygon(polygonMm, mirrorAxisX)
    const cameraCutOutline = offsetPolygonMm(polygonMm, SA) ?? polygonMm
    const farCutOutline = offsetPolygonMm(farOutline, SA) ?? farOutline

    const cameraPanelDiagram: AssemblyPanelDiagram = {
      label: 'Camera side',
      outline: polygonMm,
      cutOutline: cameraCutOutline,
      seams: [],
      placements: cameraPlacements,
      zipper: null,
      garage: null,
      hydrationPort: null,
    }
    const farPanelDiagram: AssemblyPanelDiagram = {
      label: 'Far side',
      outline: farOutline,
      cutOutline: farCutOutline,
      seams: [],
      placements: farPlacements,
      zipper: null,
      garage: null,
      hydrationPort: null,
    }

    const assembly: AssemblyStep[] = [
      {
        id: 'test-fit',
        title: 'Test-fit the side panel',
        summary:
          'Print the side panel at 100%, trim off the seam allowance and check it on the top tube before cutting fabric.',
        instructions: [
          `Print the side-panel pages at 100% actual size and check the ${len(50)} scale bar.`,
          `Cut out the far-side panel, then trim off the ${len(10)} seam allowance along the dashed seam line.`,
          'Test the paper panel on the top tube in its final position. A little too small is better than too big.',
          'If the fit needs changing, adjust the outline in the app, regenerate the pattern and print a new panel.',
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
          'Cut the two side panels, the two zip-panel strips and the bottom panel strip.',
        instructions: [
          `Tape all pattern pages together and cut the pieces in the quantities shown. Keep the ${len(10)} seam allowance on the solid cut line.`,
          'Cut one zip-panel strip for each side of the zipper.',
          'Transfer the notches and the zipper seam marks.',
        ],
        pieceIds: pieces.map((piece) => piece.id),
        bomItems: ['Edge binding'],
        hardwareIds: [],
        diagram: 'cut',
      },
      {
        id: 'zip-panel',
        title: 'Assemble the zipper panel',
        summary:
          'Sew one zip-panel strip to each side of the zipper and topstitch both sides.',
        instructions: [
          'Install the zipper pull and close the zipper, with the pull around the middle of the tape.',
          'Place one zip-panel strip good side up. Place the zipper face down along the marked zipper seam and sew it in place.',
          'Fold the strip back, press, and topstitch along the fold.',
          'Repeat on the other side of the zipper with the second strip. The short ends of both strips should line up.',
        ],
        pieceIds: zipperPieceIds,
        bomItems: ['Zipper'],
        hardwareIds: [],
        diagram: 'zipper',
      },
      ...(garagePiece
        ? [
            {
              id: 'garage',
              title: 'Add the zipper garage',
              summary:
                'Topstitch the garage flap over the chosen end of the zipper, leaving the free end open for the pull.',
              instructions: [
                `Turn under the free short edge and both long edges of the garage by ${len(SA)} and press.`,
                `Place the garage on the good side of the zip panel at the ${garageEnd} end of the zipper. The attached short end sits at the zipper end.`,
                'Topstitch both long edges and the attached short end. Leave the free short end open so the zipper pull can tuck underneath.',
              ],
              pieceIds: [garagePiece.id],
              newPieceIds: [garagePiece.id],
              bomItems: [],
              hardwareIds: [],
              diagram: 'garage-flap' as const,
            },
          ]
        : []),
      ...(pullFeature
        ? [
            {
              id: 'pull-tab',
              title: 'Add the zipper pull tab',
              summary:
                'Fold the webbing pull tab in half and sew its raw ends into the transverse seam at the free end of the zipper.',
              instructions: [
                `Cut a ${len(PULL_TAB_LENGTH_MM + 2 * SA)} × ${len(pullWidthMm)} strip of nylon webbing.`,
                `Fold it in half so the raw ends meet, making a ${len(PULL_TAB_FINISHED_MM)} tab.`,
                `Place the raw ends in the transverse seam at the ${pullEnd} end of the zipper, opposite the garage, with the loop pointing into the bag.`,
                'Sew the seam, then topstitch to secure the tab.',
              ],
              pieceIds: [],
              bomItems: ['Zipper pull tab'],
              hardwareIds: [],
            },
          ]
        : []),
      {
        id: 'gusset-loop',
        title: 'Join the zip panel to the bottom panel',
        summary:
          'Join the assembled zip panel and the bottom panel at both short ends to make the gusset loop.',
        instructions: [
          'Place the zip panel and the bottom panel right sides together, matching the short ends and the Z notches.',
          'Sew one end with a 10 mm seam allowance. The zipper tape end is caught in this seam.',
          'Repeat at the other end to close the gusset loop. The zipper should run along one long side of the loop.',
          'Press the seams open.',
        ],
        pieceIds: stripPieceIds,
        bomItems: [],
        hardwareIds: [],
        diagram: 'gusset',
      },
      {
        id: 'mark',
        title: 'Mark the hardware and seam checkpoints',
        summary:
          'Mark the velcro positions on both side panels and the corner and zipper notches on the gusset loop.',
        instructions: [
          velcroIds.length > 0
            ? `On the good side of both side panels, mark every ${velcroIds.join(' / ')} position.`
            : 'On the good side of both side panels, check the corner notches.',
          'On the gusset loop, mark every corner notch and the two Z notches at the transverse seams.',
          'Transfer the notches to the foam or stiffener if you are using one.',
        ],
        pieceIds: [
          ...cameraPieces.map((piece) => piece.id),
          ...farPieces.map((piece) => piece.id),
          ...stripPieceIds,
        ],
        bomItems: [],
        hardwareIds: velcroIds,
        diagram: 'mark',
        panels: [cameraPanelDiagram, farPanelDiagram],
      },
    ]

    if (velcroData.length > 0) {
      assembly.push({
        id: 'hardware',
        title: 'Attach the velcro straps',
        summary:
          'Sew the velcro straps to both side panels at the marked positions.',
        instructions: [
          'Fold each velcro strap in half at the mark. The folded edge points toward the bag centre and the free ends point outward.',
          'The tab sits on the good/outside face of the panel. Stitch through the fold with a box-X or bar tack.',
          'For velcro, orient the two side panels differently. With each panel good side up, sew the camera-side strap with the hook (rough) side up, and sew the non-camera-side strap with the loop (soft) side down. When the bag is mounted, this keeps the hook side facing away from clothing; any exposed velcro is the softer loop side.',
          'Repeat the fold and stitching at the matching marks, keeping the hook side up on the camera side and the loop side down on the non-camera side.',
        ],
        pieceIds: [...cameraPieces, ...farPieces].map((piece) => piece.id),
        bomItems: velcroBomNames,
        hardwareIds: velcroIds,
        diagram: 'hardware',
        panels: [cameraPanelDiagram, farPanelDiagram],
      })
    }

    assembly.push({
      id: 'join-camera',
      title: 'Join the camera side to the gusset loop',
      summary:
        'Sew the camera-side panel all the way around one long edge of the gusset loop.',
      instructions: [
        'Place the camera-side panel and the gusset loop right sides together.',
        'Match the Z notches at the transverse seams and every corner notch around the perimeter.',
        'Sew the full seam with a 10 mm allowance, backstitching at both ends.',
        'Clip the seam allowance at tight corners.',
      ],
      pieceIds: [
        ...cameraPieces.map((piece) => piece.id),
        ...stripPieceIds,
      ],
      bomItems: [],
      hardwareIds: [],
      diagram: 'join-camera',
      panels: [cameraPanelDiagram],
    })

    assembly.push({
      id: 'join-far',
      title: 'Join the far side',
      summary:
        'Sew the far-side panel to the other long edge of the gusset loop.',
      instructions: [
        'Place the far-side panel and the assembled camera side right sides together.',
        'Match the Z notches and every corner notch around the perimeter.',
        'Sew the full seam with a 10 mm allowance, backstitching at both ends.',
        'Open the zipper before turning the bag.',
      ],
      pieceIds: [...farPieces.map((piece) => piece.id), ...stripPieceIds],
      bomItems: [],
      hardwareIds: [],
      diagram: 'join-far',
      panels: [cameraPanelDiagram, farPanelDiagram],
    })

    assembly.push({
      id: 'turn',
      title: 'Turn the bag right side out and test-fit it',
      summary:
        'Turn the bag through the open zipper and check the fit on the bike before binding.',
      instructions: [
        'Open the zipper fully and turn the bag right side out through the opening.',
        'Push out the corners and check that the hardware aligns well.',
        'Check the fit on the top tube now. Fix anything that is not right before binding.',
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
        'Trim the excess seam allowance so both panel-to-gusset seams are even.',
        'Bind the raw edges.',
        'Turn the bag right side out.',
      ],
      pieceIds: [],
      bomItems: ['Edge binding'],
      hardwareIds: [],
    })

    const construction = assembly.map((step) => step.summary)
    const notes = [
      `Cut lines include a ${len(SA)} seam allowance; dashed lines are seam lines.`,
      'The zipper is on the gusset. The side panels are whole pieces, so a split piece or hydration port does not exist for this bag.',
      'Velcro straps are BOM items; dashed guides are placement references.',
      'Far-side pieces are mirror-reversed horizontally so they can be cut with the fabric right side up.',
      `Fabric estimates assume ${len(1524)}-wide fabric, allow pieces to be rotated, and leave about ${len(13)} between pieces.`,
      'The top and bottom gusset panels are single-layer in this version. Add a lining or stiffener separately if you want one.',
      `The zipper seam uses a ${len(tapeWidthMm)} tape with ${len(SA)} seam allowances, leaving ${len(visibleWidthMm)} visible.`,
      `Edge binding: allow about ${len(edgeBindingLengthMm)} to bind both inner panel seams.`,
      `The zipper span covers ${span.sideCount} continuous side${span.sideCount === 1 ? '' : 's'} and is ${len(zipLengthMm)} long. The bottom panel is ${len(bottomLengthMm)} long.`,
    ]

    const document: PatternDocument = {
      bagType: 'top-tube',
      pieces,
      bom,
      construction,
      assembly,
      notes,
      seamAllowanceMm: SA,
      thicknessMm,
      mirrorSplitsToFarSide: false,
      zipper: {
        tapeWidthMm,
        visibleWidthMm,
        openingMm: zipLengthMm,
        zipperLengthMm: zipLengthMm + 2 * SA,
        endFabricMm: 0,
      },
    }
    return { ok: true, document }
  } catch (error) {
    return fail(
      error instanceof Error
        ? error.message
        : 'Could not generate the pattern pieces.',
    )
  }
}
