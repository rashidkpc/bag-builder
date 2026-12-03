import { PADDING_THICKNESS_MM, SEAM_ALLOWANCE_MM } from '../model'
import type { AssemblyPanelDiagram, AssemblyStep, PatternPiece } from '../pattern/types'
import type { ReactNode } from 'react'
import type { Pt } from '../geometry/types'
import { area } from '../geometry/polygon'
import { boundsOf } from '../pattern/dimensions'
import { NOTCH_COLORS, PLACEMENT_COLORS } from '../pattern/markColors'
import { HYDRATION_PORT_COLOR } from '../patternColors'
import { formatLength } from '../lib/units'
import { useUnits } from '../store/units'

const PIECE_FILL = '#f0efeb'
const PIECE_STROKE = '#1b1a18'
const PIECE_SEAM = '#6d6254'
const NEW_PIECE_FILL = '#fee2e2'
const NEW_PIECE_STROKE = '#dc2626'
const NEW_PIECE_SEAM = '#b91c1c'

function polygonPath(points: Pt[]): string {
  if (points.length < 3) return ''
  return `${points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')} Z`
}

function representative(
  pieces: PatternPiece[],
  group: PatternPiece['group'],
): PatternPiece | null {
  return pieces
    .filter((piece) => piece.group === group)
    .reduce<PatternPiece | null>(
      (best, piece) =>
        !best || piece.placements.length > best.placements.length ? piece : best,
      null,
    )
}

function inwardFootprint(
  footprint: Pt[],
  point: Pt,
  normal: Pt,
): Pt[] {
  return footprint.map((corner) => {
    const depth =
      (corner.x - point.x) * normal.x + (corner.y - point.y) * normal.y
    return {
      x: corner.x - 2 * depth * normal.x + normal.x * SEAM_ALLOWANCE_MM,
      y: corner.y - 2 * depth * normal.y + normal.y * SEAM_ALLOWANCE_MM,
    }
  })
}

function PieceThumbnail({
  piece,
  isNew = false,
  showQuantity = true,
  showPlacements = false,
  placementStyle = 'boxes',
}: {
  piece: PatternPiece
  isNew?: boolean
  showQuantity?: boolean
  showPlacements?: boolean
  placementStyle?: 'boxes' | 'marks'
}) {
  const pieceFill = isNew ? NEW_PIECE_FILL : PIECE_FILL
  const pieceStroke = isNew ? NEW_PIECE_STROKE : PIECE_STROKE
  const seamStroke = isNew ? NEW_PIECE_SEAM : PIECE_SEAM
  const framingPoints = showPlacements
    ? [
        ...piece.cut,
        ...piece.placements.flatMap((placement) =>
          placementStyle === 'boxes'
            ? [
                placement.point,
                ...placement.footprints.flatMap((footprint) =>
                  inwardFootprint(
                    footprint,
                    placement.point,
                    placement.normal,
                  ),
                ),
              ]
            : [placement.point],
        ),
      ]
    : piece.cut
  const bounds = boundsOf(framingPoints)
  const pad = Math.max(4, Math.max(bounds.width, bounds.height) * 0.06)
  const viewBox = `${bounds.minX - pad} ${bounds.minY - pad} ${
    bounds.width + 2 * pad
  } ${bounds.height + 2 * pad}`
  const markerRadius = Math.max(2, Math.min(bounds.width, bounds.height) * 0.025)

  return (
    <div className="assembly-piece-thumb">
      <svg
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${piece.name} pattern piece`}
      >
        <path
          d={polygonPath(piece.cut)}
          fill={pieceFill}
          stroke={pieceStroke}
          strokeWidth={isNew ? 1.8 : 1.3}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={polygonPath(piece.seam)}
          fill="none"
          stroke={seamStroke}
          strokeWidth={1.1}
          strokeDasharray="4 3"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {showPlacements &&
          piece.placements.map((placement, placementIndex) => {
            const color = PLACEMENT_COLORS[placement.kind]
            if (placementStyle === 'marks') {
              const outer = {
                x: placement.point.x + placement.normal.x * SEAM_ALLOWANCE_MM,
                y: placement.point.y + placement.normal.y * SEAM_ALLOWANCE_MM,
              }
              return (
                <line
                  key={`${placement.id}-${placement.kind}-${placementIndex}`}
                  x1={outer.x}
                  y1={outer.y}
                  x2={placement.point.x}
                  y2={placement.point.y}
                  stroke={color}
                  strokeWidth={1.8}
                  strokeDasharray="3 2"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                >
                  <title>{`${placement.id} ${placement.label}`}</title>
                </line>
              )
            }
            return (
              <g key={`${placement.id}-${placement.kind}-${placementIndex}`}>
                {placement.footprints.map((footprint, index) => {
                  const inward = inwardFootprint(
                    footprint,
                    placement.point,
                    placement.normal,
                  )
                  return (
                    <polygon
                      key={`${placement.id}-footprint-${index}`}
                      points={inward
                        .map((point) => `${point.x},${point.y}`)
                        .join(' ')}
                      fill={color}
                      fillOpacity={0.16}
                      stroke={color}
                      strokeWidth={1.1}
                      strokeDasharray="4 2"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    >
                      <title>{`${placement.id} ${placement.label}`}</title>
                    </polygon>
                  )
                })}
                <circle
                  cx={placement.point.x}
                  cy={placement.point.y}
                  r={markerRadius}
                  fill={color}
                  stroke="#ffffff"
                  strokeWidth={0.8}
                  vectorEffect="non-scaling-stroke"
                >
                  <title>{`${placement.id} ${placement.label}`}</title>
                </circle>
              </g>
            )
          })}
      </svg>
      <span className="assembly-piece-thumb-label">
        <strong>{piece.id}</strong> {piece.name}
        {showQuantity && piece.quantity > 1 ? ` ×${piece.quantity}` : ''}
      </span>
    </div>
  )
}

function PanelDiagramThumbnail({
  panel,
  garageIsNew = false,
  zipperIsNew = false,
  placementStyle = 'none',
  showGarageSewnEdges = false,
  showAttachedStrip = false,
  label = panel.label,
}: {
  panel: AssemblyPanelDiagram
  garageIsNew?: boolean
  zipperIsNew?: boolean
  placementStyle?: 'none' | 'marks' | 'boxes'
  showGarageSewnEdges?: boolean
  showAttachedStrip?: boolean
  label?: string
}) {
  const pieceFill = PIECE_FILL
  const pieceStroke = PIECE_STROKE
  const seamStroke = PIECE_SEAM
  const garageFill = garageIsNew ? NEW_PIECE_FILL : PIECE_FILL
  const garageStroke = garageIsNew ? NEW_PIECE_STROKE : PIECE_SEAM
  const placements = panel.placements ?? []
  const cutOutline = panel.cutOutline ?? panel.outline
  const hydrationPort = panel.hydrationPort ?? null
  const outlineBounds = boundsOf(panel.outline)
  const hydrationFont = Math.max(
    3,
    Math.min(outlineBounds.width, outlineBounds.height) * 0.035,
  )
  const hydrationCenter = {
    x: outlineBounds.minX + outlineBounds.width / 2,
    y: outlineBounds.minY + outlineBounds.height / 2,
  }
  const hydrationLabel = hydrationPort
    ? (() => {
        const dx = hydrationPort.x - hydrationCenter.x
        const dy = hydrationPort.y - hydrationCenter.y
        const length = Math.hypot(dx, dy) || 1
        const offset = hydrationFont * 1.6
        return {
          x: hydrationPort.x + (dx / length) * offset,
          y: hydrationPort.y + (dy / length) * offset,
        }
      })()
    : null
  const framingPoints = [
    ...cutOutline,
    ...panel.outline,
    ...placements.flatMap((placement) =>
      placementStyle === 'boxes'
        ? [
            placement.point,
            ...placement.footprints.flatMap((footprint) =>
              inwardFootprint(footprint, placement.point, placement.normal),
            ),
          ]
        : [placement.point],
    ),
    ...(panel.garage ?? []),
    ...(panel.zipper ? [panel.zipper.a, panel.zipper.b] : []),
    ...(hydrationPort && hydrationLabel
      ? [hydrationPort, hydrationLabel]
      : []),
  ]
  const bounds = boundsOf(framingPoints)
  const basePad = Math.max(4, Math.max(bounds.width, bounds.height) * 0.06)
  const pad = showAttachedStrip ? basePad * 2 : basePad
  const viewBox = `${bounds.minX - pad} ${bounds.minY - pad} ${
    bounds.width + 2 * pad
  } ${bounds.height + 2 * pad}`
  const markerRadius = Math.max(
    2,
    Math.min(bounds.width, bounds.height) * 0.025,
  )

  return (
    <div className="assembly-panel">
      <svg
        className="assembly-panel-svg"
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${label} assembled panel`}
      >
        {showAttachedStrip && (
          <path
            className="assembly-attached-strip"
            d={polygonPath(cutOutline)}
            fill="none"
            stroke="#d6d0c4"
            strokeWidth={12}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          >
            <title>Attached perimeter strip</title>
          </path>
        )}
        <path
          d={polygonPath(cutOutline)}
          fill={pieceFill}
          stroke={pieceStroke}
          strokeWidth={1.2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={polygonPath(panel.outline)}
          fill="none"
          stroke={seamStroke}
          strokeWidth={1}
          strokeDasharray="4 3"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        >
          <title>Seam line</title>
        </path>
        {panel.seams.map((seam, index) => (
          <line
            key={`seam-${index}`}
            x1={seam.a.x}
            y1={seam.a.y}
            x2={seam.b.x}
            y2={seam.b.y}
            stroke={seamStroke}
            strokeWidth={1.1}
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {panel.zipper && (
          <line
            x1={panel.zipper.a.x}
            y1={panel.zipper.a.y}
            x2={panel.zipper.b.x}
            y2={panel.zipper.b.y}
            stroke={zipperIsNew ? NEW_PIECE_STROKE : PIECE_SEAM}
            strokeWidth={2.4}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          >
            <title>Zipper</title>
          </line>
        )}
        {panel.garage &&
          (showGarageSewnEdges ? (
            <>
              <polygon
                points={panel.garage
                  .map((point) => `${point.x},${point.y}`)
                  .join(' ')}
                fill={garageFill}
                fillOpacity={0.55}
                stroke="none"
                strokeLinejoin="round"
              />
              <polyline
                points={panel.garage
                  .map((point) => `${point.x},${point.y}`)
                  .join(' ')}
                fill="none"
                stroke={garageStroke}
                strokeWidth={2.8}
                strokeDasharray="6 3"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              >
                <title>Sewn garage edges</title>
              </polyline>
              <line
                x1={panel.garage[panel.garage.length - 1].x}
                y1={panel.garage[panel.garage.length - 1].y}
                x2={panel.garage[0].x}
                y2={panel.garage[0].y}
                stroke={garageStroke}
                strokeWidth={1.4}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              >
                <title>Free edge — turn under and leave unsewn</title>
              </line>
            </>
          ) : (
            <polygon
              points={panel.garage
                .map((point) => `${point.x},${point.y}`)
                .join(' ')}
              fill={garageFill}
              fillOpacity={0.55}
              stroke={garageStroke}
              strokeWidth={1.2}
              strokeDasharray="4 2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            >
              <title>Zipper garage</title>
            </polygon>
          ))}
        {hydrationPort && hydrationLabel && (
          <g>
            <title>H1 Hydration port</title>
            <line
              x1={hydrationPort.x}
              y1={hydrationPort.y}
              x2={hydrationLabel.x}
              y2={hydrationLabel.y}
              stroke={HYDRATION_PORT_COLOR}
              strokeWidth="1.2"
              strokeDasharray="4 3"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <circle
              cx={hydrationPort.x}
              cy={hydrationPort.y}
              r={markerRadius * 0.9}
              fill={HYDRATION_PORT_COLOR}
              stroke="#ffffff"
              strokeWidth="0.9"
              vectorEffect="non-scaling-stroke"
            >
              <title>H1 Hydration port</title>
            </circle>
            <text
              x={hydrationLabel.x}
              y={hydrationLabel.y}
              fontSize={hydrationFont}
              fontWeight={700}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={HYDRATION_PORT_COLOR}
              stroke="#ffffff"
              strokeWidth={hydrationFont * 0.35}
              paintOrder="stroke"
              fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
            >
              H1
            </text>
          </g>
        )}
        {placements.map((placement, placementIndex) => {
          const color = PLACEMENT_COLORS[placement.kind]
          if (placementStyle === 'marks') {
            const outer = {
              x: placement.point.x + placement.normal.x * SEAM_ALLOWANCE_MM,
              y: placement.point.y + placement.normal.y * SEAM_ALLOWANCE_MM,
            }
            return (
              <line
                key={`${placement.id}-${placement.kind}-${placementIndex}`}
                x1={outer.x}
                y1={outer.y}
                x2={placement.point.x}
                y2={placement.point.y}
                stroke={color}
                strokeWidth={1.8}
                strokeDasharray="3 2"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              >
                <title>{`${placement.id} ${placement.label}`}</title>
              </line>
            )
          }
          if (placementStyle === 'boxes') {
            return (
              <g key={`${placement.id}-${placement.kind}-${placementIndex}`}>
                {placement.footprints.map((footprint, index) => {
                  const inward = inwardFootprint(
                    footprint,
                    placement.point,
                    placement.normal,
                  )
                  return (
                    <polygon
                      key={`${placement.id}-footprint-${index}`}
                      points={inward
                        .map((point) => `${point.x},${point.y}`)
                        .join(' ')}
                      fill={color}
                      fillOpacity={0.16}
                      stroke={color}
                      strokeWidth={1.1}
                      strokeDasharray="4 2"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    >
                      <title>{`${placement.id} ${placement.label}`}</title>
                    </polygon>
                  )
                })}
                <circle
                  cx={placement.point.x}
                  cy={placement.point.y}
                  r={markerRadius}
                  fill={color}
                  stroke="#ffffff"
                  strokeWidth={0.8}
                  vectorEffect="non-scaling-stroke"
                >
                  <title>{`${placement.id} ${placement.label}`}</title>
                </circle>
              </g>
            )
          }
          return null
        })}
      </svg>
      <span className="assembly-panel-label">{label}</span>
    </div>
  )
}

function PieceGrid({
  pieces,
  limit = 8,
  newPieceIds,
  size = 'normal',
}: {
  pieces: PatternPiece[]
  limit?: number
  newPieceIds?: ReadonlySet<string>
  size?: 'normal' | 'large'
}) {
  if (pieces.length === 0) {
    return <p className="assembly-diagram-empty">No pieces for this step.</p>
  }
  return (
    <>
      <div
        className={`assembly-piece-grid${
          size === 'large' ? ' is-large' : ''
        }`}
      >
        {pieces.slice(0, limit).map((piece) => (
          <PieceThumbnail
            key={piece.id}
            piece={piece}
            isNew={newPieceIds?.has(piece.id) ?? false}
          />
        ))}
      </div>
      {pieces.length > limit && (
        <p className="assembly-more">+ {pieces.length - limit} more pieces</p>
      )}
    </>
  )
}

function ArrowLabel({ label }: { label: string }) {
  return (
    <span className="assembly-arrow" aria-hidden="true">
      <span className="assembly-arrow-line">→</span>
      <span className="assembly-arrow-label">{label}</span>
    </span>
  )
}

function StripBar({
  piece,
  isNew = false,
  showPieceMeta = false,
  label = 'Perimeter Strips',
}: {
  piece?: PatternPiece
  isNew?: boolean
  showPieceMeta?: boolean
  label?: string
}) {
  const units = useUnits()
  const width = Math.max(piece?.dimensions.cutWidthMm ?? 2020, 1)
  const height = Math.max(piece?.dimensions.cutHeightMm ?? 50, 1)
  const pad = Math.max(height * 0.08, 0.5)
  const breakStart = width * 0.46
  const breakEnd = width * 0.5
  const breakGap = breakEnd - breakStart
  const notchDepth = Math.min(height / 2, SEAM_ALLOWANCE_MM)
  const seamTop = SEAM_ALLOWANCE_MM
  const seamBottom = height - SEAM_ALLOWANCE_MM
  const notchFont = Math.min(Math.max(height * 0.22, 4), 8)
  const seenNotches = new Set<string>()
  const notches = (piece?.notches ?? [])
    .filter((notch) => {
      const key = `${notch.id}:${notch.source}:${notch.point.x.toFixed(1)}`
      if (seenNotches.has(key)) return false
      seenNotches.add(key)
      return true
    })
    .sort((a, b) => a.point.x - b.point.x)
  const leftSeam = `M ${SEAM_ALLOWANCE_MM} ${seamTop} H ${breakStart} M ${SEAM_ALLOWANCE_MM} ${seamBottom} H ${breakStart} M ${SEAM_ALLOWANCE_MM} ${seamTop} V ${seamBottom}`
  const rightSeam = `M ${breakEnd} ${seamTop} H ${width - SEAM_ALLOWANCE_MM} M ${breakEnd} ${seamBottom} H ${width - SEAM_ALLOWANCE_MM} M ${width - SEAM_ALLOWANCE_MM} ${seamTop} V ${seamBottom}`
  const breakLines = [
    { x1: breakStart, x2: breakStart + breakGap * 0.35 },
    { x1: breakEnd - breakGap * 0.35, x2: breakEnd },
  ]
  const pieceFill = isNew ? NEW_PIECE_FILL : PIECE_FILL
  const pieceStroke = isNew ? NEW_PIECE_STROKE : PIECE_STROKE
  const seamStroke = isNew ? NEW_PIECE_SEAM : PIECE_SEAM

  return (
    <div
      className="assembly-strip-bar"
      role="img"
      aria-label={`${label}, approximately ${formatLength(width, units)} long, shown with a break`}
    >
      <svg
        viewBox={`${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <rect
          x="0"
          y="0"
          width={breakStart}
          height={height}
          fill={pieceFill}
          stroke={pieceStroke}
          strokeWidth={isNew ? 1.8 : 1.2}
          vectorEffect="non-scaling-stroke"
        />
        <rect
          x={breakEnd}
          y="0"
          width={width - breakEnd}
          height={height}
          fill={pieceFill}
          stroke={pieceStroke}
          strokeWidth={isNew ? 1.8 : 1.2}
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="assembly-strip-seam"
          d={leftSeam}
          fill="none"
          stroke={seamStroke}
          strokeWidth="1"
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="assembly-strip-seam"
          d={rightSeam}
          fill="none"
          stroke={seamStroke}
          strokeWidth="1"
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
        {notches.map((notch) => {
          const x = notch.point.x
          if (x < 0 || x > width || (x > breakStart && x < breakEnd)) return null
          const color = NOTCH_COLORS[notch.source]
          const corner = notch.source === 'outline'
          return (
            <g
              key={`${notch.id}-${notch.source}-${x.toFixed(1)}`}
              className={`assembly-strip-notch${corner ? ' is-corner' : ''}`}
            >
              {corner ? (
                <>
                  <path
                    d={`M ${x - 2.4} ${seamTop} L ${x} ${seamTop - notchDepth} L ${x + 2.4} ${seamTop}`}
                    fill="none"
                    stroke={color}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={`M ${x - 2.4} ${seamBottom} L ${x} ${seamBottom + notchDepth} L ${x + 2.4} ${seamBottom}`}
                    fill="none"
                    stroke={color}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={x}
                    y={seamTop + notchFont}
                    fontSize={notchFont}
                    fontWeight={700}
                    textAnchor="middle"
                    fill={color}
                  >
                    {notch.id}
                  </text>
                </>
              ) : (
                <>
                  <line
                    x1={x}
                    y1={seamTop}
                    x2={x}
                    y2={seamTop - notchDepth}
                    stroke={color}
                    strokeWidth="1.4"
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1={x}
                    y1={seamBottom}
                    x2={x}
                    y2={seamBottom + notchDepth}
                    stroke={color}
                    strokeWidth="1.4"
                    vectorEffect="non-scaling-stroke"
                  />
                </>
              )}
              <title>{`${notch.id} ${notch.label}`}</title>
            </g>
          )
        })}
        {breakLines.map((line) => (
          <line
            key={line.x1}
            className="assembly-strip-break"
            x1={line.x1}
            y1={height * 1.08}
            x2={line.x2}
            y2={-height * 0.08}
            stroke={pieceStroke}
            strokeWidth="1.4"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <span className="assembly-strip-labels">
        <span className="assembly-piece-thumb-label">
          {showPieceMeta && piece ? (
            <>
              <strong>{piece.id}</strong> {label}
              {piece.quantity > 1 ? ` ×${piece.quantity}` : ''}
            </>
          ) : (
            label
          )}
        </span>
        <span className="assembly-strip-dimension">
          ≈ {formatLength(width, units)} long
        </span>
      </span>
    </div>
  )
}

const FOAM_FILL = '#fef3c7'
const FOAM_STROKE = '#d97706'

function StripFigure({
  title,
  caption,
  children,
}: {
  title: string
  caption: string
  children: ReactNode
}) {
  return (
    <figure className="assembly-strip-figure">
      <svg viewBox="0 0 160 96" role="img" aria-label={title}>
        <title>{title}</title>
        {children}
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  )
}

function StripSandwich({ hasPadding }: { hasPadding: boolean }) {
  return (
    <StripFigure
      title="Stitch both long edges of the sandwich"
      caption={
        hasPadding
          ? 'Stitch both long edges, keeping the foam out of the seams.'
          : 'Stitch both long edges with a smaller allowance.'
      }
    >
      {hasPadding ? (
        <>
          <rect
            x="10"
            y="30"
            width="140"
            height="8"
            rx="2"
            fill={PIECE_FILL}
            stroke={PIECE_STROKE}
            strokeWidth="1.1"
          />
          <rect
            x="26"
            y="38"
            width="108"
            height="16"
            rx="2"
            fill={FOAM_FILL}
            stroke={FOAM_STROKE}
            strokeWidth="1.1"
          />
          <rect
            x="10"
            y="54"
            width="140"
            height="8"
            rx="2"
            fill={PIECE_FILL}
            stroke={PIECE_STROKE}
            strokeWidth="1.1"
          />
          <line
            x1="14"
            y1="28"
            x2="14"
            y2="64"
            stroke={PIECE_SEAM}
            strokeWidth="1.4"
            strokeDasharray="3 2"
          />
          <line
            x1="146"
            y1="28"
            x2="146"
            y2="64"
            stroke={PIECE_SEAM}
            strokeWidth="1.4"
            strokeDasharray="3 2"
          />
        </>
      ) : (
        <>
          <rect
            x="10"
            y="36"
            width="140"
            height="10"
            rx="2"
            fill={PIECE_FILL}
            stroke={PIECE_STROKE}
            strokeWidth="1.1"
          />
          <rect
            x="10"
            y="46"
            width="140"
            height="10"
            rx="2"
            fill={PIECE_FILL}
            stroke={PIECE_STROKE}
            strokeWidth="1.1"
          />
          <line
            x1="14"
            y1="34"
            x2="14"
            y2="58"
            stroke={PIECE_SEAM}
            strokeWidth="1.4"
            strokeDasharray="3 2"
          />
          <line
            x1="146"
            y1="34"
            x2="146"
            y2="58"
            stroke={PIECE_SEAM}
            strokeWidth="1.4"
            strokeDasharray="3 2"
          />
        </>
      )}
    </StripFigure>
  )
}

function ZipperIllustration() {
  const teeth = Array.from({ length: 29 }, (_, index) => 12 + index * 12)
  return (
    <div
      className="assembly-zipper-figure"
      role="img"
      aria-label="Closed zipper with the pull near the middle"
    >
      <svg viewBox="0 0 360 76">
        <title>Closed zipper with the pull near the middle</title>
        <rect
          x="4"
          y="13"
          width="352"
          height="18"
          rx="2"
          fill="#ece9e2"
          stroke="#9a9387"
          strokeWidth="1"
        />
        <rect
          x="4"
          y="45"
          width="352"
          height="18"
          rx="2"
          fill="#ece9e2"
          stroke="#9a9387"
          strokeWidth="1"
        />
        <line
          x1="4"
          y1="17"
          x2="356"
          y2="17"
          stroke="#b7b0a4"
          strokeWidth="1"
          strokeDasharray="4 3"
        />
        <line
          x1="4"
          y1="59"
          x2="356"
          y2="59"
          stroke="#b7b0a4"
          strokeWidth="1"
          strokeDasharray="4 3"
        />
        {teeth.map((x, index) => (
          <rect
            key={`top-${x}`}
            x={x}
            y="31"
            width="5"
            height="6"
            rx="1.2"
            fill="#6b7280"
            transform={index % 2 === 0 ? undefined : 'translate(4.5 0)'}
          />
        ))}
        {teeth.map((x, index) => (
          <rect
            key={`bottom-${x}`}
            x={x}
            y="39"
            width="5"
            height="6"
            rx="1.2"
            fill="#4b5563"
            transform={index % 2 === 0 ? 'translate(4.5 0)' : undefined}
          />
        ))}
        <rect x="5" y="29" width="4" height="18" rx="1" fill="#6b7280" />
        <rect x="351" y="29" width="4" height="18" rx="1" fill="#6b7280" />
        <g transform="rotate(-90 180 38)">
          <path
            d="M 173 37 L 187 37 L 190 45 L 188 58 C 188 66 184 70 180 70 C 176 70 172 66 172 58 L 170 45 Z M 175 47 L 185 47 C 187 52 187 56 185 60 C 183 65 177 65 175 60 C 173 56 173 52 175 47 Z"
            fill="#dc2626"
            fillRule="evenodd"
            stroke="#991b1b"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M 176 7 L 184 7 L 188 16 C 193 22 194 30 189 35 L 187 39 L 173 39 L 171 35 C 166 30 167 22 172 16 Z"
            fill="#dc2626"
            stroke="#991b1b"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect
            x="176"
            y="8"
            width="8"
            height="29"
            rx="3"
            fill="#f87171"
            stroke="#991b1b"
            strokeWidth="1"
          />
        </g>
      </svg>
      <span className="assembly-zipper-caption">Zipper</span>
    </div>
  )
}

export function AssemblyDiagram({
  step,
  pieces,
}: {
  step: AssemblyStep
  pieces: PatternPiece[]
}) {
  const units = useUnits()
  if (!step.diagram) return null
  const byId = new Map(pieces.map((piece) => [piece.id, piece]))
  const selected = step.pieceIds
    .map((id) => byId.get(id))
    .filter((piece): piece is PatternPiece => Boolean(piece))
  const newPieceIds = new Set(step.newPieceIds ?? [])
  const garageIsNew = [...newPieceIds].some(
    (id) => byId.get(id)?.group === 'garage',
  )
  const isNewPiece = (piece: PatternPiece) => newPieceIds.has(piece.id)

  if (step.diagram === 'test-fit') {
    return (
      <div className="assembly-diagram">
        <PieceGrid
          pieces={selected}
          limit={6}
          newPieceIds={newPieceIds}
          size="large"
        />
      </div>
    )
  }

  if (step.diagram === 'cut') {
    const isStripGroup = (group: PatternPiece['group']) =>
      group === 'strip' || group === 'zip-strip'
    const cutPieces = selected.filter((piece) => !isStripGroup(piece.group))
    const stripPieces = selected.filter((piece) => isStripGroup(piece.group))
    return (
      <div className="assembly-diagram">
        <PieceGrid
          pieces={cutPieces}
          limit={cutPieces.length}
          newPieceIds={newPieceIds}
        />
        {stripPieces.length > 0 && (
          <div className="assembly-strip-piece-row">
            {stripPieces.map((piece) => (
              <StripBar
                key={piece.id}
                piece={piece}
                isNew={isNewPiece(piece)}
                showPieceMeta
                label={piece.name}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  if (step.diagram === 'split') {
    const panels = step.panels ?? []
    return (
      <div className="assembly-diagram">
        {panels.length > 0 ? (
          <div className="assembly-panel-row">
            {panels.map((panel) => (
              <PanelDiagramThumbnail
                key={panel.label}
                panel={panel}
              />
            ))}
          </div>
        ) : (
          <PieceGrid pieces={selected} limit={8} newPieceIds={newPieceIds} />
        )}
      </div>
    )
  }

  if (step.diagram === 'zipper-ends') {
    const tab = selected.find((piece) => piece.group === 'zipper')
    return (
      <div className="assembly-diagram">
        <div className="assembly-join-row">
          {tab && (
            <PieceThumbnail
              piece={tab}
              isNew={isNewPiece(tab)}
              showQuantity={false}
            />
          )}
          <ZipperIllustration />
          {tab && (
            <PieceThumbnail
              piece={tab}
              isNew={isNewPiece(tab)}
              showQuantity={false}
            />
          )}
        </div>
      </div>
    )
  }

  if (step.diagram === 'zipper') {
    const panels = step.panels ?? []
    const tabs = selected.filter((piece) => piece.group === 'zipper')
    if (panels.length > 0) {
      return (
        <div className="assembly-diagram">
          <div className="assembly-panel-row">
            {panels.map((panel) => (
              <PanelDiagramThumbnail
                key={panel.label}
                panel={panel}
                zipperIsNew
              />
            ))}
          </div>
          {tabs.length > 0 && (
            <PieceGrid pieces={tabs} limit={2} newPieceIds={newPieceIds} />
          )}
        </div>
      )
    }
    const zipperPieces = selected
      .filter((piece) =>
        piece.specialSeams.some((seam) => seam.kind === 'zipper'),
      )
      .sort((a, b) => area(b.cut) - area(a.cut))
    if (zipperPieces.length >= 2) {
      return (
        <div className="assembly-diagram">
          <div className="assembly-join-row">
            <PieceThumbnail
              piece={zipperPieces[0]}
              isNew={isNewPiece(zipperPieces[0])}
            />
            <span className="assembly-zipper-bar">ZIPPER</span>
            <PieceThumbnail
              piece={zipperPieces[1]}
              isNew={isNewPiece(zipperPieces[1])}
            />
          </div>
          {tabs.length > 0 && (
            <PieceGrid pieces={tabs} limit={2} newPieceIds={newPieceIds} />
          )}
        </div>
      )
    }
    return (
      <div className="assembly-diagram">
        <PieceGrid pieces={selected} newPieceIds={newPieceIds} />
      </div>
    )
  }

  if (step.diagram === 'garage-flap') {
    const garage = selected.find((piece) => piece.group === 'garage')
    const strip = pieces.find((piece) => piece.group === 'zip-strip')
    return (
      <div className="assembly-diagram">
        <div className="assembly-join-row">
          {strip && <StripBar piece={strip} label={strip.name} />}
          <ArrowLabel label="over the zipper end" />
          {garage && (
            <PieceThumbnail piece={garage} isNew={isNewPiece(garage)} />
          )}
        </div>
      </div>
    )
  }

  if (step.diagram === 'garage') {
    const panels = step.panels ?? []
    if (panels.length > 0) {
      return (
        <div className="assembly-diagram">
          <div className="assembly-panel-row">
            {panels.map((panel) => (
              <PanelDiagramThumbnail
                key={panel.label}
                panel={panel}
                garageIsNew={garageIsNew}
                showGarageSewnEdges
              />
            ))}
          </div>
        </div>
      )
    }
    const garage = selected.find((piece) => piece.group === 'garage')
    const body = representative(pieces, 'camera')
    return (
      <div className="assembly-diagram">
        <div className="assembly-join-row">
          {body && <PieceThumbnail piece={body} isNew={isNewPiece(body)} />}
          <ArrowLabel label="overlay" />
          {garage && (
            <PieceThumbnail piece={garage} isNew={isNewPiece(garage)} />
          )}
        </div>
      </div>
    )
  }

  if (step.diagram === 'mark') {
    const panels = step.panels ?? []
    const strips = pieces.filter(
      (piece) => piece.group === 'strip' || piece.group === 'zip-strip',
    )
    if (panels.length > 0) {
      return (
        <div className="assembly-diagram">
          <div className="assembly-panel-row">
            {panels.map((panel) => (
              <PanelDiagramThumbnail
                key={panel.label}
                panel={panel}
                placementStyle="marks"
              />
            ))}
          </div>
          {strips.map((strip) => (
            <StripBar
              key={strip.id}
              piece={strip}
              isNew={isNewPiece(strip)}
              label={strip.name}
            />
          ))}
        </div>
      )
    }
    const camera = representative(pieces, 'camera')
    const far = representative(pieces, 'far')
    return (
      <div className="assembly-diagram">
        <div className="assembly-panel-row">
          {camera && (
            <div className="assembly-panel">
              <PieceThumbnail
                piece={camera}
                isNew={isNewPiece(camera)}
                showPlacements
                placementStyle="marks"
              />
              <span className="assembly-panel-label">Camera side</span>
            </div>
          )}
          {far && (
            <div className="assembly-panel">
              <PieceThumbnail
                piece={far}
                isNew={isNewPiece(far)}
                showPlacements
                placementStyle="marks"
              />
              <span className="assembly-panel-label">Far side</span>
            </div>
          )}
        </div>
        {strips.map((strip) => (
          <StripBar
            key={strip.id}
            piece={strip}
            isNew={isNewPiece(strip)}
            label={strip.name}
          />
        ))}
      </div>
    )
  }

  if (step.diagram === 'hardware') {
    const panels = step.panels ?? []
    if (panels.length > 0) {
      return (
        <div className="assembly-diagram">
          <div className="assembly-panel-row">
            {panels.map((panel) => (
              <PanelDiagramThumbnail
                key={panel.label}
                panel={panel}
                placementStyle="boxes"
              />
            ))}
          </div>
        </div>
      )
    }
    const camera = representative(pieces, 'camera')
    const far = representative(pieces, 'far')
    return (
      <div className="assembly-diagram">
        <div className="assembly-panel-row">
          {camera && (
            <div className="assembly-panel">
              <PieceThumbnail
                piece={camera}
                isNew={isNewPiece(camera)}
                showPlacements
              />
              <span className="assembly-panel-label">Camera side</span>
            </div>
          )}
          {far && (
            <div className="assembly-panel">
              <PieceThumbnail
                piece={far}
                isNew={isNewPiece(far)}
                showPlacements
              />
              <span className="assembly-panel-label">Far side</span>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (step.diagram === 'gusset') {
    const zipPieces = selected.filter((piece) => piece.group === 'zip-strip')
    const bottom = selected.find((piece) => piece.group === 'strip')
    return (
      <div className="assembly-diagram">
        <div className="assembly-strip-piece-row">
          {zipPieces[0] && (
            <StripBar
              piece={zipPieces[0]}
              isNew={isNewPiece(zipPieces[0])}
              label={zipPieces[0].name}
            />
          )}
          <span className="assembly-zipper-bar">ZIPPER</span>
          {zipPieces[1] && (
            <StripBar
              piece={zipPieces[1]}
              isNew={isNewPiece(zipPieces[1])}
              label={zipPieces[1].name}
            />
          )}
        </div>
        <div className="assembly-strip-piece-row">
          {bottom && (
            <StripBar
              piece={bottom}
              isNew={isNewPiece(bottom)}
              label={bottom.name}
            />
          )}
        </div>
        <ArrowLabel label="join both ends to form the gusset loop" />
      </div>
    )
  }

  if (step.diagram === 'strip') {
    const hasFoam = step.bomItems.includes('Foam padding')
    return (
      <div className="assembly-diagram">
        <StripSandwich hasPadding={hasFoam} />
        <div className="assembly-strip-legend">
          <span>
            <i className="assembly-strip-swatch fabric" /> Fabric strips
          </span>
          {hasFoam && (
            <span>
              <i className="assembly-strip-swatch foam" />{' '}
              {formatLength(PADDING_THICKNESS_MM, units)} foam padding
            </span>
          )}
        </div>
      </div>
    )
  }

  if (step.diagram === 'join-far') {
    const panels = step.panels ?? []
    const cameraPanel = panels[0]
    const farPanel = panels[1]
    const strip = pieces.find((piece) => piece.group === 'strip')
    if (cameraPanel && farPanel) {
      return (
        <div className="assembly-diagram">
          <div className="assembly-join-row">
            <PanelDiagramThumbnail
              panel={cameraPanel}
              placementStyle="boxes"
              showAttachedStrip={Boolean(strip)}
              label="Assembled camera side"
            />
            <ArrowLabel label="sew" />
            <PanelDiagramThumbnail panel={farPanel} placementStyle="boxes" />
          </div>
        </div>
      )
    }
    const far = representative(pieces, 'far')
    return (
      <div className="assembly-diagram">
        <div className="assembly-join-row">
          {far && <PieceThumbnail piece={far} isNew={isNewPiece(far)} />}
          <ArrowLabel label="sew" />
          <StripBar piece={strip} isNew={strip ? isNewPiece(strip) : false} />
        </div>
      </div>
    )
  }

  if (step.diagram === 'join-camera') {
    const panels = step.panels ?? []
    const body = representative(pieces, 'camera')
    const strip = pieces.find((piece) => piece.group === 'strip')
    return (
      <div className="assembly-diagram">
        <div className="assembly-join-row">
          {panels.length > 0 ? (
            <PanelDiagramThumbnail
              panel={panels[0]}
              placementStyle="boxes"
            />
          ) : (
            body && <PieceThumbnail piece={body} isNew={isNewPiece(body)} />
          )}
          <ArrowLabel label="sew" />
          <StripBar piece={strip} isNew={strip ? isNewPiece(strip) : false} />
        </div>
      </div>
    )
  }

  return null
}
