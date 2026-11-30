import type { Pt } from '../geometry/types'
import { withAlpha } from '../lib/color'

/** Draws lace-on webbing tabs as rectangles. Corners are in target units. */
export function LaceTabs({
  polygons,
  strokeWidth,
  color = '#ea580c',
  fillAlpha = 0.4,
  shadow = false,
}: {
  polygons: Pt[][]
  strokeWidth: number
  color?: string
  fillAlpha?: number
  shadow?: boolean
}) {
  return (
    <g filter={shadow ? 'url(#feature-shadow)' : undefined}>
      {polygons.map((corners, i) => (
        <polygon
          key={i}
          points={corners.map((p) => `${p.x},${p.y}`).join(' ')}
          fill={withAlpha(color, fillAlpha)}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      ))}
    </g>
  )
}
