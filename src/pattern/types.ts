import type { BagType } from '../model'
import type { Pt } from '../geometry/types'

export type PatternGroup =
  | 'camera'
  | 'far'
  | 'zip-strip'
  | 'strip'
  | 'garage'
  | 'zipper'

export type PatternMarkSource =
  | 'outline'
  | 'zipper'
  | 'garage'
  | 'split'
  | 'velcro'
  | 'lace'
  | 'hydration-port'

export interface PatternNotch {
  /** Alphanumeric ID shared by matching notches on other pieces. */
  id: string
  point: Pt
  /** Unit direction into the piece's seam allowance. */
  direction: Pt
  /**
   * Outline corner notches only: outward angle bisector between the two edges
   * meeting at the corner. Keeps the chevron symmetrical.
   */
  cornerDirection?: Pt
  kind: 'perimeter' | 'seam'
  source: PatternMarkSource
  label: string
  detail?: string
  /** Distance along the bag perimeter, for perimeter marks. */
  stationMm?: number
}

export interface PatternPlacementGuide {
  /** Feature-specific mark ID, e.g. V1 or L1. */
  id: string
  kind: 'velcro' | 'lace'
  label: string
  detail: string
  /** Anchor on the finished seam line. */
  point: Pt
  /** Unit direction pointing away from the bag interior. */
  normal: Pt
  /** Dashed guide outlines; one rectangle for velcro, one per lace tab. */
  footprints: Pt[][]
  stationMm?: number
}

export interface PatternSpecialSeam {
  kind: 'zipper' | 'free-edge' | 'split'
  a: Pt
  b: Pt
  label: string
}

export interface PatternPieceDimensions {
  cutWidthMm: number
  cutHeightMm: number
}

/** An extra-length zone on a pattern piece, marked for later trimming. */
export interface PatternExcessZone {
  polygon: Pt[]
  label: string
}

export interface PatternPiece {
  id: string
  name: string
  group: PatternGroup
  quantity: number
  material: string
  /** Resolved display colour used to group PDF sheets. */
  color?: string
  /** Pattern-colour key used to group fabric estimates. */
  colorKey?: string
  seam: Pt[]
  cut: Pt[]
  notches: PatternNotch[]
  placements: PatternPlacementGuide[]
  specialSeams: PatternSpecialSeam[]
  /** Extra material beyond the seam allowance, such as strip trim allowance. */
  excessZones?: PatternExcessZone[]
  /** Far-side pieces are mirror-reversed for cutting the other side. */
  mirrored: boolean
  notes: string[]
  dimensions: PatternPieceDimensions
}

export interface PatternBomItem {
  name: string
  quantity: number
  detail: string
  /** Swatch colour for fabric estimates. */
  color?: string
}

export type AssemblyDiagramKind =
  | 'test-fit'
  | 'cut'
  | 'split'
  | 'zipper-ends'
  | 'zipper'
  | 'garage'
  | 'garage-flap'
  | 'mark'
  | 'hardware'
  | 'strip'
  | 'gusset'
  | 'join-camera'
  | 'join-far'

/** A finished panel outline with its current seams and hardware for a diagram. */
export interface AssemblyPanelDiagram {
  label: string
  outline: Pt[]
  cutOutline?: Pt[]
  seams: { a: Pt; b: Pt }[]
  placements?: PatternPlacementGuide[]
  zipper?: { a: Pt; b: Pt } | null
  garage?: Pt[] | null
  /** Hydration-port point on the finished outline, if the feature is used. */
  hydrationPort?: Pt | null
}

/** One step in the illustrated assembly guide. */
export interface AssemblyStep {
  id: string
  title: string
  summary: string
  instructions: string[]
  /** Pattern pieces used in this step. */
  pieceIds: string[]
  /** Pattern pieces newly introduced in this step, shown in red. */
  newPieceIds?: string[]
  /** Purchased or non-pattern materials used in this step. */
  bomItems: string[]
  /** Feature mark IDs such as V1, L1 or H1. */
  hardwareIds: string[]
  diagram?: AssemblyDiagramKind
  /** Finished panel states used by the progressive assembly diagrams. */
  panels?: AssemblyPanelDiagram[]
}

export interface PatternDocument {
  bagType: BagType
  pieces: PatternPiece[]
  bom: PatternBomItem[]
  /** Numbered assembly steps, in the order the bag is sewn. */
  construction: string[]
  /** The same steps with the pieces, materials and diagram data needed by the guide. */
  assembly: AssemblyStep[]
  notes: string[]
  seamAllowanceMm: number
  thicknessMm: number
  mirrorSplitsToFarSide: boolean
  zipper: {
    tapeWidthMm: number
    visibleWidthMm: number
    openingMm: number
    /** Length of the zipper tape between the end fabric tabs. */
    zipperLengthMm: number
    /** Fabric tab length fitted at each end. */
    endFabricMm: number
  } | null
}

export type PatternBuildResult =
  | { ok: true; document: PatternDocument }
  | { ok: false; error: string }
