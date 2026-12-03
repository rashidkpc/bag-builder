import { describe, expect, it } from 'vitest'
import {
  measurementsMatch,
  mmPerPxFromReferenceLine,
  referenceLineComplete,
  referenceLineFromCalibration,
  referenceLinePx,
} from './model'

const line = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 }

describe('reference line scale', () => {
  it('derives millimetres per pixel from the drawn line', () => {
    expect(referenceLinePx(line)).toBe(100)
    expect(mmPerPxFromReferenceLine(line)).toBe(5)
  })

  it('rejects an unmeasured or zero-length line', () => {
    expect(mmPerPxFromReferenceLine(null)).toBeNull()
    expect(referenceLineComplete(null)).toBe(false)
    expect(
      referenceLineComplete({ ...line, lengthMm: 0 }),
    ).toBe(false)
    expect(
      referenceLineComplete({
        a: { x: 10, y: 10 },
        b: { x: 10, y: 10 },
        lengthMm: 500,
      }),
    ).toBe(false)
  })

  it('requires both the measured length and endpoints to stay unchanged', () => {
    const confirmed = {
      referenceLengthMm: 500,
      referenceLengthPx: 100,
      thicknessMm: 50,
    }
    expect(measurementsMatch(confirmed, line, 50)).toBe(true)
    expect(
      measurementsMatch(
        confirmed,
        { ...line, b: { x: 80, y: 0 } },
        50,
      ),
    ).toBe(false)
    expect(measurementsMatch(confirmed, line, 40)).toBe(false)
  })

  it('migrates an old edge calibration to a line on that edge', () => {
    const polygon = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]
    expect(
      referenceLineFromCalibration(polygon, { edge: 0, lengthMm: 500 }),
    ).toEqual({
      a: { x: 0, y: 0 },
      b: { x: 100, y: 0 },
      lengthMm: 500,
    })
  })
})
