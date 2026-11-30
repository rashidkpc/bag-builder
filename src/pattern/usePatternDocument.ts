import { useMemo } from 'react'
import { useProjectStore } from '../store/project'
import { buildPatternDocument } from './buildPattern'

/** Build the current pattern document from the persisted project state. */
export function usePatternDocument() {
  const polygon = useProjectStore((s) => s.polygon)
  const calibration = useProjectStore((s) => s.calibration)
  const thicknessMm = useProjectStore((s) => s.thicknessMm)
  const features = useProjectStore((s) => s.features)
  const velcroWidthMm = useProjectStore((s) => s.velcroWidthMm)
  const mirrorSplitsToFarSide = useProjectStore((s) => s.mirrorSplitsToFarSide)
  const patternColors = useProjectStore((s) => s.patternColors)

  return useMemo(
    () =>
      buildPatternDocument({
        polygon,
        features,
        calibration,
        thicknessMm,
        velcroWidthMm,
        mirrorSplitsToFarSide,
        patternColors,
      }),
    [
      polygon,
      features,
      calibration,
      thicknessMm,
      velcroWidthMm,
      mirrorSplitsToFarSide,
      patternColors,
    ],
  )
}
