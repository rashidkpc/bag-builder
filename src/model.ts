import type { Pt } from './geometry/types'

/** A calibration ties one polygon edge (by index) to a real-world length. */
export interface Calibration {
  edge: number
  lengthMm: number
}

/** The measurement values the user has explicitly confirmed. */
export interface ConfirmedMeasurements {
  edge: number
  lengthMm: number
  thicknessMm: number
}

export function measurementsMatch(
  confirmed: ConfirmedMeasurements | null,
  calibration: Calibration | null,
  thicknessMm: number,
): boolean {
  return (
    confirmed != null &&
    calibration != null &&
    confirmed.edge === calibration.edge &&
    Math.abs(confirmed.lengthMm - calibration.lengthMm) < 1e-6 &&
    Math.abs(confirmed.thicknessMm - thicknessMm) < 1e-6
  )
}

export interface ImageInfo {
  src: string
  width: number
  height: number
}

export type FeatureKind =
  | 'zipper'
  | 'zipper-garage'
  | 'split-piece'
  | 'velcro-strap'
  | 'lace-on'
  | 'hydration-port'

/** How many outline points each feature needs before it is created. */
export const FEATURE_POINTS: Record<FeatureKind, number> = {
  // Zippers are added directly from the Hardware panel (no outline clicks).
  zipper: 0,
  'zipper-garage': 2,
  'split-piece': 2,
  'velcro-strap': 1,
  'lace-on': 1,
  'hydration-port': 1,
}

/** The perimeter strip overlaps itself by this much at a hydration port. */
export const HYDRATION_PORT_OVERLAP_MM = 10

/** Standard seam allowance used for every sewn join: 10 mm (about 3/8 in). */
export const SEAM_ALLOWANCE_MM = 10

/** Foam padding inside the perimeter strip: 3.175 mm. */
export const PADDING_THICKNESS_MM = 3.175

/** Padding is 10 mm narrower than the bag depth. */
export const PADDING_NARROWER_MM = 10

/** 2 in. Default strap width; each strap can override it. */
export const DEFAULT_VELCRO_WIDTH_MM = 50.8

/**
 * Generous exposed length of the velcro strap. 150 mm wraps around a tube of at
 * least 34.9 mm diameter (about 110 mm circumference) with room for overlap.
 * The user can trim it to the final length.
 */
export const VELCRO_STRAP_HEIGHT_MM = 150

/** Short visual depth used only by the on-bike preview. */
export const VELCRO_PREVIEW_DEPTH_MM = 30

/** A user-added bag feature, anchored to points on the bag outline (image px). */
export interface BagFeature {
  id: string
  kind: FeatureKind
  points: Pt[]
  /**
   * Zipper only: inset of the zipper line from the topmost edge, in mm.
   * Defaults to {@link ZIPPER_INSET_MM} when a saved zipper lacks it.
   */
  insetMm?: number
  /**
   * Velcro or zipper width in mm. Velcro falls back to the project default; a
   * zipper falls back to `ZIPPER_WIDTH_MM` when a saved feature lacks it.
   */
  widthMm?: number
  /**
   * Lace-on only: target centre-to-centre tab spacing in mm. Defaults to
   * `LACE_TARGET_SPACING_MM`; the actual spacing is fitted to the edge.
   */
  spacingMm?: number
  /**
   * Zipper only: fabric tab length sewn to each end, in mm. Defaults to
   * `ZIPPER_END_FABRIC_MM` when a saved zipper lacks it.
   */
  endFabricMm?: number
  /**
   * Split piece only: unit normal in image-pixel space pointing into the
   * coloured (new) side. Keeps the coloured side stable when the zipper is
   * added or moved later; older saved splits fall back to their body split.
   */
  newSideNormal?: Pt
}

/** Serialisable project state kept in localStorage. */
export interface StoredProject {
  version: 1
  polygon: Pt[]
  calibration: Calibration | null
  thicknessMm: number
  features: BagFeature[]
  velcroWidthMm: number
  /** Apply outline-to-outline split seams to the far-side panel too. */
  mirrorSplitsToFarSide: boolean
  /** Pattern-preview colours by item key (panel, upper, zipper, feature id). */
  patternColors: Record<string, string>
  /** Measurements the user has explicitly confirmed. */
  confirmedMeasurements?: ConfirmedMeasurements | null
}
