import { SEAM_ALLOWANCE_MM } from '../model'
import type { Pt } from '../geometry/types'
import type { PatternDocument } from './types'
import { planFreeformLayout, type PatternPdfTile } from './pdfLayout'
import { projectionLineWeights, type LineWeights } from './lineWeights'

export interface PatternSvgOptions {
  /** Draw notch labels, placement marks, piece ids and the seam line. */
  annotate: boolean
  /** Allow pieces to be rotated while packing. */
  allowRotation: boolean
}

const CUT_COLOR = '#111111'
const ANNOTATION_COLOR = '#6b7280'
const SEAM_COLOR = '#777777'

interface SvgLabel {
  value: string
  at: Pt
  size: number
  anchor: 'start' | 'middle' | 'end'
}

interface PieceDrawing {
  paths: string
  labels: SvgLabel[]
}

function n(value: number): string {
  return String(Math.round(value * 100) / 100)
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function polygonPath(points: Pt[]): string {
  if (points.length === 0) return ''
  const head = `M${n(points[0].x)} ${n(points[0].y)}`
  const rest = points
    .slice(1)
    .map((point) => `L${n(point.x)} ${n(point.y)}`)
    .join(' ')
  return `${head} ${rest} Z`
}

function linePath(a: Pt, b: Pt): string {
  return `M${n(a.x)} ${n(a.y)} L${n(b.x)} ${n(b.y)}`
}

/** Map a point from piece space to page space, matching the PDF transform. */
function toPage(tile: PatternPdfTile, point: Pt): Pt {
  const angle = tile.angle ?? 0
  if (angle === 0) {
    return { x: tile.originX + point.x, y: tile.originY + point.y }
  }
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return {
    x: tile.originX + point.x * cos - point.y * sin,
    y: tile.originY + point.x * sin + point.y * cos,
  }
}

/** Centroid of a polygon, in the polygon's own coordinate space. */
function centroid(points: Pt[]): Pt {
  if (points.length === 0) return { x: 0, y: 0 }
  let area = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const cross = a.x * b.y - b.x * a.y
    area += cross
    cx += (a.x + b.x) * cross
    cy += (a.y + b.y) * cross
  }
  if (Math.abs(area) < 1e-6) {
    const sum = points.reduce(
      (acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }),
      { x: 0, y: 0 },
    )
    return { x: sum.x / points.length, y: sum.y / points.length }
  }
  area *= 3
  return { x: cx / area, y: cy / area }
}

function pieceLabelAt(tile: PatternPdfTile): Pt {
  if (tile.split && tile.clip) {
    return { x: tile.clip.left + 2, y: tile.clip.top + 8 }
  }
  const points = (tile.piece.cut.length > 0
    ? tile.piece.cut
    : tile.piece.seam
  ).map((point) => toPage(tile, point))
  return centroid(points)
}

function drawPiece(
  tile: PatternPdfTile,
  annotate: boolean,
  weights: LineWeights,
): PieceDrawing {
  const { piece } = tile
  const out: string[] = []
  const labels: SvgLabel[] = []

  if (annotate) {
    for (const zone of piece.excessZones ?? []) {
      out.push(
        `<path d="${polygonPath(zone.polygon)}" fill="url(#excess-hatch)" stroke="#9ca3af" stroke-width="${weights.frame}" stroke-dasharray="1 1"/>`,
      )
    }
  }

  out.push(
    `<path d="${polygonPath(piece.cut)}" fill="none" stroke="${CUT_COLOR}" stroke-width="${weights.cut}" stroke-linejoin="round"/>`,
  )

  if (!annotate) return { paths: out.join(''), labels }

  out.push(
    `<path d="${polygonPath(piece.seam)}" fill="none" stroke="${SEAM_COLOR}" stroke-width="${weights.seam}" stroke-dasharray="1.2 1.2"/>`,
  )

  for (const seam of piece.specialSeams) {
    out.push(
      `<path d="${linePath(seam.a, seam.b)}" fill="none" stroke="${SEAM_COLOR}" stroke-width="${weights.seam}" stroke-dasharray="1.2 1.2"/>`,
    )
  }

  for (const notch of piece.notches) {
    const direction =
      notch.source === 'outline'
        ? notch.cornerDirection ?? notch.direction
        : notch.direction
    const end = {
      x: notch.point.x + direction.x * 5,
      y: notch.point.y + direction.y * 5,
    }
    if (notch.source === 'outline') {
      const spread = 2
      const perpendicular = { x: -direction.y, y: direction.x }
      out.push(
        `<path d="${linePath({ x: end.x + perpendicular.x * spread, y: end.y + perpendicular.y * spread }, notch.point)}" fill="none" stroke="${CUT_COLOR}" stroke-width="${weights.notch}"/>`,
        `<path d="${linePath({ x: end.x - perpendicular.x * spread, y: end.y - perpendicular.y * spread }, notch.point)}" fill="none" stroke="${CUT_COLOR}" stroke-width="${weights.notch}"/>`,
      )
    } else {
      out.push(
        `<path d="${linePath(notch.point, end)}" fill="none" stroke="${CUT_COLOR}" stroke-width="${weights.notch}"/>`,
      )
    }
    labels.push({
      value: notch.id,
      at: toPage(tile, {
        x: notch.point.x + direction.x * 7,
        y: notch.point.y + direction.y * 7 + 1.2,
      }),
      size: 4.5,
      anchor: 'middle',
    })
  }

  for (const placement of piece.placements) {
    const outer = {
      x: placement.point.x + placement.normal.x * SEAM_ALLOWANCE_MM,
      y: placement.point.y + placement.normal.y * SEAM_ALLOWANCE_MM,
    }
    out.push(
      `<path d="${linePath(outer, placement.point)}" fill="none" stroke="${ANNOTATION_COLOR}" stroke-width="${weights.mark}" stroke-dasharray="1 1.2"/>`,
      `<circle cx="${n(placement.point.x)}" cy="${n(placement.point.y)}" r="1" fill="none" stroke="${ANNOTATION_COLOR}" stroke-width="${weights.mark}"/>`,
    )
    labels.push({
      value: placement.id,
      at: toPage(tile, {
        x: outer.x + placement.normal.x * 3,
        y: outer.y + placement.normal.y * 3,
      }),
      size: 4.5,
      anchor: 'middle',
    })
  }

  if (annotate) {
    for (const zone of piece.excessZones ?? []) {
      labels.push({
        value: zone.label,
        at: toPage(tile, centroid(zone.polygon)),
        size: 4.5,
        anchor: 'middle',
      })
    }
  }

  labels.push({
    value:
      piece.quantity > 1 ? `${piece.id} ×${piece.quantity}` : piece.id,
    at: pieceLabelAt(tile),
    size: 6,
    anchor: 'middle',
  })
  return { paths: out.join(''), labels }
}

function labelSvg(label: SvgLabel): string {
  return `<text x="${n(label.at.x)}" y="${n(label.at.y)}" font-family="Helvetica, Arial, sans-serif" font-size="${n(
    label.size,
  )}" fill="${ANNOTATION_COLOR}" text-anchor="${label.anchor}">${escapeXml(
    label.value,
  )}</text>`
}

/** Build a packed SVG of the whole pattern, at actual size in millimetres. */
export function buildPatternSvg(
  document: PatternDocument,
  options: PatternSvgOptions,
): string {
  const plan = planFreeformLayout(document, options.allowRotation)
  if (!plan) {
    throw new Error('Could not fit the pattern on a single sheet.')
  }

  const defs: string[] = []
  const groups: string[] = []
  const weights = projectionLineWeights(plan.widthMm)
  if (
    options.annotate &&
    plan.tiles.some((tile) => (tile.piece.excessZones?.length ?? 0) > 0)
  ) {
    defs.push(
      '<pattern id="excess-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V5 M0 0 H5" stroke="#9ca3af" stroke-width="0.35"/></pattern>',
    )
  }
  let clipIndex = 0

  for (const tile of plan.tiles) {
    const degrees = ((tile.angle ?? 0) * 180) / Math.PI
    const drawing = drawPiece(tile, options.annotate, weights)
    const transformed = `<g transform="translate(${n(tile.originX)} ${n(
      tile.originY,
    )}) rotate(${n(degrees)})">${drawing.paths}</g>`
    const labels = drawing.labels.map(labelSvg).join('')

    let clipAttribute = ''
    if (tile.clip) {
      const id = `piece-clip-${clipIndex++}`
      defs.push(
        `<clipPath id="${id}"><rect x="${n(tile.clip.left)}" y="${n(
          tile.clip.top,
        )}" width="${n(tile.clip.width)}" height="${n(
          tile.clip.height,
        )}"/></clipPath>`,
      )
      clipAttribute = ` clip-path="url(#${id})"`
    }

    // Keep each piece's labels inside the same group as its outlines so the
    // whole piece can be selected or moved together in a vector editor.
    groups.push(
      `<g${clipAttribute}>${transformed}${labels}</g>`,
    )
  }

  const width = n(plan.widthMm)
  const height = n(plan.heightMm)

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">`,
    defs.length > 0 ? `<defs>${defs.join('')}</defs>` : '',
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`,
    groups.join(''),
    '</svg>',
  ]
    .filter(Boolean)
    .join('\n')
}
