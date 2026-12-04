import type { Pt } from '../geometry/types'
import { boundsOf } from './dimensions'
import type { PatternDocument, PatternPiece } from './types'

export type PdfPageSize = 'a0' | 'a1' | 'a4' | 'letter'
export type PdfOrientation = 'portrait' | 'landscape'

export interface PdfPageSpec {
  id: PdfPageSize
  label: string
  widthMm: number
  heightMm: number
}

export const PDF_PAGE_SPECS: Record<PdfPageSize, PdfPageSpec> = {
  a0: { id: 'a0', label: 'A0', widthMm: 841, heightMm: 1189 },
  a1: { id: 'a1', label: 'A1', widthMm: 594, heightMm: 841 },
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
  /** Page rectangle a split part is clipped to, so parts stay in their cell. */
  clip?: { left: number; top: number; width: number; height: number }
  /** True when the piece was cut into parts to fit a packed sheet. */
  split?: boolean
  /** Rotation applied to the piece geometry, in radians. */
  angle?: number
}

export interface PatternPdfPage {
  pageNumber: number
  layout: PdfPageLayout
  tiles: PatternPdfTile[]
}

export interface PatternPdfPlan {
  spec: PdfPageSpec
  pages: PatternPdfPage[]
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
 * Split one piece into printable tiles. Each tile becomes its own page. Pieces
 * that fit on one page are centred; larger pieces are split with a 10 mm
 * overlap.
 */
function tiledPieceTiles(piece: PatternPiece, spec: PdfPageSpec): PatternPdfTile[] {
  const bounds = printBounds(piece)
  const { layout, cols, rows } = chooseOrientation(spec, bounds)
  const stepX = Math.max(1, layout.width - TILE_OVERLAP_MM)
  const stepY = Math.max(1, layout.height - TILE_OVERLAP_MM)
  const tiles: PatternPdfTile[] = []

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
  return tiles
}

function planTiledPdf(document: PatternDocument, spec: PdfPageSpec): PatternPdfPlan {
  const tiles = document.pieces.flatMap((piece) => tiledPieceTiles(piece, spec))
  const pages: PatternPdfPage[] = tiles.map((tile, index) => {
    tile.pageNumber = index + 1
    return { pageNumber: index + 1, layout: tile.page, tiles: [tile] }
  })
  return { spec, pages, tiles, totalPages: pages.length }
}

/* ------------------------------------------------------------------ *
 * A0/A1 packing
 *
 * Pieces are packed by their real outline on a coarse raster grid, so a
 * curved panel can nest into the empty corners of its neighbours instead of
 * being boxed into its bounding rectangle. The grid doubles as the collision
 * structure: a cell is either free or taken, so overlapping placements are
 * impossible.
 * ------------------------------------------------------------------ */

/** Raster resolution for packed sheets, in millimetres. */
export const RASTER_MM = 2
/** Angles tried when rotation optimisation is on. */
const ROTATION_STEP_DEG = 15
/**
 * A long edge within this many degrees of horizontal or vertical, but not
 * exactly on it, reads as a fuzzy sloping line on a 1080p projector.
 */
const NEAR_AXIS_AVOID_DEG = 6
/** Rotations within this tolerance count as exactly axis-aligned. */
const AXIS_EPSILON_DEG = 0.2
/** Clearance kept around each piece for notch labels and marks. */
const MASK_MARGIN_CELLS = 2

interface RasterMask {
  bits: Uint32Array
  words: number
  widthCells: number
  heightCells: number
  /** Piece-space position of cell (0, 0). */
  minX: number
  minY: number
}

interface MaskCacheEntry {
  raw: RasterMask
  dilated: RasterMask
  area: number
}

interface PackVariant {
  angle: number
  mask: RasterMask
}

interface PackUnit {
  piece: PatternPiece
  variants: PackVariant[]
  area: number
  /** Visible window in piece millimetres when a piece is cut into parts. */
  window?: {
    x: number
    y: number
    width: number
    height: number
    cols: number
    rows: number
    col: number
    row: number
  }
}

function wordsFor(cells: number): number {
  return Math.max(1, Math.ceil(cells / 32))
}

function setBit(mask: RasterMask, row: number, cell: number) {
  mask.bits[row * mask.words + (cell >>> 5)] |= 1 << (cell & 31)
}

function countBits(mask: RasterMask): number {
  let total = 0
  for (let i = 0; i < mask.bits.length; i++) {
    let value = mask.bits[i]
    while (value !== 0) {
      value &= value - 1
      total++
    }
  }
  return total
}

/** Fill the outline of a rotated piece onto the packing raster. */
function rasterizePiece(piece: PatternPiece, angle: number): RasterMask {
  const points = (piece.cut.length >= 3 ? piece.cut : piece.seam).map(
    (point) => ({
      x: point.x * Math.cos(angle) - point.y * Math.sin(angle),
      y: point.x * Math.sin(angle) + point.y * Math.cos(angle),
    }),
  )

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }

  const originX = Math.floor(minX / RASTER_MM) * RASTER_MM
  const originY = Math.floor(minY / RASTER_MM) * RASTER_MM
  const widthCells = Math.max(1, Math.ceil((maxX - originX) / RASTER_MM))
  const heightCells = Math.max(1, Math.ceil((maxY - originY) / RASTER_MM))
  const mask: RasterMask = {
    bits: new Uint32Array(wordsFor(widthCells) * heightCells),
    words: wordsFor(widthCells),
    widthCells,
    heightCells,
    minX: originX,
    minY: originY,
  }

  for (let row = 0; row < heightCells; row++) {
    const y = originY + (row + 0.5) * RASTER_MM
    const crossings: number[] = []
    for (let i = 0; i < points.length; i++) {
      const a = points[i]
      const b = points[(i + 1) % points.length]
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
        crossings.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y))
      }
    }
    crossings.sort((a, b) => a - b)
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const start = Math.max(
        0,
        Math.ceil((crossings[i] - originX) / RASTER_MM - 0.5),
      )
      const end = Math.min(
        widthCells - 1,
        Math.floor((crossings[i + 1] - originX) / RASTER_MM - 0.5),
      )
      for (let cell = start; cell <= end; cell++) setBit(mask, row, cell)
    }
  }

  return mask
}

/** Grow a mask by whole cells so labels and marks keep clear of neighbours. */
function dilateMask(mask: RasterMask, radius: number): RasterMask {
  if (radius <= 0) return mask
  const widthCells = mask.widthCells + radius * 2
  const heightCells = mask.heightCells + radius * 2
  const words = wordsFor(widthCells)
  const bits = new Uint32Array(words * heightCells)

  for (let sourceRow = 0; sourceRow < mask.heightCells; sourceRow++) {
    const sourceBase = sourceRow * mask.words
    for (let dy = -radius; dy <= radius; dy++) {
      const targetRow = sourceRow + dy + radius
      if (targetRow < 0 || targetRow >= heightCells) continue
      const targetBase = targetRow * words
      for (let word = 0; word < mask.words; word++) {
        const value = mask.bits[sourceBase + word]
        if (value === 0) continue
        for (let dx = -radius; dx <= radius; dx++) {
          const shift = radius + dx
          const bitShift = shift & 31
          const wordShift = shift >>> 5
          const high = bitShift === 0 ? value : value << bitShift
          const low = bitShift === 0 ? 0 : value >>> (32 - bitShift)
          const index = targetBase + word + wordShift
          if (index < targetBase + words) bits[index] |= high
          if (low !== 0 && index + 1 < targetBase + words) {
            bits[index + 1] |= low
          }
        }
      }
    }
  }

  return {
    bits,
    words,
    widthCells,
    heightCells,
    minX: mask.minX - radius * RASTER_MM,
    minY: mask.minY - radius * RASTER_MM,
  }
}

/** Cut a window out of a mask, used when a piece is split into parts. */
function cropMask(
  mask: RasterMask,
  x: number,
  y: number,
  width: number,
  height: number,
): RasterMask | null {
  const startCol = Math.max(0, Math.floor((x - mask.minX) / RASTER_MM))
  const endCol = Math.min(
    mask.widthCells,
    Math.ceil((x + width - mask.minX) / RASTER_MM),
  )
  const startRow = Math.max(0, Math.floor((y - mask.minY) / RASTER_MM))
  const endRow = Math.min(
    mask.heightCells,
    Math.ceil((y + height - mask.minY) / RASTER_MM),
  )
  if (endCol <= startCol || endRow <= startRow) return null

  const widthCells = endCol - startCol
  const heightCells = endRow - startRow
  const cropped: RasterMask = {
    bits: new Uint32Array(wordsFor(widthCells) * heightCells),
    words: wordsFor(widthCells),
    widthCells,
    heightCells,
    minX: mask.minX + startCol * RASTER_MM,
    minY: mask.minY + startRow * RASTER_MM,
  }
  let empty = true
  for (let row = 0; row < heightCells; row++) {
    for (let cell = 0; cell < widthCells; cell++) {
      const source = (startRow + row) * mask.words + ((startCol + cell) >>> 5)
      if (mask.bits[source] & (1 << ((startCol + cell) & 31))) {
        setBit(cropped, row, cell)
        empty = false
      }
    }
  }
  return empty ? null : cropped
}

function maskForPiece(
  piece: PatternPiece,
  angle: number,
  cache: Map<string, MaskCacheEntry>,
): MaskCacheEntry {
  const key = `${piece.id}|${angle}`
  const cached = cache.get(key)
  if (cached) return cached
  const raw = rasterizePiece(piece, angle)
  const entry: MaskCacheEntry = {
    raw,
    dilated: dilateMask(raw, MASK_MARGIN_CELLS),
    area: countBits(raw),
  }
  cache.set(key, entry)
  return entry
}

function outlinePoints(piece: PatternPiece): Pt[] {
  return piece.cut.length >= 3 ? piece.cut : piece.seam
}

/** Angle of the piece's longest outline edge, in radians. */
export function longestEdgeAngle(piece: PatternPiece): number | null {
  const points = outlinePoints(piece)
  if (points.length < 2) return null
  let longest = 0
  let angle: number | null = null
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length > longest) {
      longest = length
      angle = Math.atan2(b.y - a.y, b.x - a.x)
    }
  }
  return angle
}

function normalizeAngle(angle: number): number {
  const twoPi = Math.PI * 2
  return ((angle % twoPi) + twoPi) % twoPi
}

function distanceToAxisDegrees(degrees: number): number {
  const remainder = ((degrees % 90) + 90) % 90
  return Math.min(remainder, 90 - remainder)
}

/**
 * Projector-friendly angles for one piece. The longest edge is offered exactly
 * horizontal first, then exactly vertical, then a coarse grid. Grid rotations
 * that would leave the longest edge very slightly off horizontal or vertical
 * are dropped, because those lines shimmer on a 1080p projector.
 */
export function packingAnglesForPiece(
  piece: PatternPiece,
  allowRotation: boolean,
): number[] {
  if (!allowRotation) return [0]

  const longest = longestEdgeAngle(piece)
  const aligned = longest != null ? normalizeAngle(-longest) : null
  const angles: number[] = []
  const seen = new Set<string>()
  const add = (angle: number) => {
    const normalized = normalizeAngle(angle)
    if (longest != null) {
      const longestDegrees =
        ((longest + normalized) * 180) / Math.PI
      const axisDistance = distanceToAxisDegrees(longestDegrees)
      if (
        axisDistance > AXIS_EPSILON_DEG &&
        axisDistance < NEAR_AXIS_AVOID_DEG
      ) {
        return
      }
    }
    const key = normalized.toFixed(6)
    if (seen.has(key)) return
    seen.add(key)
    angles.push(normalized)
  }

  // Prefer the longest edge exactly horizontal; vertical is the fallback for
  // packing when horizontal does not fit as well.
  if (aligned != null) {
    add(aligned)
    add(aligned + Math.PI / 2)
  }
  for (let degrees = 0; degrees < 360; degrees += ROTATION_STEP_DEG) {
    add((degrees * Math.PI) / 180)
  }
  return angles.length > 0 ? angles : [0]
}

/**
 * Turn one piece into packable units. Pieces that fit the sheet become a
 * single unit with one variant per allowed angle; pieces that are larger than
 * the sheet are cut into an axis-aligned grid of parts.
 */
function unitsForPiece(
  piece: PatternPiece,
  layout: PdfPageLayout,
  allowRotation: boolean,
  cache: Map<string, MaskCacheEntry>,
): PackUnit[] {
  const cols = Math.floor(layout.width / RASTER_MM)
  const rows = Math.floor(layout.height / RASTER_MM)
  const variants: PackVariant[] = []
  let area = 0
  for (const angle of packingAnglesForPiece(piece, allowRotation)) {
    const entry = maskForPiece(piece, angle, cache)
    if (entry.dilated.widthCells > cols || entry.dilated.heightCells > rows) {
      continue
    }
    variants.push({ angle, mask: entry.dilated })
    area = Math.max(area, entry.area)
  }
  if (variants.length > 0) {
    return [{ piece, variants, area }]
  }

  const bounds = printBounds(piece)
  // Split parts share a 10 mm band so the printed parts can be overlapped and
  // taped back into one continuous pattern. The part width includes that band
  // while adjacent windows step by one part minus the overlap.
  const overlap = TILE_OVERLAP_MM
  const usableWidth = Math.max(1, layout.width - overlap)
  const usableHeight = Math.max(1, layout.height - overlap)
  const partCols = Math.max(
    1,
    Math.ceil((bounds.width - overlap) / usableWidth - 1e-9),
  )
  const partRows = Math.max(
    1,
    Math.ceil((bounds.height - overlap) / usableHeight - 1e-9),
  )
  const partWidth =
    (bounds.width + (partCols - 1) * overlap) / partCols
  const partHeight =
    (bounds.height + (partRows - 1) * overlap) / partRows
  const stepX = partWidth - overlap
  const stepY = partHeight - overlap
  const parts: PackUnit[] = []
  for (let row = 0; row < partRows; row++) {
    for (let col = 0; col < partCols; col++) {
      const window = {
        x: bounds.minX + col * stepX,
        y: bounds.minY + row * stepY,
        width: partWidth,
        height: partHeight,
        cols: partCols,
        rows: partRows,
        col,
        row,
      }
      const mask = cropMask(
        maskForPiece(piece, 0, cache).raw,
        window.x,
        window.y,
        window.width,
        window.height,
      )
      if (!mask) continue
      parts.push({
        piece,
        variants: [{ angle: 0, mask }],
        area: countBits(mask),
        window,
      })
    }
  }
  return parts
}

function unitTile(
  unit: PackUnit,
  variant: PackVariant,
  layout: PdfPageLayout,
  cellX: number,
  cellY: number,
): PatternPdfTile {
  const mask = variant.mask
  const left = layout.left + cellX * RASTER_MM
  const top = layout.top + cellY * RASTER_MM
  if (unit.window) {
    const { window } = unit
    return {
      piece: unit.piece,
      page: layout,
      pageNumber: 0,
      cols: window.cols,
      rows: window.rows,
      col: window.col,
      row: window.row,
      tileX: mask.minX,
      tileY: mask.minY,
      originX: left - mask.minX,
      originY: top - mask.minY,
      hasLeft: window.col > 0,
      hasRight: window.col < window.cols - 1,
      hasAbove: window.row > 0,
      hasBelow: window.row < window.rows - 1,
      split: true,
      clip: {
        left,
        top,
        width: mask.widthCells * RASTER_MM,
        height: mask.heightCells * RASTER_MM,
      },
    }
  }
  return {
    piece: unit.piece,
    page: layout,
    pageNumber: 0,
    cols: 1,
    rows: 1,
    col: 0,
    row: 0,
    tileX: mask.minX,
    tileY: mask.minY,
    originX: left - mask.minX,
    originY: top - mask.minY,
    hasLeft: false,
    hasRight: false,
    hasAbove: false,
    hasBelow: false,
    angle: variant.angle,
  }
}

interface PlacedShape {
  x: number
  y: number
  mask: RasterMask
}

/** How far apart contact candidates are taken along an edge, in cells. */
const CONTACT_STRIDE = 4

function highestBit(value: number): number {
  return 31 - Math.clz32(value)
}

/**
 * Candidate positions for the next piece. Besides the bounding box corners,
 * sample the real outline: for each row of a placed shape, the cell just right
 * of it, and for each column the cell just below it. That lets pieces nest
 * into curved or slanted outlines instead of only around their bounding boxes.
 */
function candidateSpots(
  placed: PlacedShape[],
  cols: number,
  rows: number,
): { x: number; y: number }[] {
  const seen = new Set<string>()
  const spots: { x: number; y: number }[] = []
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return
    const key = `${x},${y}`
    if (seen.has(key)) return
    seen.add(key)
    spots.push({ x, y })
  }
  push(0, 0)
  for (const shape of placed) {
    const { mask } = shape
    push(shape.x + mask.widthCells, shape.y)
    push(shape.x, shape.y + mask.heightCells)

    for (let row = 0; row < mask.heightCells; row += CONTACT_STRIDE) {
      for (let word = mask.words - 1; word >= 0; word--) {
        const value = mask.bits[row * mask.words + word]
        if (value === 0) continue
        push(shape.x + word * 32 + highestBit(value) + 1, shape.y + row)
        break
      }
    }

    for (let col = 0; col < mask.widthCells; col += CONTACT_STRIDE) {
      const word = col >>> 5
      const bit = 1 << (col & 31)
      for (let row = mask.heightCells - 1; row >= 0; row--) {
        if (mask.bits[row * mask.words + word] & bit) {
          push(shape.x + col, shape.y + row + 1)
          break
        }
      }
    }
  }
  spots.sort((a, b) => a.y - b.y || a.x - b.x)
  return spots
}

function maskIntersects(
  grid: Uint32Array,
  gridWords: number,
  mask: RasterMask,
  x: number,
  y: number,
): boolean {
  const wordShift = x >>> 5
  const bitShift = x & 31
  for (let row = 0; row < mask.heightCells; row++) {
    const gridBase = (y + row) * gridWords
    const maskBase = row * mask.words
    for (let word = 0; word < mask.words; word++) {
      const bits = mask.bits[maskBase + word]
      if (bits === 0) continue
      const index = gridBase + wordShift + word
      const high = bitShift === 0 ? bits : bits << bitShift
      if ((grid[index] & high) !== 0) return true
      if (bitShift !== 0) {
        const low = bits >>> (32 - bitShift)
        if (low !== 0 && (grid[index + 1] & low) !== 0) return true
      }
    }
  }
  return false
}

function stampMask(
  grid: Uint32Array,
  gridWords: number,
  mask: RasterMask,
  x: number,
  y: number,
) {
  const wordShift = x >>> 5
  const bitShift = x & 31
  for (let row = 0; row < mask.heightCells; row++) {
    const gridBase = (y + row) * gridWords
    const maskBase = row * mask.words
    for (let word = 0; word < mask.words; word++) {
      const bits = mask.bits[maskBase + word]
      if (bits === 0) continue
      const index = gridBase + wordShift + word
      grid[index] |= bitShift === 0 ? bits : bits << bitShift
      if (bitShift !== 0) grid[index + 1] |= bits >>> (32 - bitShift)
    }
  }
}

interface PackedSheet {
  pages: PatternPdfTile[][]
  usedCells: number
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
}

interface Envelope {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * Pack sheets by compactness: each piece goes wherever it grows the overall
 * footprint least, so it can nest into a curved or slanted gap instead of
 * always sliding to the lowest free row. Candidates are tried against every
 * allowed angle, and a new sheet starts only when nothing fits.
 */
function packUnits(
  units: PackUnit[],
  layout: PdfPageLayout,
  aspect?: number,
): PackedSheet | null {
  const cols = Math.floor(layout.width / RASTER_MM)
  const rows = Math.floor(layout.height / RASTER_MM)
  const gridWords = wordsFor(cols)
  const ordered = [...units].sort(
    (a, b) =>
      b.area - a.area ||
      a.piece.id.localeCompare(b.piece.id, undefined, { numeric: true }),
  )

  const pages: PatternPdfTile[][] = []
  let tiles: PatternPdfTile[] = []
  let placed: PlacedShape[] = []
  let grid = new Uint32Array(rows * gridWords)
  let envelope: Envelope | null = null
  let usedCells = 0

  const envelopeAreaWith = (
    x: number,
    y: number,
    width: number,
    height: number,
  ): number => {
    if (!envelope) {
      return aspect
        ? enclosingAspectArea(width, height, aspect)
        : width * height
    }
    const minX = Math.min(envelope.minX, x)
    const minY = Math.min(envelope.minY, y)
    const maxX = Math.max(envelope.maxX, x + width)
    const maxY = Math.max(envelope.maxY, y + height)
    const w = maxX - minX
    const h = maxY - minY
    return aspect ? enclosingAspectArea(w, h, aspect) : w * h
  }

  const findSpot = (
    unit: PackUnit,
    spots: { x: number; y: number }[],
  ): { x: number; y: number; variant: PackVariant } | null => {
    let best:
      | { x: number; y: number; variant: PackVariant; score: number }
      | null = null
    for (const spot of spots) {
      for (const variant of unit.variants) {
        const mask = variant.mask
        if (spot.x + mask.widthCells > cols) continue
        if (spot.y + mask.heightCells > rows) continue
        const bound = envelopeAreaWith(
          spot.x,
          spot.y,
          mask.widthCells,
          mask.heightCells,
        )
        if (best && bound >= best.score - 1e-9) continue
        if (maskIntersects(grid, gridWords, mask, spot.x, spot.y)) continue
        best = {
          x: spot.x,
          y: spot.y,
          variant,
          score: bound,
        }
      }
    }
    return best
  }

  for (const unit of ordered) {
    let spot = findSpot(unit, candidateSpots(placed, cols, rows))
    if (!spot && tiles.length > 0) {
      pages.push(tiles)
      tiles = []
      placed = []
      grid = new Uint32Array(rows * gridWords)
      envelope = null
      spot = findSpot(unit, [{ x: 0, y: 0 }])
    }
    if (!spot) return null

    stampMask(grid, gridWords, spot.variant.mask, spot.x, spot.y)
    placed.push({ x: spot.x, y: spot.y, mask: spot.variant.mask })
    usedCells += countBits(spot.variant.mask)
    tiles.push(unitTile(unit, spot.variant, layout, spot.x, spot.y))

    const right = spot.x + spot.variant.mask.widthCells
    const bottom = spot.y + spot.variant.mask.heightCells
    envelope = envelope
      ? {
          minX: Math.min(envelope.minX, spot.x),
          minY: Math.min(envelope.minY, spot.y),
          maxX: Math.max(envelope.maxX, right),
          maxY: Math.max(envelope.maxY, bottom),
        }
      : { minX: spot.x, minY: spot.y, maxX: right, maxY: bottom }
  }

  if (tiles.length > 0) pages.push(tiles)
  return { pages, usedCells, bounds: envelope ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 } }
}

/** Area of the smallest 16:9-style box that encloses a width x height footprint. */
function enclosingAspectArea(width: number, height: number, aspect: number): number {
  const w = Math.max(width, height * aspect)
  return w * (w / aspect)
}

/**
 * Pack a group of pieces onto A0/A1 sheets, trying both page orientations and
 * keeping whichever needs fewer sheets (then wastes less space).
 */
function planPackedGroup(
  pieces: PatternPiece[],
  spec: PdfPageSpec,
  allowRotation: boolean,
): PatternPdfTile[][] | null {
  let best: PackedSheet | null = null
  for (const orientation of ['landscape', 'portrait'] as const) {
    const layout = printableArea(spec, orientation)
    const cache = new Map<string, MaskCacheEntry>()
    const units = pieces.flatMap((piece) =>
      unitsForPiece(piece, layout, allowRotation, cache),
    )
    if (units.length === 0) continue
    const sheet = packUnits(units, layout)
    if (!sheet) continue
    if (
      !best ||
      sheet.pages.length < best.pages.length ||
      (sheet.pages.length === best.pages.length &&
        sheet.usedCells > best.usedCells)
    ) {
      best = sheet
    }
  }
  return best ? best.pages : null
}

function planPackedPdf(
  document: PatternDocument,
  spec: PdfPageSpec,
  allowRotation: boolean,
  separateByColor: boolean,
): PatternPdfPlan {
  const groups: PatternPiece[][] = []
  if (separateByColor) {
    const byColor = new Map<string, PatternPiece[]>()
    for (const piece of document.pieces) {
      const color = piece.color ?? '#6b7280'
      const group = byColor.get(color) ?? []
      group.push(piece)
      byColor.set(color, group)
    }
    groups.push(...byColor.values())
  } else if (document.pieces.length > 0) {
    // One shared pool, so every sheet fills up regardless of fabric colour.
    groups.push(document.pieces)
  }

  const pages: PatternPdfTile[][] = []
  for (const pieces of groups) {
    const packed = planPackedGroup(pieces, spec, allowRotation)
    if (!packed) return planTiledPdf(document, spec)
    pages.push(...packed)
  }

  const flatTiles: PatternPdfTile[] = []
  const resultPages: PatternPdfPage[] = pages.map((tiles, index) => {
    const pageNumber = index + 1
    for (const tile of tiles) {
      tile.pageNumber = pageNumber
      flatTiles.push(tile)
    }
    return { pageNumber, layout: tiles[0].page, tiles }
  })

  return {
    spec,
    pages: resultPages,
    tiles: flatTiles,
    totalPages: resultPages.length,
  }
}

export interface FreeformLayoutPlan {
  widthMm: number
  heightMm: number
  page: PdfPageLayout
  tiles: PatternPdfTile[]
}

/**
 * Pack the whole document into the smallest 16:9 canvas that fits every piece
 * without splitting any of them. Used by the SVG export.
 */
export function planFreeformLayout(
  document: PatternDocument,
  allowRotation: boolean,
): FreeformLayoutPlan | null {
  if (document.pieces.length === 0) return null
  const ratio = 16 / 9
  const cache = new Map<string, MaskCacheEntry>()

  let totalArea = 0
  for (const piece of document.pieces) {
    totalArea +=
      countBits(maskForPiece(piece, 0, cache).raw) * RASTER_MM * RASTER_MM
  }

  let height = Math.max(40, Math.sqrt(totalArea / ratio) * 0.8)
  let best: FreeformLayoutPlan | null = null
  for (let attempt = 0; attempt < 60; attempt++) {
    const width = height * ratio
    const page: PdfPageLayout = {
      orientation: 'landscape',
      pageWidthMm: width,
      pageHeightMm: height,
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
    }
    const units = document.pieces.flatMap((piece) =>
      unitsForPiece(piece, page, allowRotation, cache),
    )
    const split = units.some((unit) => unit.window !== undefined)
    if (units.length > 0 && !split) {
      const sheet = packUnits(units, page, ratio)
      if (sheet && sheet.pages.length === 1) {
        const contentWidth = sheet.bounds.maxX * RASTER_MM
        const contentHeight = sheet.bounds.maxY * RASTER_MM
        const needed = Math.max(contentHeight, contentWidth / ratio)
        if (!best || needed < best.heightMm - 0.5) {
          best = {
            widthMm: needed * ratio,
            heightMm: needed,
            page,
            tiles: sheet.pages[0],
          }
        }
        if (needed < height * 0.98) {
          // The packed cluster is smaller than the trial canvas; retry with a
          // canvas that just encloses it.
          height = needed
          continue
        }
        break
      }
    }
    if (best) break
    height *= 1.05
  }
  return best
}

/**
 * Diagnostic helper: the outline mask of a placed tile, in page millimetres.
 * Used by tests to prove that placed pieces never overlap.
 */
export function tileMask(tile: PatternPdfTile) {
  const raw = rasterizePiece(tile.piece, tile.angle ?? 0)
  let mask = raw
  if (tile.split && tile.clip) {
    const cropped = cropMask(
      raw,
      tile.tileX,
      tile.tileY,
      tile.clip.width,
      tile.clip.height,
    )
    if (!cropped) {
      return {
        bits: new Uint32Array(1),
        words: 1,
        widthCells: 0,
        heightCells: 0,
        minX: 0,
        minY: 0,
      }
    }
    mask = cropped
  }
  return {
    ...mask,
    minX: tile.originX + mask.minX,
    minY: tile.originY + mask.minY,
  }
}

/**
 * Plan a print-ready PDF. Small sheets are tiled; A0/A1 sheets pack as many
 * pieces per page as fit, optionally keeping each page to a single colour.
 */
export function planPatternPdf(
  document: PatternDocument,
  pageSize: PdfPageSize,
  allowRotation = false,
  separateByColor = false,
): PatternPdfPlan {
  const spec = PDF_PAGE_SPECS[pageSize]
  if (pageSize === 'a0' || pageSize === 'a1') {
    return planPackedPdf(document, spec, allowRotation, separateByColor)
  }
  return planTiledPdf(document, spec)
}
