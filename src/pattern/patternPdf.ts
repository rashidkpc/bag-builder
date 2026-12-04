import { jsPDF } from 'jspdf'
import { SEAM_ALLOWANCE_MM } from '../model'
import type { Pt } from '../geometry/types'
import type { PatternDocument } from './types'
import { formatLength, type UnitSystem } from '../lib/units'
import {
  PRINT_LINE_WEIGHTS,
  projectionLineWeights,
  type LineWeights,
} from './lineWeights'
import {
  PDF_PAGE_SPECS,
  PRINTER_MARGIN_MM,
  SCALE_BAR_MM,
  TILE_OVERLAP_MM,
  planPatternPdf,
  type PatternPdfPage,
  type PatternPdfPlan,
  type PatternPdfTile,
  type PdfPageSize,
} from './pdfLayout'

function pagePoint(tile: PatternPdfTile, point: Pt): Pt {
  const angle = tile.angle ?? 0
  if (angle === 0) {
    return {
      x: tile.originX + point.x,
      y: tile.originY + point.y,
    }
  }
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return {
    x: tile.originX + point.x * cos - point.y * sin,
    y: tile.originY + point.x * sin + point.y * cos,
  }
}

function strokePolygon(
  pdf: jsPDF,
  points: Pt[],
  tile: PatternPdfTile,
  close: boolean,
) {
  if (points.length < 2) return
  const first = pagePoint(tile, points[0])
  pdf.moveTo(first.x, first.y)
  for (let i = 1; i < points.length; i++) {
    const next = pagePoint(tile, points[i])
    pdf.lineTo(next.x, next.y)
  }
  if (close) pdf.close()
  pdf.stroke()
}

function drawPageHeader(
  pdf: jsPDF,
  plan: PatternPdfPlan,
  page: PatternPdfPage,
  bagType: PatternDocument['bagType'],
) {
  const tile = page.tiles[0]
  const area = page.layout
  const { spec } = plan
  pdf.setTextColor(28, 26, 24)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(8.5)
  pdf.text(
    bagType === 'top-tube' ? 'TOP TUBE BAG GENERATOR' : 'FRAME BAG GENERATOR',
    area.left,
    14,
  )

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(7)
  pdf.text(
    `${spec.label} ${area.orientation.toUpperCase()} | 100% | ACTUAL SIZE`,
    area.right,
    14,
    { align: 'right' },
  )

  const pieceLine = page.tiles
    .map(
      (item) =>
        `${item.piece.id} | ${item.piece.name}${
          item.piece.quantity > 1 ? ` | CUT ${item.piece.quantity}` : ''
        }${item.piece.mirrored ? ' | MIRRORED' : ''}${
          item.split
            ? ` | PART ${item.col + 1}/${item.cols}${
                item.rows > 1 ? `, ${item.row + 1}/${item.rows}` : ''
              }`
            : ''
        }`,
    )
    .join('   •   ')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(page.tiles.length > 2 ? 5.6 : 8)
  pdf.text(pieceLine, area.left, 20, { maxWidth: area.width })

  if (
    bagType === 'frame' &&
    page.tiles.some((item) => item.piece.group === 'strip')
  ) {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(5.6)
    pdf.setTextColor(80)
    pdf.text(
      'INNER STRIP MAY BE A DIFFERENT FABRIC | IT ACTS AS A LINING',
      area.left,
      24.6,
    )
  }

  const tileSuffix =
    !tile.split && page.tiles.length === 1 && tile.cols * tile.rows > 1
      ? ` | TILE ${tile.col + 1}/${tile.cols} x ${tile.row + 1}/${tile.rows}`
      : ''
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(6.5)
  pdf.text(
    `PAGE ${page.pageNumber} OF ${plan.totalPages}${tileSuffix}`,
    area.right,
    20,
    { align: 'right' },
  )
}

function drawScaleBar(
  pdf: jsPDF,
  x: number,
  y: number,
  units: UnitSystem,
  weights: LineWeights,
) {
  const barMm = units === 'imperial' ? 50.8 : SCALE_BAR_MM
  const step = units === 'imperial' ? 12.7 : 10
  pdf.setDrawColor(30)
  pdf.setLineWidth(weights.scale)
  pdf.setLineDashPattern([], 0)
  pdf.line(x, y, x + barMm, y)
  for (let i = 0; i * step <= barMm + 1e-6; i++) {
    const mm = i * step
    const tick =
      units === 'imperial' ? (i % 4 === 0 ? 2.2 : 1.2) : mm % 50 === 0 ? 2.2 : 1.2
    pdf.line(x + mm, y, x + mm, y - tick)
  }
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(6)
  pdf.setTextColor(45, 43, 40)
  pdf.text(formatLength(barMm, units), x + barMm + 3, y - 0.5)
}

function drawPageFooter(
  pdf: jsPDF,
  page: PatternPdfPage,
  units: UnitSystem,
  weights: LineWeights,
) {
  const area = page.layout
  const footerY = area.pageHeightMm - PRINTER_MARGIN_MM - 2
  drawScaleBar(pdf, area.left, footerY, units, weights)
  const hasTiles = page.tiles.some(
    (tile) => !tile.split && tile.cols * tile.rows > 1,
  )
  const hasSplit = page.tiles.some((tile) => tile.split)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(5.8)
  pdf.setTextColor(55, 52, 48)
  pdf.text(
    hasTiles ? 'PRINT AT 100% | OVERLAP 10 MM' : 'PRINT AT 100%',
    area.right,
    footerY - 0.2,
    {
      align: 'right',
    },
  )
  pdf.text('SOLID = CUT | DASHED = SEAM', area.right, footerY + 1.5, {
    align: 'right',
  })
  if (hasSplit) {
    pdf.setFontSize(5.4)
    pdf.text(
      `CUT PARTS APART | OVERLAP HATCHED BANDS ${TILE_OVERLAP_MM} MM`,
      area.right,
      footerY - 2.6,
      { align: 'right' },
    )
  }
}

/** Cross-hatch a page-space band that marks the overlap between split parts. */
function drawOverlapBand(
  pdf: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
  weights: LineWeights,
  vertical: boolean,
) {
  if (!(width > 0) || !(height > 0)) return
  pdf.saveGraphicsState()
  pdf.rect(x, y, width, height, null)
  pdf.clip()
  pdf.discardPath()
  pdf.setDrawColor(150)
  pdf.setLineWidth(Math.max(weights.frame, 0.1))
  pdf.setLineDashPattern([], 0)
  const step = 4
  for (let offset = -height; offset <= width; offset += step) {
    pdf.line(x + offset, y, x + offset + height, y + height)
  }
  for (let offset = 0; offset <= width + height; offset += step) {
    pdf.line(x + offset, y + height, x + offset - height, y)
  }
  pdf.restoreGraphicsState()

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(4.2)
  pdf.setTextColor(105)
  pdf.text(
    `OVERLAP ${TILE_OVERLAP_MM}`,
    x + width / 2,
    y + height / 2,
    { align: 'center', angle: vertical ? 90 : 0 },
  )
}

/** Mark the join edges of a piece that was cut into parts to fit the sheet. */
function drawSplitFrame(
  pdf: jsPDF,
  tile: PatternPdfTile,
  weights: LineWeights,
) {
  const clip = tile.clip
  if (!clip) return
  const right = clip.left + clip.width
  const bottom = clip.top + clip.height
  const overlap = TILE_OVERLAP_MM

  if (tile.hasLeft) {
    drawOverlapBand(
      pdf,
      clip.left,
      clip.top,
      Math.min(overlap, clip.width),
      clip.height,
      weights,
      true,
    )
  }
  if (tile.hasRight) {
    drawOverlapBand(
      pdf,
      right - Math.min(overlap, clip.width),
      clip.top,
      Math.min(overlap, clip.width),
      clip.height,
      weights,
      true,
    )
  }
  if (tile.hasAbove) {
    drawOverlapBand(
      pdf,
      clip.left,
      clip.top,
      clip.width,
      Math.min(overlap, clip.height),
      weights,
      false,
    )
  }
  if (tile.hasBelow) {
    drawOverlapBand(
      pdf,
      clip.left,
      bottom - Math.min(overlap, clip.height),
      clip.width,
      Math.min(overlap, clip.height),
      weights,
      false,
    )
  }
  pdf.setLineDashPattern([], 0)
}

function drawTileFrame(
  pdf: jsPDF,
  tile: PatternPdfTile,
  weights: LineWeights,
) {
  if (tile.split) {
    drawSplitFrame(pdf, tile, weights)
    return
  }
  const { page: area } = tile
  if (tile.cols * tile.rows === 1) return

  pdf.setDrawColor(165)
  pdf.setLineWidth(weights.frame)
  pdf.setLineDashPattern([1, 1.4], 0)
  pdf.rect(area.left, area.top, area.width, area.height)
  pdf.stroke()

  const tick = 4
  pdf.setDrawColor(125)
  pdf.setLineWidth(weights.frame)
  pdf.setLineDashPattern([], 0)
  pdf.line(area.left, area.top, area.left + tick, area.top)
  pdf.line(area.left, area.top, area.left, area.top + tick)
  pdf.line(area.right, area.top, area.right - tick, area.top)
  pdf.line(area.right, area.top, area.right, area.top + tick)
  pdf.line(area.left, area.bottom, area.left + tick, area.bottom)
  pdf.line(area.left, area.bottom, area.left, area.bottom - tick)
  pdf.line(area.right, area.bottom, area.right - tick, area.bottom)
  pdf.line(area.right, area.bottom, area.right, area.bottom - tick)

  pdf.setDrawColor(125)
  pdf.setLineDashPattern([2, 1.6], 0)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(4.6)
  pdf.setTextColor(125)

  if (tile.hasLeft) {
    const x = area.left + TILE_OVERLAP_MM
    pdf.line(x, area.top, x, area.bottom)
    pdf.text('OVERLAP', x + 1, area.top + 4)
  }
  if (tile.hasRight) {
    const x = area.right - TILE_OVERLAP_MM
    pdf.line(x, area.top, x, area.bottom)
    pdf.text('OVERLAP', x - 1, area.top + 4, { align: 'right' })
  }
  if (tile.hasAbove) {
    const y = area.top + TILE_OVERLAP_MM
    pdf.line(area.left, y, area.right, y)
    pdf.text('OVERLAP', area.left + 2, y - 1)
  }
  if (tile.hasBelow) {
    const y = area.bottom - TILE_OVERLAP_MM
    pdf.line(area.left, y, area.right, y)
    pdf.text('OVERLAP', area.left + 2, y + 3)
  }
  pdf.setLineDashPattern([], 0)
}

/** Hatch and label any excess material that sits outside the seam allowance. */
function drawExcessZones(
  pdf: jsPDF,
  tile: PatternPdfTile,
  weights: LineWeights,
) {
  const zones = tile.piece.excessZones
  if (!zones || zones.length === 0) return

  for (const zone of zones) {
    if (zone.polygon.length < 3) continue
    const points = zone.polygon.map((point) => pagePoint(tile, point))
    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    const width = maxX - minX
    const height = maxY - minY
    if (!(width > 0) || !(height > 0)) continue

    pdf.saveGraphicsState()
    pdf.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) {
      pdf.lineTo(points[i].x, points[i].y)
    }
    pdf.close()
    pdf.clip()
    pdf.discardPath()

    pdf.setFillColor(246, 246, 246)
    pdf.rect(minX, minY, width, height, 'F')
    pdf.setDrawColor(150)
    pdf.setLineWidth(Math.max(weights.frame, 0.1))
    pdf.setLineDashPattern([], 0)
    const step = 4
    for (let x = minX - height; x <= maxX; x += step) {
      pdf.line(x, minY, x + height, maxY)
    }
    for (let x = minX; x <= maxX + height; x += step) {
      pdf.line(x, maxY, x - height, minY)
    }
    pdf.restoreGraphicsState()

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(5.5)
    pdf.setTextColor(110)
    pdf.text(
      zone.label,
      xs.reduce((sum, x) => sum + x, 0) / xs.length,
      ys.reduce((sum, y) => sum + y, 0) / ys.length,
      { align: 'center' },
    )
  }
}

function drawPattern(
  pdf: jsPDF,
  tile: PatternPdfTile,
  weights: LineWeights,
) {
  const { page: area } = tile
  const { piece } = tile
  const clip = tile.clip ?? {
    left: area.left,
    top: area.top,
    width: area.width,
    height: area.height,
  }

  pdf.saveGraphicsState()
  // Pass null so the rectangle only builds a path: `rect()` without a style
  // strokes and consumes the path, which would leave `clip()` with nothing to
  // intersect and let the full piece draw outside its cell.
  //
  // Grow the clip by half the widest stroke. A cut edge that coincides with a
  // tile boundary would otherwise lose the outside half of its stroke, making
  // edges of split pieces such as the perimeter strip look lighter.
  const strokeOverhang =
    Math.max(weights.cut, weights.seam, weights.notch, weights.mark) / 2
  pdf.rect(
    clip.left - strokeOverhang,
    clip.top - strokeOverhang,
    clip.width + strokeOverhang * 2,
    clip.height + strokeOverhang * 2,
    null,
  )
  pdf.clip()
  pdf.discardPath()

  // Special seams
  pdf.setDrawColor(90)
  pdf.setLineWidth(weights.seam)
  pdf.setLineDashPattern([1.2, 1.2], 0)
  for (const seam of piece.specialSeams) {
    const a = pagePoint(tile, seam.a)
    const b = pagePoint(tile, seam.b)
    pdf.line(a.x, a.y, b.x, b.y)
  }

  // Hardware placement marks
  for (const placement of piece.placements) {
    const point = pagePoint(tile, placement.point)
    const outer = pagePoint(tile, {
      x: placement.point.x + placement.normal.x * SEAM_ALLOWANCE_MM,
      y: placement.point.y + placement.normal.y * SEAM_ALLOWANCE_MM,
    })
    pdf.setDrawColor(95)
    pdf.setLineWidth(weights.mark)
    pdf.setLineDashPattern([1, 1.2], 0)
    pdf.line(outer.x, outer.y, point.x, point.y)
    pdf.setLineDashPattern([], 0)
    pdf.circle(point.x, point.y, 1, 'S')

    pdf.setFontSize(5)
    pdf.setTextColor(95)
    pdf.text(
      placement.id,
      outer.x + placement.normal.x * 3,
      outer.y + placement.normal.y * 3,
      { align: 'center' },
    )
  }

  drawExcessZones(pdf, tile, weights)

  // Seam line
  pdf.setDrawColor(65)
  pdf.setLineWidth(weights.seam)
  pdf.setLineDashPattern([1.2, 1.2], 0)
  strokePolygon(pdf, piece.seam, tile, true)

  // Cut line
  pdf.setDrawColor(25)
  pdf.setLineWidth(weights.cut)
  pdf.setLineDashPattern([], 0)
  strokePolygon(pdf, piece.cut, tile, true)

  // Corner notches (V cuts) and feature notches, with their IDs
  pdf.setDrawColor(25)
  pdf.setLineWidth(weights.notch)
  pdf.setFontSize(5)
  pdf.setTextColor(50)
  for (const notch of piece.notches) {
    const point = pagePoint(tile, notch.point)
    const direction =
      notch.source === 'outline'
        ? notch.cornerDirection ?? notch.direction
        : notch.direction
    const end = {
      x: point.x + direction.x * 5,
      y: point.y + direction.y * 5,
    }
    if (notch.source === 'outline') {
      const spread = 2
      const perpendicular = {
        x: -direction.y,
        y: direction.x,
      }
      // The V opens outward and its apex sits on the corner.
      pdf.line(
        end.x + perpendicular.x * spread,
        end.y + perpendicular.y * spread,
        point.x,
        point.y,
      )
      pdf.line(
        end.x - perpendicular.x * spread,
        end.y - perpendicular.y * spread,
        point.x,
        point.y,
      )
    } else {
      pdf.line(point.x, point.y, end.x, end.y)
    }
    pdf.text(
      notch.id,
      point.x + direction.x * 7,
      point.y + direction.y * 7 + 1.2,
      { align: 'center' },
    )
  }

  pdf.restoreGraphicsState()
  pdf.setLineDashPattern([], 0)
}

function weightsForPage(
  pageSize: PdfPageSize,
  page: PatternPdfPage,
): LineWeights {
  if (pageSize === 'a0' || pageSize === 'a1') {
    return projectionLineWeights(page.layout.pageWidthMm)
  }
  return PRINT_LINE_WEIGHTS
}

/** Build a print-ready, tiled PDF for the current pattern document. */
export function buildPatternPdf(
  document: PatternDocument,
  pageSize: PdfPageSize,
  units: UnitSystem = 'metric',
  allowRotation = false,
  separateByColor = false,
): Blob {
  const plan = planPatternPdf(document, pageSize, allowRotation, separateByColor)
  const spec = PDF_PAGE_SPECS[pageSize]
  const firstPage = plan.pages[0]
  const pdf = new jsPDF({
    orientation: firstPage?.layout.orientation ?? 'portrait',
    unit: 'mm',
    format: [spec.widthMm, spec.heightMm],
    compress: true,
  })

  const appName =
    document.bagType === 'top-tube' ? 'Top Tube Bag Generator' : 'Frame Bag Generator'
  pdf.setProperties({
    title: `${appName} Pattern`,
    subject: `${spec.label} pattern at 100% actual size`,
    creator: appName,
  })

  plan.pages.forEach((page, index) => {
    if (index > 0) {
      pdf.addPage(
        [spec.widthMm, spec.heightMm],
        page.layout.orientation,
      )
    }
    drawPageHeader(pdf, plan, page, document.bagType)
    const weights = weightsForPage(pageSize, page)
    for (const tile of page.tiles) {
      drawPattern(pdf, tile, weights)
      drawTileFrame(pdf, tile, weights)
    }
    drawPageFooter(pdf, page, units, weights)
  })

  return pdf.output('blob')
}
