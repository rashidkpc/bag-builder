import type { Pt } from '../geometry/types'
import { boundsOf } from './dimensions'
import type { PatternDocument, PatternPiece } from './types'

export type PdfPageSize = 'a4' | 'letter'
export type PdfOrientation = 'portrait' | 'landscape'

export interface PdfPageSpec {
  id: PdfPageSize
  label: string
  widthMm: number
  heightMm: number
}

export const PDF_PAGE_SPECS: Record<PdfPageSize, PdfPageSpec> = {
  a4: { id: 'a4', label: 'A4', widthMm: 210, heightMm: 297 },
  letter: { id: 'letter', label: 'US Letter', widthMm: 215.9, heightMm: 279.4 },
}

/** Safe margin for consumer printers. */
export const PRINTER_MARGIN_MM = 10
/** Adjacent tiles share this much pattern so pages can be taped together. */
export const TILE_OVERLAP_MM = 10
/** Header and footer bands live inside the printer margin. */
export const HEADER_MM = 16
export const FOOTER_MM = 11
/** Printed scale check. */
export const SCALE_BAR_MM = 50
/** Extra breathing room for notch labels and placement marks. */
const PRINT_PADDING_MM = 12

export interface PdfPageLayout {
  orientation: PdfOrientation
  pageWidthMm: number
  pageHeightMm: number
  left: number
  top: number
  width: number
  height: number
  right: number
  bottom: number
}

export interface PatternPdfTile {
  piece: PatternPiece
  page: PdfPageLayout
  pageNumber: number
  cols: number
  rows: number
  col: number
  row: number
  /** Top-left of the visible pattern region, in piece millimetres. */
  tileX: number
  tileY: number
  /** Offset from piece millimetres to page millimetres. */
  originX: number
  originY: number
  hasLeft: boolean
  hasRight: boolean
  hasAbove: boolean
  hasBelow: boolean
}

export interface PatternPdfPlan {
  spec: PdfPageSpec
  tiles: PatternPdfTile[]
  totalPages: number
}

export function printableArea(
  spec: PdfPageSpec,
  orientation: PdfOrientation = 'portrait',
): PdfPageLayout {
  const pageWidthMm =
    orientation === 'portrait' ? spec.widthMm : spec.heightMm
  const pageHeightMm =
    orientation === 'portrait' ? spec.heightMm : spec.widthMm
  const left = PRINTER_MARGIN_MM
  const top = PRINTER_MARGIN_MM + HEADER_MM
  const right = pageWidthMm - PRINTER_MARGIN_MM
  const bottom = pageHeightMm - PRINTER_MARGIN_MM - FOOTER_MM
  return {
    orientation,
    pageWidthMm,
    pageHeightMm,
    left,
    top,
    width: right - left,
    height: bottom - top,
    right,
    bottom,
  }
}

function pointsForPiece(piece: PatternPiece): Pt[] {
  const points: Pt[] = [
    ...piece.cut,
    ...piece.seam,
    ...piece.notches.map((notch) => notch.point),
  ]
  for (const placement of piece.placements) {
    // Placement footprints can extend a long way from the panel (for example a
    // 150 mm velcro strap). They are reference marks, not cut geometry, so they
    // should not inflate the tiled page count.
    points.push(placement.point)
  }
  for (const seam of piece.specialSeams) {
    points.push(seam.a, seam.b)
  }
  return points
}

function printBounds(piece: PatternPiece) {
  const bounds = boundsOf(pointsForPiece(piece))
  return {
    minX: bounds.minX - PRINT_PADDING_MM,
    minY: bounds.minY - PRINT_PADDING_MM,
    maxX: bounds.maxX + PRINT_PADDING_MM,
    maxY: bounds.maxY + PRINT_PADDING_MM,
    width: bounds.width + PRINT_PADDING_MM * 2,
    height: bounds.height + PRINT_PADDING_MM * 2,
  }
}

function tileCount(size: number, content: number): number {
  if (size <= content) return 1
  const step = Math.max(1, content - TILE_OVERLAP_MM)
  return Math.max(1, Math.ceil((size - TILE_OVERLAP_MM) / step))
}

function aspectPenalty(
  layout: PdfPageLayout,
  bounds: { width: number; height: number },
): number {
  const pageAspect = layout.width / layout.height
  const pieceAspect = bounds.width / Math.max(bounds.height, 0.001)
  return Math.abs(Math.log(pageAspect / pieceAspect))
}

/**
 * Choose the orientation that needs fewer pages. If both need the same number,
 * use the closer page/piece aspect ratio so small pieces get less dead space.
 */
function chooseOrientation(
  spec: PdfPageSpec,
  bounds: { width: number; height: number },
) {
  const portrait = printableArea(spec, 'portrait')
  const landscape = printableArea(spec, 'landscape')

  const portraitCols = tileCount(bounds.width, portrait.width)
  const portraitRows = tileCount(bounds.height, portrait.height)
  const landscapeCols = tileCount(bounds.width, landscape.width)
  const landscapeRows = tileCount(bounds.height, landscape.height)

  const portraitPages = portraitCols * portraitRows
  const landscapePages = landscapeCols * landscapeRows

  if (portraitPages !== landscapePages) {
    return portraitPages < landscapePages
      ? {
          layout: portrait,
          cols: portraitCols,
          rows: portraitRows,
        }
      : {
          layout: landscape,
          cols: landscapeCols,
          rows: landscapeRows,
        }
  }

  return aspectPenalty(portrait, bounds) <= aspectPenalty(landscape, bounds)
    ? { layout: portrait, cols: portraitCols, rows: portraitRows }
    : { layout: landscape, cols: landscapeCols, rows: landscapeRows }
}

/**
 * Split every pattern piece into printable page tiles. Each piece independently
 * chooses portrait or landscape to minimise the number of pages. Pieces that fit
 * on one page are centred; larger pieces are split with a 10 mm overlap.
 */
export function planPatternPdf(
  document: PatternDocument,
  pageSize: PdfPageSize,
): PatternPdfPlan {
  const spec = PDF_PAGE_SPECS[pageSize]
  const tiles: PatternPdfTile[] = []

  for (const piece of document.pieces) {
    const bounds = printBounds(piece)
    const { layout, cols, rows } = chooseOrientation(spec, bounds)
    const stepX = Math.max(1, layout.width - TILE_OVERLAP_MM)
    const stepY = Math.max(1, layout.height - TILE_OVERLAP_MM)

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const tileX =
          cols === 1
            ? bounds.minX - (layout.width - bounds.width) / 2
            : bounds.minX + col * stepX
        const tileY =
          rows === 1
            ? bounds.minY - (layout.height - bounds.height) / 2
            : bounds.minY + row * stepY
        tiles.push({
          piece,
          page: layout,
          pageNumber: 0,
          cols,
          rows,
          col,
          row,
          tileX,
          tileY,
          originX: layout.left - tileX,
          originY: layout.top - tileY,
          hasLeft: col > 0,
          hasRight: col < cols - 1,
          hasAbove: row > 0,
          hasBelow: row < rows - 1,
        })
      }
    }
  }

  tiles.forEach((tile, index) => {
    tile.pageNumber = index + 1
  })

  return { spec, tiles, totalPages: tiles.length }
}
