import type { Pt } from './geometry/types'

/** The kind of bag the project is building. */
export type BagType = 'frame' | 'top-tube'

/**
 * A measured line drawn on the photo. It is independent of the bag outline and
 * supplies the photo-to-millimetre scale for the whole project.
 */
export interface ReferenceLine {
  a: Pt
  b: Pt
  /** Real-world length of the line, in millimetres. */
  lengthMm: number
}

/** Old saved projects measured one polygon edge instead of drawing a line. */
export interface Calibration {
  edge: number
  lengthMm: number
}

/** Pixel length of a reference line. */
export function referenceLinePx(line: ReferenceLine | null): number {
  if (!line) return 0
  return Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y)
}

/** Millimetres represented by one image pixel, or null when unmeasured. */
export function mmPerPxFromReferenceLine(
  line: ReferenceLine | null,
): number | null {
  if (!line || !(line.lengthMm > 0)) return null
  const px = referenceLinePx(line)
  return px > 0 ? line.lengthMm / px : null
}

/** A line has two distinct endpoints and a positive measured length. */
export function referenceLineComplete(line: ReferenceLine | null): boolean {
  return line != null && line.lengthMm > 0 && referenceLinePx(line) > 0
}

/** Migrate an old edge calibration to the equivalent reference line. */
export function referenceLineFromCalibration(
  polygon: Pt[],
  calibration: Calibration | null | undefined,
): ReferenceLine | null {
  if (!calibration || polygon.length < 2) return null
  const a = polygon[calibration.edge]
  const b = polygon[(calibration.edge + 1) % polygon.length]
  if (!a || !b || !(calibration.lengthMm > 0)) return null
  return { a: { ...a }, b: { ...b }, lengthMm: calibration.lengthMm }
}

/** The measurement values the user has explicitly confirmed. */
export interface ConfirmedMeasurements {
  referenceLengthMm: number
  /** Pixel length at confirmation time, so moving an endpoint invalidates it. */
  referenceLengthPx: number
  thicknessMm: number
}

export function measurementsMatch(
  confirmed: ConfirmedMeasurements | null,
  referenceLine: ReferenceLine | null,
  thicknessMm: number,
): boolean {
  if (confirmed == null || referenceLine == null) return false
  return (
    Math.abs(confirmed.referenceLengthMm - referenceLine.lengthMm) < 1e-6 &&
    Math.abs(confirmed.referenceLengthPx - referenceLinePx(referenceLine)) <
      1e-6 &&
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
  | 'perimeter-zipper'
  | 'perimeter-zipper-garage'
  | 'perimeter-zipper-pull'
  | 'zipper-garage'
  | 'split-piece'
  | 'velcro-strap'
  | 'lace-on'
  | 'hydration-port'

/** How many outline points each feature needs before it is created. */
export const FEATURE_POINTS: Record<FeatureKind, number> = {
  // Zippers are added directly from the Hardware panel (no outline clicks).
  zipper: 0,
  // The perimeter zipper's span is set by dragging its two ends.
  'perimeter-zipper': 0,
  // The top-tube garage is placed by clicking one end of the zipper.
  'perimeter-zipper-garage': 1,
  // The pull tab is added directly and sits opposite the garage.
  'perimeter-zipper-pull': 0,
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

/** 2 in. Default frame-bag strap width; each strap can override it. */
export const DEFAULT_VELCRO_WIDTH_MM = 50.8

/** 1.5 in. Default top-tube strap width; each strap can override it. */
export const TOP_TUBE_DEFAULT_VELCRO_WIDTH_MM = 38

/** Default length of a top-tube zipper garage flap: 40 mm. */
export const TOP_TUBE_ZIPPER_GARAGE_MM = 40

/** Base length of the top-tube zipper pull-tab webbing before folding: 30 mm. */
export const PULL_TAB_LENGTH_MM = 30

/** Finished exposed length of the folded pull tab: 15 mm. */
export const PULL_TAB_FINISHED_MM = 15

/** Default webbing width of the top-tube zipper pull tab: 20 mm. */
export const PULL_TAB_WIDTH_MM = 20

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
  /**
   * Anchor points. A perimeter zipper uses exactly two ordered points on the
   * bag outline; the arc between them is the continuous run of sides covered
   * by the zipper panel.
   */
  points: Pt[]
  /**
   * Frame zipper only: inset of the zipper line from the topmost edge, in mm.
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
  /**
   * Top-tube perimeter zipper garage only: which end of the zipper it covers.
   */
  garageEnd?: 'start' | 'end'
  /**
   * Top-tube perimeter zipper garage only: how far the flap reaches along the
   * zipper, in mm. Defaults to {@link TOP_TUBE_ZIPPER_GARAGE_MM}.
   */
  garageLengthMm?: number
  /**
   * Top-tube pull tab only: which zipper end it sits on when there is no
   * garage. With a garage, the opposite end is used automatically.
   */
  pullEnd?: 'start' | 'end'
}

/** Serialisable project state kept in localStorage. */
export interface StoredProject {
  version: 1
  /** Missing on older projects, which are frame bags. */
  bagType?: BagType
  polygon: Pt[]
  /** Required measured line, independent of the bag outline. */
  referenceLine?: ReferenceLine | null
  /** @deprecated Older projects calibrated a polygon edge. */
  calibration?: Calibration | null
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
