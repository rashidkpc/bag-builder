import type { Pt } from '../geometry/types'

/** Draws the lace/cord as a polyline, optionally with a soft white halo. */
export function LaceCord({
  points,
  strokeWidth,
  color = '#78350f',
  halo = true,
  shadow = false,
}: {
  points: Pt[]
  strokeWidth: number
  color?: string
  halo?: boolean
  shadow?: boolean
}) {
  if (points.length < 2) return null
  const d = points.map((p) => `${p.x},${p.y}`).join(' ')
  return (
    <g filter={shadow ? 'url(#feature-shadow)' : undefined}>
      {halo && (
        <polyline
          points={d}
          fill="none"
          stroke="#ffffff"
          strokeWidth={strokeWidth * 2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.85}
        />
      )}
      <polyline
        points={d}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  )
}
