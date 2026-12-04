import { describe, expect, it } from 'vitest'
import { EXAMPLE_PROJECT } from '../exampleProject'
import type { BagFeature } from '../model'
import type { Pt } from '../geometry/types'
import type { PatternDocument, PatternPiece } from './types'
import { buildPatternDocument } from './buildPattern'
import {
  PRINTER_MARGIN_MM,
  RASTER_MM,
  TILE_OVERLAP_MM,
  longestEdgeAngle,
  packingAnglesForPiece,
  planPatternPdf,
  printableArea,
  PDF_PAGE_SPECS,
  tileMask,
} from './pdfLayout'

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
    referenceLine,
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
    bagType: 'frame',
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

function buildExample(): PatternDocument {
  const result = buildPatternDocument({
    polygon: EXAMPLE_PROJECT.polygon,
    features: EXAMPLE_PROJECT.features,
    referenceLine: EXAMPLE_PROJECT.referenceLine ?? null,
    thicknessMm: EXAMPLE_PROJECT.thicknessMm,
    velcroWidthMm: EXAMPLE_PROJECT.velcroWidthMm ?? 50.8,
    mirrorSplitsToFarSide: false,
  })
  if (!result.ok) throw new Error(result.error)
  return result.document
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

  it('packs A0 and A1 sheets by colour only when asked to', () => {
    for (const size of ['a0', 'a1'] as const) {
      const plan = planPatternPdf(build(), size, false, true)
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

  it('packs pieces of different colours together by default', () => {
    const first = { ...pieceOfSize('first', 380, 280), color: '#000000' }
    const second = { ...pieceOfSize('second', 380, 280), color: '#ffffff' }
    const doc = documentOf([first, second])

    const packed = planPatternPdf(doc, 'a1')
    expect(packed.totalPages).toBe(1)
    expect(
      new Set(packed.pages[0].tiles.map((tile) => tile.piece.color)).size,
    ).toBe(2)

    const separated = planPatternPdf(doc, 'a1', false, true)
    expect(separated.totalPages).toBe(2)
    expect(
      separated.pages.every(
        (page) =>
          new Set(page.tiles.map((tile) => tile.piece.color)).size === 1,
      ),
    ).toBe(true)
  })

  it('splits an oversized piece so its parts share one sheet', () => {
    const strip = { ...pieceOfSize('S1', 2080, 120), color: '#000000' }
    const plan = planPatternPdf(documentOf([strip]), 'a1')

    expect(plan.totalPages).toBe(1)
    const parts = plan.pages[0].tiles
    expect(parts).toHaveLength(parts[0].cols * parts[0].rows)
    expect(parts[0].cols).toBeGreaterThan(1)
    expect(parts.every((tile) => tile.split && tile.clip)).toBe(true)
    expect(parts.every((tile) => tile.piece.id === 'S1')).toBe(true)
    const byCol = [...parts].sort((a, b) => a.col - b.col)
    for (let i = 0; i < byCol.length - 1; i++) {
      const sharedMm =
        byCol[i].tileX +
        byCol[i].clip!.width -
        byCol[i + 1].tileX
      expect(sharedMm).toBeGreaterThanOrEqual(TILE_OVERLAP_MM - RASTER_MM)
      expect(sharedMm).toBeLessThanOrEqual(TILE_OVERLAP_MM + RASTER_MM)
    }
    const first = parts.find((tile) => tile.col === 0)!
    const last = parts.find((tile) => tile.col === tile.cols - 1)!
    expect(first.hasLeft).toBe(false)
    expect(first.hasRight).toBe(true)
    expect(last.hasLeft).toBe(true)
    expect(last.hasRight).toBe(false)
    expect(
      parts.filter((tile) => tile.col > 0 && tile.col < tile.cols - 1),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ hasLeft: true, hasRight: true }),
      ]),
    )
    // Every part is narrower than the sheet and no two overlap.
    const cells = parts.map((tile) => tile.clip!)
    for (const cell of cells) {
      expect(cell.width).toBeLessThanOrEqual(
        printableArea(PDF_PAGE_SPECS.a1, 'landscape').width + 1e-6,
      )
    }
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const a = cells[i]
        const b = cells[j]
        const overlaps =
          a.left < b.left + b.width &&
          b.left < a.left + a.width &&
          a.top < b.top + b.height &&
          b.top < a.top + a.height
        expect(overlaps).toBe(false)
      }
    }
  })

  it('never needs more sheets with rotation optimisation on', () => {
    for (const size of ['a0', 'a1'] as const) {
      const off = planPatternPdf(build(), size, false)
      const on = planPatternPdf(build(), size, true)
      expect(on.totalPages).toBeLessThanOrEqual(off.totalPages)
    }
  })

  it('is deterministic', () => {
    const first = planPatternPdf(build(), 'a1', true)
    const second = planPatternPdf(build(), 'a1', true)
    const describe = (plan: typeof first) =>
      plan.pages.map((page) =>
        page.tiles.map((tile) => [
          tile.piece.id,
          Math.round((tile.angle ?? 0) * 1000),
          Math.round(tile.originX * 1000),
          Math.round(tile.originY * 1000),
        ]),
      )
    expect(describe(first)).toEqual(describe(second))
  })

  it('never packs one piece on top of another', () => {
    const masksOverlap = (
      a: ReturnType<typeof tileMask>,
      b: ReturnType<typeof tileMask>,
    ): boolean => {
      const ax = Math.round(a.minX / RASTER_MM)
      const ay = Math.round(a.minY / RASTER_MM)
      const bx = Math.round(b.minX / RASTER_MM)
      const by = Math.round(b.minY / RASTER_MM)
      const x0 = Math.max(ax, bx)
      const x1 = Math.min(ax + a.widthCells, bx + b.widthCells)
      const y0 = Math.max(ay, by)
      const y1 = Math.min(ay + a.heightCells, by + b.heightCells)
      if (x0 >= x1 || y0 >= y1) return false

      for (let y = y0; y < y1; y++) {
        const aRow = (y - ay) * a.words
        const bRow = (y - by) * b.words
        for (let x = x0; x < x1; x++) {
          const aCell = x - ax
          if (!(a.bits[aRow + (aCell >>> 5)] & (1 << (aCell & 31)))) continue
          const bCell = x - bx
          if (b.bits[bRow + (bCell >>> 5)] & (1 << (bCell & 31))) {
            return true
          }
        }
      }
      return false
    }

    for (const document of [build(), buildExample()]) {
      for (const size of ['a0', 'a1'] as const) {
        for (const rotation of [false, true]) {
          const plan = planPatternPdf(document, size, rotation)
          for (const page of plan.pages) {
            const masks = page.tiles.map((tile) => ({
              id: tile.piece.id,
              mask: tileMask(tile),
            }))
            for (let i = 0; i < masks.length; i++) {
              for (let j = i + 1; j < masks.length; j++) {
                expect(
                  masksOverlap(masks[i].mask, masks[j].mask),
                  `${masks[i].id} overlaps ${masks[j].id} on ${size} (rotation ${rotation})`,
                ).toBe(false)
              }
            }
          }
        }
      }
    }
  })

  it('nests pieces into curved gaps instead of only around bounding boxes', () => {
    const plan = planPatternPdf(buildExample(), 'a0', true)
    expect(plan.totalPages).toBe(1)

    const boxes = plan.tiles.map((tile) => {
      const mask = tileMask(tile)
      return {
        id: tile.piece.id,
        minX: mask.minX,
        minY: mask.minY,
        maxX: mask.minX + mask.widthCells * RASTER_MM,
        maxY: mask.minY + mask.heightCells * RASTER_MM,
      }
    })
    let overlapping = 0
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]
        const b = boxes[j]
        if (
          a.minX < b.maxX &&
          b.minX < a.maxX &&
          a.minY < b.maxY &&
          b.minY < a.maxY
        ) {
          overlapping++
        }
      }
    }
    // Curved panels interlock, so at least one pair of bounding boxes must
    // overlap; otherwise the packer is still only using boxes.
    expect(overlapping).toBeGreaterThan(0)
  })

  it('keeps every packed piece inside the printable area', () => {
    for (const size of ['a0', 'a1'] as const) {
      const plan = planPatternPdf(build(), size, true)
      for (const tile of plan.tiles) {
        const mask = tileMask(tile)
        expect(mask.minX).toBeGreaterThanOrEqual(tile.page.left - 1e-6)
        expect(mask.minY).toBeGreaterThanOrEqual(tile.page.top - 1e-6)
        expect(mask.minX + mask.widthCells * RASTER_MM).toBeLessThanOrEqual(
          tile.page.right + 1e-6,
        )
        expect(mask.minY + mask.heightCells * RASTER_MM).toBeLessThanOrEqual(
          tile.page.bottom + 1e-6,
        )
      }
    }
  })

  it('keeps pieces upright when rotation optimisation is off', () => {
    const plan = planPatternPdf(build(), 'a1', false)
    expect(plan.tiles.every((tile) => (tile.angle ?? 0) === 0)).toBe(true)
  })

  it('uses landscape automatically when it reduces the tile count', () => {
    const plan = planPatternPdf(build(), 'a4')
    expect(plan.totalPages).toBe(28)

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
    expect(strip).toHaveLength(9)
    expect(strip.every((tile) => tile.cols === 9 && tile.rows === 1)).toBe(true)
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

describe('projector-friendly rotations', () => {
  function slopedPiece(degrees: number): PatternPiece {
    const angle = (degrees * Math.PI) / 180
    const rotate = (x: number, y: number): Pt => ({
      x: x * Math.cos(angle) - y * Math.sin(angle),
      y: x * Math.sin(angle) + y * Math.cos(angle),
    })
    return {
      ...pieceOfSize('sloped', 100, 20),
      cut: [rotate(0, 0), rotate(100, 0), rotate(100, 20), rotate(0, 20)],
    }
  }

  function axisDistance(degrees: number): number {
    const remainder = ((degrees % 90) + 90) % 90
    return Math.min(remainder, 90 - remainder)
  }

  it('finds the longest edge angle', () => {
    expect(longestEdgeAngle(pieceOfSize('wide', 100, 20)) ?? 0).toBeCloseTo(0, 6)
    expect(longestEdgeAngle(slopedPiece(3)) ?? 0).toBeCloseTo(
      (3 * Math.PI) / 180,
      6,
    )
  })

  it('offers the longest edge exactly horizontal before anything else', () => {
    const piece = slopedPiece(3)
    const angles = packingAnglesForPiece(piece, true)
    const longest = longestEdgeAngle(piece)!
    const firstDegrees = ((longest + angles[0]) * 180) / Math.PI
    expect(axisDistance(firstDegrees)).toBeCloseTo(0, 6)
  })

  it('avoids near-axis rotations that are not actually axis-aligned', () => {
    const piece = slopedPiece(3)
    const longest = longestEdgeAngle(piece)!
    for (const angle of packingAnglesForPiece(piece, true)) {
      const degrees = ((longest + angle) * 180) / Math.PI
      const distance = axisDistance(degrees)
      expect(distance <= 0.2 || distance >= 6).toBe(true)
    }
  })

  it('keeps only 0 when rotation optimisation is off', () => {
    expect(packingAnglesForPiece(slopedPiece(3), false)).toEqual([0])
  })
})
