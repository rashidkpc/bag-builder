import type { Pt } from './types'
import { pointInPolygon } from './polygon'
import { nearestOnBoundary } from './hit'

/** Clear space left at each end of the edge: 1/2 in. */
export const LACE_MARGIN_MM = 12.7
/** Default webbing tab width: 1 in. */
export const LACE_TAB_WIDTH_MM = 25.4
/** Cut length of each webbing tab. */
export const LACE_TAB_LENGTH_MM = 50
/** Finished loop height after folding a tab in half. */
export const LACE_TAB_LOOP_MM = LACE_TAB_LENGTH_MM / 2
/** Target centre-to-centre spacing. */
export const LACE_TARGET_SPACING_MM = 75

export interface LaceLayoutParams {
  margin: number
  tabWidth: number
  targetSpacing: number
  /** Outward depth of each tab. */
  depth: number
}

export interface LaceTab {
  center: Pt
  corners: Pt[]
}

export interface LaceOnLayout {
  edge: number
  /** Actual centre-to-centre spacing, as close to the target as possible. */
  spacing: number
  tabs: LaceTab[]
  /** Unit normal pointing away from the bag interior. */
  normal: Pt
  depth: number
}

/**
 * Evenly spaced lace-on webbing tabs along the edge nearest `at`. The first
 * and last tabs stay fixed at the requested end margins; the number of gaps is
 * chosen to make their even spacing as close to the target as possible.
 * Returns null if the edge can't fit at least two non-overlapping tabs.
 */
export function laceOnLayout(poly: Pt[], at: Pt, params: LaceLayoutParams): LaceOnLayout | null {
  const n = poly.length
  if (n < 3) return null
  if (
    !Number.isFinite(params.margin) || params.margin < 0 ||
    !Number.isFinite(params.tabWidth) || !(params.tabWidth > 0) ||
    !Number.isFinite(params.targetSpacing) || !(params.targetSpacing > 0) ||
    !Number.isFinite(params.depth) || !(params.depth > 0)
  ) {
    return null
  }

  const hit = nearestOnBoundary(poly, at)
  if (!hit) return null

  const a = poly[hit.edge]
  const b = poly[(hit.edge + 1) % n]
  const ex = b.x - a.x
  const ey = b.y - a.y
  const edgeLength = Math.hypot(ex, ey)
  if (!(edgeLength > 0)) return null
  const dir = { x: ex / edgeLength, y: ey / edgeLength }

  // Centres span the edge between the end margins, minus one tab width.
  const centreSpan = edgeLength - 2 * params.margin - params.tabWidth
  if (!(centreSpan >= params.tabWidth)) return null

  const maxGaps = Math.floor(centreSpan / params.tabWidth + 1e-10)
  if (maxGaps < 1) return null

  const idealGaps = centreSpan / params.targetSpacing
  const fewerGaps = Math.max(1, Math.min(maxGaps, Math.floor(idealGaps)))
  const moreGaps = Math.max(1, Math.min(maxGaps, Math.ceil(idealGaps)))
  const fewerGapsSpacing = centreSpan / fewerGaps
  const moreGapsSpacing = centreSpan / moreGaps
  // On an exact tie, prefer the wider spacing (fewer gaps).
  const gaps =
    Math.abs(moreGapsSpacing - params.targetSpacing) <
    Math.abs(fewerGapsSpacing - params.targetSpacing)
      ? moreGaps
      : fewerGaps
  const spacing = centreSpan / gaps

  let normal = { x: -dir.y, y: dir.x }
  const probe = { x: hit.point.x + normal.x, y: hit.point.y + normal.y }
  if (pointInPolygon(probe, poly)) normal = { x: -normal.x, y: -normal.y }

  const count = gaps + 1
  const half = params.tabWidth / 2
  const firstCenter = params.margin + half
  const tabs: LaceTab[] = []
  for (let i = 0; i < count; i++) {
    const along = firstCenter + i * spacing
    const center = { x: a.x + dir.x * along, y: a.y + dir.y * along }
    const c1 = { x: center.x - dir.x * half, y: center.y - dir.y * half }
    const c2 = { x: center.x + dir.x * half, y: center.y + dir.y * half }
    const c3 = { x: c2.x + normal.x * params.depth, y: c2.y + normal.y * params.depth }
    const c4 = { x: c1.x + normal.x * params.depth, y: c1.y + normal.y * params.depth }
    tabs.push({ center, corners: [c1, c2, c3, c4] })
  }

  return { edge: hit.edge, spacing, tabs, normal, depth: params.depth }
}

/**
 * Zigzag path of a lace threaded through the tabs. The first and last tabs get
 * a perpendicular section running outward from their outer corner, away from
 * the tab; the zigzag then spans the tab tips between those corners.
 */
export function laceCordPath(layout: LaceOnLayout): Pt[] {
  const { tabs, normal, depth } = layout
  if (tabs.length < 2) return []
  const low = depth
  const high = depth * 1.5
  const points: Pt[] = []

  const firstTab = tabs[0]
  const lastTab = tabs[tabs.length - 1]

  // Corners are [inner start, inner end, outer end, outer start].
  const startOuter = firstTab.corners[3]
  const endOuter = lastTab.corners[2]
  const startTail = {
    x: startOuter.x + normal.x * depth,
    y: startOuter.y + normal.y * depth,
  }
  const endTail = {
    x: endOuter.x + normal.x * depth,
    y: endOuter.y + normal.y * depth,
  }

  // Perpendicular section away from the first tab, then the zigzag.
  points.push(startTail)
  points.push(startOuter)

  for (let i = 0; i < tabs.length - 1; i++) {
    const c = tabs[i].center
    const next = tabs[i + 1].center
    const mid = { x: (c.x + next.x) / 2, y: (c.y + next.y) / 2 }
    points.push({ x: mid.x + normal.x * high, y: mid.y + normal.y * high })

    if (i + 1 === tabs.length - 1) {
      points.push(endOuter)
    } else {
      points.push({ x: next.x + normal.x * low, y: next.y + normal.y * low })
    }
  }

  // Perpendicular section away from the last tab.
  points.push(endTail)
  return points
}
