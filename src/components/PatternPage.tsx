import { useState } from 'react'
import { useProjectStore } from '../store/project'
import { useUnits } from '../store/units'
import { usePatternDocument } from '../pattern/usePatternDocument'
import { formatLength, unitName } from '../lib/units'
import type { PatternGroup } from '../pattern/types'
import type { PdfPageSize } from '../pattern/pdfLayout'
import { PatternPieceCard } from './PatternPieceCard'

const GROUP_ORDER: PatternGroup[] = [
  'camera',
  'far',
  'strip',
  'garage',
  'zipper',
]

export function PatternPage({ onBack }: { onBack: () => void }) {
  const result = usePatternDocument()
  const units = useUnits()
  const mirrorSplitsToFarSide = useProjectStore((s) => s.mirrorSplitsToFarSide)
  const setMirrorSplitsToFarSide = useProjectStore(
    (s) => s.setMirrorSplitsToFarSide,
  )
  const features = useProjectStore((s) => s.features)
  const hasSplits = features.some(
    (feature) => feature.kind === 'split-piece' && feature.points.length >= 2,
  )
  const hasAttachment = features.some(
    (feature) =>
      (feature.kind === 'velcro-strap' || feature.kind === 'lace-on') &&
      feature.points.length >= 1,
  )
  const [pageSize, setPageSize] = useState<PdfPageSize>('a4')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const handleDownloadPdf = async () => {
    if (!result.ok || exporting) return
    const patternDocument = result.document
    setExporting(true)
    setExportError(null)
    try {
      const { buildPatternPdf } = await import('../pattern/patternPdf')
      const blob = buildPatternPdf(patternDocument, pageSize, units)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `frame-bag-pattern-${pageSize}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : 'Could not generate the PDF.',
      )
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="pattern-page">
      <div className="pattern-page-inner">
        <header className="pattern-page-head">
          <div>
            <h1>Pattern pieces</h1>
            <p className="muted">
              Flat pieces in {unitName(units)}, with the standard seam allowance included.
            </p>
          </div>
          <div className="pattern-page-actions">
            {hasSplits && (
              <label className="pattern-toggle">
                <input
                  type="checkbox"
                  checked={mirrorSplitsToFarSide}
                  onChange={(e) => setMirrorSplitsToFarSide(e.target.checked)}
                />
                Mirror splits to far side
              </label>
            )}
            <label className="pattern-toggle">
              PDF page size
              <select
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as PdfPageSize)}
                disabled={exporting}
              >
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
                <option value="a1">A1</option>
                <option value="a0">A0</option>
              </select>
            </label>
            <button
              type="button"
              className="btn primary"
              onClick={() => void handleDownloadPdf()}
              disabled={!result.ok || exporting}
              title={`Pattern pages with a ${formatLength(
                10,
                units,
              )} printer margin and ${formatLength(
                10,
                units,
              )} tile overlap. Print at 100% actual size.`}
            >
              <svg
                className="btn-icon"
                viewBox="0 0 16 16"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M8 1.5v7.6M4.8 6.2 8 9.4l3.2-3.2M2.5 11.2v2.1h11v-2.1"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {exporting ? 'Preparing…' : 'Download PDF'}
            </button>
          </div>
        </header>

        {exportError && (
          <p className="pattern-export-error" role="alert">
            {exportError}
          </p>
        )}

        {!result.ok ? (
          <section className="pattern-empty panel">
            <h2>Pattern pieces are not ready</h2>
            <p>{result.error}</p>
            <button type="button" className="btn primary" onClick={onBack}>
              Back to the bag
            </button>
          </section>
        ) : (
          <>
            {!hasAttachment && (
              <p className="pattern-warning" role="status">
                No attachment mechanism: add velcro straps or lace-on tabs from
                the Features panel if the bag needs to attach to the frame.
              </p>
            )}

            <section className="pattern-legend panel">
              <span>
                <i className="legend-line cut" /> Cut line
              </span>
              <span>
                <i className="legend-line seam" /> Seam line
              </span>
              <span>
                <i className="legend-line allowance" /> Seam allowance
              </span>
              <span>
                <i className="legend-corner-notch" aria-hidden="true">
                  <svg viewBox="0 0 14 8">
                    <path
                      d="M1 1 L7 7 L13 1"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </i>{' '}
                Corner notch (C#)
              </span>
              <span>
                <i className="legend-line velcro" /> Velcro mark (V#)
              </span>
              <span>
                <i className="legend-line lace" /> Lace mark (L#)
              </span>
              <span>
                <i className="legend-line zipper" /> Zipper seam
              </span>
              <span>
                <i className="legend-line hydration" /> Hydration port (H#)
              </span>
              <span>
                <i className="legend-line free" /> Free edge
              </span>
            </section>

            <div className="pattern-piece-list">
              {GROUP_ORDER.map((group) => {
                const pieces = result.document.pieces.filter(
                  (piece) => piece.group === group,
                )
                if (pieces.length === 0) return null
                return (
                  <section
                    key={group}
                    className={`pattern-group${
                      group === 'strip' ? ' pattern-group-strip' : ''
                    }`}
                  >
                    {pieces.map((piece) => (
                      <PatternPieceCard key={piece.id} piece={piece} />
                    ))}
                  </section>
                )
              })}
            </div>

            <section className="pattern-bom panel">
              <h2>Bill of materials</h2>
              {result.document.bom.length === 0 ? (
                <p className="muted">No purchased items for this bag.</p>
              ) : (
                <table className="bom-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="num">Qty</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.document.bom.map((item, index) => (
                      <tr key={`${item.name}-${index}`}>
                        <td>
                          {item.color && (
                            <span
                              className="bom-swatch"
                              style={{ background: item.color }}
                              title={item.color}
                            />
                          )}
                          {item.name}
                        </td>
                        <td className="num">{item.quantity}</td>
                        <td>{item.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {result.document.bom.some(
                (item) => item.name === 'Fabric estimate',
              ) && (
                <p className="bom-note">
                  Fabric amounts are estimates. They assume{' '}
                  {formatLength(1524, units)}-wide fabric, allow pieces to be
                  rotated, and leave about {formatLength(13, units)} between
                  pieces. Actual use depends on grain direction and how you nest
                  the pieces. If in doubt, cut the pattern pieces and arrange them
                  on a table to get your own estimate. The perimeter strip
                  estimate includes both outer and inner strips; if you use a
                  different lining, treat that portion separately.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
