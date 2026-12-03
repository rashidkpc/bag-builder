import { useEffect, useState } from 'react'
import { useProjectStore } from '../store/project'
import { useUnitStore } from '../store/units'
import {
  mmPerPxFromReferenceLine,
  referenceLineComplete,
  referenceLinePx,
} from '../model'
import {
  inputLengthValue,
  parseInputLength,
  unitLabel,
} from '../lib/units'

/** Draw, measure and re-draw the required reference line. */
export function ReferenceLineFields() {
  const referenceLine = useProjectStore((s) => s.referenceLine)
  const pendingReferencePoint = useProjectStore((s) => s.pendingReferencePoint)
  const setReferenceLine = useProjectStore((s) => s.setReferenceLine)
  const setReferenceLength = useProjectStore((s) => s.setReferenceLength)
  const continueToBody = useProjectStore((s) => s.continueToBody)
  const units = useUnitStore((s) => s.units)
  const label = unitLabel(units)

  const complete = referenceLineComplete(referenceLine)
  const mmPerPx = mmPerPxFromReferenceLine(referenceLine)
  const px = referenceLinePx(referenceLine)
  const [lengthStr, setLengthStr] = useState(() =>
    referenceLine && referenceLine.lengthMm > 0
      ? inputLengthValue(referenceLine.lengthMm, units)
      : '',
  )

  useEffect(() => {
    setLengthStr(
      referenceLine && referenceLine.lengthMm > 0
        ? inputLengthValue(referenceLine.lengthMm, units)
        : '',
    )
  }, [referenceLine?.lengthMm, units])

  const handleLength = (raw: string) => {
    setLengthStr(raw)
    const parsed = parseInputLength(raw, units)
    if (Number.isFinite(parsed) && parsed > 0) setReferenceLength(parsed)
  }

  return (
    <>
      <p className="subsection-heading">Measurement</p>
      <p className="hint">
        Click two points on a clear, measurable distance in the photo, then enter
        its real length. The line is independent of the bag outline and only
        shows while you are editing it.
      </p>

      {!referenceLine ? (
        <p className="readout">
          {pendingReferencePoint
            ? 'Click the second point of the reference line.'
            : 'Click the first point of the reference line.'}
        </p>
      ) : (
        <>
          <label className="field">
            <span>Measured length ({label})</span>
            <input
              id="reference-length"
              inputMode="decimal"
              value={lengthStr}
              onChange={(e) => handleLength(e.target.value)}
            />
          </label>
          <p className="readout">
            Line: <strong>{Math.round(px)} px</strong>
            {mmPerPx != null && (
              <>
                {' · '}
                {units === 'metric'
                  ? `${mmPerPx.toFixed(3)} mm/px`
                  : `${(mmPerPx / 25.4).toFixed(4)} in/px`}
              </>
            )}
          </p>
          <p className="hint">
            Drag either endpoint or the line itself to move it. Changing the
            line changes the scale.
          </p>
        </>
      )}

      <div className="editor-actions">
        {referenceLine && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => setReferenceLine(null)}
          >
            Redraw
          </button>
        )}
        <button
          type="button"
          className="btn primary"
          onClick={continueToBody}
          disabled={!complete}
          title={!complete ? 'Draw the line and enter its measured length first' : undefined}
        >
          Continue to bag body
        </button>
      </div>
    </>
  )
}
