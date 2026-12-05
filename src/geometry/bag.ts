import type { BagFeature, ReferenceLine } from '../model'
import {
  SEAM_ALLOWANCE_MM,
  mmPerPxFromReferenceLine,
} from '../model'
import type { Pt } from './types'
import {
  buildPieces,
  type AppliedSplit,
  type Piece,
  type SplitFeatureInput,
} from './pieces'
import {
  ZIPPER_INSET_MM,
  ZIPPER_WIDTH_MM,
  clampZipperInset,
  zipperSplit,
  zipperVisibleWidthMm,
  type ZipperSplit,
} from './zipper'
import { PANEL_KEY, UPPER_KEY } from '../patternColors'

/** Feature anchors are projected onto boundaries within this image-pixel radius. */
export const SPLIT_TOLERANCE_PX = 1.5

export interface BagLayout {
  polygon: Pt[]
  mmPerPx: number | null
  zipperFeature: BagFeature | null
  zipper: ZipperSplit | null
  splitInputs: SplitFeatureInput[]
  basePieces: Piece[]
  pieces: Piece[]
  appliedSplits: AppliedSplit[]
}

/**
 * Derive the photo-side panel pieces and the zipper seam in image-pixel space.
 * The on-bike stage and the pattern generator share this so their boundaries
 * cannot drift apart.
 */
export function buildBagLayout(
  polygon: Pt[],
  features: BagFeature[],
  referenceLine: ReferenceLine | null,
): BagLayout {
  const n = polygon.length
  const mmPerPx = mmPerPxFromReferenceLine(referenceLine)
  const zipperFeature = features.find((feature) => feature.kind === 'zipper') ?? null

  const tapeWidthMm = zipperFeature?.widthMm ?? ZIPPER_WIDTH_MM
  const visibleWidthMm = zipperVisibleWidthMm(tapeWidthMm, SEAM_ALLOWANCE_MM)
  const visibleWidthPx = mmPerPx ? visibleWidthMm / mmPerPx : 0
  const zipperInsetPx =
    zipperFeature && mmPerPx
      ? clampZipperInset(
          polygon,
          (zipperFeature.insetMm ?? ZIPPER_INSET_MM) / mmPerPx,
          visibleWidthPx,
        )
      : null
  const zipper =
    zipperInsetPx != null && n >= 3
      ? zipperSplit(polygon, zipperInsetPx, visibleWidthPx)
      : null

  const splitInputs: SplitFeatureInput[] = features
    .filter((feature) => feature.kind === 'split-piece' && feature.points.length >= 2)
    .map((feature) => ({
      id: feature.id,
      points: feature.points,
      side: feature.newSideNormal,
    }))

  const basePieces: Piece[] = zipper
    ? [
        { key: PANEL_KEY, polygon: zipper.main },
        { key: UPPER_KEY, polygon: zipper.upper },
      ]
    : [{ key: PANEL_KEY, polygon }]

  const result = buildPieces(basePieces, splitInputs, SPLIT_TOLERANCE_PX, polygon)

  return {
    polygon,
    mmPerPx,
    zipperFeature,
    zipper,
    splitInputs,
    basePieces,
    pieces: result.pieces,
    appliedSplits: result.applied,
  }
}
