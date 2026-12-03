import { useProjectStore } from '../store/project'
import { useUnitStore } from '../store/units'
import { bagTypeDefinition } from '../bagTypes'
import {
  measurementsMatch,
  mmPerPxFromReferenceLine,
  referenceLineComplete,
} from '../model'
import {
  formatLength,
  inputLengthValue,
  inputStep,
  parseInputLength,
  unitLabel,
  unitName,
} from '../lib/units'

/**
 * Bag depth and measurement confirmation, embedded in the bag body editor. The
 * reference line itself is drawn and measured in its own editor.
 */
export function DimensionsFields() {
  const bagType = useProjectStore((s) => s.bagType)
  const typeDef = bagTypeDefinition(bagType)
  const isTopTube = typeDef.id === 'top-tube'
  const polygon = useProjectStore((s) => s.polygon)
  const referenceLine = useProjectStore((s) => s.referenceLine)
  const thicknessMm = useProjectStore((s) => s.thicknessMm)
  const setThickness = useProjectStore((s) => s.setThickness)
  const confirmedMeasurements = useProjectStore((s) => s.confirmedMeasurements)
  const confirmMeasurements = useProjectStore((s) => s.confirmMeasurements)
  const unconfirmMeasurements = useProjectStore((s) => s.unconfirmMeasurements)
  const units = useUnitStore((s) => s.units)
  const label = unitLabel(units)
  const name = unitName(units)

  const hasPoly = polygon.length >= 3
  const referenceReady = referenceLineComplete(referenceLine)
  const mmPerPx = mmPerPxFromReferenceLine(referenceLine)
  const isConfirmed = measurementsMatch(
    confirmedMeasurements,
    referenceLine,
    thicknessMm,
  )
  const canConfirm = referenceReady && thicknessMm > 0

  if (!hasPoly || !referenceLine) return null

  if (isConfirmed) {
    return (
      <div className="dimensions-fields dimensions-fields--confirmed">
        <div className="dimensions-confirmed">
          <div className="dimensions-confirmed-text">
            <p className="subsection-heading">Dimensions</p>
            <p className="dimensions-summary">
              Reference line {formatLength(referenceLine.lengthMm, units)} ·{' '}
              {formatLength(thicknessMm, units)} {isTopTube ? 'wide' : 'deep'}
            </p>
          </div>
          <button
            type="button"
            className="btn ghost dimensions-change"
            onClick={unconfirmMeasurements}
          >
            Change
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="dimensions-fields">
      <p className="subsection-heading">Dimensions</p>
      <p className="hint">
        The reference line sets the photo scale. Confirm the bag{' '}
        {isTopTube ? 'width' : 'depth'} to continue.
      </p>
      <p className="readout">
        Reference line:{' '}
        <strong>{formatLength(referenceLine.lengthMm, units)}</strong>
        {mmPerPx != null && (
          <>
            {' · '}
            {units === 'metric'
              ? `${mmPerPx.toFixed(3)} mm/px`
              : `${(mmPerPx / 25.4).toFixed(4)} in/px`}
          </>
        )}
      </p>

      <hr className="panel-sep" />

      <label className="field">
        <span>{isTopTube ? 'Width' : 'Thickness'} ({label})</span>
        <input
          type="number"
          min={units === 'metric' ? 1 : 1 / 16}
          step={inputStep(units)}
          value={
            Number.isFinite(thicknessMm)
              ? inputLengthValue(thicknessMm, units)
              : ''
          }
          onChange={(e) =>
            setThickness(parseInputLength(e.target.value, units))
          }
        />
      </label>
      <p className="muted">
        Finished {isTopTube ? 'width' : 'depth'} of the bag, measured across the
        bike.
      </p>

      <div className="dimensions-actions">
        <button
          type="button"
          className="btn primary block"
          onClick={confirmMeasurements}
          disabled={!canConfirm}
        >
          Confirm measurements
        </button>
        {!canConfirm && (
          <p className="muted">
            Enter a bag {isTopTube ? 'width' : 'thickness'} greater than 0, and
            make sure the reference line is measured in {name}.
          </p>
        )}
      </div>
    </div>
  )
}
