import type { Pt } from '../geometry/types'
import type { PatternPieceDimensions } from './types'

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
}

export function boundsOf(points: Pt[]): Bounds {
  if (!points.length) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 }
  }
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

export function pieceDimensions(cut: Pt[]): PatternPieceDimensions {
  const cutBounds = boundsOf(cut)
  return {
    cutWidthMm: cutBounds.width,
    cutHeightMm: cutBounds.height,
  }
}
