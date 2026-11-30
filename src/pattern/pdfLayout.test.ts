import { describe, expect, it } from 'vitest'
import type { BagFeature } from '../model'
import type { Pt } from '../geometry/types'
import type { PatternDocument, PatternPiece } from './types'
import { buildPatternDocument } from './buildPattern'
import {
  PRINTER_MARGIN_MM,
  TILE_OVERLAP_MM,
  planPatternPdf,
  printableArea,
  PDF_PAGE_SPECS,
} from './pdfLayout'

const square: Pt[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

const calibration = { edge: 0, lengthMm: 500 }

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

function build(features: BagFeature[] = []) {
  const hasZipper = features.some((feature) => feature.kind === 'zipper')
  const hasHydrationPort = features.some(
    (feature) => feature.kind === 'hydration-port',
  )
  const result = buildPatternDocument({
    polygon: square,
    features: [
      ...(hasZipper ? [] : [requiredZipper]),
      ...(hasHydrationPort ? [] : [requiredHydrationPort]),
      ...features,
    ],
    calibration,
    thicknessMm: 30,
    velcroWidthMm: 50.8,
    mirrorSplitsToFarSide: false,
  })
  if (!result.ok) throw new Error(result.error)
  return result.document
}

function pieceOfSize(id: string, width: number, height: number): PatternPiece {
  return {
    id,
    name: id,
    group: 'camera',
    quantity: 1,
    material: 'Fabric',
    cut: [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ],
    seam: [
      { x: 5, y: 5 },
      { x: width - 5, y: 5 },
      { x: width - 5, y: height - 5 },
      { x: 5, y: height - 5 },
    ],
    notches: [],
    placements: [],
    specialSeams: [],
    mirrored: false,
    notes: [],
    dimensions: { cutWidthMm: width, cutHeightMm: height },
  }
}

function documentOf(pieces: PatternPiece[]): PatternDocument {
  return {
    pieces,
    bom: [],
    construction: [],
    assembly: [],
    notes: [],
    seamAllowanceMm: 10,
    thicknessMm: 30,
    mirrorSplitsToFarSide: false,
    zipper: null,
  }
}

describe('PDF pattern layout', () => {
  it('uses a printer-safe margin and a header/footer inside the page', () => {
    const a4 = printableArea(PDF_PAGE_SPECS.a4)
    expect(a4.left).toBe(PRINTER_MARGIN_MM)
    expect(a4.right).toBe(200)
    expect(a4.width).toBe(190)
    expect(a4.top).toBe(26)
    expect(a4.bottom).toBe(276)
    expect(a4.height).toBe(250)

    const landscape = printableArea(PDF_PAGE_SPECS.a4, 'landscape')
    expect(landscape.width).toBe(277)
    expect(landscape.height).toBe(163)
    expect(landscape.orientation).toBe('landscape')

    const letter = printableArea(PDF_PAGE_SPECS.letter)
    expect(letter.left).toBe(PRINTER_MARGIN_MM)
    expect(letter.right).toBeCloseTo(205.9, 6)
    expect(letter.width).toBeCloseTo(195.9, 6)
  })

  it('packs A0 and A1 sheets by colour', () => {
    for (const size of ['a0', 'a1'] as const) {
      const plan = planPatternPdf(build(), size)
      expect(plan.totalPages).toBeGreaterThan(0)
      expect(plan.pages).toHaveLength(plan.totalPages)
      for (const page of plan.pages) {
        const colors = new Set(
          page.tiles.map((tile) => tile.piece.color ?? '#6b7280'),
        )
        expect(colors.size).toBe(1)
      }
      expect(plan.pages.some((page) => page.tiles.length > 1)).toBe(true)
    }
  })

  it('uses rotation optimization only when requested', () => {
    const first = { ...pieceOfSize('first', 380, 280), color: '#000000' }
    const second = { ...pieceOfSize('second', 280, 380), color: '#000000' }
    const doc = documentOf([first, second])

    expect(planPatternPdf(doc, 'a1', false).totalPages).toBe(2)
    expect(planPatternPdf(doc, 'a1', true).totalPages).toBe(1)
  })

  it('uses landscape automatically when it reduces the tile count', () => {
    const plan = planPatternPdf(build(), 'a4')
    expect(plan.totalPages).toBe(27)

    const main = plan.tiles.filter((tile) => tile.piece.id === 'A1')
    expect(main).toHaveLength(8)
    expect(main.every((tile) => tile.cols === 2 && tile.rows === 4)).toBe(true)
    expect(main.every((tile) => tile.page.orientation === 'landscape')).toBe(
      true,
    )
    expect(main[0].hasRight).toBe(true)
    expect(main[0].hasBelow).toBe(true)
    expect(main[0].hasLeft).toBe(false)
    expect(main[7].hasRight).toBe(false)
    expect(main[7].hasBelow).toBe(false)
    expect(main[1].tileX - main[0].tileX).toBeCloseTo(
      printableArea(PDF_PAGE_SPECS.a4, 'landscape').width - TILE_OVERLAP_MM,
      6,
    )
    expect(main[2].tileY - main[0].tileY).toBeCloseTo(
      printableArea(PDF_PAGE_SPECS.a4, 'landscape').height - TILE_OVERLAP_MM,
      6,
    )
  })

  it('tiles the long perimeter strip across fewer landscape pages', () => {
    const plan = planPatternPdf(build(), 'a4')
    const strip = plan.tiles.filter((tile) => tile.piece.id === 'S1')
    expect(strip).toHaveLength(8)
    expect(strip.every((tile) => tile.cols === 8 && tile.rows === 1)).toBe(true)
    expect(strip.every((tile) => tile.page.orientation === 'landscape')).toBe(
      true,
    )
  })

  it('keeps small pieces on one page and uses Letter dimensions', () => {
    const plan = planPatternPdf(
      build([
        {
          id: 'zip',
          kind: 'zipper',
          points: [],
          insetMm: 25.4,
          widthMm: 33.3,
        },
      ]),
      'letter',
    )

    const tab = plan.tiles.filter((tile) => tile.piece.id === 'F1')
    expect(tab).toHaveLength(1)
    expect(tab[0].cols).toBe(1)
    expect(tab[0].rows).toBe(1)
    expect(tab[0].hasLeft || tab[0].hasRight).toBe(false)
    expect(tab[0].hasAbove || tab[0].hasBelow).toBe(false)
    expect(plan.spec.id).toBe('letter')
    expect(plan.spec.widthMm).toBeCloseTo(215.9, 6)
    expect(plan.spec.heightMm).toBeCloseTo(279.4, 6)
  })

  it('does not let long velcro placement guides inflate the page count', () => {
    const plan = planPatternPdf(
      build([
        {
          id: 'velcro',
          kind: 'velcro-strap',
          points: [{ x: 75, y: 0 }],
          widthMm: 50.8,
        },
      ]),
      'a4',
    )

    const main = plan.tiles.filter((tile) => tile.piece.id === 'A1')
    expect(main).toHaveLength(8)
  })

  it('chooses landscape for wide pieces and portrait for tall pieces', () => {
    const plan = planPatternPdf(
      documentOf([
        pieceOfSize('wide', 200, 50),
        pieceOfSize('tall', 50, 200),
      ]),
      'a4',
    )

    const wide = plan.tiles.filter((tile) => tile.piece.id === 'wide')
    expect(wide).toHaveLength(1)
    expect(wide[0].page.orientation).toBe('landscape')

    const tall = plan.tiles.filter((tile) => tile.piece.id === 'tall')
    expect(tall).toHaveLength(1)
    expect(tall[0].page.orientation).toBe('portrait')
  })

  it('numbers every page consecutively', () => {
    const plan = planPatternPdf(build(), 'a4')
    expect(plan.tiles.map((tile) => tile.pageNumber)).toEqual(
      Array.from({ length: plan.totalPages }, (_, index) => index + 1),
    )
  })
})
