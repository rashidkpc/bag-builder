import { describe, expect, it } from 'vitest'
import type { BagFeature } from '../model'
import type { Pt } from '../geometry/types'
import { buildTopTubePatternDocument } from './buildTopTubePattern'
import type { PatternPiece } from './types'

const square: Pt[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

const referenceLine = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 }
const thicknessMm = 50
const velcroWidthMm = 38

const zipper: BagFeature = {
  id: 'zipper',
  kind: 'perimeter-zipper',
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ],
  widthMm: 33.3,
}

const velcro: BagFeature = {
  id: 'velcro',
  kind: 'velcro-strap',
  points: [{ x: 50, y: 100 }],
  widthMm: 38,
}

function build(features: BagFeature[] = [zipper, velcro]) {
  return buildTopTubePatternDocument({
    polygon: square,
    features,
    referenceLine,
    thicknessMm,
    velcroWidthMm,
  })
}

function pieces(features?: BagFeature[]): PatternPiece[] {
  const result = build(features)
  if (!result.ok) throw new Error(result.error)
  return result.document.pieces
}

function named(list: PatternPiece[], name: string): PatternPiece | undefined {
  return list.find((piece) => piece.name === name)
}

describe('buildTopTubePatternDocument', () => {
  it('builds whole side panels and a three-piece gusset', () => {
    const list = pieces()
    expect(list.map((piece) => piece.name)).toEqual([
      'Camera-side panel',
      'Far-side panel',
      'Zip panel strip (camera side)',
      'Zip panel strip (far side)',
      'Bottom panel strip',
    ])

    const camera = named(list, 'Camera-side panel')!
    expect(camera.dimensions.cutWidthMm).toBeCloseTo(520, 6)
    expect(camera.dimensions.cutHeightMm).toBeCloseTo(520, 6)
    expect(camera.group).toBe('camera')

    const zip = named(list, 'Zip panel strip (camera side)')!
    expect(zip.dimensions.cutWidthMm).toBeCloseTo(520, 6)
    expect(zip.dimensions.cutHeightMm).toBeCloseTo(45, 6)
    expect(zip.quantity).toBe(1)
    expect(zip.specialSeams.some((seam) => seam.kind === 'zipper')).toBe(true)

    const bottom = named(list, 'Bottom panel strip')!
    expect(bottom.dimensions.cutWidthMm).toBeCloseTo(1520, 6)
    expect(bottom.dimensions.cutHeightMm).toBeCloseTo(70, 6)
    expect(bottom.group).toBe('strip')
  })

  it('mirrors the far-side panel', () => {
    const far = named(pieces(), 'Far-side panel')!
    expect(far.mirrored).toBe(true)
    expect(far.notes.join(' ')).toMatch(/Mirror-reversed/)
  })

  it('lists the zipper, binding and velcro without frame-bag padding', () => {
    const result = build()
    if (!result.ok) throw new Error(result.error)
    const bom = result.document.bom

    expect(bom.some((item) => item.name === 'Foam padding')).toBe(false)
    expect(
      bom.some((item) => item.name === 'Inner perimeter strip'),
    ).toBe(false)

    const zipperItem = bom.find((item) => item.name === 'Zipper')!
    expect(zipperItem.detail).toContain('500 mm opening')
    expect(zipperItem.detail).toContain('33 mm tape')

    const binding = bom.find((item) => item.name === 'Edge binding')!
    expect(binding.detail).toContain('4100 mm')

    const velcroItem = bom.find((item) => item.name === 'Velcro strap')!
    expect(velcroItem.quantity).toBe(2)
    expect(velcroItem.detail).toContain('38 mm wide')
  })

  it('builds the top tube assembly order', () => {
    const result = build()
    if (!result.ok) throw new Error(result.error)
    const ids = result.document.assembly.map((step) => step.id)
    expect(ids).toContain('zip-panel')
    expect(ids).toContain('gusset-loop')
    expect(ids).toContain('hardware')
    expect(ids).toContain('join-camera')
    expect(ids).toContain('join-far')
    expect(ids).toContain('bind')
    expect(ids).not.toContain('garage')
    expect(ids).not.toContain('strip')

    const gusset = result.document.assembly.find(
      (step) => step.id === 'gusset-loop',
    )!
    expect(gusset.diagram).toBe('gusset')
    expect(gusset.pieceIds).toHaveLength(3)

    const hardware = result.document.assembly.find(
      (step) => step.id === 'hardware',
    )!
    expect(hardware.instructions[0]).toContain(
      'All velcro and lace tabs will sit on the good side of the fabric, pointing inward.',
    )
    expect(hardware.instructions[0]).toContain(
      'nothing that extends beyond the edges of the fabric',
    )
    expect(hardware.instructions.join(' ')).toContain(
      'camera-side strap with the hook (rough) side up',
    )
    expect(hardware.instructions.join(' ')).toContain(
      'non-camera-side strap with the loop (soft) side down',
    )
    expect(hardware.instructions.join(' ')).toContain(
      'keeps the hook side facing away from clothing',
    )

    const mark = result.document.assembly.find((step) => step.id === 'mark')!
    expect(mark.instructions.join(' ')).toContain(
      'On the bad side of both side panels',
    )
    expect(mark.instructions.join(' ')).not.toContain('good side')

    expect(result.document.notes.join(' ')).toMatch(/zipper is on the gusset/i)
    expect(result.document.notes.join(' ')).toMatch(/single-layer/i)
  })

  it('requires a perimeter zipper', () => {
    const result = build([velcro])
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toMatch(/perimeter zipper/i)
  })

  it('does not include unsupported feature pieces', () => {
    const list = pieces([
      zipper,
      velcro,
      { id: 'lace', kind: 'lace-on', points: [{ x: 25, y: 100 }] },
      { id: 'port', kind: 'hydration-port', points: [{ x: 100, y: 50 }] },
    ])
    expect(list.some((piece) => piece.name.includes('Garage'))).toBe(false)
    expect(list.some((piece) => piece.name.includes('Zipper end'))).toBe(false)
  })
})

describe('buildTopTubePatternDocument on a wedge outline', () => {
  const wedge: Pt[] = [
    { x: 0, y: 40 },
    { x: 120, y: 10 },
    { x: 180, y: 50 },
    { x: 30, y: 80 },
  ]

  it('builds a zip panel over the top and one side', () => {
    const result = buildTopTubePatternDocument({
      polygon: wedge,
      features: [
        {
          id: 'zip',
          kind: 'perimeter-zipper',
          points: [
            { x: 0, y: 40 },
            { x: 180, y: 50 },
          ],
          widthMm: 33.3,
        },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 575 },
      thicknessMm: 50,
      velcroWidthMm: 38,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.document.pieces).toHaveLength(5)
    expect(result.document.notes.join(' ')).toMatch(/2 continuous sides/)
  })
})

describe('top tube zipper garage pattern', () => {
  const garage: BagFeature = {
    id: 'garage',
    kind: 'perimeter-zipper-garage',
    points: [{ x: 100, y: 0 }],
    garageEnd: 'end',
    garageLengthMm: 40,
  }

  it('adds a 40 mm garage piece and an assembly step', () => {
    const result = build([zipper, garage])
    if (!result.ok) throw new Error(result.error)

    const piece = result.document.pieces.find(
      (item) => item.name === 'Zipper garage',
    )!
    expect(piece.group).toBe('garage')
    expect(piece.dimensions.cutWidthMm).toBeCloseTo(60, 6)
    expect(piece.dimensions.cutHeightMm).toBeCloseTo(53.3, 6)
    expect(piece.specialSeams.some((seam) => seam.kind === 'free-edge')).toBe(
      true,
    )

    const ids = result.document.assembly.map((step) => step.id)
    expect(ids.indexOf('garage')).toBe(ids.indexOf('gusset-loop') - 1)
    expect(result.document.assembly.find((step) => step.id === 'garage')?.diagram)
      .toBe('garage-flap')
  })
})

describe('top tube zipper pull tab pattern', () => {
  const pullTab: BagFeature = {
    id: 'pull',
    kind: 'perimeter-zipper-pull',
    points: [{ x: 100, y: 0 }],
    widthMm: 20,
    pullEnd: 'start',
  }

  it('lists webbing and a pull-tab assembly step without a cut piece', () => {
    const result = build([zipper, pullTab])
    if (!result.ok) throw new Error(result.error)

    expect(
      result.document.pieces.some((piece) => piece.name.includes('Pull')),
    ).toBe(false)

    const bom = result.document.bom.find(
      (item) => item.name === 'Zipper pull tab',
    )!
    expect(bom.detail).toContain('50 mm long × 20 mm wide')
    expect(bom.detail).toContain('folded in half to a 15 mm tab')
    expect(bom.detail).toContain('start end of the zipper')

    const ids = result.document.assembly.map((step) => step.id)
    expect(ids.indexOf('pull-tab')).toBe(ids.indexOf('gusset-loop') - 1)
    expect(
      result.document.assembly.find((step) => step.id === 'pull-tab')?.bomItems,
    ).toEqual(['Zipper pull tab'])
  })
})
