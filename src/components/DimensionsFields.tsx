import { useEffect, useState } from 'react'
import { useProjectStore } from '../store/project'
import { useUnitStore } from '../store/units'
import { measurementsMatch } from '../model'
import { edgeLength, mmPerPxFromEdge, topMostEdgeIndex } from '../geometry/polygon'
import {
  formatLength,
  inputLengthValue,
  inputStep,
  parseInputLength,
  unitLabel,
  unitName,
} from '../lib/units'

/**
 * Calibration and bag depth controls, embedded in the bag body editor so the
 * sidebar does not need a separate Dimensions panel.
 */
export function DimensionsFields() {
  const image = useProjectStore((s) => s.image)
  const polygon = useProjectStore((s) => s.polygon)
  const calibration = useProjectStore((s) => s.calibration)
  const setCalibration = useProjectStore((s) => s.setCalibration)
  const thicknessMm = useProjectStore((s) => s.thicknessMm)
  const setThickness = useProjectStore((s) => s.setThickness)
  const confirmedMeasurements = useProjectStore((s) => s.confirmedMeasurements)
  const confirmMeasurements = useProjectStore((s) => s.confirmMeasurements)
  const unconfirmMeasurements = useProjectStore((s) => s.unconfirmMeasurements)
  const units = useUnitStore((s) => s.units)
  const label = unitLabel(units)
  const name = unitName(units)

  const hasPoly = polygon.length >= 3
  const topEdge = hasPoly ? topMostEdgeIndex(polygon) : 0
  const [pickedEdge, setPickedEdge] = useState<number | null>(null)
  const edge =
    calibration && calibration.edge < polygon.length
      ? calibration.edge
      : pickedEdge != null && pickedEdge < polygon.length
        ? pickedEdge
        : topEdge

  const [lengthStr, setLengthStr] = useState<string>(() => {
    const c = useProjectStore.getState().calibration
    return c
      ? inputLengthValue(c.lengthMm, useUnitStore.getState().units)
      : ''
  })

  // A new photo or a reset starts with no remembered reference edge.
  useEffect(() => {
    setPickedEdge(null)
  }, [image])

  // Reflect calibration changes from undo/redo or a loaded project, and clear
  // the field when calibration is removed by a new photo, reset, or undo.
  useEffect(() => {
    setLengthStr((prev) => {
      if (calibration) {
        const parsed = parseInputLength(prev, units)
        if (
          Number.isFinite(parsed) &&
          Math.abs(parsed - calibration.lengthMm) < 1e-6
        ) {
          return prev
        }
        return inputLengthValue(calibration.lengthMm, units)
      }
      const parsed = parseInputLength(prev, units)
      return Number.isFinite(parsed) && parsed > 0 ? '' : prev
    })
  }, [calibration, units])

  // Re-render the field when the unit switch changes.
  useEffect(() => {
    if (!calibration) return
    setLengthStr(inputLengthValue(calibration.lengthMm, units))
  }, [units, calibration])

  const px = hasPoly ? edgeLength(polygon, edge) : 0
  const value = parseInputLength(lengthStr, units)
  const mmPerPx = hasPoly ? mmPerPxFromEdge(polygon, edge, value) : null

  const handleLength = (raw: string) => {
    setLengthStr(raw)
    const parsed = parseInputLength(raw, units)
    if (hasPoly && Number.isFinite(parsed) && parsed > 0 && px > 0) {
      setCalibration({ edge, lengthMm: parsed }, 'calibration-length')
    } else {
      setCalibration(null, 'calibration-length')
    }
  }

  const handleEdge = (next: number) => {
    setPickedEdge(next)
    if (calibration) {
      setCalibration({ edge: next, lengthMm: calibration.lengthMm }, 'calibration-edge')
    }
  }

  const isConfirmed = measurementsMatch(confirmedMeasurements, calibration, thicknessMm)
  const canConfirm =
    calibration != null &&
    calibration.edge >= 0 &&
    calibration.edge < polygon.length &&
    edgeLength(polygon, calibration.edge) > 0 &&
    calibration.lengthMm > 0 &&
    thicknessMm > 0

  if (!hasPoly) return null

  if (isConfirmed && calibration) {
    return (
      <div className="dimensions-fields dimensions-fields--confirmed">
        <div className="dimensions-confirmed">
          <div className="dimensions-confirmed-text">
            <p className="subsection-heading">Dimensions</p>
            <p className="dimensions-summary">
              Edge {calibration.edge + 1} · {formatLength(calibration.lengthMm, units)} ·{' '}
              {formatLength(thicknessMm, units)} deep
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
        Measure the clear <strong>underside of the top tube</strong> (the bag's top edge) in {name}, then
        confirm the matching edge below.
      </p>
      <label className="field">
        <span>Reference edge</span>
        <select value={edge} onChange={(e) => handleEdge(Number(e.target.value))}>
          {polygon.map((_, i) => (
            <option key={i} value={i}>
              Edge {i + 1} — {edgeLength(polygon, i).toFixed(0)} px
              {i === topEdge ? ' (top)' : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Measured length ({label})</span>
        <input
          id="calibration-length"
          inputMode="decimal"
          value={lengthStr}
          onChange={(e) => handleLength(e.target.value)}
        />
      </label>
      {mmPerPx ? (
        <p className="readout">
          Scale:{' '}
          <strong>
            {units === 'metric'
              ? `${mmPerPx.toFixed(3)} mm/px`
              : `${(mmPerPx / 25.4).toFixed(4)} in/px`}
          </strong>
        </p>
      ) : (
        <p className="muted">Enter a length to set the scale.</p>
      )}

      <hr className="panel-sep" />

      <label className="field">
        <span>Thickness ({label})</span>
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
      <p className="muted">Finished depth of the bag, measured across the bike.</p>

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
            Enter a measured length and a bag thickness greater than 0 to continue.
          </p>
        )}
      </div>
    </div>
  )
}
