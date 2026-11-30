import { usePatternDocument } from '../pattern/usePatternDocument'
import type { AssemblyStep, PatternPiece } from '../pattern/types'
import { markColorForId, materialColorForName } from '../pattern/markColors'
import type { CSSProperties } from 'react'
import { AssemblyDiagram } from './AssemblyDiagram'

function StepCard({
  step,
  index,
  pieces,
}: {
  step: AssemblyStep
  index: number
  pieces: PatternPiece[]
}) {
  const byId = new Map(pieces.map((piece) => [piece.id, piece]))
  const stepPieces = step.pieceIds
    .map((id) => byId.get(id))
    .filter((piece): piece is PatternPiece => Boolean(piece))
  const hasChips =
    stepPieces.length > 0 || step.bomItems.length > 0 || step.hardwareIds.length > 0

  const markStyle = (id: string): CSSProperties | undefined => {
    const color = markColorForId(id)
    return color ? ({ '--mark-color': color } as CSSProperties) : undefined
  }

  const materialStyle = (name: string): CSSProperties | undefined => {
    const color = materialColorForName(name)
    return color ? ({ '--material-color': color } as CSSProperties) : undefined
  }

  const newPieceIds = new Set(step.newPieceIds ?? [])

  return (
    <article
      id={`assembly-step-${step.id}`}
      className="assembly-step-card"
      aria-labelledby={`assembly-step-${step.id}-title`}
    >
      <header className="assembly-step-head">
        <span className="assembly-step-number" aria-hidden="true">
          {String(index + 1).padStart(2, '0')}
        </span>
        <div>
          <h2 id={`assembly-step-${step.id}-title`}>{step.title}</h2>
        </div>
      </header>

      <div
        className={`assembly-step-body${step.diagram ? '' : ' no-diagram'}`}
      >
        <div className="assembly-step-copy">
          <ol className="assembly-instructions">
            {step.instructions.map((instruction, instructionIndex) => (
              <li key={`${step.id}-instruction-${instructionIndex}`}>
                {instruction}
              </li>
            ))}
          </ol>

          {hasChips && (
            <div className="assembly-parts">
              {stepPieces.length > 0 && (
                <div className="assembly-part-group">
                  <span className="assembly-part-label">Pieces</span>
                  {stepPieces.map((piece) => (
                    <span
                      key={piece.id}
                      className={`assembly-chip piece${
                        newPieceIds.has(piece.id) ? ' is-new' : ''
                      }`}
                    >
                      <strong>{piece.id}</strong> {piece.name}
                      {piece.quantity > 1 ? ` ×${piece.quantity}` : ''}
                    </span>
                  ))}
                </div>
              )}
              {step.bomItems.length > 0 && (
                <div className="assembly-part-group">
                  <span className="assembly-part-label">Materials</span>
                  {step.bomItems.map((item) => (
                    <span
                      key={item}
                      className="assembly-chip material"
                      style={materialStyle(item)}
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}
              {step.hardwareIds.length > 0 && (
                <div className="assembly-part-group">
                  <span className="assembly-part-label">Marks</span>
                  {step.hardwareIds.map((id) => (
                    <span
                      key={id}
                      className="assembly-chip mark"
                      style={markStyle(id)}
                    >
                      {id}
                      {step.id === 'hardware' ? ' ×2' : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {step.diagram && (
          <AssemblyDiagram step={step} pieces={pieces} />
        )}
      </div>
    </article>
  )
}

export function AssemblyPage({ onBack }: { onBack: () => void }) {
  const result = usePatternDocument()

  if (!result.ok) {
    return (
      <div className="assembly-page">
        <div className="assembly-page-inner">
          <header className="assembly-head">
            <div>
              <h1>Assembly tutorial</h1>
            </div>
          </header>
          <section className="pattern-empty panel">
            <h2>Pattern pieces are not ready</h2>
            <p>{result.error}</p>
            <button type="button" className="btn primary" onClick={onBack}>
              Back to the pattern
            </button>
          </section>
        </div>
      </div>
    )
  }

  const doc = result.document
  const steps = doc.assembly

  return (
    <div className="assembly-page">
      <div className="assembly-page-inner">
        <header className="assembly-head">
          <div>
            <h1>Assembly tutorial</h1>
          </div>
        </header>

        <p className="assembly-intro-text">
          This whole thing assumes some basic spatial reasoning and common sense. The
          guide also assumes some knowledge of sewing techniques. For example, it will not
          walk you through how to use a zipper foot or how to press a seam for
          topstitching. Every attempt was made to provide clear instructions, but it is
          entirely possible to do something dumb. If you do something dumb, unstitch it,
          fix it, learn from the experience, and try again. Double and triple check as you
          go along. Don't just blindly follow the instructions, if something looks dumb,
          maybe it is! Measure twice cut once, etc.
        </p>

        <div className="assembly-steps">
          {steps.map((step, index) => (
            <StepCard
              key={step.id}
              step={step}
              index={index}
              pieces={doc.pieces}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
