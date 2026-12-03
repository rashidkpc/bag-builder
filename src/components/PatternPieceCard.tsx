import { formatLength } from '../lib/units'
import { useUnits } from '../store/units'
import { useProjectStore } from '../store/project'
import type { PatternGroup, PatternPiece } from '../pattern/types'
import { PatternPieceDrawing } from './PatternPieceDrawing'

const GROUP_LABELS: Record<PatternGroup, string> = {
  camera: 'Camera side',
  far: 'Far side',
  'zip-strip': 'Zipper panel',
  strip: 'Body',
  garage: 'Garage',
  zipper: 'Zipper',
}

export function PatternPieceCard({ piece }: { piece: PatternPiece }) {
  const units = useUnits()
  const bagType = useProjectStore((s) => s.bagType)
  const isTopTube = bagType === 'top-tube'
  const groupLabel =
    piece.group === 'strip' && isTopTube
      ? 'Bottom panel'
      : GROUP_LABELS[piece.group]
  const placementIds = new Set(piece.placements.map((placement) => placement.id))
  const uniquePlacements = Array.from(
    new Map(piece.placements.map((placement) => [placement.id, placement])).values(),
  )
  const featureNotches = Array.from(
    new Map(
      piece.notches
        .filter(
          (notch) =>
            notch.source !== 'outline' &&
            !placementIds.has(notch.id),
        )
        .map((notch) => [notch.id, notch]),
    ).values(),
  )
  const markRows = [
    ...uniquePlacements.map((placement) => ({
      id: placement.id,
      label: placement.label,
    })),
    ...featureNotches.map((notch) => ({
      id: notch.id,
      label: notch.label,
    })),
  ].sort((a, b) =>
    a.id.localeCompare(b.id, undefined, { numeric: true }),
  )
  const cornerNotchIds = Array.from(
    new Set(
      piece.notches
        .filter((notch) => notch.source === 'outline')
        .map((notch) => notch.id),
    ),
  )

  return (
    <article className="piece-card">
      <header className="piece-card-head">
        <div className="piece-title">
          <span className="piece-id">{piece.id}</span>
          <div>
            <h3>
              {piece.name}
              {piece.quantity > 1 && (
                <span className="piece-qty">× {piece.quantity}</span>
              )}
            </h3>
            <div className="piece-badges">
              <span className="piece-group">{groupLabel}</span>
            </div>
          </div>
        </div>
      </header>

      <PatternPieceDrawing piece={piece} />

      {piece.group === 'strip' &&
        (isTopTube ? (
          <p className="piece-dimension-note">
            Bottom panel. Cut one. Its short ends join the zip panel at the two
            transverse gusset seams.
          </p>
        ) : (
          <>
            <p className="piece-dimension-note">
              Suggested cut length:{' '}
              {formatLength(piece.dimensions.cutWidthMm + 50, units)}. Add{' '}
              {formatLength(50, units)}; the extra is mostly trimmed at the
              hydration-port overlap.
            </p>
            <p className="piece-dimension-note">
              Cut two: one outer strip and one inner strip. The inner strip can be
              a different fabric; it acts as a lining.
            </p>
          </>
        ))}

      {piece.group === 'zip-strip' && (
        <p className="piece-dimension-note">
          Cut one for each side of the zipper. The long edge marked as the zipper
          seam joins the zipper tape; the short ends join the bottom panel.
        </p>
      )}

      {(markRows.length > 0 || piece.placements.length > 0) && (
        <div className="piece-placements">
          <h4>Marks</h4>
          <table className="dims-table">
            <thead>
              <tr>
                <th>Mark</th>
                <th>Placement</th>
              </tr>
            </thead>
            <tbody>
              {markRows.map((row) => (
                <tr key={`mark-${row.id}`}>
                  <td>{row.id}</td>
                  <td>{row.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(cornerNotchIds.length > 0 || piece.specialSeams.length > 0) && (
        <div className="piece-meta">
          {cornerNotchIds.length > 0 && (
            <p>
              <strong>Corner notches:</strong> {cornerNotchIds.join(', ')}
            </p>
          )}
          {piece.specialSeams.length > 0 && (
            <p>
              <strong>Seams:</strong>{' '}
              {Array.from(new Set(piece.specialSeams.map((seam) => seam.label))).join(
                ', ',
              )}
            </p>
          )}
        </div>
      )}
    </article>
  )
}
