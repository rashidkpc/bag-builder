import { useEffect, useRef, useState } from 'react'
import { formatLength } from '../lib/units'
import { useUnits } from '../store/units'
import { SEAM_ALLOWANCE_MM } from '../model'
import { boundsOf } from '../pattern/dimensions'
import { NOTCH_COLORS, PLACEMENT_COLORS } from '../pattern/markColors'
import type { PatternNotch, PatternPiece, PatternPlacementGuide } from '../pattern/types'
import type { Pt } from '../geometry/types'

const SCALE_BARS = [5, 10, 20, 50, 100, 200, 500, 1000]
const LABEL_TARGET_PX = 12

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value))
}

function polygonPath(points: Pt[]): string {
  if (points.length < 3) return ''
  return `${points
    .map((p, index) => `${index === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
    .join(' ')} Z`
}

function niceScaleBar(maxDimensionMm: number, wide: boolean): number {
  const target = Math.max(5, maxDimensionMm * (wide ? 0.06 : 0.35))
  let chosen = SCALE_BARS[0]
  for (const candidate of SCALE_BARS) {
    if (candidate <= target) chosen = candidate
  }
  return chosen
}

function niceImperialScaleBar(maxDimensionMm: number, wide: boolean): number {
  const targetIn = Math.max(
    0.5,
    (maxDimensionMm / 25.4) * (wide ? 0.06 : 0.35),
  )
  const bars = [0.5, 1, 2, 4, 8]
  let chosen = bars[0]
  for (const candidate of bars) {
    if (candidate <= targetIn) chosen = candidate
  }
  return chosen * 25.4
}

function placementIdPosition(placement: PatternPlacementGuide, fontMm: number): Pt {
  const offset = SEAM_ALLOWANCE_MM + 3 + fontMm * 1.1
  return {
    x: placement.point.x + placement.normal.x * offset,
    y: placement.point.y + placement.normal.y * offset,
  }
}

function notchDirection(notch: PatternNotch): Pt {
  return notch.source === 'outline'
    ? notch.cornerDirection ?? notch.direction
    : notch.direction
}

function notchIdPosition(notch: PatternNotch, fontMm: number): Pt {
  const offset = 6 + fontMm * 1.2
  const direction = notchDirection(notch)
  return {
    x: notch.point.x + direction.x * offset,
    y: notch.point.y + direction.y * offset,
  }
}

function cornerNotchPath(notch: PatternNotch): string {
  const length = 6
  const spread = 2.4
  const direction = notchDirection(notch)
  const perpendicular = { x: -direction.y, y: direction.x }
  const base = {
    x: notch.point.x + direction.x * length,
    y: notch.point.y + direction.y * length,
  }
  const a = {
    x: base.x + perpendicular.x * spread,
    y: base.y + perpendicular.y * spread,
  }
  const b = {
    x: base.x - perpendicular.x * spread,
    y: base.y - perpendicular.y * spread,
  }
  // The apex sits on the corner so the V points at the marked point.
  return `M ${a.x} ${a.y} L ${notch.point.x} ${notch.point.y} L ${b.x} ${b.y}`
}

function textExtent(point: Pt, id: string, fontMm: number): Pt[] {
  const width = id.length * fontMm * 0.6
  return [
    { x: point.x - width / 2, y: point.y - fontMm * 0.7 },
    { x: point.x + width / 2, y: point.y + fontMm * 0.7 },
  ]
}

function pointsForBounds(
  piece: PatternPiece,
  fontMm: number,
  notchLabels: PatternNotch[],
): Pt[] {
  const points: Pt[] = [...piece.cut, ...piece.seam]
  for (const placement of piece.placements) {
    points.push(placement.point)
    points.push(
      ...textExtent(
        placementIdPosition(placement, fontMm),
        placement.id,
        fontMm,
      ),
    )
  }
  for (const notch of notchLabels) {
    points.push(
      ...textExtent(notchIdPosition(notch, fontMm), notch.id, fontMm),
    )
  }
  return points
}

export function PatternPieceDrawing({ piece }: { piece: PatternPiece }) {
  const units = useUnits()
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [renderedWidth, setRenderedWidth] = useState(0)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const update = () => {
      const next = svg.getBoundingClientRect().width
      setRenderedWidth((prev) => (Math.abs(prev - next) > 0.5 ? next : prev))
    }

    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])

  const cutBounds = boundsOf(piece.cut)
  const pad = Math.max(8, Math.min(25, Math.max(cutBounds.width, cutBounds.height) * 0.06))
  const placementIds = new Set(piece.placements.map((placement) => placement.id))
  const notchLabels = piece.notches.filter(
    (notch) => !placementIds.has(notch.id),
  )

  const basePoints = [
    ...piece.cut,
    ...piece.placements.map((placement) => placement.point),
  ]
  const baseBounds = boundsOf(basePoints)
  const baseViewWidth = baseBounds.width + 2 * pad
  const scaleGuess =
    renderedWidth > 0 ? renderedWidth / Math.max(baseViewWidth, 1) : 0
  const fontGuess =
    scaleGuess > 0 ? clamp(LABEL_TARGET_PX / scaleGuess, 1.2, 20) : 4

  const guessBounds = boundsOf(pointsForBounds(piece, fontGuess, notchLabels))
  const finalScale =
    renderedWidth > 0
      ? renderedWidth / Math.max(guessBounds.width + 2 * pad, 1)
      : scaleGuess
  const fontMm =
    finalScale > 0 ? clamp(LABEL_TARGET_PX / finalScale, 1.2, 20) : fontGuess

  const contentBounds = boundsOf(pointsForBounds(piece, fontMm, notchLabels))
  const viewMinX = contentBounds.minX - pad
  const viewMinY = contentBounds.minY - pad
  const viewWidth = contentBounds.width + 2 * pad
  const viewHeight = contentBounds.height + 2 * pad
  const viewBox = `${viewMinX} ${viewMinY} ${viewWidth} ${viewHeight}`

  const aspect = cutBounds.width / Math.max(cutBounds.height, 1)
  const wide = aspect > 10
  const scaleBarMm =
    units === 'imperial'
      ? niceImperialScaleBar(
          Math.max(contentBounds.width, contentBounds.height),
          wide,
        )
      : niceScaleBar(
          Math.max(contentBounds.width, contentBounds.height),
          wide,
        )
  const widthPercent = wide ? Math.min(1000, Math.max(100, aspect * 12)) : 100
  const scaleBarPx = renderedWidth > 0 ? (scaleBarMm * renderedWidth) / viewWidth : 60

  const seamAllowancePath = `${polygonPath(piece.cut)} ${polygonPath(piece.seam)}`

  return (
    <div className={`piece-drawing-wrap${wide ? ' wide' : ''}`}>
      <svg
        ref={svgRef}
        className="piece-svg"
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${piece.name} pattern piece`}
        style={{ width: `${widthPercent}%` }}
      >
        <defs>
          <pattern
            id="piece-excess-hatch"
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <path
              d="M0 0 V5 M0 0 H5"
              stroke="#9ca3af"
              strokeWidth="0.35"
            />
          </pattern>
        </defs>

        <path
          d={seamAllowancePath}
          fill="#e9e7e1"
          fillRule="evenodd"
          stroke="none"
        />

        {(piece.excessZones ?? []).map((zone, zoneIndex) => {
          const cx =
            zone.polygon.reduce((sum, point) => sum + point.x, 0) /
            Math.max(zone.polygon.length, 1)
          const cy =
            zone.polygon.reduce((sum, point) => sum + point.y, 0) /
            Math.max(zone.polygon.length, 1)
          return (
            <g key={`excess-${zoneIndex}`}>
              <path
                d={polygonPath(zone.polygon)}
                fill="url(#piece-excess-hatch)"
                stroke="#9ca3af"
                strokeWidth={1}
                strokeDasharray="3 2"
                vectorEffect="non-scaling-stroke"
              >
                <title>{zone.label}</title>
              </path>
              <text
                x={cx}
                y={cy}
                fontSize={Math.min(fontMm, 6)}
                fontWeight={700}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#6b7280"
                stroke="#ffffff"
                strokeWidth={Math.min(fontMm, 6) * 0.35}
                paintOrder="stroke"
                fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
              >
                {zone.label}
              </text>
            </g>
          )
        })}

        <path
          d={polygonPath(piece.cut)}
          fill="none"
          stroke="#1b1a18"
          strokeWidth={1.4}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={polygonPath(piece.seam)}
          fill="none"
          stroke="#1f3a5f"
          strokeWidth={1.2}
          strokeDasharray="5 4"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />

        {piece.placements.map((placement, placementIndex) => {
          const outer = {
            x: placement.point.x + placement.normal.x * SEAM_ALLOWANCE_MM,
            y: placement.point.y + placement.normal.y * SEAM_ALLOWANCE_MM,
          }
          return (
            <g key={`guide-${placement.id}-${placementIndex}`}>
              <line
                x1={outer.x}
                y1={outer.y}
                x2={placement.point.x}
                y2={placement.point.y}
                stroke={PLACEMENT_COLORS[placement.kind]}
                strokeWidth={1.8}
                strokeDasharray="3 2"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              >
                <title>{`${placement.id} ${placement.label} placement mark`}</title>
              </line>
              <circle
                cx={placement.point.x}
                cy={placement.point.y}
                r={1.6}
                fill={PLACEMENT_COLORS[placement.kind]}
                stroke="#ffffff"
                strokeWidth={0.8}
                vectorEffect="non-scaling-stroke"
              >
                <title>{`${placement.id} ${placement.label}`}</title>
              </circle>
            </g>
          )
        })}

        {piece.specialSeams.map((seam, index) => (
          <line
            key={`${seam.kind}-${index}`}
            x1={seam.a.x}
            y1={seam.a.y}
            x2={seam.b.x}
            y2={seam.b.y}
            stroke={seam.kind === 'zipper' ? '#7c3aed' : '#ea580c'}
            strokeWidth={1.8}
            strokeDasharray="2 2"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          >
            <title>{seam.label}</title>
          </line>
        ))}

        {piece.notches.map((notch, index) => {
          const color = NOTCH_COLORS[notch.source]
          if (notch.source === 'outline') {
            return (
              <path
                key={`${notch.id}-${index}`}
                className="piece-corner-notch"
                d={cornerNotchPath(notch)}
                fill="none"
                stroke={color}
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              >
                <title>{`${notch.id} ${notch.label}`}</title>
              </path>
            )
          }
          const length = 6
          const x2 = notch.point.x + notch.direction.x * length
          const y2 = notch.point.y + notch.direction.y * length
          return (
            <line
              key={`${notch.id}-${index}`}
              x1={notch.point.x}
              y1={notch.point.y}
              x2={x2}
              y2={y2}
              stroke={color}
              strokeWidth={1.2}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            >
              <title>{`${notch.id} ${notch.label}`}</title>
            </line>
          )
        })}

        {piece.placements.map((placement, placementIndex) => {
          const pos = placementIdPosition(placement, fontMm)
          return (
            <text
              key={`placement-label-${placement.id}-${placementIndex}`}
              x={pos.x}
              y={pos.y}
              fontSize={fontMm}
              fontWeight={700}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={PLACEMENT_COLORS[placement.kind]}
              stroke="#ffffff"
              strokeWidth={fontMm * 0.35}
              paintOrder="stroke"
              fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
            >
              {placement.id}
            </text>
          )
        })}

        {notchLabels.map((notch, index) => {
          const pos = notchIdPosition(notch, fontMm)
          return (
            <text
              key={`${notch.id}-label-${index}`}
              x={pos.x}
              y={pos.y}
              fontSize={fontMm}
              fontWeight={700}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={NOTCH_COLORS[notch.source]}
              stroke="#ffffff"
              strokeWidth={fontMm * 0.35}
              paintOrder="stroke"
              fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
            >
              {notch.id}
            </text>
          )
        })}

      </svg>
      <div className="piece-drawing-foot">
        <span className="piece-size">
          Width {formatLength(piece.dimensions.cutWidthMm, units)} · Height{' '}
          {formatLength(piece.dimensions.cutHeightMm, units)}
        </span>
        <span className="piece-scale">
          <span
            className="scale-bar"
            style={{ width: `${scaleBarPx}px` }}
            aria-hidden="true"
          />
          <span className="piece-scale-caption">
            Scale bar: {formatLength(scaleBarMm, units)}
            {wide ? ' · scroll sideways to inspect' : ''}
          </span>
        </span>
      </div>
    </div>
  )
}
