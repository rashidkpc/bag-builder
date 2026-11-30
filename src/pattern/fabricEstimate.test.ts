import { describe, expect, it } from 'vitest'
import { FABRIC_WIDTH_MM, estimateFabricLayout } from './fabricEstimate'

describe('estimateFabricLayout', () => {
  it('adds a half-inch edge around a single piece', () => {
    const layout = estimateFabricLayout([{ widthMm: 500, heightMm: 50 }])!
    expect(layout.widthMm).toBeCloseTo(525.4, 6)
    expect(layout.lengthMm).toBeCloseTo(75.4, 6)
    expect(layout.fitsWidth).toBe(true)
  })

  it('rotates a long strip to run along the bolt', () => {
    const layout = estimateFabricLayout([{ widthMm: 2030, heightMm: 50 }])!
    expect(layout.widthMm).toBeCloseTo(75.4, 6)
    expect(layout.lengthMm).toBeCloseTo(2055.4, 6)
    expect(layout.fitsWidth).toBe(true)
  })

  it('places shorter pieces beside a long piece when they fit', () => {
    const layout = estimateFabricLayout([
      { widthMm: 2030, heightMm: 50 },
      { widthMm: 500, heightMm: 500 },
    ])!
    expect(layout.widthMm).toBeCloseTo(588.1, 6)
    expect(layout.lengthMm).toBeCloseTo(2055.4, 6)
    expect(layout.fitsWidth).toBe(true)
  })

  it('flags pieces that do not fit the assumed fabric width', () => {
    const layout = estimateFabricLayout([
      { widthMm: FABRIC_WIDTH_MM + 500, heightMm: FABRIC_WIDTH_MM + 500 },
    ])!
    expect(layout.fitsWidth).toBe(false)
    expect(layout.widthMm).toBe(FABRIC_WIDTH_MM)
  })
})
