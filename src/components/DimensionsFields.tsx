import { useProjectStore } from '../store/project'
import { useUnitStore } from '../store/units'
import { bagTypeDefinition } from '../bagTypes'
import { area, scaleToMm } from '../geometry/polygon'
import {
  mmPerPxFromReferenceLine,
  referenceLineComplete,
} from '../model'
import {
  formatLength,
  inputLengthValue,
  inputStep,
  parseInputLength,
  unitLabel,
} from '../lib/units'
import { fmtVolume } from '../lib/format'

/**
 * Bag depth controls, embedded in the bag body editor. The reference line sets
 * the photo scale and is measured in its own editor.
 */
export function DimensionsFields() {
  const bagType = useProjectStore((s) => s.bagType)
  const typeDef = bagTypeDefinition(bagType)
  const isTopTube = typeDef.id === 'top-tube'
  const polygon = useProjectStore((s) => s.polygon)
  const referenceLine = useProjectStore((s) => s.referenceLine)
  const thicknessMm = useProjectStore((s) => s.thicknessMm)
  const setThickness = useProjectStore((s) => s.setThickness)
  const units = useUnitStore((s) => s.units)
  const label = unitLabel(units)

  const hasPoly = polygon.length >= 3
  const referenceReady = referenceLineComplete(referenceLine)
  const mmPerPx = mmPerPxFromReferenceLine(referenceLine)
  const volumeLiters =
    mmPerPx != null && thicknessMm > 0
      ? (area(scaleToMm(polygon, mmPerPx)) * thicknessMm) / 1_000_000
      : null

  if (!hasPoly || !referenceReady || !referenceLine) return null

  return (
    <div className="dimensions-fields">
      <p className="subsection-heading">Dimensions</p>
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

      {volumeLiters != null && (
        <div className="calculations">
          <div className="stat-row">
            <span>Volume</span>
            <strong>{fmtVolume(volumeLiters)}</strong>
          </div>
        </div>
      )}
    </div>
  )
}
