import { useMemo } from 'react'
import { useProjectStore } from '../store/project'
import { useUnits } from '../store/units'
import { buildPatternDocument } from './buildPattern'
import { buildTopTubePatternDocument } from './buildTopTubePattern'

/** Build the current pattern document from the persisted project state. */
export function usePatternDocument() {
  const bagType = useProjectStore((s) => s.bagType)
  const polygon = useProjectStore((s) => s.polygon)
  const referenceLine = useProjectStore((s) => s.referenceLine)
  const thicknessMm = useProjectStore((s) => s.thicknessMm)
  const features = useProjectStore((s) => s.features)
  const velcroWidthMm = useProjectStore((s) => s.velcroWidthMm)
  const mirrorSplitsToFarSide = useProjectStore((s) => s.mirrorSplitsToFarSide)
  const patternColors = useProjectStore((s) => s.patternColors)
  const units = useUnits()

  return useMemo(() => {
    if (bagType === 'top-tube') {
      return buildTopTubePatternDocument({
        polygon,
        features,
        referenceLine,
        thicknessMm,
        velcroWidthMm,
        patternColors,
        units,
      })
    }
    return buildPatternDocument({
      polygon,
      features,
      referenceLine,
      thicknessMm,
      velcroWidthMm,
      mirrorSplitsToFarSide,
      patternColors,
      units,
    })
  }, [
    bagType,
    polygon,
    features,
    referenceLine,
    thicknessMm,
    velcroWidthMm,
    mirrorSplitsToFarSide,
    patternColors,
    units,
  ])
}
