import { describe, expect, it } from 'vitest'
import { SEAM_ALLOWANCE_MM, type BagFeature } from '../model'
import type { Pt } from '../geometry/types'
import { buildPatternDocument } from './buildPattern'
import { boundsOf } from './dimensions'
import type { PatternPiece } from './types'

const square: Pt[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

const referenceLine = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 }

const requiredZipper: BagFeature = {
  id: 'required-zipper',
  kind: 'zipper',
  points: [],
  insetMm: 25.4,
  widthMm: 33.3,
}

const requiredHydrationPort: BagFeature = {
  id: 'required-hydration-port',
  kind: 'hydration-port',
  points: [{ x: 50, y: 0 }],
}

function build(features: BagFeature[] = [], mirror = false) {
  const hasZipper = features.some((feature) => feature.kind === 'zipper')
  const hasHydrationPort = features.some(
    (feature) => feature.kind === 'hydration-port',
  )
  return buildPatternDocument({
    polygon: square,
    features: [
      ...(hasZipper ? [] : [requiredZipper]),
      ...(hasHydrationPort ? [] : [requiredHydrationPort]),
      ...features,
    ],
    referenceLine,
    thicknessMm: 30,
    velcroWidthMm: 50.8,
    mirrorSplitsToFarSide: mirror,
  })
}

function pieces(result: ReturnType<typeof build>): PatternPiece[] {
  if (!result.ok) throw new Error(result.error)
  return result.document.pieces
}

function named(list: PatternPiece[], name: string): PatternPiece | undefined {
  return list.find((piece) => piece.name === name)
}

describe('buildPatternDocument', () => {
  it('adds 10 mm seam allowance to the side panels and strip', () => {
    const result = build()
    expect(result.ok).toBe(true)
    const list = pieces(result)
    expect(list.map((piece) => piece.name)).toEqual([
      'Main panel',
      'Upper strip',
      'Far-side panel',
      'Perimeter strip',
      'Zipper end fabric',
    ])

    const main = named(list, 'Main panel')!
    const visibleWidthMm = (33.3 - 2 * SEAM_ALLOWANCE_MM)
    expect(main.dimensions.cutWidthMm).toBeCloseTo(520, 6)
    expect(main.dimensions.cutHeightMm).toBeCloseTo(
      520 - 25.4 - visibleWidthMm / 2,
      6,
    )

    const strip = named(list, 'Perimeter strip')!
    expect(strip.dimensions.cutWidthMm).toBeCloseTo(2130, 6)
    expect(strip.dimensions.cutHeightMm).toBeCloseTo(50, 6)
  })

  it('adds marked excess beyond the seam allowance at both strip ends', () => {
    const result = build()
    if (!result.ok) throw new Error('expected pattern')
    const strip = named(result.document.pieces, 'Perimeter strip')!
    expect(strip.excessZones).toHaveLength(2)
    expect(strip.excessZones?.every((zone) => zone.label === 'EXCESS')).toBe(true)
    expect(strip.excessZones?.[0].polygon[1].x).toBeCloseTo(50, 6)
    expect(strip.excessZones?.[1].polygon[0].x).toBeCloseTo(
      strip.dimensions.cutWidthMm - 50,
      6,
    )
    expect(strip.seam[0].x).toBeCloseTo(60, 6)
  })

  it('describes the inner strip, padding, sandwich and binding construction steps', () => {
    const result = build()
    if (!result.ok) throw new Error('expected pattern')
    const bom = result.document.bom

    const padding = bom.find((item) => item.name === 'Foam padding')!
    expect(padding.quantity).toBe(1)
    expect(padding.detail).toContain('3 mm thick')
    expect(padding.detail).toContain('20 mm wide × 2000 mm long')
    expect(padding.detail).toContain('10 mm narrower than the 30 mm bag depth')
    expect(padding.detail).toContain('Several sections are fine')
    expect(padding.detail).toContain('only needed where the bag touches frame tubes')
    expect(padding.detail).toContain('optional structure')

    const stripPiece = result.document.pieces.find(
      (piece) => piece.group === 'strip',
    )!
    expect(stripPiece.name).toBe('Perimeter strip')
    expect(stripPiece.quantity).toBe(2)
    expect(stripPiece.notes.join(' ')).toMatch(/different fabric/)
    expect(stripPiece.notes.join(' ')).toMatch(/lining/)
    expect(
      bom.some((item) => item.name === 'Inner perimeter strip'),
    ).toBe(false)

    const binding = bom.find((item) => item.name === 'Edge binding')!
    expect(binding.quantity).toBe(1)
    expect(binding.detail).toContain('4100 mm')
    expect(binding.detail).toContain('both inner panel seams')

    const stripStep = result.document.assembly.find((step) => step.id === 'strip')!
    expect(stripStep.summary).toMatch(/outer perimeter strip/)
    expect(stripStep.summary).toMatch(/foam padding/)
    expect(stripStep.summary).toMatch(/inner perimeter strip/)
    expect(stripStep.summary).toMatch(/sandwich/)
    expect(stripStep.instructions.join(' ')).toMatch(/spray glue/)
    expect(stripStep.instructions.join(' ')).toMatch(
      /butted up against the sewn edge/,
    )
    expect(stripStep.instructions.join(' ')).toMatch(/long unpadded tail/)
    expect(stripStep.instructions[0]).toContain(
      'The inner and outer strips must be continuous at this point',
    )
    expect(stripStep.instructions[0]).toContain(
      'padding may be several pieces as it will be glued in',
    )
    expect(stripStep.instructions.join(' ')).toMatch(/smaller seam allowance/)
    expect(result.document.construction).toContain(stripStep.summary)
  })

  it('orders the base assembly steps and includes the binding finish', () => {
    const result = build()
    if (!result.ok) throw new Error('expected pattern')

    expect(result.document.assembly.map((step) => step.id)).toEqual([
      'test-fit',
      'cut',
      'zipper-ends',
      'zipper',
      'mark',
      'strip',
      'join-camera',
      'join-far',
      'turn',
      'bind',
    ])

    const testFit = result.document.assembly.find(
      (step) => step.id === 'test-fit',
    )!
    expect(testFit.instructions.join(' ')).toMatch(
      /trim off the 10 mm seam allowance/,
    )
    expect(testFit.instructions.join(' ')).toMatch(/A bit too small/)
    expect(testFit.instructions.join(' ')).toMatch(/cardboard/)
    expect(testFit.newPieceIds).toBeUndefined()

    const cut = result.document.assembly.find((step) => step.id === 'cut')!
    expect(cut.instructions.join(' ')).toMatch(/excess beyond the seam allowance/)
    expect(cut.instructions.join(' ')).toMatch(/sew them together/)
    expect(cut.instructions.join(' ')).toMatch(
      /only need to keep that excess on the end you will sew last/,
    )
    expect(cut.instructions.join(' ')).toMatch(/skip the excess entirely/)
    expect(cut.instructions.join(' ')).toMatch(/very confident in your measuring and sewing/)
    expect(cut.instructions.join(' ')).toMatch(/perimeter strip pattern is really just a guide/)
    expect(cut.instructions.join(' ')).toMatch(/required width and length/)
    const stripPiece = named(result.document.pieces, 'Perimeter strip')!
    expect(cut.instructions[0]).toContain(
      'Tape all pattern pages together and cut the required fabric pieces',
    )
    expect(cut.instructions[1]).toContain(
      `length shown under the perimeter strip diagram is the cut length: ${Math.round(stripPiece.dimensions.cutWidthMm)} mm`,
    )
    expect(cut.instructions.join(' ')).toContain(
      `length between the seam lines is ${Math.round(boundsOf(stripPiece.seam).width)} mm`,
    )
    expect(cut.instructions.join(' ')).toContain(
      `strip width is ${Math.round(stripPiece.dimensions.cutHeightMm)} mm cut`,
    )
    expect(cut.instructions.join(' ')).toContain(
      `${Math.round(stripPiece.dimensions.cutHeightMm - 2 * SEAM_ALLOWANCE_MM)} mm finished`,
    )
    expect(cut.instructions.join(' ')).toContain(
      `${SEAM_ALLOWANCE_MM} mm seam allowance on each long edge`,
    )
    expect(cut.newPieceIds).toBeUndefined()

    const joinCamera = result.document.assembly.find(
      (step) => step.id === 'join-camera',
    )!
    expect(joinCamera.newPieceIds).toBeUndefined()

    const joinFar = result.document.assembly.find(
      (step) => step.id === 'join-far',
    )!
    expect(joinFar.newPieceIds).toBeUndefined()
    expect(joinFar.title).toBe('Join the far side to the assembled camera side')
    expect(joinFar.panels?.map((panel) => panel.label)).toEqual([
      'Camera side',
      'Far side',
    ])

    expect(result.document.assembly.at(-1)?.title).toBe('Bind the inner seams')
    expect(result.document.assembly.at(-1)?.bomItems).toContain('Edge binding')
    expect(
      result.document.assembly.some((step) =>
        step.instructions.some((instruction) => /lace cord/i.test(instruction)),
      ),
    ).toBe(false)
  })

  it('adds the hydration port overlap to the perimeter strip', () => {
    const result = build([
      {
        id: 'hydration',
        kind: 'hydration-port',
        points: [{ x: 50, y: 0 }],
      },
    ])
    const list = pieces(result)
    const strip = named(list, 'Perimeter strip')!
    expect(strip.dimensions.cutWidthMm).toBeCloseTo(2130, 6)

    if (!result.ok) throw new Error('expected pattern')
    expect(strip.quantity).toBe(2)
    expect(
      result.document.notes.some((note) => /Hydration port/.test(note)),
    ).toBe(true)

    const join = result.document.assembly.find(
      (step) => step.id === 'join-camera',
    )!
    expect(join.instructions.join(' ')).toMatch(/H1 hydration-port/)
    expect(join.instructions.join(' ')).toMatch(/20 mm/)
    expect(join.instructions.join(' ')).toMatch(/top-tube/)
    expect(join.instructions.join(' ')).toMatch(/overlap/)

    const joinFar = result.document.assembly.find(
      (step) => step.id === 'join-far',
    )!
    expect(joinFar.instructions[0]).toContain(
      'aside from the opening for the hydration port',
    )
    expect(joinFar.instructions[1]).toContain(
      'Start sewing at the bottom of the hydration port',
    )

    const portNotches = strip.notches.filter((notch) => notch.id === 'H1')
    expect(portNotches).toHaveLength(2)
    for (const notch of portNotches) {
      expect(notch.point.x).toBeCloseTo(60, 6)
    }

    const cameraPieces = list.filter((piece) => piece.group === 'camera')
    const far = named(list, 'Far-side panel')!
    expect(
      cameraPieces.some((piece) => piece.notches.some((notch) => notch.id === 'H1')),
    ).toBe(true)
    expect(far.notches.some((notch) => notch.id === 'H1')).toBe(true)
    expect(join.panels?.[0]?.hydrationPort).toBeTruthy()
    expect(joinFar.panels?.[1]?.hydrationPort).toBeTruthy()
  })

  it('splits the camera-side panel at a zipper and reports the zipper BOM', () => {
    const result = build([
      {
        id: 'zip',
        kind: 'zipper',
        points: [],
        insetMm: 25.4,
        widthMm: 33.3,
      },
    ])
    expect(result.ok).toBe(true)
    const list = pieces(result)
    expect(list.map((piece) => piece.name)).toEqual([
      'Main panel',
      'Upper strip',
      'Far-side panel',
      'Perimeter strip',
      'Zipper end fabric',
    ])

    const main = named(list, 'Main panel')!
    const upper = named(list, 'Upper strip')!
    expect(main.specialSeams.some((seam) => seam.kind === 'zipper')).toBe(true)
    expect(upper.specialSeams.some((seam) => seam.kind === 'zipper')).toBe(true)

    if (!result.ok) throw new Error('expected pattern')
    expect(result.document.zipper?.visibleWidthMm).toBeCloseTo(13.3, 6)
    expect(result.document.zipper?.openingMm).toBeCloseTo(500, 6)
    expect(result.document.zipper?.zipperLengthMm).toBeCloseTo(470, 6)
    expect(result.document.zipper?.endFabricMm).toBeCloseTo(15, 6)
    expect(result.document.zipper!.openingMm).toBeCloseTo(
      result.document.zipper!.zipperLengthMm +
        2 * result.document.zipper!.endFabricMm,
      6,
    )
    const zipperBom = result.document.bom.find((item) => item.name === 'Zipper')!
    expect(zipperBom.detail).toContain('33 mm tape')
    expect(zipperBom.detail).not.toContain('visible')
    expect(zipperBom.detail).toContain('470 mm long')
    expect(
      result.document.bom.some((item) => item.name === 'Zipper end fabric'),
    ).toBe(false)

    const tab = named(list, 'Zipper end fabric')!
    expect(tab.id).toBe('F1')
    expect(tab.group).toBe('zipper')
    expect(tab.quantity).toBe(2)
    expect(tab.dimensions.cutWidthMm).toBeCloseTo(35, 6)
    expect(tab.dimensions.cutHeightMm).toBeCloseTo(33.3, 6)
    expect(Math.max(...tab.seam.map((point) => point.x))).toBeCloseTo(15, 6)
    expect(Math.max(...tab.seam.map((point) => point.y))).toBeCloseTo(33.3, 6)
  })

  it('finishes the camera and far sides at the same size after the zipper', () => {
    const result = build([
      {
        id: 'zip',
        kind: 'zipper',
        points: [],
        insetMm: 25.4,
        widthMm: 33.3,
      },
    ])
    const list = pieces(result)
    const upper = named(list, 'Upper strip')!
    const main = named(list, 'Main panel')!
    const far = named(list, 'Far-side panel')!

    const visibleWidthMm = result.ok
      ? (result.document.zipper?.visibleWidthMm ?? 0)
      : 0
    const upperSeam = boundsOf(upper.seam)
    const mainSeam = boundsOf(main.seam)
    const farSeam = boundsOf(far.seam)
    expect(upperSeam.width).toBeCloseTo(farSeam.width, 6)
    expect(mainSeam.width).toBeCloseTo(farSeam.width, 6)
    expect(upperSeam.height + mainSeam.height + visibleWidthMm).toBeCloseTo(
      farSeam.height,
      6,
    )

    const upperCut = boundsOf(upper.cut)
    const mainCut = boundsOf(main.cut)
    const farCut = boundsOf(far.cut)
    expect(upperCut.width).toBeCloseTo(farCut.width, 6)
    expect(mainCut.width).toBeCloseTo(farCut.width, 6)
    const overlap = Math.max(0, 2 * SEAM_ALLOWANCE_MM - visibleWidthMm)
    expect(upperCut.height + mainCut.height - overlap).toBeCloseTo(
      farCut.height,
      6,
    )
  })

  it('splits a 100 mm panel into 41 mm upper and 81 mm lower cuts for a 38 mm zipper', () => {
    const result = buildPatternDocument({
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      features: [
        {
          id: 'zip',
          kind: 'zipper',
          points: [],
          insetMm: 30,
          widthMm: 38,
        },
        requiredHydrationPort,
      ],
      referenceLine: {
        a: { x: 0, y: 0 },
        b: { x: 100, y: 0 },
        lengthMm: 100,
      },
      thicknessMm: 30,
      velcroWidthMm: 50.8,
      mirrorSplitsToFarSide: false,
    })
    if (!result.ok) throw new Error(result.error)
    const list = result.document.pieces
    const upper = named(list, 'Upper strip')!
    const main = named(list, 'Main panel')!
    const far = named(list, 'Far-side panel')!

    expect(boundsOf(upper.seam).height).toBeCloseTo(21, 6)
    expect(boundsOf(main.seam).height).toBeCloseTo(61, 6)
    expect(boundsOf(upper.cut).height).toBeCloseTo(41, 6)
    expect(boundsOf(main.cut).height).toBeCloseTo(81, 6)
    expect(boundsOf(far.seam).height).toBeCloseTo(100, 6)
    expect(result.document.zipper?.visibleWidthMm).toBeCloseTo(18, 6)
  })

  it('omits the zipper end fabric pieces when the tab length is zero', () => {
    const result = build([
      {
        id: 'zip',
        kind: 'zipper',
        points: [],
        insetMm: 25.4,
        widthMm: 33.3,
        endFabricMm: 0,
      },
    ])
    expect(named(pieces(result), 'Zipper end fabric')).toBeUndefined()
  })

  it('creates split pieces and mirrors them to the far side when enabled', () => {
    const split: BagFeature = {
      id: 'split',
      kind: 'split-piece',
      points: [
        { x: 30, y: 0 },
        { x: 70, y: 100 },
      ],
    }

    const off = pieces(build([split], false))
    expect(off.filter((piece) => piece.group === 'camera').length).toBeGreaterThan(1)
    expect(off.filter((piece) => piece.group === 'far')).toHaveLength(1)
    expect(off.map((piece) => piece.name)).toContain('Split piece 1')

    const on = pieces(build([split], true))
    const farOn = on.filter((piece) => piece.group === 'far')
    expect(farOn).toHaveLength(2)
    expect(on.map((piece) => piece.name)).toContain('Far-side split 1')
    expect(farOn.every((piece) => piece.mirrored)).toBe(true)
  })

  it('creates a separate zipper-garage piece with a free edge', () => {
    const result = build([
      {
        id: 'garage',
        kind: 'zipper-garage',
        points: [
          { x: 0, y: 10 },
          { x: 10, y: 0 },
        ],
      },
    ])
    const garage = named(pieces(result), 'Zipper garage')
    expect(garage).toBeTruthy()
    expect(garage?.group).toBe('garage')
    expect(garage?.specialSeams.some((seam) => seam.kind === 'free-edge')).toBe(true)
  })

  it('adds labelled velcro and lace guides to both sides and the strip', () => {
    const result = build([
      {
        id: 'zip',
        kind: 'zipper',
        points: [],
        insetMm: 25.4,
        widthMm: 33.3,
      },
      {
        id: 'velcro',
        kind: 'velcro-strap',
        points: [{ x: 75, y: 0 }],
        widthMm: 50.8,
      },
      {
        id: 'lace',
        kind: 'lace-on',
        points: [{ x: 50, y: 100 }],
      },
    ])
    const list = pieces(result)
    const upper = named(list, 'Upper strip')!
    const main = named(list, 'Main panel')!
    const far = named(list, 'Far-side panel')!
    const strip = named(list, 'Perimeter strip')!

    expect(upper.placements.map((placement) => placement.id)).toEqual(['V1'])
    expect(main.placements.length).toBeGreaterThan(1)
    expect(main.placements.every((placement) => placement.id === 'L1')).toBe(true)
    const farLace = far.placements.filter((placement) => placement.id === 'L1')
    expect(farLace.length).toBe(main.placements.length)
    expect(far.placements.filter((placement) => placement.id === 'V1')).toHaveLength(1)
    expect(far.mirrored).toBe(true)

    const farVelcro = far.placements.find((placement) => placement.id === 'V1')!
    expect(farVelcro.point.x).toBeCloseTo(125, 6)
    expect(farVelcro.detail).toContain('51 mm wide')
    expect(farVelcro.detail).toContain('150 mm exposed')
    expect(main.placements[0].detail).toMatch(/tabs.*centre-to-centre/i)

    const stripFeatureIds = new Set(
      strip.notches
        .filter((notch) => notch.source === 'velcro' || notch.source === 'lace')
        .map((notch) => notch.id),
    )
    expect(stripFeatureIds).toEqual(new Set(['V1', 'L1']))

    if (!result.ok) throw new Error('expected pattern')
    const velcroBom = result.document.bom.find((item) => item.name === 'Velcro strap')
    expect(velcroBom?.detail).toContain('placed at V1')
  })

  it('uses a custom lace-on target spacing', () => {
    const result = build([
      {
        id: 'lace',
        kind: 'lace-on',
        points: [{ x: 50, y: 100 }],
        spacingMm: 120,
        widthMm: 30,
      },
    ])
    const main = named(pieces(result), 'Main panel')!
    const lacePlacement = main.placements.find(
      (placement) => placement.id === 'L1',
    )!
    expect(lacePlacement.detail).toContain('target 120 mm')
    expect(lacePlacement.detail).toContain('30 mm wide')

    if (!result.ok) throw new Error('expected pattern')
    const laceBom = result.document.bom.find(
      (item) => item.name === 'Lace-on webbing tabs',
    )!
    expect(laceBom.detail).toContain('Target 120 mm')
    expect(laceBom.detail).toContain('30 mm wide')
  })

  it('adds optional hardware, zipper, garage and split steps in order', () => {
    const result = build(
      [
        {
          id: 'zip',
          kind: 'zipper',
          points: [],
          insetMm: 25.4,
          widthMm: 33.3,
        },
        {
          id: 'garage',
          kind: 'zipper-garage',
          points: [
            { x: 0, y: 10 },
            { x: 10, y: 0 },
          ],
        },
        {
          id: 'split',
          kind: 'split-piece',
          points: [
            { x: 30, y: 0 },
            { x: 70, y: 100 },
          ],
        },
        {
          id: 'velcro',
          kind: 'velcro-strap',
          points: [{ x: 75, y: 0 }],
          widthMm: 50.8,
        },
        {
          id: 'lace',
          kind: 'lace-on',
          points: [{ x: 50, y: 100 }],
        },
      ],
      true,
    )
    if (!result.ok) throw new Error('expected pattern')

    expect(result.document.assembly.map((step) => step.id)).toEqual([
      'test-fit',
      'cut',
      'split-seams',
      'zipper-ends',
      'zipper',
      'garage',
      'mark',
      'hardware',
      'strip',
      'join-camera',
      'join-far',
      'turn',
      'bind',
    ])

    const hardware = result.document.assembly.find(
      (step) => step.id === 'hardware',
    )!
    expect(hardware.hardwareIds).toEqual(expect.arrayContaining(['V1', 'L1']))
    expect(hardware.bomItems).toEqual(
      expect.arrayContaining(['Velcro strap', 'Lace-on webbing tabs']),
    )
    expect(hardware.instructions[0]).toContain(
      'All velcro and lace tabs will sit on the good side of the fabric, pointing inward.',
    )
    expect(hardware.instructions[0]).toContain(
      'nothing that extends beyond the edges of the fabric',
    )

    const mark = result.document.assembly.find((step) => step.id === 'mark')!
    expect(mark.summary).toContain('bad side')
    expect(mark.instructions.join(' ')).toContain(
      'On the bad side of both side panels',
    )
    expect(mark.instructions.join(' ')).not.toContain('good side')

    const zipperEnds = result.document.assembly.find(
      (step) => step.id === 'zipper-ends',
    )!
    expect(zipperEnds.pieceIds).toContain('F1')
    expect(zipperEnds.newPieceIds).toBeUndefined()
    expect(zipperEnds.bomItems).toContain('Zipper')
    expect(zipperEnds.instructions[0]).toMatch(/extending/)
    expect(zipperEnds.instructions[0]).toMatch(/perimeter strip/)
    expect(zipperEnds.instructions[0]).toMatch(/bulky/)
    expect(zipperEnds.instructions[1]).toMatch(/dry assembly/)
    expect(zipperEnds.instructions[1]).toMatch(
      /upper and lower camera-side pieces/,
    )
    expect(zipperEnds.instructions.join(' ')).toMatch(/zipper pull/)
    expect(zipperEnds.instructions.join(' ')).toMatch(/fully closed/)
    expect(zipperEnds.instructions.join(' ')).toMatch(/middle/)
    expect(zipperEnds.instructions.join(' ')).toMatch(
      /35 mm × 33 mm end-fabric tab/,
    )
    expect(zipperEnds.instructions.join(' ')).toMatch(
      /good side of the tab against the good side/,
    )
    expect(zipperEnds.instructions.join(' ')).toMatch(
      /turn the tab right side out/,
    )
    expect(zipperEnds.instructions.join(' ')).toMatch(/topstitch/)

    const zipper = result.document.assembly.find((step) => step.id === 'zipper')!
    expect(zipper.pieceIds).not.toContain('F1')
    expect(zipper.instructions[0]).toMatch(/orientation/i)
    expect(zipper.instructions[0]).toMatch(/garage/)
    expect(zipper.instructions.join(' ')).toMatch(/upper piece/)
    expect(zipper.instructions.join(' ')).toMatch(/Topstitch/)
    expect(zipper.instructions.join(' ')).toMatch(/far-side pattern/)

    const garage = result.document.assembly.find((step) => step.id === 'garage')!
    expect(garage.pieceIds).toContain('G1')
    expect(garage.newPieceIds).toEqual(['G1'])
    expect(garage.instructions.join(' ')).toMatch(/smaller seam allowance/)
    expect(garage.instructions.join(' ')).toMatch(/leave the free edge unsewn/i)

    const split = result.document.assembly.find(
      (step) => step.id === 'split-seams',
    )!
    expect(split.pieceIds.length).toBeGreaterThan(1)
    expect(split.instructions.join(' ')).toMatch(/topstitch along both sides/i)

    const velcro = result.document.bom.find((item) => item.name === 'Velcro strap')!
    expect(velcro.quantity).toBe(2)
    expect(velcro.detail).toContain('One strap on each side panel')

    const laceTabs = result.document.bom.find(
      (item) => item.name === 'Lace-on webbing tabs',
    )!
    expect(laceTabs.quantity % 2).toBe(0)
    expect(laceTabs.detail).toContain('per side panel')
    expect(laceTabs.detail).toContain('50 mm long')
    expect(laceTabs.detail).toContain('25 mm loop')
    expect(laceTabs.detail).toContain('15 mm loop for the lace')
    expect(laceTabs.detail).toMatch(/\d+ mm of webbing/)

    expect(hardware.instructions.join(' ')).toMatch(/Cut each lace tab to 50 mm/)
    expect(hardware.instructions.join(' ')).toContain(
      'tack each lace loop at an L1 mark',
    )
    expect(hardware.instructions.join(' ')).toContain(
      'smaller seam allowance',
    )
    expect(hardware.instructions.join(' ')).toContain('perimeter strip')
    expect(hardware.instructions.join(' ')).toMatch(
      /25 mm loop loses 10 mm to the seam allowance/,
    )
    expect(hardware.instructions.join(' ')).toMatch(/15 mm loop for the lace/)
    expect(hardware.instructions.join(' ')).toContain(
      'camera-side strap with the hook (rough) side up',
    )
    expect(hardware.instructions.join(' ')).toContain(
      'non-camera-side strap with the loop (soft) side down',
    )
    expect(hardware.instructions.join(' ')).toContain(
      'keeps the hook side facing away from clothing',
    )
  })

  it('places lace-tab marks on each split piece that contains a tab', () => {
    const result = build([
      {
        id: 'split',
        kind: 'split-piece',
        points: [
          { x: 50, y: 100 },
          { x: 50, y: 0 },
        ],
      },
      {
        id: 'lace',
        kind: 'lace-on',
        points: [{ x: 25, y: 100 }],
      },
    ])

    const cameraPieces = pieces(result).filter(
      (piece) => piece.group === 'camera',
    )
    const piecesWithLace = cameraPieces.filter((piece) =>
      piece.placements.some((placement) => placement.id === 'L1'),
    )
    const laceMarks = cameraPieces.flatMap((piece) =>
      piece.placements.filter((placement) => placement.id === 'L1'),
    )

    expect(piecesWithLace.length).toBeGreaterThan(1)
    expect(laceMarks.length).toBeGreaterThan(1)
    expect(new Set(laceMarks.map((placement) => placement.point.x)).size).toBeGreaterThan(
      1,
    )
  })

  it('identifies corner notches separately from lace tab marks', () => {
    const result = build([
      {
        id: 'lace',
        kind: 'lace-on',
        points: [{ x: 50, y: 100 }],
      },
    ])
    const main = named(pieces(result), 'Main panel')!
    const far = named(pieces(result), 'Far-side panel')!
    const cornerIds = far.notches
      .filter((notch) => notch.source === 'outline')
      .map((notch) => notch.id)
    const laceIds = main.notches
      .filter((notch) => notch.source === 'lace')
      .map((notch) => notch.id)

    expect(cornerIds).toHaveLength(4)
    expect(cornerIds.every((id) => /^C\d+$/.test(id))).toBe(true)
    expect(new Set(cornerIds).size).toBe(4)
    expect(laceIds.length).toBeGreaterThan(0)
    expect(laceIds.every((id) => /^L\d+$/.test(id))).toBe(true)
  })

  it('centres corner chevrons on the outward angle bisector', () => {
    const far = named(pieces(build()), 'Far-side panel')!
    const corners = far.notches.filter((notch) => notch.source === 'outline')

    expect(corners.length).toBe(4)
    for (const corner of corners) {
      const direction = corner.cornerDirection
      expect(direction).toBeTruthy()
      if (!direction) continue
      // The test panel is a square, so every corner bisector is diagonal.
      expect(Math.abs(Math.abs(direction.x) - Math.abs(direction.y))).toBeLessThan(
        1e-6,
      )
      expect(Math.hypot(direction.x, direction.y)).toBeCloseTo(1, 6)
    }
  })

  it('puts matching perimeter notches on the strip', () => {
    const result = build([
      {
        id: 'zip',
        kind: 'zipper',
        points: [],
        insetMm: 25.4,
        widthMm: 33.3,
      },
    ])
    const strip = named(pieces(result), 'Perimeter strip')!
    const ids = new Set(strip.notches.map((notch) => notch.id))
    expect(ids.size).toBeGreaterThanOrEqual(6)
  })

  it('estimates fabric rectangles by colour for 1524 mm wide fabric', () => {
    const result = buildPatternDocument({
      polygon: square,
      features: [requiredZipper, requiredHydrationPort],
      referenceLine,
      thicknessMm: 30,
      velcroWidthMm: 50.8,
      mirrorSplitsToFarSide: false,
      patternColors: { panel: '#111111', upper: '#222222' },
    })
    if (!result.ok) throw new Error(result.error)

    const fabric = result.document.bom.filter(
      (item) => item.name === 'Fabric estimate',
    )
    expect(fabric.length).toBeGreaterThanOrEqual(2)
    expect(fabric.some((item) => item.color === '#111111')).toBe(true)
    expect(fabric.some((item) => item.color === '#222222')).toBe(true)
    expect(fabric.every((item) => /mm wide × \d+ mm long/.test(item.detail))).toBe(
      true,
    )
    expect(
      fabric.every((item) => /1524 mm wide fabric/.test(item.detail)),
    ).toBe(true)
    expect(result.document.notes.join(' ')).toMatch(
      /assume 1524 mm-wide fabric/,
    )
    expect(result.document.notes.join(' ')).toMatch(
      /arrange them on a table/,
    )
  })

  it('renders BOM and assembly text in imperial when requested', () => {
    const result = buildPatternDocument({
      polygon: square,
      features: [requiredZipper, requiredHydrationPort],
      referenceLine,
      thicknessMm: 30,
      velcroWidthMm: 50.8,
      mirrorSplitsToFarSide: false,
      units: 'imperial',
    })
    if (!result.ok) throw new Error(result.error)

    expect(result.document.bom.every((item) => !/\d mm\b/.test(item.detail))).toBe(
      true,
    )
    const padding = result.document.bom.find(
      (item) => item.name === 'Foam padding',
    )!
    expect(padding.detail).toContain('1/8 in thick')
    expect(
      result.document.assembly
        .flatMap((step) => step.instructions)
        .join(' '),
    ).toContain('3/8 in')
  })

  it('requires a zipper and a hydration port', () => {
    const result = buildPatternDocument({
      polygon: square,
      features: [],
      referenceLine,
      thicknessMm: 30,
      velcroWidthMm: 50.8,
      mirrorSplitsToFarSide: false,
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(/zipper and a hydration port/i)
    }
  })

  it('returns a useful error before the reference line is measured', () => {
    const result = buildPatternDocument({
      polygon: square,
      features: [],
      referenceLine: null,
      thicknessMm: 30,
      velcroWidthMm: 50.8,
      mirrorSplitsToFarSide: false,
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/reference line/i)
  })
})
