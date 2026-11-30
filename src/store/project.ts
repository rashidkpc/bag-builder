import { create } from 'zustand'
import { FEATURE_FLAGS } from '../featureFlags'
import { DEFAULT_VELCRO_WIDTH_MM, FEATURE_POINTS, measurementsMatch } from '../model'
import type {
  BagFeature,
  Calibration,
  ConfirmedMeasurements,
  FeatureKind,
  ImageInfo,
  StoredProject,
} from '../model'
import type { Pt } from '../geometry/types'
import { topMostEdgeIndex } from '../geometry/polygon'
import { LACE_TARGET_SPACING_MM, LACE_TAB_WIDTH_MM } from '../geometry/lace'
import {
  ZIPPER_END_FABRIC_MM,
  ZIPPER_INSET_MM,
  ZIPPER_WIDTH_MM,
} from '../geometry/zipper'

export const DEFAULT_THICKNESS_MM = 50
const HISTORY_LIMIT = 100
/** Rapid edits to the same control coalesce into one undo step. */
const COALESCE_MS = 900
/** The colour picker is slower to drag, so give it a wider window. */
const COLOR_COALESCE_MS = 1500

/** Feature kinds that may appear only once in a project. */
function isSingleInstance(kind: FeatureKind): boolean {
  return kind === 'hydration-port' || kind === 'zipper-garage'
}

/**
 * Everything that belongs to the saved project. Undo/redo snapshots this whole
 * object, so any edit — polygon, calibration, dimensions, features, colours —
 * is revertible regardless of which control produced it.
 */
export interface ProjectSnapshot {
  polygon: Pt[]
  calibration: Calibration | null
  thicknessMm: number
  features: BagFeature[]
  velcroWidthMm: number
  mirrorSplitsToFarSide: boolean
  patternColors: Record<string, string>
}

export interface PendingFeature {
  kind: FeatureKind
  points: Pt[]
  /** When set, completing placement updates this feature instead of adding one. */
  editId?: string
}

/** What section 3 is currently editing. The bag body is the outline itself. */
export type EditTarget = { kind: 'body' } | { kind: 'feature'; id: string }

/** Keep an open editor across undo/redo when its subject still exists. */
function preserveTarget(
  target: EditTarget | null,
  features: BagFeature[],
): EditTarget | null {
  if (!target) return null
  if (target.kind === 'body') return target
  return features.some((f) => f.id === target.id) ? target : null
}

interface SnapshotSource {
  polygon: Pt[]
  calibration: Calibration | null
  thicknessMm: number
  features: BagFeature[]
  velcroWidthMm: number
  mirrorSplitsToFarSide: boolean
  patternColors: Record<string, string>
}

function snapshotOf(s: SnapshotSource): ProjectSnapshot {
  return {
    polygon: s.polygon,
    calibration: s.calibration,
    thicknessMm: s.thicknessMm,
    features: s.features,
    velcroWidthMm: s.velcroWidthMm,
    mirrorSplitsToFarSide: s.mirrorSplitsToFarSide,
    patternColors: s.patternColors,
  }
}

function pushPast(past: ProjectSnapshot[], snap: ProjectSnapshot): ProjectSnapshot[] {
  const next = [...past, snap]
  return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next
}

function samePoint(a: Pt, b: Pt): boolean {
  return a.x === b.x && a.y === b.y
}

function samePolygon(a: Pt[], b: Pt[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  return a.every((p, i) => samePoint(p, b[i]))
}

function sameCalibration(a: Calibration | null, b: Calibration | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.edge === b.edge && a.lengthMm === b.lengthMm
}

function sameFeature(a: BagFeature, b: BagFeature): boolean {
  if (a === b) return true
  if (a.id !== b.id || a.kind !== b.kind) return false
  if (a.insetMm !== b.insetMm || a.widthMm !== b.widthMm) return false
  if (a.newSideNormal?.x !== b.newSideNormal?.x) return false
  if (a.newSideNormal?.y !== b.newSideNormal?.y) return false
  if (a.points.length !== b.points.length) return false
  return a.points.every((p, i) => samePoint(p, b.points[i]))
}

function sameFeatures(a: BagFeature[], b: BagFeature[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  return a.every((f, i) => sameFeature(f, b[i]))
}

function sameColors(a: Record<string, string>, b: Record<string, string>): boolean {
  if (a === b) return true
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every((key) => a[key] === b[key])
}

function sameSnapshot(a: ProjectSnapshot, b: ProjectSnapshot): boolean {
  return (
    a.thicknessMm === b.thicknessMm &&
    a.velcroWidthMm === b.velcroWidthMm &&
    a.mirrorSplitsToFarSide === b.mirrorSplitsToFarSide &&
    samePolygon(a.polygon, b.polygon) &&
    sameCalibration(a.calibration, b.calibration) &&
    sameFeatures(a.features, b.features) &&
    sameColors(a.patternColors, b.patternColors)
  )
}

function makeFeatureId(): string {
  const c = globalThis.crypto as Crypto | undefined
  if (c && typeof c.randomUUID === 'function') {
    try {
      return c.randomUUID()
    } catch {
      /* fall through */
    }
  }
  return `feature-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Coalescing state lives outside the store: it tracks the last control touched
 * so holding a key down (or dragging a colour picker) does not flood undo.
 */
let lastCommit: { key: string; at: number; windowMs: number } | null = null
/** Snapshot captured at beginBatch(), while a drag is in progress. */
let batchBefore: ProjectSnapshot | null = null

function resetHistoryTransient(): void {
  lastCommit = null
  batchBefore = null
}

interface ProjectStore {
  image: ImageInfo | null
  polygon: Pt[]
  calibration: Calibration | null
  thicknessMm: number
  features: BagFeature[]
  pendingFeature: PendingFeature | null
  /** Live cursor anchor while drawing a garage or split line. */
  pendingPreviewPoint: Pt | null
  /** Body or feature whose editor is open, if any. */
  editingTarget: EditTarget | null
  velcroWidthMm: number
  mirrorSplitsToFarSide: boolean
  patternColors: Record<string, string>
  /** Measurement values the user has explicitly confirmed, if any. */
  confirmedMeasurements: ConfirmedMeasurements | null
  /** Document snapshots for undo, oldest first. */
  past: ProjectSnapshot[]
  /** Document snapshots for redo, next first. */
  future: ProjectSnapshot[]
  setImage: (image: ImageInfo) => void
  addVertex: (p: Pt) => void
  /** Insert a vertex at `at` (0..length); used when splitting an edge. */
  insertVertex: (at: number, p: Pt) => void
  moveVertex: (i: number, p: Pt) => void
  setPolygon: (pts: Pt[]) => void
  removeVertex: (i: number) => void
  clearPolygon: () => void
  setCalibration: (c: Calibration | null, coalesceKey?: string) => void
  setThickness: (mm: number) => void
  /** Confirm the current reference edge, measured length and bag thickness. */
  confirmMeasurements: () => void
  /** Reopen the measurement fields after a confirmation. */
  unconfirmMeasurements: () => void
  setVelcroWidth: (mm: number) => void
  /** Mirror outline-to-outline split seams onto the far-side panel. */
  setMirrorSplitsToFarSide: (value: boolean) => void
  setPatternColor: (key: string, color: string) => void
  /** Begin one undo step covering all edits until endBatch(). */
  beginBatch: () => void
  /** Close the batch, pushing a single snapshot if anything changed. */
  endBatch: () => void
  undo: () => void
  redo: () => void
  startFeature: (kind: FeatureKind) => void
  addFeaturePoint: (p: Pt, meta?: { newSideNormal?: Pt }) => void
  /** Update the live second anchor while drawing a garage or split. */
  setPendingPreviewPoint: (p: Pt | null) => void
  cancelFeature: () => void
  removeFeature: (id: string) => void
  /** Open the outline editor for the bag body. */
  startEditBody: () => void
  /** Open the editor for an existing feature. */
  startEdit: (id: string) => void
  /** Close the feature editor. */
  stopEdit: () => void
  /** Re-enter placement to move an existing feature's anchor points. */
  startFeatureEdit: (id: string) => void
  /** Add the zipper at its default 1 in inset (one per project). */
  addZipper: () => void
  /** Move the zipper to a new inset from the top edge, in mm. */
  setZipperInset: (id: string, insetMm: number) => void
  /** Set the zipper's total tape width, in mm. */
  setZipperWidth: (id: string, widthMm: number) => void
  /** Set the fabric tab length at each end of the zipper, in mm. */
  setZipperEndFabric: (id: string, endFabricMm: number) => void
  /** Set the width of a velcro strap or lace-on webbing, in mm. */
  setFeatureWidth: (id: string, widthMm: number) => void
  /** Set the target centre-to-centre spacing of a lace-on feature, in mm. */
  setFeatureSpacing: (id: string, spacingMm: number) => void
  hydrate: (data: Partial<StoredProject> & { image?: ImageInfo | null }) => void
  reset: () => void
}

/**
 * Stage the history fields for a document edit. During a batch (a drag) the
 * edit is folded into the snapshot captured by beginBatch. Rapid edits to the
 * same control (`key`) share one undo step.
 */
function nextHistory(
  s: ProjectStore,
  key?: string,
  windowMs = COALESCE_MS,
): Partial<Pick<ProjectStore, 'past' | 'future'>> {
  if (batchBefore) return {}

  const now = Date.now()
  if (
    key &&
    lastCommit &&
    lastCommit.key === key &&
    now - lastCommit.at < lastCommit.windowMs
  ) {
    lastCommit.at = now
    return s.future.length === 0 ? {} : { future: [] }
  }

  lastCommit = key ? { key, at: now, windowMs } : null
  return { past: pushPast(s.past, snapshotOf(s)), future: [] }
}

export const useProjectStore = create<ProjectStore>((set, get) => ({
  image: null,
  polygon: [],
  calibration: null,
  thicknessMm: DEFAULT_THICKNESS_MM,
  features: [],
  pendingFeature: null,
  pendingPreviewPoint: null,
  editingTarget: null,
  velcroWidthMm: DEFAULT_VELCRO_WIDTH_MM,
  mirrorSplitsToFarSide: false,
  patternColors: {},
  confirmedMeasurements: null,
  past: [],
  future: [],

  setImage: (image) => {
    resetHistoryTransient()
    set({
      image,
      polygon: [],
      calibration: null,
      past: [],
      future: [],
      features: [],
      pendingFeature: null,
      pendingPreviewPoint: null,
      // A fresh photo starts in the outline editor.
      editingTarget: { kind: 'body' },
      velcroWidthMm: DEFAULT_VELCRO_WIDTH_MM,
      mirrorSplitsToFarSide: false,
      patternColors: {},
      confirmedMeasurements: null,
    })
  },

  addVertex: (p) =>
    set((s) => ({
      ...nextHistory(s),
      polygon: [...s.polygon, p],
    })),

  insertVertex: (at, p) =>
    set((s) => {
      const index = Math.max(0, Math.min(at, s.polygon.length))
      const polygon = [...s.polygon.slice(0, index), p, ...s.polygon.slice(index)]
      let calibration = s.calibration
      // Inserting at `index` splits edge index-1; edges at/after `index` shift up.
      if (calibration && calibration.edge >= index && index < s.polygon.length) {
        calibration = { ...calibration, edge: calibration.edge + 1 }
      }
      return { ...nextHistory(s), polygon, calibration }
    }),

  moveVertex: (i, p) =>
    set((s) => {
      const current = s.polygon[i]
      if (!current || samePoint(current, p)) return {}
      return {
        ...nextHistory(s, `move-vertex:${i}`),
        polygon: s.polygon.map((q, j) => (j === i ? p : q)),
      }
    }),

  setPolygon: (polygon) =>
    set((s) => {
      if (samePolygon(s.polygon, polygon)) return {}
      return { ...nextHistory(s), polygon, confirmedMeasurements: null }
    }),

  removeVertex: (i) =>
    set((s) => {
      if (i < 0 || i >= s.polygon.length) return {}
      const polygon = s.polygon.filter((_, j) => j !== i)
      let calibration = s.calibration
      if (calibration) {
        let edge = calibration.edge
        if (edge === i) edge = Math.max(0, i - 1)
        else if (edge > i) edge -= 1
        if (polygon.length < 2) {
          calibration = null
        } else {
          if (edge >= polygon.length) edge = topMostEdgeIndex(polygon)
          if (edge !== calibration.edge) calibration = { ...calibration, edge }
        }
      }
      return { ...nextHistory(s), polygon, calibration }
    }),

  clearPolygon: () =>
    set((s) => {
      if (s.polygon.length === 0 && !s.calibration) return {}
      return {
        ...nextHistory(s),
        polygon: [],
        calibration: null,
        pendingFeature: null,
        pendingPreviewPoint: null,
        editingTarget: s.image ? { kind: 'body' } : null,
        confirmedMeasurements: null,
      }
    }),

  setCalibration: (calibration, coalesceKey = 'calibration') =>
    set((s) => {
      if (sameCalibration(s.calibration, calibration)) return {}
      return { ...nextHistory(s, coalesceKey), calibration, confirmedMeasurements: null }
    }),

  setThickness: (thicknessMm) =>
    set((s) => {
      if (!Number.isFinite(thicknessMm) || s.thicknessMm === thicknessMm) return {}
      return { ...nextHistory(s, 'thickness'), thicknessMm, confirmedMeasurements: null }
    }),

  confirmMeasurements: () =>
    set((s) => {
      if (
        !s.calibration ||
        s.calibration.edge < 0 ||
        s.calibration.edge >= s.polygon.length ||
        !(s.calibration.lengthMm > 0) ||
        !(s.thicknessMm > 0) ||
        measurementsMatch(s.confirmedMeasurements, s.calibration, s.thicknessMm)
      ) {
        return {}
      }
      return {
        confirmedMeasurements: {
          edge: s.calibration.edge,
          lengthMm: s.calibration.lengthMm,
          thicknessMm: s.thicknessMm,
        },
      }
    }),

  unconfirmMeasurements: () =>
    set((s) =>
      s.confirmedMeasurements == null ? {} : { confirmedMeasurements: null },
    ),

  setVelcroWidth: (velcroWidthMm) =>
    set((s) => {
      if (!Number.isFinite(velcroWidthMm) || s.velcroWidthMm === velcroWidthMm) return {}
      return { ...nextHistory(s, 'velcro-width-default'), velcroWidthMm }
    }),

  setMirrorSplitsToFarSide: (mirrorSplitsToFarSide) =>
    set((s) => {
      if (s.mirrorSplitsToFarSide === mirrorSplitsToFarSide) return {}
      return {
        ...nextHistory(s, 'mirror-splits-to-far-side'),
        mirrorSplitsToFarSide,
      }
    }),

  setPatternColor: (key, color) =>
    set((s) => {
      if (s.patternColors[key] === color) return {}
      return {
        ...nextHistory(s, `color:${key}`, COLOR_COALESCE_MS),
        patternColors: { ...s.patternColors, [key]: color },
      }
    }),

  beginBatch: () => {
    if (batchBefore) return
    batchBefore = snapshotOf(get())
    lastCommit = null
  },

  endBatch: () => {
    const before = batchBefore
    batchBefore = null
    lastCommit = null
    if (!before) return
    const s = get()
    if (sameSnapshot(before, snapshotOf(s))) return
    set({ past: pushPast(s.past, before), future: [] })
  },

  undo: () => {
    resetHistoryTransient()
    set((s) => {
      if (s.past.length === 0) return {}
      const previous = s.past[s.past.length - 1]
      const keepMeasurements =
        sameCalibration(s.calibration, previous.calibration) &&
        s.thicknessMm === previous.thicknessMm
      return {
        ...snapshotOf(previous),
        past: s.past.slice(0, -1),
        future: [snapshotOf(s), ...s.future].slice(0, HISTORY_LIMIT),
        pendingFeature: null,
        pendingPreviewPoint: null,
        editingTarget: preserveTarget(s.editingTarget, previous.features),
        confirmedMeasurements: keepMeasurements ? s.confirmedMeasurements : null,
      }
    })
  },

  redo: () => {
    resetHistoryTransient()
    set((s) => {
      if (s.future.length === 0) return {}
      const next = s.future[0]
      const keepMeasurements =
        sameCalibration(s.calibration, next.calibration) &&
        s.thicknessMm === next.thicknessMm
      return {
        ...snapshotOf(next),
        past: pushPast(s.past, snapshotOf(s)),
        future: s.future.slice(1),
        pendingFeature: null,
        pendingPreviewPoint: null,
        editingTarget: preserveTarget(s.editingTarget, next.features),
        confirmedMeasurements: keepMeasurements ? s.confirmedMeasurements : null,
      }
    })
  },

  startFeature: (kind) =>
    set((s) => {
      // The zipper is added directly, not by clicking the outline.
      if (kind === 'zipper') return {}
      if (kind === 'split-piece' && !FEATURE_FLAGS.splits) return {}
      if (isSingleInstance(kind)) {
        const existing = s.features.find((f) => f.kind === kind)
        if (existing) {
          return {
            pendingFeature: null,
            pendingPreviewPoint: null,
            editingTarget: { kind: 'feature', id: existing.id },
          }
        }
      }
      return {
        pendingFeature: { kind, points: [] },
        pendingPreviewPoint: null,
        editingTarget: null,
      }
    }),

  addFeaturePoint: (p, meta) =>
    set((s) => {
      if (!s.pendingFeature || s.pendingFeature.kind === 'zipper') return {}
      if (isSingleInstance(s.pendingFeature.kind) && !s.pendingFeature.editId) {
        const existing = s.features.find((f) => f.kind === s.pendingFeature!.kind)
        if (existing) {
          return {
            pendingFeature: null,
            pendingPreviewPoint: null,
            editingTarget: { kind: 'feature', id: existing.id },
          }
        }
      }
      const points = [...s.pendingFeature.points, p]
      const required = FEATURE_POINTS[s.pendingFeature.kind]
      if (points.length < required) {
        return {
          pendingFeature: { ...s.pendingFeature, points },
          pendingPreviewPoint: null,
        }
      }

      const anchorPoints = points.slice(0, required)
      const history = nextHistory(s)
      const editId = s.pendingFeature.editId
      if (editId) {
        let matched = false
        const features = s.features.map((feature) => {
          if (feature.id !== editId) return feature
          matched = true
          return {
            ...feature,
            points: anchorPoints,
            newSideNormal: meta?.newSideNormal ?? feature.newSideNormal,
          }
        })
        if (matched) {
          return {
            ...history,
            features,
            pendingFeature: null,
            pendingPreviewPoint: null,
          }
        }
      }

      const feature: BagFeature = {
        id: makeFeatureId(),
        kind: s.pendingFeature.kind,
        points: anchorPoints,
      }
      if (s.pendingFeature.kind === 'velcro-strap') {
        feature.widthMm = s.velcroWidthMm > 0 ? s.velcroWidthMm : DEFAULT_VELCRO_WIDTH_MM
      }
      if (s.pendingFeature.kind === 'lace-on') {
        feature.widthMm = LACE_TAB_WIDTH_MM
      }
      if (s.pendingFeature.kind === 'split-piece' && meta?.newSideNormal) {
        feature.newSideNormal = meta.newSideNormal
      }
      return {
        ...history,
        features: [...s.features, feature],
        pendingFeature: null,
        pendingPreviewPoint: null,
        editingTarget: { kind: 'feature', id: feature.id },
      }
    }),

  setPendingPreviewPoint: (pendingPreviewPoint) =>
    set((s) => {
      const current = s.pendingPreviewPoint
      if (current === pendingPreviewPoint) return {}
      if (current && pendingPreviewPoint && samePoint(current, pendingPreviewPoint)) return {}
      return { pendingPreviewPoint }
    }),

  cancelFeature: () =>
    set({ pendingFeature: null, pendingPreviewPoint: null }),

  removeFeature: (id) =>
    set((s) => {
      if (!s.features.some((f) => f.id === id)) return {}
      const history = nextHistory(s)
      const patternColors = { ...s.patternColors }
      for (const key of Object.keys(patternColors)) {
        if (key === id || key.startsWith(`${id}:`)) delete patternColors[key]
      }
      return {
        ...history,
        features: s.features.filter((f) => f.id !== id),
        patternColors,
        editingTarget:
          s.editingTarget?.kind === 'feature' && s.editingTarget.id === id
            ? null
            : s.editingTarget,
      }
    }),

  startEditBody: () =>
    set({
      editingTarget: { kind: 'body' },
      pendingFeature: null,
      pendingPreviewPoint: null,
    }),

  startEdit: (id) =>
    set((s) => {
      const feature = s.features.find((f) => f.id === id)
      if (!feature) return {}
      if (feature.kind === 'hydration-port') {
        return {
          pendingFeature: { kind: feature.kind, points: [], editId: id },
          pendingPreviewPoint: null,
          editingTarget: { kind: 'feature', id },
        }
      }
      return {
        editingTarget: { kind: 'feature', id },
        pendingFeature: null,
        pendingPreviewPoint: null,
      }
    }),

  stopEdit: () => set({ editingTarget: null }),

  startFeatureEdit: (id) =>
    set((s) => {
      const feature = s.features.find((f) => f.id === id)
      if (!feature || feature.kind === 'zipper') return {}
      return {
        pendingFeature: { kind: feature.kind, points: [], editId: id },
        pendingPreviewPoint: null,
        editingTarget: { kind: 'feature', id },
      }
    }),

  addZipper: () =>
    set((s) => {
      if (s.polygon.length < 3) return {}
      const existing = s.features.find((f) => f.kind === 'zipper')
      if (existing) {
        return {
          editingTarget: { kind: 'feature', id: existing.id },
          pendingFeature: null,
          pendingPreviewPoint: null,
        }
      }

      const history = nextHistory(s)
      const feature: BagFeature = {
        id: makeFeatureId(),
        kind: 'zipper',
        points: [],
        insetMm: ZIPPER_INSET_MM,
        widthMm: ZIPPER_WIDTH_MM,
        endFabricMm: ZIPPER_END_FABRIC_MM,
      }
      return {
        ...history,
        features: [...s.features, feature],
        editingTarget: { kind: 'feature', id: feature.id },
        pendingFeature: null,
        pendingPreviewPoint: null,
      }
    }),

  setZipperInset: (id, insetMm) =>
    set((s) => {
      if (!Number.isFinite(insetMm)) return {}
      const inset = Math.max(1, insetMm)
      const feature = s.features.find((f) => f.id === id && f.kind === 'zipper')
      if (!feature || feature.insetMm === inset) return {}
      return {
        ...nextHistory(s, `zipper-inset:${id}`),
        features: s.features.map((f) =>
          f.id === id && f.kind === 'zipper' ? { ...f, insetMm: inset } : f,
        ),
      }
    }),

  setZipperWidth: (id, widthMm) =>
    set((s) => {
      if (!Number.isFinite(widthMm)) return {}
      const width = Math.max(1, widthMm)
      const feature = s.features.find((f) => f.id === id && f.kind === 'zipper')
      if (!feature || feature.widthMm === width) return {}
      return {
        ...nextHistory(s, `zipper-width:${id}`),
        features: s.features.map((f) =>
          f.id === id && f.kind === 'zipper' ? { ...f, widthMm: width } : f,
        ),
      }
    }),

  setZipperEndFabric: (id, endFabricMm) =>
    set((s) => {
      if (!Number.isFinite(endFabricMm)) return {}
      const endFabric = Math.max(0, endFabricMm)
      const feature = s.features.find((f) => f.id === id && f.kind === 'zipper')
      if (!feature || feature.endFabricMm === endFabric) return {}
      return {
        ...nextHistory(s, `zipper-end-fabric:${id}`),
        features: s.features.map((f) =>
          f.id === id && f.kind === 'zipper'
            ? { ...f, endFabricMm: endFabric }
            : f,
        ),
      }
    }),

  setFeatureWidth: (id, widthMm) =>
    set((s) => {
      if (!Number.isFinite(widthMm)) return {}
      const width = Math.max(1, widthMm)
      const feature = s.features.find(
        (f) =>
          f.id === id &&
          (f.kind === 'velcro-strap' || f.kind === 'lace-on'),
      )
      if (!feature) return {}
      const current =
        feature.widthMm ??
        (feature.kind === 'lace-on' ? LACE_TAB_WIDTH_MM : undefined)
      if (current === width) return {}
      return {
        ...nextHistory(s, `feature-width:${id}`),
        features: s.features.map((f) =>
          f.id === id &&
          (f.kind === 'velcro-strap' || f.kind === 'lace-on')
            ? { ...f, widthMm: width }
            : f,
        ),
      }
    }),

  setFeatureSpacing: (id, spacingMm) =>
    set((s) => {
      if (!Number.isFinite(spacingMm)) return {}
      const spacing = Math.max(LACE_TAB_WIDTH_MM + 0.5, spacingMm)
      const feature = s.features.find((f) => f.id === id && f.kind === 'lace-on')
      const current = feature?.spacingMm ?? LACE_TARGET_SPACING_MM
      if (!feature || current === spacing) return {}
      return {
        ...nextHistory(s, `feature-spacing:${id}`),
        features: s.features.map((f) =>
          f.id === id && f.kind === 'lace-on' ? { ...f, spacingMm: spacing } : f,
        ),
      }
    }),

  hydrate: (data) => {
    resetHistoryTransient()
    set((s) => {
      const image = data.image !== undefined ? data.image : s.image
      const polygon = data.polygon ?? s.polygon
      const calibration =
        data.calibration !== undefined ? data.calibration : s.calibration
      const thicknessMm = data.thicknessMm ?? s.thicknessMm
      const confirmed = data.confirmedMeasurements ?? null
      const confirmedMeasurements =
        calibration != null &&
        calibration.edge >= 0 &&
        calibration.edge < polygon.length &&
        thicknessMm > 0 &&
        measurementsMatch(confirmed, calibration, thicknessMm)
          ? confirmed
          : null
      const editingTarget: EditTarget | null =
        image && polygon.length < 3 ? { kind: 'body' } : null
      const seenSingle = new Set<FeatureKind>()
      const features = (data.features ?? s.features).filter((feature) => {
        if (!isSingleInstance(feature.kind)) return true
        if (seenSingle.has(feature.kind)) return false
        seenSingle.add(feature.kind)
        return true
      })
      return {
        image,
        polygon,
        calibration,
        thicknessMm,
        confirmedMeasurements,
        features,
        velcroWidthMm: data.velcroWidthMm ?? s.velcroWidthMm,
        mirrorSplitsToFarSide:
          data.mirrorSplitsToFarSide ?? s.mirrorSplitsToFarSide,
        patternColors: data.patternColors ?? s.patternColors,
        pendingFeature: null,
        pendingPreviewPoint: null,
        editingTarget,
        past: [],
        future: [],
      }
    })
  },

  reset: () => {
    resetHistoryTransient()
    set({
      image: null,
      polygon: [],
      calibration: null,
      thicknessMm: DEFAULT_THICKNESS_MM,
      features: [],
      pendingFeature: null,
      pendingPreviewPoint: null,
      editingTarget: null,
      velcroWidthMm: DEFAULT_VELCRO_WIDTH_MM,
      mirrorSplitsToFarSide: false,
      patternColors: {},
      confirmedMeasurements: null,
      past: [],
      future: [],
    })
  },
}))
