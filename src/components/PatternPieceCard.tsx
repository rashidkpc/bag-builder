import { fmtMm } from '../lib/format'
import type { PatternGroup, PatternPiece } from '../pattern/types'
import { PatternPieceDrawing } from './PatternPieceDrawing'

const GROUP_LABELS: Record<PatternGroup, string> = {
  camera: 'Camera side',
  far: 'Far side',
  strip: 'Body',
  garage: 'Garage',
  zipper: 'Zipper',
}

export function PatternPieceCard({ piece }: { piece: PatternPiece }) {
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
            notch.source !== 'strip-end' &&
            !placementIds.has(notch.id),
        )
        .map((notch) => [notch.id, notch]),
    ).values(),
  )
  const cornerNotchIds = Array.from(
    new Set(
      piece.notches
        .filter((notch) => notch.source === 'outline')
        .map((notch) => notch.id),
    ),
  )
  const stripEndNotchIds = Array.from(
    new Set(
      piece.notches
        .filter((notch) => notch.source === 'strip-end')
        .map((notch) => notch.id),
    ),
  )

  return (
    <article className="piece-card">
      <header className="piece-card-head">
        <div className="piece-title">
          <span className="piece-id">{piece.id}</span>
          <div>
            <h3>{piece.name}</h3>
            <div className="piece-badges">
              <span className="piece-group">{GROUP_LABELS[piece.group]}</span>
              {piece.mirrored && <span className="piece-mirrored">Mirrored</span>}
            </div>
          </div>
        </div>
        <div className="piece-cut-qty">
          Cut {piece.quantity}
          <span>{piece.material}</span>
        </div>
      </header>

      <PatternPieceDrawing piece={piece} />

      {piece.group === 'strip' && (
        <>
          <p className="piece-dimension-note">
            Suggested cut length:{' '}
            {fmtMm(Math.round(piece.dimensions.cutWidthMm + 50))}. Add 50 mm;
            the extra is mostly trimmed at the hydration-port overlap.
          </p>
          <p className="piece-dimension-note">
            Cut two: one outer strip and one inner strip. The inner strip can be a
            different fabric; it acts as a lining.
          </p>
        </>
      )}

      {(piece.placements.length > 0 || featureNotches.length > 0) && (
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
              {uniquePlacements.map((placement) => (
                <tr key={`placement-${placement.id}`}>
                  <td>{placement.id}</td>
                  <td>{placement.label}</td>
                </tr>
              ))}
              {featureNotches.map((notch) => (
                <tr key={`feature-${notch.id}`}>
                  <td>{notch.id}</td>
                  <td>{notch.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(cornerNotchIds.length > 0 ||
        stripEndNotchIds.length > 0 ||
        piece.specialSeams.length > 0) && (
        <div className="piece-meta">
          {cornerNotchIds.length > 0 && (
            <p>
              <strong>Corner notches:</strong> {cornerNotchIds.join(', ')}
            </p>
          )}
          {stripEndNotchIds.length > 0 && (
            <p>
              <strong>Strip join:</strong> {stripEndNotchIds.join(', ')}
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
