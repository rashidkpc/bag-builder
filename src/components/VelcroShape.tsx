import type { Pt } from '../geometry/types'
import { withAlpha } from '../lib/color'

/** Draws a velcro strap as a rectangle. Corners are in target-space units. */
export function VelcroShape({
  corners,
  strokeWidth,
  color = '#7c3aed',
  fillAlpha = 0.4,
}: {
  corners: Pt[]
  strokeWidth: number
  color?: string
  fillAlpha?: number
}) {
  const points = corners.map((p) => `${p.x},${p.y}`).join(' ')
  return (
    <polygon
      points={points}
      fill={withAlpha(color, fillAlpha)}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    />
  )
}
