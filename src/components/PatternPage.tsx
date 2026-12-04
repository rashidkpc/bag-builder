import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useProjectStore } from '../store/project'
import { useUnits } from '../store/units'
import { bagTypeDefinition } from '../bagTypes'
import { usePatternDocument } from '../pattern/usePatternDocument'
import { formatLength, unitName } from '../lib/units'
import type { PatternGroup } from '../pattern/types'
import type { PdfPageSize } from '../pattern/pdfLayout'
import { PatternPieceCard } from './PatternPieceCard'

const GROUP_ORDER: PatternGroup[] = [
  'camera',
  'far',
  'zip-strip',
  'strip',
  'garage',
  'zipper',
]

export function PatternPage({
  onBack,
  active = true,
}: {
  onBack: () => void
  active?: boolean
}) {
  const result = usePatternDocument()
  const units = useUnits()
  const bagType = useProjectStore((s) => s.bagType)
  const typeDef = bagTypeDefinition(bagType)
  const isTopTube = typeDef.id === 'top-tube'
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
  const [format, setFormat] = useState<'pdf' | 'svg'>('pdf')
  const [svgAnnotate, setSvgAnnotate] = useState(true)
  const [rotationOptimization, setRotationOptimization] = useState(true)
  const [separateByColor, setSeparateByColor] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [pdfModule, setPdfModule] = useState<
    typeof import('../pattern/patternPdf') | null
  >(null)
  const exportSizes: { id: PdfPageSize; label: string }[] = [
    { id: 'a4', label: 'A4' },
    { id: 'letter', label: 'US Letter' },
    { id: 'a1', label: 'A1' },
    { id: 'a0', label: 'A0' },
  ]

  useEffect(() => {
    if (!exportOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExportOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [exportOpen])

  useEffect(() => {
    if (!active) setExportOpen(false)
  }, [active])

  useEffect(() => {
    if (!exportOpen) return
    let alive = true
    void import('../pattern/patternPdf')
      .then((module) => {
        if (alive) setPdfModule(module)
      })
      .catch(() => {
        if (alive) setExportError('Could not load the PDF generator.')
      })
    return () => {
      alive = false
    }
  }, [exportOpen])

  const handleDownload = () => {
    if (format === 'svg') {
      void handleDownloadSvg()
      return
    }
    handleDownloadPdf()
  }

  const handleDownloadSvg = async () => {
    if (!result.ok || exporting) return
    setExporting(true)
    setExportError(null)
    try {
      const { buildPatternSvg } = await import('../pattern/patternSvg')
      const svg = buildPatternSvg(result.document, {
        annotate: svgAnnotate,
        allowRotation: rotationOptimization,
      })
      const blob = new Blob([svg], { type: 'image/svg+xml' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${isTopTube ? 'top-tube-bag' : 'frame-bag'}-pattern.svg`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportOpen(false)
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : 'Could not generate the SVG.',
      )
    } finally {
      setExporting(false)
    }
  }

  const handleDownloadPdf = () => {
    if (!result.ok || exporting || !pdfModule) return
    const patternDocument = result.document
    setExporting(true)
    setExportError(null)
    try {
      const blob = pdfModule.buildPatternPdf(
        patternDocument,
        pageSize,
        units,
        rotationOptimization &&
          (pageSize === 'a0' || pageSize === 'a1'),
        separateByColor && (pageSize === 'a0' || pageSize === 'a1'),
      )
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${
        isTopTube ? 'top-tube-bag' : 'frame-bag'
      }-pattern-${pageSize}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportOpen(false)
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : 'Could not generate the PDF.',
      )
    } finally {
      setExporting(false)
    }
  }

  const pageHeader = (
    <header
      className={`pattern-page-head${result.ok ? ' after-rule' : ''}`}
    >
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
        <button
          type="button"
          className="btn primary"
          onClick={() => setExportOpen(true)}
          disabled={!result.ok || exporting}
          title="Choose a page size and download the pattern."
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
          Pattern PDF
        </button>
      </div>
    </header>
  )

  return (
    <div className="pattern-page">
      <div className="pattern-page-inner">

        {!result.ok ? (
          <>
            {pageHeader}
            <section className="pattern-empty panel">
              <h2>Pattern pieces are not ready</h2>
              <p>{result.error}</p>
              <button type="button" className="btn primary" onClick={onBack}>
                Back to the bag
              </button>
            </section>
          </>
        ) : (
          <>
            <section className="pattern-bom panel">
              <h2>Bill of materials</h2>
              {result.document.bom.length === 0 ? (
                <p className="muted">No purchased items for this bag.</p>
              ) : (
                <table className="bom-table">
                  <thead>
                    <tr>
                      <th className="bom-item">Item</th>
                      <th className="num">Qty</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.document.bom.map((item, index) => (
                      <tr key={`${item.name}-${index}`}>
                        <td className="bom-item">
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
                  on a table to get your own estimate.
                  {isTopTube
                    ? ' The gusset pieces are single-layer; add lining or stiffener fabric separately if you want it.'
                    : ' The perimeter strip estimate includes both outer and inner strips; if you use a different lining, treat that portion separately.'}
                </p>
              )}
            </section>

            {pageHeader}

            {!hasAttachment && (
              <p className="pattern-warning" role="status">
                {isTopTube
                  ? 'No attachment mechanism: add velcro straps from the Features panel if the bag needs to attach to the top tube.'
                  : 'No attachment mechanism: add velcro straps or lace-on tabs from the Features panel if the bag needs to attach to the frame.'}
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
              {typeDef.featureKinds.includes('velcro-strap') && (
                <span>
                  <i className="legend-line velcro" /> Velcro mark (V#)
                </span>
              )}
              {typeDef.featureKinds.includes('lace-on') && (
                <span>
                  <i className="legend-line lace" /> Lace mark (L#)
                </span>
              )}
              <span>
                <i className="legend-line zipper" /> Zipper seam
              </span>
              {typeDef.featureKinds.includes('hydration-port') && (
                <span>
                  <i className="legend-line hydration" /> Hydration port (H#)
                </span>
              )}
              {(typeDef.featureKinds.includes('zipper-garage') ||
                typeDef.featureKinds.includes('perimeter-zipper-garage')) && (
                <span>
                  <i className="legend-line free" /> Free edge
                </span>
              )}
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
          </>
        )}
      </div>

      {exportOpen &&
        createPortal(
          <div
            className="dialog-veil"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setExportOpen(false)
            }}
          >
          <div
            className="export-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-panel-title"
          >
            <div className="export-panel-head">
              <h2 id="export-panel-title">Export pattern</h2>
              <button
                type="button"
                className="dialog-close"
                onClick={() => setExportOpen(false)}
                aria-label="Close export dialog"
              >
                ×
              </button>
            </div>

            <fieldset className="export-size-fieldset">
              <legend>Format</legend>
              <div className="export-size-options">
                {[
                  { id: 'pdf', label: 'PDF' },
                  { id: 'svg', label: 'SVG' },
                ].map((option) => (
                  <label
                    key={option.id}
                    className={`export-size-option${
                      format === option.id ? ' is-selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="export-format"
                      value={option.id}
                      checked={format === option.id}
                      onChange={() => setFormat(option.id as 'pdf' | 'svg')}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {format === 'pdf' && (
              <fieldset className="export-size-fieldset">
                <legend>Page size</legend>
                <div className="export-size-options">
                  {exportSizes.map((option) => (
                    <label
                      key={option.id}
                      className={`export-size-option${
                        pageSize === option.id ? ' is-selected' : ''
                      }`}
                    >
                      <input
                        type="radio"
                        name="export-size"
                        value={option.id}
                        checked={pageSize === option.id}
                        onChange={() => setPageSize(option.id)}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {format === 'pdf' && (pageSize === 'a0' || pageSize === 'a1') && (
              <div className="export-packing">
                <div className="export-option">
                  <label className="export-checkbox">
                    <input
                      type="checkbox"
                      checked={separateByColor}
                      onChange={(e) => setSeparateByColor(e.target.checked)}
                      aria-describedby="separate-color-hint"
                    />
                    <span>Separate by colour</span>
                  </label>
                  <p className="hint" id="separate-color-hint">
                    Keeps each sheet to a single fabric colour. Leave it off to
                    pack pieces from every colour together and use fewer sheets.
                  </p>
                </div>
                <div className="export-option">
                  <label className="export-checkbox">
                    <input
                      type="checkbox"
                      checked={rotationOptimization}
                      onChange={(e) => setRotationOptimization(e.target.checked)}
                      aria-describedby="rotation-hint"
                    />
                    <span>Rotation optimization</span>
                  </label>
                  <p className="hint" id="rotation-hint">
                    Tries each piece's longest edge horizontal first and avoids
                    angles that leave long edges very slightly off horizontal or
                    vertical, which project poorly. Other angles may be used to
                    pack the sheet. Grain and weave direction are not preserved,
                    so don't use this for ripstop or any fabric with a visible
                    grid or directional weave unless you are happy for pieces to
                    sit off-grain.
                  </p>
                </div>
              </div>
            )}

            {format === 'svg' && (
              <div className="export-packing">
                <div className="export-option">
                  <label className="export-checkbox">
                    <input
                      type="checkbox"
                      checked={svgAnnotate}
                      onChange={(e) => setSvgAnnotate(e.target.checked)}
                      aria-describedby="svg-annotate-hint"
                    />
                    <span>Annotations</span>
                  </label>
                  <p className="hint" id="svg-annotate-hint">
                    Include piece ids, notch and hardware labels and the seam
                    line. Turn it off for clean cut outlines only; the outline
                    already includes the seam allowance.
                  </p>
                </div>
                <div className="export-option">
                  <label className="export-checkbox">
                    <input
                      type="checkbox"
                      checked={rotationOptimization}
                      onChange={(e) => setRotationOptimization(e.target.checked)}
                      aria-describedby="svg-rotation-hint"
                    />
                    <span>Rotation optimization</span>
                  </label>
                  <p className="hint" id="svg-rotation-hint">
                    Tries each piece's longest edge horizontal first and avoids
                    near-axis slopes, then fits them to a smaller canvas. Grain
                    and weave direction are not preserved, so don't use this for
                    ripstop or any fabric with a visible grid or directional
                    weave.
                  </p>
                </div>
              </div>
            )}

            {exportError && (
              <p className="pattern-export-error" role="alert">
                {exportError}
              </p>
            )}

            <div className="export-panel-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setExportOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={handleDownload}
                disabled={exporting || (format === 'pdf' && !pdfModule)}
              >
                {exporting
                  ? 'Preparing…'
                  : format === 'svg'
                    ? 'Pattern SVG'
                    : pdfModule
                      ? 'Pattern PDF'
                      : 'Loading…'}
              </button>
            </div>
          </div>
        </div>,
          document.body,
        )}
    </div>
  )
}
