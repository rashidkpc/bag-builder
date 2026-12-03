import { describe, expect, it } from 'vitest'
import {
  PRINT_LINE_WEIGHTS,
  PROJECTOR_PIXEL_MM,
  PROJECTOR_SURFACE_MM,
  PROJECTOR_WIDTH_PX,
  projectionLineWeights,
} from './lineWeights'

describe('projectionLineWeights', () => {
  it('matches the 36 in / 1080p projector geometry', () => {
    expect(PROJECTOR_SURFACE_MM).toBeCloseTo(914.4, 6)
    expect(PROJECTOR_PIXEL_MM).toBeCloseTo(914.4 / 1920, 6)
  })

  it('draws cut lines one projector pixel wide at any rendered width', () => {
    for (const width of [450, 841, 1189, 1546]) {
      const weights = projectionLineWeights(width)
      const pixels = weights.cut / (width / PROJECTOR_WIDTH_PX)
      expect(pixels).toBeCloseTo(1, 2)
    }
  })

  it('keeps secondary lines below the cut outline', () => {
    const weights = projectionLineWeights(1189)
    expect(weights.seam).toBeLessThan(weights.cut)
    expect(weights.mark).toBeLessThan(weights.cut)
    expect(weights.frame).toBeLessThan(weights.seam)
  })

  it('makes A0 cuts heavier than the old fixed print weight', () => {
    expect(projectionLineWeights(1189).cut).toBeGreaterThan(
      PRINT_LINE_WEIGHTS.cut,
    )
    expect(projectionLineWeights(841).cut).toBeGreaterThan(
      PRINT_LINE_WEIGHTS.cut,
    )
  })

  it('makes a small top-tube canvas lighter than the old fixed weight', () => {
    expect(projectionLineWeights(450).cut).toBeLessThan(
      PRINT_LINE_WEIGHTS.cut,
    )
  })
})
