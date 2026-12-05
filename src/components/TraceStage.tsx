import { useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useProjectStore } from '../store/project'
import { centroid, edgeLengths } from '../geometry/polygon'
import { findEdgeHit, nearestOnBoundary } from '../geometry/hit'
import {
  ZIPPER_END_FABRIC_MM,
  ZIPPER_WIDTH_MM,
  zipperEnds,
  zipperInsetAt,
  zipperSplit,
  zipperVisibleWidthMm,
} from '../geometry/zipper'
import { velcroCorners, velcroMarker } from '../geometry/velcro'
import { zipperGaragePanel } from '../geometry/garage'
import {
  buildPieces,
  findSplitTarget,
  nearestOnPieceBoundaries,
} from '../geometry/pieces'
import { SPLIT_TOLERANCE_PX, buildBagLayout } from '../geometry/bag'
import { bagTypeDefinition } from '../bagTypes'
import {
  buildTopTubeLayout,
  topTubeArcMidpoint,
  topTubeArcPoints,
  topTubePullEnd,
  topTubeSpanPortion,
} from '../geometry/topTube'
import {
  LACE_MARGIN_MM,
  LACE_TAB_WIDTH_MM,
  LACE_TARGET_SPACING_MM,
  laceCordPath,
  laceOnLayout,
} from '../geometry/lace'
import { VelcroShape } from './VelcroShape'
import { LaceTabs } from './LaceTabs'
import { LaceCord } from './LaceCord'
import { withAlpha } from '../lib/color'
import { formatLength } from '../lib/units'
import { useUnits } from '../store/units'
import {
  DEFAULT_COLORS,
  HYDRATION_PORT_COLOR,
  PANEL_KEY,
  ZIPPER_KEY,
  laceCordColorKey,
  patternColorFor,
  patternColorLabel,
} from '../patternColors'
import {
  PULL_TAB_FINISHED_MM,
  PULL_TAB_WIDTH_MM,
  SEAM_ALLOWANCE_MM,
  TOP_TUBE_ZIPPER_GARAGE_MM,
  VELCRO_PREVIEW_DEPTH_MM,
  mmPerPxFromReferenceLine,
} from '../model'
import type { BagFeature } from '../model'
import type { Pt } from '../geometry/types'

const MIN_K = 0.02
const MAX_K = 60
const LABEL_FONT_PX = 9.5
const LABEL_HALO_PX = 2.5

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  )
}

function normalizeVec(v: Pt): Pt {
  const len = Math.hypot(v.x, v.y) || 1
  return { x: v.x / len, y: v.y / len }
}

function nearestVertexIndex(poly: Pt[], target: Pt): number {
  let best = 0
  let bestDist = Number.POSITIVE_INFINITY
  for (let i = 0; i < poly.length; i++) {
    const d = Math.hypot(poly[i].x - target.x, poly[i].y - target.y)
    if (d < bestDist) {
      bestDist = d
      best = i
    }
  }
  return best
}

/** Indices of polygon vertices that exactly match one of `targets`. */
function exactVertexIndices(poly: Pt[], targets: Pt[]): number[] {
  const out: number[] = []
  for (const target of targets) {
    const i = nearestVertexIndex(poly, target)
    const p = poly[i]
    if (p && Math.hypot(p.x - target.x, p.y - target.y) < 1e-6) out.push(i)
  }
  return out
}

/**
 * A subtle zigzag path traced along a polyline. Used in simulate mode so the
 * edge-on top-tube zipper reads as a zipper rather than another bag border.
 */
function zigzagPolyline(
  points: Pt[],
  amplitude: number,
  wavelength: number,
): Pt[] {
  if (points.length < 2 || !(wavelength > 0)) return points
  const out: Pt[] = [{ ...points[0] }]
  const step = wavelength / 2
  let side = 1
  let untilNext = step

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (!(length > 0)) continue
    const dx = (b.x - a.x) / length
    const dy = (b.y - a.y) / length
    let travelled = 0
    while (travelled + untilNext <= length) {
      travelled += untilNext
      const base = { x: a.x + dx * travelled, y: a.y + dy * travelled }
      out.push({
        x: base.x - dy * amplitude * side,
        y: base.y + dx * amplitude * side,
      })
      side *= -1
      untilNext = step
    }
    untilNext -= length - travelled
  }

  out.push({ ...points[points.length - 1] })
  return out
}

/** A closed path with rounded corners; `sharpIndices` keeps those vertices sharp. */
function roundedPath(points: Pt[], radius: number, sharpIndices: number[] = []): string {
  const n = points.length
  if (n < 3) return ''
  const sharp = new Set(sharpIndices)
  const entry: Pt[] = []
  const exit: Pt[] = []
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]
    const cur = points[i]
    const next = points[(i + 1) % n]
    const prevLen = Math.hypot(cur.x - prev.x, cur.y - prev.y)
    const nextLen = Math.hypot(next.x - cur.x, next.y - cur.y)
    const r = sharp.has(i) ? 0 : Math.min(radius, prevLen / 2, nextLen / 2)
    const inDir = normalizeVec({ x: prev.x - cur.x, y: prev.y - cur.y })
    const outDir = normalizeVec({ x: next.x - cur.x, y: next.y - cur.y })
    entry.push({ x: cur.x + inDir.x * r, y: cur.y + inDir.y * r })
    exit.push({ x: cur.x + outDir.x * r, y: cur.y + outDir.y * r })
  }
  let d = `M ${exit[0].x} ${exit[0].y}`
  for (let i = 1; i < n; i++) {
    d += ` L ${entry[i].x} ${entry[i].y} Q ${points[i].x} ${points[i].y} ${exit[i].x} ${exit[i].y}`
  }
  d += ` L ${entry[0].x} ${entry[0].y} Q ${points[0].x} ${points[0].y} ${exit[0].x} ${exit[0].y} Z`
  return d
}

export function TraceStage({
  onReplacePhoto,
  initialMode = 'design',
}: {
  onReplacePhoto?: () => void
  initialMode?: 'design' | 'simulate'
}) {
  const bagType = useProjectStore((s) => s.bagType)
  const typeDef = bagTypeDefinition(bagType)
  const isTopTube = typeDef.id === 'top-tube'
  const image = useProjectStore((s) => s.image)
  const polygon = useProjectStore((s) => s.polygon)
  const referenceLine = useProjectStore((s) => s.referenceLine)
  const pendingReferencePoint = useProjectStore((s) => s.pendingReferencePoint)
  const setReferenceLine = useProjectStore((s) => s.setReferenceLine)
  const setPendingReferencePoint = useProjectStore(
    (s) => s.setPendingReferencePoint,
  )
  const addVertex = useProjectStore((s) => s.addVertex)
  const insertVertex = useProjectStore((s) => s.insertVertex)
  const moveVertex = useProjectStore((s) => s.moveVertex)
  const removeVertex = useProjectStore((s) => s.removeVertex)
  const beginBatch = useProjectStore((s) => s.beginBatch)
  const endBatch = useProjectStore((s) => s.endBatch)
  const undo = useProjectStore((s) => s.undo)
  const redo = useProjectStore((s) => s.redo)
  const canUndo = useProjectStore((s) => s.past.length > 0)
  const canRedo = useProjectStore((s) => s.future.length > 0)
  const features = useProjectStore((s) => s.features)
  const units = useUnits()
  const pendingFeature = useProjectStore((s) => s.pendingFeature)
  const editingTarget = useProjectStore((s) => s.editingTarget)
  const addFeaturePoint = useProjectStore((s) => s.addFeaturePoint)
  const setPendingPreviewPoint = useProjectStore((s) => s.setPendingPreviewPoint)
  const cancelFeature = useProjectStore((s) => s.cancelFeature)
  const setZipperInset = useProjectStore((s) => s.setZipperInset)
  const setZipperSpan = useProjectStore((s) => s.setZipperSpan)
  const velcroWidthMm = useProjectStore((s) => s.velcroWidthMm)
  const patternColors = useProjectStore((s) => s.patternColors)
  const setPatternColor = useProjectStore((s) => s.setPatternColor)

  const zipperColor = patternColors[ZIPPER_KEY] ?? DEFAULT_COLORS[ZIPPER_KEY]
  const featureColor = (feature: BagFeature): string =>
    patternColorFor(feature.id, features, patternColors)

  const edgeHasConflict = (edge: number, ignoreId?: string): boolean =>
    features.some((feature) => {
      if (feature.id === ignoreId) return false
      if (feature.kind !== 'velcro-strap' && feature.kind !== 'lace-on') return false
      if (feature.points.length < 1) return false
      const hit = nearestOnBoundary(polygon, feature.points[0])
      return hit?.edge === edge
    })

  const containerRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ k: 1, tx: 0, ty: 0 })
  const [hover, setHover] = useState<number | null>(null)
  const [hoverInsert, setHoverInsert] = useState<{ edge: number; point: Pt } | null>(null)
  const [featureHover, setFeatureHover] = useState<Pt | null>(null)
  const [featureError, setFeatureError] = useState<string | null>(null)
  const [selectedColorKey, setSelectedColorKey] = useState<string | null>(null)
  const [mode, setMode] = useState<'design' | 'simulate'>(initialMode)
  const restoreSimulateRef = useRef(false)
  const simulate = mode === 'simulate'
  const editingReference = editingTarget?.kind === 'reference'
  const editingBody = editingTarget?.kind === 'body'
  const editingFeature =
    editingTarget?.kind === 'feature' || pendingFeature != null
  const editingInStage = editingReference || editingBody || editingFeature
  const zipperFeature =
    features.find((feature) =>
      isTopTube ? feature.kind === 'perimeter-zipper' : feature.kind === 'zipper',
    ) ?? null
  const editingZipper =
    editingTarget?.kind === 'feature' &&
    zipperFeature != null &&
    editingTarget.id === zipperFeature.id
  const canPickColor =
    !pendingFeature && (simulate || (!editingBody && !editingReference))

  const setModeSafe = (next: 'design' | 'simulate') => {
    restoreSimulateRef.current = false
    if (next === 'simulate' && pendingFeature) cancelFeature()
    setMode(next)
  }
  const [spaceDown, setSpaceDown] = useState(false)
  const [panning, setPanning] = useState(false)
  const spaceRef = useRef(false)
  const panRef = useRef<{ sx: number; sy: number; tx: number; ty: number } | null>(null)
  const dragRef = useRef<number | null>(null)
  const referenceDragRef = useRef<{
    kind: 'a' | 'b' | 'line'
    start: Pt
    a: Pt
    b: Pt
  } | null>(null)
  const zipperDragRef = useRef<{ id: string } | null>(null)
  const topZipperDragRef = useRef<{
    id: string
    end: 'start' | 'end'
  } | null>(null)
  const fittedRef = useRef<string | null>(null)

  // Track the stage size.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) setSize({ w: rect.width, h: rect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Close an in-progress drag batch if the stage unmounts mid-gesture.
  useEffect(
    () => () => {
      useProjectStore.getState().endBatch()
    },
    [],
  )

  // Fit the photo when a new one loads.
  useEffect(() => {
    if (!image || size.w === 0 || size.h === 0) return
    if (fittedRef.current === image.src) return
    fittedRef.current = image.src
    const k = clamp(Math.min(size.w / image.width, size.h / image.height), MIN_K, MAX_K)
    setView({ k, tx: (size.w - image.width * k) / 2, ty: 0 })
  }, [image, size])

  const fit = () => {
    if (!image || size.w === 0 || size.h === 0) return
    const k = clamp(Math.min(size.w / image.width, size.h / image.height), MIN_K, MAX_K)
    setView({ k, tx: (size.w - image.width * k) / 2, ty: 0 })
  }

  const zoomBy = (factor: number) => {
    setView((v) => {
      const k = clamp(v.k * factor, MIN_K, MAX_K)
      const cx = size.w / 2
      const cy = size.h / 2
      const wx = (cx - v.tx) / v.k
      const wy = (cy - v.ty) / v.k
      return { k, tx: cx - wx * k, ty: cy - wy * k }
    })
  }

  // Wheel zoom (native listener so it can preventDefault).
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      const factor = Math.exp(-e.deltaY * 0.0015)
      setView((v) => {
        const k = clamp(v.k * factor, MIN_K, MAX_K)
        const wx = (sx - v.tx) / v.k
        const wy = (sy - v.ty) / v.k
        return { k, tx: sx - wx * k, ty: sy - wy * k }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Space-to-pan.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        if (!spaceRef.current) {
          spaceRef.current = true
          setSpaceDown(true)
        }
        e.preventDefault()
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceRef.current = false
        setSpaceDown(false)
      }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // Undo / redo for any document edit; Escape cancels feature placement.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingFeature) {
          e.preventDefault()
          cancelFeature()
        } else if (pendingReferencePoint) {
          e.preventDefault()
          setPendingReferencePoint(null)
        } else if (selectedColorKey) {
          e.preventDefault()
          setSelectedColorKey(null)
        }
        return
      }
      if (!(e.ctrlKey || e.metaKey)) return
      const key = e.key.toLowerCase()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (key === 'y') {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    undo,
    redo,
    pendingFeature,
    cancelFeature,
    pendingReferencePoint,
    setPendingReferencePoint,
    selectedColorKey,
  ])

  // Clear placement errors when the tool changes or ends.
  useEffect(() => {
    setFeatureError(null)
  }, [pendingFeature])

  // The colour picker is only available outside the outline/placement tools.
  useEffect(() => {
    if (
      (pendingFeature || ((editingBody || editingReference) && !simulate)) &&
      selectedColorKey
    ) {
      setSelectedColorKey(null)
    }
  }, [editingBody, editingReference, pendingFeature, simulate, selectedColorKey])

  // Clear tracing hover affordances when entering or leaving an editor.
  useEffect(() => {
    setHoverInsert(null)
    setHover(null)
  }, [editingBody, editingReference])

  // Editing the body or a feature always happens in design mode. Restore
  // simulate mode when the editor closes, unless the user chose a mode manually.
  useEffect(() => {
    if (editingInStage) {
      if (mode === 'simulate') {
        restoreSimulateRef.current = true
        setMode('design')
      }
      return
    }
    if (restoreSimulateRef.current) {
      restoreSimulateRef.current = false
      setMode('simulate')
    }
  }, [editingInStage, mode])

  const screenToWorld = (clientX: number, clientY: number) => {
    const el = svgRef.current
    if (!el) return { x: 0, y: 0 }
    const rect = el.getBoundingClientRect()
    return {
      x: (clientX - rect.left - view.tx) / view.k,
      y: (clientY - rect.top - view.ty) / view.k,
    }
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!image) return
    if (e.button === 1 || spaceRef.current) {
      e.preventDefault()
      panRef.current = { sx: e.clientX, sy: e.clientY, tx: view.tx, ty: view.ty }
      setPanning(true)
      setHoverInsert(null)
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (simulate) return
    if (e.button !== 0) return
    const world = screenToWorld(e.clientX, e.clientY)
    if (editingReference) {
      if (referenceLine) return
      if (pendingReferencePoint) {
        setReferenceLine({
          a: pendingReferencePoint,
          b: world,
          lengthMm: 0,
        })
      } else {
        setPendingReferencePoint(world)
      }
      return
    }
    if (pendingFeature) {
      if (pendingFeature.kind === 'split-piece') {
        const hit = nearestOnPieceBoundaries(snapPieces, world)
        if (!hit) return
        if (pendingFeature.points.length === 0) {
          setFeatureError(null)
          addFeaturePoint(hit.point)
          return
        }
        const target = findSplitTarget(
          snapPieces,
          pendingFeature.points[0],
          hit.point,
          SPLIT_TOLERANCE_PX,
        )
        if (!target) {
          setFeatureError('Pick two points on the same piece; a split cannot cross a seam.')
          return
        }
        setFeatureError(null)
        addFeaturePoint(hit.point, { newSideNormal: target.split.newSideNormal })
        return
      }
      if (pendingFeature.kind === 'lace-on') {
        const mmPerPxNow = mmPerPxFromReferenceLine(referenceLine)
        if (!mmPerPxNow) return
        const hit = nearestOnBoundary(polygon, world)
        if (!hit) return
        if (edgeHasConflict(hit.edge, pendingFeature.editId)) {
          setFeatureError('That edge already has a velcro strap or lace-on.')
          return
        }
        const edgeA = polygon[hit.edge]
        const edgeB = polygon[(hit.edge + 1) % polygon.length]
        const mid = { x: (edgeA.x + edgeB.x) / 2, y: (edgeA.y + edgeB.y) / 2 }
        const spacingMm =
          pendingFeature.editId != null
            ? (features.find((feature) => feature.id === pendingFeature.editId)
                ?.spacingMm ?? LACE_TARGET_SPACING_MM)
            : LACE_TARGET_SPACING_MM
        const tabWidthMm =
          pendingFeature.editId != null
            ? (features.find((feature) => feature.id === pendingFeature.editId)
                ?.widthMm ?? LACE_TAB_WIDTH_MM)
            : LACE_TAB_WIDTH_MM
        const params = {
          margin: LACE_MARGIN_MM / mmPerPxNow,
          tabWidth: tabWidthMm / mmPerPxNow,
          targetSpacing: spacingMm / mmPerPxNow,
          depth: tabWidthMm / mmPerPxNow,
        }
        if (!laceOnLayout(polygon, mid, params)) {
          setFeatureError('That edge is too short for two lace-on tabs.')
          return
        }
        setFeatureError(null)
        addFeaturePoint(mid)
        return
      }
      if (pendingFeature.kind === 'perimeter-zipper-garage') {
        const perimeterZipper = features.find(
          (feature) => feature.kind === 'perimeter-zipper',
        )
        if (!perimeterZipper || perimeterZipper.points.length < 2) {
          setFeatureError('Add the zipper first.')
          return
        }
        const [start, end] = perimeterZipper.points
        const startDistance = Math.hypot(world.x - start.x, world.y - start.y)
        const endDistance = Math.hypot(world.x - end.x, world.y - end.y)
        const threshold = 28 / view.k
        if (Math.min(startDistance, endDistance) > threshold) {
          setFeatureError('Click the start or end of the zipper.')
          return
        }
        const garageEnd = startDistance <= endDistance ? 'start' : 'end'
        setFeatureError(null)
        addFeaturePoint(garageEnd === 'start' ? start : end, { garageEnd })
        return
      }
      const boundary = nearestOnBoundary(polygon, world)
      if (boundary) addFeaturePoint(boundary.point)
      return
    }
    if (!editingBody) return
    const hit = findEdgeHit(polygon, world, view.k)
    if (hit) {
      // Split the edge under the cursor instead of appending after the last point.
      insertVertex(hit.edge + 1, hit.point)
      setHoverInsert(null)
    } else {
      addVertex(world)
    }
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current) {
      const p = panRef.current
      setView((v) => ({ ...v, tx: p.tx + (e.clientX - p.sx), ty: p.ty + (e.clientY - p.sy) }))
      setHoverInsert(null)
      return
    }
    if (referenceDragRef.current) {
      const drag = referenceDragRef.current
      const world = screenToWorld(e.clientX, e.clientY)
      const dx = world.x - drag.start.x
      const dy = world.y - drag.start.y
      const line =
        drag.kind === 'line'
          ? {
              a: { x: drag.a.x + dx, y: drag.a.y + dy },
              b: { x: drag.b.x + dx, y: drag.b.y + dy },
            }
          : drag.kind === 'a'
            ? { a: world, b: drag.b }
            : { a: drag.a, b: world }
      setReferenceLine(
        { ...line, lengthMm: referenceLine?.lengthMm ?? 0 },
        'reference-drag',
      )
      return
    }
    if (simulate) {
      setHoverInsert(null)
      setFeatureHover(null)
      return
    }
    if (pendingFeature) {
      setHoverInsert(null)
      const world = screenToWorld(e.clientX, e.clientY)
      if (pendingFeature.kind === 'split-piece') {
        const hit = nearestOnPieceBoundaries(snapPieces, world)
        setFeatureHover(hit ? hit.point : null)
        setPendingPreviewPoint(hit ? hit.point : null)
        if (hit && pendingFeature.points.length === 1) {
          const target = findSplitTarget(
            snapPieces,
            pendingFeature.points[0],
            hit.point,
            SPLIT_TOLERANCE_PX,
          )
          if (target) setFeatureError(null)
        }
      } else if (pendingFeature.kind === 'perimeter-zipper-garage') {
        const perimeterZipper = features.find(
          (feature) => feature.kind === 'perimeter-zipper',
        )
        if (!perimeterZipper || perimeterZipper.points.length < 2) {
          setFeatureHover(null)
        } else {
          const [start, end] = perimeterZipper.points
          const startDistance = Math.hypot(world.x - start.x, world.y - start.y)
          const endDistance = Math.hypot(world.x - end.x, world.y - end.y)
          setFeatureHover(startDistance <= endDistance ? start : end)
        }
      } else {
        const boundary = nearestOnBoundary(polygon, world)
        setFeatureHover(boundary ? boundary.point : null)
        setPendingPreviewPoint(
          pendingFeature.kind === 'zipper-garage' && boundary ? boundary.point : null,
        )
      }
      return
    }
    if (topZipperDragRef.current) {
      setHoverInsert(null)
      const world = screenToWorld(e.clientX, e.clientY)
      const feature = features.find(
        (item) => item.id === topZipperDragRef.current!.id,
      )
      if (!feature || feature.points.length < 2) return
      const index = nearestVertexIndex(polygon, world)
      const vertex = polygon[index]
      const boundary = nearestOnBoundary(polygon, world)
      const point =
        vertex &&
        Math.hypot(vertex.x - world.x, vertex.y - world.y) * view.k <= 10
          ? vertex
          : boundary?.point
      if (!point) return
      const [start, end] = feature.points
      if (topZipperDragRef.current.end === 'start') {
        setZipperSpan(feature.id, point, end)
      } else {
        setZipperSpan(feature.id, start, point)
      }
      return
    }
    if (zipperDragRef.current) {
      setHoverInsert(null)
      const world = screenToWorld(e.clientX, e.clientY)
      const insetPx = zipperInsetAt(polygon, world)
      const visiblePx =
        mmPerPx != null
          ? zipperVisibleWidthMm(
              zipperFeature?.widthMm ?? ZIPPER_WIDTH_MM,
              SEAM_ALLOWANCE_MM,
            ) / mmPerPx
          : 0
      if (
        insetPx != null &&
        mmPerPx != null &&
        insetPx > 0 &&
        zipperSplit(polygon, insetPx, visiblePx)
      ) {
        setZipperInset(zipperDragRef.current.id, insetPx * mmPerPx)
      }
      return
    }
    if (dragRef.current !== null) {
      moveVertex(dragRef.current, screenToWorld(e.clientX, e.clientY))
      return
    }
    if (!editingBody) {
      setHoverInsert(null)
      return
    }
    const world = screenToWorld(e.clientX, e.clientY)
    const hit = findEdgeHit(polygon, world, view.k)
    setHoverInsert(hit ? { edge: hit.edge, point: hit.point } : null)
  }

  const endInteraction = (e: ReactPointerEvent<SVGSVGElement>) => {
    const wasDrag =
      dragRef.current !== null ||
      referenceDragRef.current !== null ||
      zipperDragRef.current !== null ||
      topZipperDragRef.current !== null
    if (panRef.current) {
      panRef.current = null
      setPanning(false)
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    }
    if (dragRef.current !== null) {
      dragRef.current = null
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    }
    if (referenceDragRef.current) {
      referenceDragRef.current = null
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    }
    if (zipperDragRef.current) {
      zipperDragRef.current = null
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    }
    if (topZipperDragRef.current) {
      topZipperDragRef.current = null
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    }
    // One undo step for the whole drag, however long it lasted.
    if (wasDrag) endBatch()
  }

  const onReferenceDragStart = (
    e: ReactPointerEvent<SVGElement>,
    kind: 'a' | 'b' | 'line',
  ) => {
    if (!editingReference || !referenceLine) return
    if (e.button !== 0 || spaceRef.current) return
    e.stopPropagation()
    e.preventDefault()
    referenceDragRef.current = {
      kind,
      start: screenToWorld(e.clientX, e.clientY),
      a: referenceLine.a,
      b: referenceLine.b,
    }
    beginBatch()
    try {
      svgRef.current?.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  const onVertexDown = (e: ReactPointerEvent<SVGCircleElement>, i: number) => {
    if (simulate || pendingFeature || !editingBody) return
    if (e.button !== 0 || spaceRef.current) return
    e.stopPropagation()
    setHoverInsert(null)
    dragRef.current = i
    beginBatch()
    try {
      svgRef.current?.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  const onVertexContext = (e: ReactMouseEvent<SVGCircleElement>, i: number) => {
    if (simulate || pendingFeature || !editingBody) return
    e.preventDefault()
    e.stopPropagation()
    removeVertex(i)
  }

  const onZipperDown = (e: ReactPointerEvent<SVGGElement>, id: string) => {
    if (simulate || pendingFeature || !editingZipper) return
    if (e.button !== 0 || spaceRef.current) return
    e.stopPropagation()
    e.preventDefault()
    setHoverInsert(null)
    zipperDragRef.current = { id }
    beginBatch()
    try {
      svgRef.current?.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  const onTopZipperEndDown = (
    e: ReactPointerEvent<SVGCircleElement>,
    id: string,
    end: 'start' | 'end',
  ) => {
    if (simulate || pendingFeature || !editingZipper) return
    if (e.button !== 0 || spaceRef.current) return
    e.stopPropagation()
    e.preventDefault()
    topZipperDragRef.current = { id, end }
    beginBatch()
    try {
      svgRef.current?.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  const n = polygon.length
  const pxEdges = n >= 2 ? edgeLengths(polygon) : []
  const layout = buildBagLayout(polygon, features, referenceLine)
  const { mmPerPx, zipper, splitInputs, basePieces, pieces, appliedSplits } = layout
  const topLayout = isTopTube
    ? buildTopTubeLayout(polygon, features, referenceLine)
    : null
  const topSpan = topLayout?.span ?? null
  const c = n >= 1 ? centroid(polygon) : { x: 0, y: 0 }
  const inv = 1 / view.k
  const cursor = panning
    ? 'grabbing'
    : spaceDown
      ? 'grab'
      : editingReference
        ? referenceLine
          ? 'move'
          : 'crosshair'
        : pendingFeature || editingBody
          ? hoverInsert
            ? 'copy'
            : 'crosshair'
          : 'default'

  const zipperWidthMm = zipperFeature?.widthMm ?? ZIPPER_WIDTH_MM
  const zipperVisibleMm = zipperVisibleWidthMm(zipperWidthMm, SEAM_ALLOWANCE_MM)
  const zipperVisiblePx = mmPerPx != null ? zipperVisibleMm / mmPerPx : null

  const snapInputs = splitInputs.filter((feature) => feature.id !== pendingFeature?.editId)
  const snapPieces = buildPieces(
    basePieces,
    snapInputs,
    SPLIT_TOLERANCE_PX,
    polygon,
  ).pieces
  const pieceColor = (key: string): string => patternColorFor(key, features, patternColors)
  const colorKeyIsAvailable =
    selectedColorKey != null &&
    (pieces.some((piece) => piece.key === selectedColorKey) ||
      (selectedColorKey === ZIPPER_KEY && zipperFeature != null) ||
      features.some(
        (feature) =>
          feature.kind !== 'zipper' &&
          feature.kind !== 'hydration-port' &&
          (feature.id === selectedColorKey ||
            (feature.kind === 'lace-on' && laceCordColorKey(feature.id) === selectedColorKey)),
      ))
  const selectedColorLabel = selectedColorKey
    ? patternColorLabel(selectedColorKey, features)
    : ''
  const selectedColorValue = selectedColorKey
    ? patternColorFor(selectedColorKey, features, patternColors)
    : '#000000'

  useEffect(() => {
    if (selectedColorKey && !colorKeyIsAvailable) setSelectedColorKey(null)
  }, [selectedColorKey, colorKeyIsAvailable])

  const sharpTargets = [
    ...(zipper ? [zipper.zipper.start, zipper.zipper.end] : []),
    ...(topSpan ? [topSpan.start, topSpan.end] : []),
    ...appliedSplits.flatMap(({ segments }) =>
      segments.flatMap((segment) => [segment.a, segment.b]),
    ),
  ]

  const simulatePieces = simulate
    ? pieces.map((piece, index) => {
        // Sanitise derived cell keys for SVG clip-path ids.
        const key = `${piece.key}-${index}`.replace(/[^a-zA-Z0-9_-]/g, '_')
        return {
          key,
          colorKey: piece.key,
          color: pieceColor(piece.key),
          polygon: piece.polygon,
          d: roundedPath(
            piece.polygon,
            6 * inv,
            exactVertexIndices(piece.polygon, sharpTargets),
          ),
        }
      })
    : []
  const bumpFreq = Math.min(0.9, Math.max(0.08, (mmPerPx ?? 1) / 1.4))
  const bumpScale = 1.0
  const zipperTape = (() => {
    if (!zipper) return null
    const s = zipper.zipper.start
    const e = zipper.zipper.end
    const dx = e.x - s.x
    const dy = e.y - s.y
    const len = Math.hypot(dx, dy) || 1
    const dir = { x: dx / len, y: dy / len }
    const normal = { x: -dir.y, y: dir.x }
    const angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI
    const band = (width: number, from: Pt = s, to: Pt = e) => {
      const h = width / 2
      return [
        { x: from.x + normal.x * h, y: from.y + normal.y * h },
        { x: to.x + normal.x * h, y: to.y + normal.y * h },
        { x: to.x - normal.x * h, y: to.y - normal.y * h },
        { x: from.x - normal.x * h, y: from.y - normal.y * h },
      ]
        .map((p) => `${p.x},${p.y}`)
        .join(' ')
    }
    const endFabricPx =
      mmPerPx != null
        ? (zipperFeature?.endFabricMm ?? ZIPPER_END_FABRIC_MM) / mmPerPx
        : 0
    return {
      band,
      angle,
      visibleWidth: zipperVisiblePx ?? 10,
      ends: zipperEnds(s, e, endFabricPx),
      endFabricColor: pieceColor(PANEL_KEY),
    }
  })()
  const velcroWidthPx = mmPerPx ? velcroWidthMm / mmPerPx : null
  const velcroDepthPx = mmPerPx ? VELCRO_PREVIEW_DEPTH_MM / mmPerPx : null
  const velcroPreview =
    pendingFeature?.kind === 'velcro-strap' &&
    featureHover &&
    velcroWidthPx &&
    velcroDepthPx
      ? velcroMarker(polygon, featureHover, velcroWidthPx, velcroDepthPx)
      : null
  const garagePreview =
    pendingFeature?.kind === 'zipper-garage' &&
    pendingFeature.points.length === 1 &&
    featureHover
      ? zipperGaragePanel(polygon, pendingFeature.points[0], featureHover)
      : null
  const splitPreview =
    pendingFeature?.kind === 'split-piece' &&
    pendingFeature.points.length === 1 &&
    featureHover
      ? findSplitTarget(
          snapPieces,
          pendingFeature.points[0],
          featureHover,
          SPLIT_TOLERANCE_PX,
        )
      : null
  const editingSplitFeature = pendingFeature?.editId
    ? (features.find((feature) => feature.id === pendingFeature.editId) ?? null)
    : null
  const splitPendingColor = editingSplitFeature
    ? featureColor(editingSplitFeature)
    : DEFAULT_COLORS['split-piece']
  const laceParamsPx =
    mmPerPx != null
      ? {
          margin: LACE_MARGIN_MM / mmPerPx,
          tabWidth: LACE_TAB_WIDTH_MM / mmPerPx,
          targetSpacing: LACE_TARGET_SPACING_MM / mmPerPx,
          depth: LACE_TAB_WIDTH_MM / mmPerPx,
        }
      : null
  const pendingLaceSpacingMm =
    pendingFeature?.kind === 'lace-on' && pendingFeature.editId
      ? (features.find((feature) => feature.id === pendingFeature.editId)
          ?.spacingMm ?? LACE_TARGET_SPACING_MM)
      : LACE_TARGET_SPACING_MM
  const pendingLaceWidthMm =
    pendingFeature?.kind === 'lace-on' && pendingFeature.editId
      ? (features.find((feature) => feature.id === pendingFeature.editId)
          ?.widthMm ?? LACE_TAB_WIDTH_MM)
      : LACE_TAB_WIDTH_MM
  const lacePreviewParams =
    laceParamsPx && mmPerPx
      ? {
          ...laceParamsPx,
          tabWidth: pendingLaceWidthMm / mmPerPx,
          depth: pendingLaceWidthMm / mmPerPx,
          targetSpacing: pendingLaceSpacingMm / mmPerPx,
        }
      : null
  const laceHoverHit =
    pendingFeature?.kind === 'lace-on' && featureHover
      ? nearestOnBoundary(polygon, featureHover)
      : null
  const lacePreview =
    laceHoverHit &&
    lacePreviewParams &&
    !edgeHasConflict(laceHoverHit.edge, pendingFeature?.editId)
      ? laceOnLayout(polygon, laceHoverHit.point, lacePreviewParams)
      : null
  const hydrationPreview =
    pendingFeature?.kind === 'hydration-port' && featureHover ? featureHover : null
  const toPoints = (poly: Pt[]) => poly.map((p) => `${p.x},${p.y}`).join(' ')
  const topZipperPoints = topSpan ? topTubeArcPoints(polygon, topSpan) : []
  const topZipperZigzag = simulate
    ? zigzagPolyline(topZipperPoints, 0.9 * inv, 4.5 * inv)
    : []
  const topZipperMidpoint = topSpan ? topTubeArcMidpoint(polygon, topSpan) : null
  const topZipperLabel = (() => {
    if (!topZipperMidpoint || !topSpan) return null
    if (topSpan.length * view.k < 90) return null
    const dx = topZipperMidpoint.x - c.x
    const dy = topZipperMidpoint.y - c.y
    const length = Math.hypot(dx, dy) || 1
    return {
      x: topZipperMidpoint.x + (dx / length) * 15 * inv,
      y: topZipperMidpoint.y + (dy / length) * 15 * inv,
    }
  })()
  const garageFeature =
    features.find((feature) => feature.kind === 'perimeter-zipper-garage') ??
    null
  const garageLengthMm =
    garageFeature?.garageLengthMm ?? TOP_TUBE_ZIPPER_GARAGE_MM
  const garageEnd =
    garageFeature?.garageEnd ??
    (garageFeature?.points[0] && topSpan
      ? Math.hypot(
          garageFeature.points[0].x - topSpan.start.x,
          garageFeature.points[0].y - topSpan.start.y,
        ) <=
        Math.hypot(
          garageFeature.points[0].x - topSpan.end.x,
          garageFeature.points[0].y - topSpan.end.y,
        )
        ? 'start'
        : 'end'
      : 'end')
  const garageWidthPx = mmPerPx
    ? (garageFeature?.widthMm ?? zipperWidthMm) / mmPerPx
    : null
  const garagePoints =
    isTopTube && topSpan && garageFeature && mmPerPx && garageWidthPx != null
      ? topTubeSpanPortion(
          polygon,
          topSpan,
          garageEnd,
          garageLengthMm / mmPerPx,
        )
      : []
  const pendingGarageEnd =
    pendingFeature?.kind === 'perimeter-zipper-garage' &&
    featureHover &&
    topSpan
      ? Math.hypot(
          featureHover.x - topSpan.start.x,
          featureHover.y - topSpan.start.y,
        ) <=
        Math.hypot(
          featureHover.x - topSpan.end.x,
          featureHover.y - topSpan.end.y,
        )
        ? 'start'
        : 'end'
      : null
  const pendingGaragePoints =
    pendingGarageEnd && topSpan && mmPerPx && zipperFeature
      ? topTubeSpanPortion(
          polygon,
          topSpan,
          pendingGarageEnd,
          TOP_TUBE_ZIPPER_GARAGE_MM / mmPerPx,
        )
      : []
  const pullFeature =
    features.find((feature) => feature.kind === 'perimeter-zipper-pull') ??
    null
  const pullEnd = topTubePullEnd(features)
  const pullWidthPx = mmPerPx
    ? (pullFeature?.widthMm ?? PULL_TAB_WIDTH_MM) / mmPerPx
    : null
  const pullPoints =
    isTopTube && topSpan && pullFeature && mmPerPx && pullWidthPx != null
      ? topTubeSpanPortion(
          polygon,
          topSpan,
          pullEnd,
          PULL_TAB_FINISHED_MM / mmPerPx,
        )
      : []
  const zipperLabel = (() => {
    if (!zipper) return null
    const zs = zipper.zipper.start
    const ze = zipper.zipper.end
    const screenLen = Math.hypot(ze.x - zs.x, ze.y - zs.y) * view.k
    if (screenLen < 90) return null
    const mx = (zs.x + ze.x) / 2
    const my = (zs.y + ze.y) / 2
    let px = -(ze.y - zs.y)
    let py = ze.x - zs.x
    if ((c.x - mx) * px + (c.y - my) * py < 0) {
      px = -px
      py = -py
    }
    const plen = Math.hypot(px, py) || 1
    return { x: mx + (px / plen) * 15 * inv, y: my + (py / plen) * 15 * inv }
  })()

  return (
    <div ref={containerRef} className="stage">
      {image && size.w > 0 && (
        <svg
          ref={svgRef}
          className="stage-svg"
          viewBox={`0 0 ${size.w} ${size.h}`}
          style={{ cursor }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endInteraction}
          onPointerCancel={endInteraction}
          onPointerLeave={() => {
            setHoverInsert(null)
            setFeatureHover(null)
            setPendingPreviewPoint(null)
          }}
          onClick={() => setSelectedColorKey(null)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <defs>
            <pattern
              id="canvas-weave"
              width={5 * inv}
              height={5 * inv}
              patternUnits="userSpaceOnUse"
            >
              <rect x={0} y={0} width={5 * inv} height={5 * inv} fill="rgba(0,0,0,0.012)" />
              <rect x={0} y={0} width={2.5 * inv} height={2.5 * inv} fill="rgba(0,0,0,0.02)" />
              <rect
                x={2.5 * inv}
                y={2.5 * inv}
                width={2.5 * inv}
                height={2.5 * inv}
                fill="rgba(255,255,255,0.02)"
              />
              <path
                d={`M0 ${1.25 * inv} H ${5 * inv} M0 ${3.75 * inv} H ${5 * inv}`}
                stroke="rgba(0,0,0,0.07)"
                strokeWidth={inv}
              />
              <path
                d={`M${1.25 * inv} 0 V ${5 * inv} M${3.75 * inv} 0 V ${5 * inv}`}
                stroke="rgba(255,255,255,0.06)"
                strokeWidth={inv}
              />
            </pattern>
            <filter id="bag-surface" x="-25%" y="-25%" width="150%" height="150%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency={bumpFreq}
                numOctaves={2}
                seed="7"
                result="weave"
              />
              <feDiffuseLighting
                in="weave"
                lightingColor="#ffffff"
                surfaceScale={bumpScale}
                diffuseConstant={1.35}
                result="diffuse"
              >
                <feDistantLight azimuth="225" elevation="55" />
              </feDiffuseLighting>
              <feSpecularLighting
                in="weave"
                surfaceScale={bumpScale}
                specularConstant="0.1"
                specularExponent={22}
                lightingColor="#ffffff"
                result="specular"
              >
                <feDistantLight azimuth="225" elevation="55" />
              </feSpecularLighting>
              <feComposite
                in="SourceGraphic"
                in2="diffuse"
                operator="arithmetic"
                k1={1}
                k2={0}
                k3={0}
                k4={0}
                result="shaded"
              />
              <feComposite
                in="specular"
                in2="SourceAlpha"
                operator="in"
                result="specularIn"
              />
              <feComposite
                in="shaded"
                in2="specularIn"
                operator="arithmetic"
                k1={0}
                k2={1}
                k3={1}
                k4={0}
                result="lit"
              />
              <feDropShadow
                in="lit"
                dx="0"
                dy={2 * inv}
                stdDeviation={3 * inv}
                floodColor="#000000"
                floodOpacity={0.18}
              />
            </filter>
            <linearGradient id="ambient-light" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity={0.08} />
              <stop offset="45%" stopColor="#ffffff" stopOpacity={0} />
              <stop offset="100%" stopColor="#000000" stopOpacity={0.08} />
            </linearGradient>
            <filter id="feature-shadow" x="-60%" y="-60%" width="220%" height="220%">
              <feDropShadow
                dx={inv}
                dy={1.5 * inv}
                stdDeviation={1.5 * inv}
                floodColor="#000000"
                floodOpacity={0.3}
              />
            </filter>
            <filter id="soft-blur" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation={2 * inv} />
            </filter>
            <pattern
              id="zipper-teeth"
              width={4 * inv}
              height={4 * inv}
              patternUnits="userSpaceOnUse"
              patternTransform={`rotate(${zipperTape?.angle ?? 0})`}
            >
              <rect x={0} y={0} width={4 * inv} height={4 * inv} fill="#3f3f46" />
              <rect x={0.5 * inv} y={0} width={1.4 * inv} height={4 * inv} fill="#e4e4e7" />
              <rect x={2.2 * inv} y={0} width={0.8 * inv} height={4 * inv} fill="#71717a" />
            </pattern>
            {simulatePieces.map((piece) => (
              <clipPath key={piece.key} id={`simulate-clip-${piece.key}`}>
                <path d={piece.d} />
              </clipPath>
            ))}
          </defs>
          <rect x={0} y={0} width={size.w} height={size.h} fill="transparent" pointerEvents="all" />
          <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}>
            <image
              href={image.src}
              x={0}
              y={0}
              width={image.width}
              height={image.height}
              style={{ pointerEvents: 'none' }}
              onDragStart={(e) => e.preventDefault()}
            />

            {simulate &&
              simulatePieces.map((piece) => (
                <g
                  key={piece.key}
                  data-color-key={piece.colorKey}
                  style={{
                    pointerEvents: canPickColor ? 'all' : 'none',
                    cursor: canPickColor ? 'pointer' : undefined,
                  }}
                  onClick={(e) => {
                    if (!canPickColor) return
                    e.stopPropagation()
                    setSelectedColorKey(piece.colorKey)
                  }}
                >
                  <path d={piece.d} fill={piece.color} filter="url(#bag-surface)" />
                  <path d={piece.d} fill="url(#canvas-weave)" />
                  <path d={piece.d} fill="url(#ambient-light)" />
                  <path
                    d={piece.d}
                    fill="none"
                    stroke="rgba(0,0,0,0.35)"
                    strokeWidth={6 * inv}
                    strokeLinejoin="round"
                    clipPath={`url(#simulate-clip-${piece.key})`}
                    filter="url(#soft-blur)"
                  />
                  <path
                    d={piece.d}
                    fill="none"
                    stroke="rgba(15,23,42,0.4)"
                    strokeWidth={1.1 * inv}
                    strokeLinejoin="round"
                  />
                  {selectedColorKey === piece.colorKey && (
                    <path
                      d={piece.d}
                      fill="none"
                      stroke="#0f172a"
                      strokeWidth={2 * inv}
                      strokeLinejoin="round"
                      pointerEvents="none"
                    />
                  )}
                </g>
              ))}

            {!simulate &&
              pieces.map((piece, index) => {
                const selectedPiece = selectedColorKey === piece.key
                return (
                  <polygon
                    key={`piece-${piece.key}-${index}`}
                    data-color-key={piece.key}
                    points={toPoints(piece.polygon)}
                    fill={withAlpha(pieceColor(piece.key), 0.4)}
                    stroke={selectedPiece ? '#0f172a' : 'none'}
                    strokeWidth={selectedPiece ? 2 * inv : 0}
                    style={{
                      pointerEvents: canPickColor ? 'all' : 'none',
                      cursor: canPickColor ? 'pointer' : undefined,
                    }}
                    onClick={(e) => {
                      if (!canPickColor) return
                      e.stopPropagation()
                      setSelectedColorKey(piece.key)
                    }}
                  />
                )
              })}

            {!simulate &&
              polygon.map((p, i) => {
                const q = polygon[(i + 1) % n]
                if (!q) return null
                const isHover = hoverInsert?.edge === i
                return (
                  <line
                    key={`edge-${i}`}
                    x1={p.x}
                    y1={p.y}
                    x2={q.x}
                    y2={q.y}
                    stroke={isHover ? '#0284c7' : '#2f6fed'}
                    strokeWidth={(isHover ? 3.5 : 2) * inv}
                    strokeLinecap="round"
                    style={{ pointerEvents: 'none' }}
                  />
                )
              })}

            {!simulate && editingBody && hoverInsert && (
              <circle
                cx={hoverInsert.point.x}
                cy={hoverInsert.point.y}
                r={5.5 * inv}
                fill="#38bdf8"
                fillOpacity={0.5}
                stroke="#0284c7"
                strokeWidth={1.5 * inv}
                style={{ pointerEvents: 'none' }}
              />
            )}

            {simulate && zipperTape && zipper && (
              <>
                {zipperTape.visibleWidth > 0 && (
                  <>
                    {zipperTape.ends.endFabric > 0 &&
                      [
                        {
                          from: zipper.zipper.start,
                          to: zipperTape.ends.teethStart,
                        },
                        {
                          from: zipperTape.ends.teethEnd,
                          to: zipper.zipper.end,
                        },
                      ].map(({ from, to }, index) => (
                        <g key={`zipper-end-${index}`} style={{ pointerEvents: 'none' }}>
                          <polygon
                            points={zipperTape.band(
                              zipperTape.visibleWidth + 6 * inv,
                              from,
                              to,
                            )}
                            fill="rgba(0,0,0,0.45)"
                            filter="url(#soft-blur)"
                          />
                          <polygon
                            points={zipperTape.band(zipperTape.visibleWidth, from, to)}
                            fill={zipperTape.endFabricColor}
                            stroke="rgba(0,0,0,0.25)"
                            strokeWidth={0.8 * inv}
                          />
                          <polygon
                            points={zipperTape.band(zipperTape.visibleWidth, from, to)}
                            fill="url(#canvas-weave)"
                          />
                          <polygon
                            points={zipperTape.band(zipperTape.visibleWidth, from, to)}
                            fill="url(#ambient-light)"
                          />
                        </g>
                      ))}
                    <polygon
                      points={zipperTape.band(
                        zipperTape.visibleWidth + 6 * inv,
                        zipperTape.ends.teethStart,
                        zipperTape.ends.teethEnd,
                      )}
                      fill="rgba(0,0,0,0.45)"
                      filter="url(#soft-blur)"
                      style={{ pointerEvents: 'none' }}
                    />
                    <polygon
                      points={zipperTape.band(
                        zipperTape.visibleWidth,
                        zipperTape.ends.teethStart,
                        zipperTape.ends.teethEnd,
                      )}
                      fill={zipperColor}
                      stroke="rgba(0,0,0,0.25)"
                      strokeWidth={0.8 * inv}
                      style={{ pointerEvents: 'none' }}
                    />
                    <polygon
                      points={zipperTape.band(
                        Math.min(
                          zipperTape.visibleWidth,
                          Math.max(1.5 * inv, zipperTape.visibleWidth * 0.42),
                        ),
                        zipperTape.ends.teethStart,
                        zipperTape.ends.teethEnd,
                      )}
                      fill="url(#zipper-teeth)"
                      style={{ pointerEvents: 'none' }}
                    />
                  </>
                )}
                {canPickColor && (
                  <line
                    data-color-key={ZIPPER_KEY}
                    x1={zipper.zipper.start.x}
                    y1={zipper.zipper.start.y}
                    x2={zipper.zipper.end.x}
                    y2={zipper.zipper.end.y}
                    stroke="transparent"
                    strokeWidth={18 * inv}
                    strokeLinecap="round"
                    pointerEvents="stroke"
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedColorKey(ZIPPER_KEY)
                    }}
                  />
                )}
              </>
            )}

            {!simulate && zipper && zipperFeature && (
              <g
                data-color-key={ZIPPER_KEY}
                style={
                  editingZipper
                    ? {
                        cursor: spaceDown ? (panning ? 'grabbing' : 'grab') : 'ns-resize',
                      }
                    : canPickColor
                      ? { cursor: 'pointer' }
                      : undefined
                }
                onPointerDown={(e) => onZipperDown(e, zipperFeature.id)}
                onClick={(e) => {
                  if (!canPickColor || editingZipper) return
                  e.stopPropagation()
                  setSelectedColorKey(ZIPPER_KEY)
                }}
              >
                {editingZipper && <title>Drag up or down to move the zipper</title>}
                {zipperTape && zipperTape.visibleWidth > 0 && (
                  <>
                    {zipperTape.ends.endFabric > 0 && (
                      <>
                        <polygon
                          points={zipperTape.band(
                            zipperTape.visibleWidth,
                            zipper.zipper.start,
                            zipperTape.ends.teethStart,
                          )}
                          fill={withAlpha(zipperTape.endFabricColor, 0.35)}
                          stroke={zipperTape.endFabricColor}
                          strokeWidth={inv}
                          strokeLinejoin="round"
                          style={{ pointerEvents: 'none' }}
                        />
                        <polygon
                          points={zipperTape.band(
                            zipperTape.visibleWidth,
                            zipperTape.ends.teethEnd,
                            zipper.zipper.end,
                          )}
                          fill={withAlpha(zipperTape.endFabricColor, 0.35)}
                          stroke={zipperTape.endFabricColor}
                          strokeWidth={inv}
                          strokeLinejoin="round"
                          style={{ pointerEvents: 'none' }}
                        />
                      </>
                    )}
                    <polygon
                      points={zipperTape.band(
                        zipperTape.visibleWidth,
                        zipperTape.ends.teethStart,
                        zipperTape.ends.teethEnd,
                      )}
                      fill={withAlpha(zipperColor, 0.35)}
                      stroke={zipperColor}
                      strokeWidth={inv}
                      strokeLinejoin="round"
                      style={{ pointerEvents: 'none' }}
                    />
                  </>
                )}
                <line
                  x1={zipperTape?.ends.teethStart.x ?? zipper.zipper.start.x}
                  y1={zipperTape?.ends.teethStart.y ?? zipper.zipper.start.y}
                  x2={zipperTape?.ends.teethEnd.x ?? zipper.zipper.end.x}
                  y2={zipperTape?.ends.teethEnd.y ?? zipper.zipper.end.y}
                  stroke="#ffffff"
                  strokeWidth={5 * inv}
                  strokeLinecap="round"
                  opacity={0.9}
                  style={{ pointerEvents: 'none' }}
                />
                <line
                  x1={zipperTape?.ends.teethStart.x ?? zipper.zipper.start.x}
                  y1={zipperTape?.ends.teethStart.y ?? zipper.zipper.start.y}
                  x2={zipperTape?.ends.teethEnd.x ?? zipper.zipper.end.x}
                  y2={zipperTape?.ends.teethEnd.y ?? zipper.zipper.end.y}
                  stroke={zipperColor}
                  strokeWidth={2 * inv}
                  strokeDasharray={`${7 * inv} ${5 * inv}`}
                  strokeLinecap="round"
                  style={{ pointerEvents: 'none' }}
                />
                <circle
                  cx={(zipper.zipper.start.x + zipper.zipper.end.x) / 2}
                  cy={(zipper.zipper.start.y + zipper.zipper.end.y) / 2}
                  r={4 * inv}
                  fill="#ffffff"
                  stroke={zipperColor}
                  strokeWidth={1.5 * inv}
                  style={{ pointerEvents: 'none' }}
                />
                {zipperLabel && (
                  <text
                    x={zipperLabel.x}
                    y={zipperLabel.y}
                    fontSize={LABEL_FONT_PX * inv}
                    fontWeight={700}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={zipperColor}
                    stroke="#ffffff"
                    strokeWidth={LABEL_HALO_PX * inv}
                    paintOrder="stroke"
                    style={{ pointerEvents: 'none' }}
                  >
                    {`zipper · ${formatLength(zipperVisibleMm, units)}`}
                  </text>
                )}
                <line
                  x1={zipper.zipper.start.x}
                  y1={zipper.zipper.start.y}
                  x2={zipper.zipper.end.x}
                  y2={zipper.zipper.end.y}
                  stroke="transparent"
                  strokeWidth={18 * inv}
                  strokeLinecap="round"
                  pointerEvents={editingZipper || canPickColor ? 'stroke' : 'none'}
                />
              </g>
            )}

            {isTopTube &&
              zipperFeature &&
              topSpan &&
              topZipperPoints.length > 1 && (
                <g
                  data-color-key={ZIPPER_KEY}
                  style={{
                    pointerEvents: canPickColor || editingZipper ? 'all' : 'none',
                    cursor: canPickColor ? 'pointer' : undefined,
                  }}
                  onClick={(e) => {
                    if (!canPickColor || editingZipper) return
                    e.stopPropagation()
                    setSelectedColorKey(ZIPPER_KEY)
                  }}
                >
                  {!simulate && editingZipper && (
                    <title>Drag either end around the outline</title>
                  )}
                  {simulate ? (
                    <>
                      <polyline
                        points={toPoints(topZipperPoints)}
                        fill="none"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth={2.8 * inv}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={toPoints(
                          topZipperZigzag.length > 1
                            ? topZipperZigzag
                            : topZipperPoints,
                        )}
                        fill="none"
                        stroke={zipperColor}
                        strokeWidth={1.05 * inv}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                    </>
                  ) : (
                    <>
                      {zipperVisiblePx != null && zipperVisiblePx > 0 && (
                        <>
                          <polyline
                            points={toPoints(topZipperPoints)}
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth={zipperVisiblePx + 3 * inv}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            opacity={0.85}
                            style={{ pointerEvents: 'none' }}
                          />
                          <polyline
                            points={toPoints(topZipperPoints)}
                            fill="none"
                            stroke={zipperColor}
                            strokeWidth={zipperVisiblePx}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            opacity={0.45}
                            style={{ pointerEvents: 'none' }}
                          />
                        </>
                      )}
                      <polyline
                        points={toPoints(topZipperPoints)}
                        fill="none"
                        stroke={zipperColor}
                        strokeWidth={2 * inv}
                        strokeDasharray={`${7 * inv} ${5 * inv}`}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                      {topZipperLabel && (
                        <text
                          x={topZipperLabel.x}
                          y={topZipperLabel.y}
                          fontSize={LABEL_FONT_PX * inv}
                          fontWeight={700}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={zipperColor}
                          stroke="#ffffff"
                          strokeWidth={LABEL_HALO_PX * inv}
                          paintOrder="stroke"
                          style={{ pointerEvents: 'none' }}
                        >
                          {`zipper · ${formatLength(zipperVisibleMm, units)}`}
                        </text>
                      )}
                    </>
                  )}
                  <polyline
                    points={toPoints(topZipperPoints)}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={18 * inv}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    pointerEvents={
                      canPickColor && !editingZipper ? 'stroke' : 'none'
                    }
                  />
                  {!simulate && editingZipper && (
                    <>
                      {(
                        [
                          ['start', topSpan.start],
                          ['end', topSpan.end],
                        ] as const
                      ).map(([end, point]) => (
                        <g key={`top-zipper-${end}`}>
                          <circle
                            cx={point.x}
                            cy={point.y}
                            r={6.5 * inv}
                            fill="#ffffff"
                            stroke={zipperColor}
                            strokeWidth={2 * inv}
                            style={{ pointerEvents: 'none' }}
                          />
                          <circle
                            cx={point.x}
                            cy={point.y}
                            r={16 * inv}
                            fill="transparent"
                            pointerEvents="all"
                            style={{ cursor: 'grab' }}
                            onPointerDown={(e) =>
                              onTopZipperEndDown(e, zipperFeature.id, end)
                            }
                          >
                            <title>Drag to change the zipper end</title>
                          </circle>
                        </g>
                      ))}
                    </>
                  )}
                </g>
              )}

            {isTopTube &&
              garageFeature &&
              garagePoints.length > 1 &&
              garageWidthPx != null && (
                <g
                  data-color-key={garageFeature.id}
                  style={{
                    pointerEvents: canPickColor ? 'all' : 'none',
                    cursor: canPickColor ? 'pointer' : undefined,
                  }}
                  onClick={(e) => {
                    if (!canPickColor) return
                    e.stopPropagation()
                    setSelectedColorKey(garageFeature.id)
                  }}
                >
                  {simulate ? (
                    <>
                      <polyline
                        points={toPoints(garagePoints)}
                        fill="none"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth={3.4 * inv}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={toPoints(garagePoints)}
                        fill="none"
                        stroke={featureColor(garageFeature)}
                        strokeWidth={1.9 * inv}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                    </>
                  ) : (
                    <>
                      <polyline
                        points={toPoints(garagePoints)}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={garageWidthPx + 3 * inv}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        opacity={0.85}
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={toPoints(garagePoints)}
                        fill="none"
                        stroke={featureColor(garageFeature)}
                        strokeWidth={garageWidthPx}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        opacity={0.7}
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={toPoints(garagePoints)}
                        fill="none"
                        stroke="rgba(255,255,255,0.85)"
                        strokeWidth={1.2 * inv}
                        strokeDasharray={`${4 * inv} ${4 * inv}`}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                    </>
                  )}
                </g>
              )}

            {isTopTube &&
              pullFeature &&
              pullPoints.length > 1 &&
              pullWidthPx != null && (
                <g
                  data-color-key={pullFeature.id}
                  style={{
                    pointerEvents: canPickColor ? 'all' : 'none',
                    cursor: canPickColor ? 'pointer' : undefined,
                  }}
                  onClick={(e) => {
                    if (!canPickColor) return
                    e.stopPropagation()
                    setSelectedColorKey(pullFeature.id)
                  }}
                >
                  {simulate ? (
                    <>
                      <polyline
                        points={toPoints(pullPoints)}
                        fill="none"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth={3.4 * inv}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={toPoints(pullPoints)}
                        fill="none"
                        stroke={featureColor(pullFeature)}
                        strokeWidth={1.9 * inv}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                    </>
                  ) : (
                    <>
                      <polyline
                        points={toPoints(pullPoints)}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={pullWidthPx + 3 * inv}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        opacity={0.85}
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={toPoints(pullPoints)}
                        fill="none"
                        stroke={featureColor(pullFeature)}
                        strokeWidth={pullWidthPx}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        opacity={0.7}
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={toPoints(pullPoints)}
                        fill="none"
                        stroke="rgba(255,255,255,0.85)"
                        strokeWidth={1.2 * inv}
                        strokeDasharray={`${4 * inv} ${4 * inv}`}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        style={{ pointerEvents: 'none' }}
                      />
                    </>
                  )}
                </g>
              )}

            {!simulate &&
              pendingGarageEnd &&
              pendingGaragePoints.length > 1 && (
                <polyline
                  points={toPoints(pendingGaragePoints)}
                  fill="none"
                  stroke={withAlpha(
                    DEFAULT_COLORS['perimeter-zipper-garage'],
                    0.5,
                  )}
                  strokeWidth={garageWidthPx ?? 10 * inv}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={`${5 * inv} ${4 * inv}`}
                  style={{ pointerEvents: 'none' }}
                />
              )}

            {!simulate &&
              pendingFeature?.kind === 'perimeter-zipper-garage' &&
              topSpan && (
                <>
                  {(
                    [
                      ['start', topSpan.start],
                      ['end', topSpan.end],
                    ] as const
                  ).map(([end, point]) => (
                    <circle
                      key={`garage-end-${end}`}
                      cx={point.x}
                      cy={point.y}
                      r={6.5 * inv}
                      fill={
                        pendingGarageEnd === end
                          ? withAlpha(DEFAULT_COLORS['perimeter-zipper-garage'], 0.45)
                          : '#ffffff'
                      }
                      stroke={DEFAULT_COLORS['perimeter-zipper-garage']}
                      strokeWidth={2 * inv}
                      style={{ pointerEvents: 'none' }}
                    >
                      <title>Zipper {end}</title>
                    </circle>
                  ))}
                </>
              )}

            {!simulate &&
              appliedSplits.map(({ id, segments }) => {
                const feature = features.find((item) => item.id === id)
                const color = feature ? featureColor(feature) : DEFAULT_COLORS['split-piece']
                return (
                  <g key={`split-line-${id}`} style={{ pointerEvents: 'none' }}>
                    {segments.map((segment, index) => (
                      <g key={`${id}-${index}`}>
                        <line
                          x1={segment.a.x}
                          y1={segment.a.y}
                          x2={segment.b.x}
                          y2={segment.b.y}
                          stroke="#ffffff"
                          strokeWidth={5 * inv}
                          strokeLinecap="round"
                          opacity={0.9}
                        />
                        <line
                          x1={segment.a.x}
                          y1={segment.a.y}
                          x2={segment.b.x}
                          y2={segment.b.y}
                          stroke={color}
                          strokeWidth={2 * inv}
                          strokeDasharray={`${8 * inv} ${5 * inv}`}
                          strokeLinecap="round"
                        />
                        <circle
                          cx={segment.a.x}
                          cy={segment.a.y}
                          r={3.5 * inv}
                          fill={color}
                          stroke="#ffffff"
                          strokeWidth={1.5 * inv}
                        />
                        <circle
                          cx={segment.b.x}
                          cy={segment.b.y}
                          r={3.5 * inv}
                          fill={color}
                          stroke="#ffffff"
                          strokeWidth={1.5 * inv}
                        />
                      </g>
                    ))}
                  </g>
                )
              })}

            {features.map((feature) => {
              if (
                feature.kind === 'zipper' ||
                feature.kind === 'perimeter-zipper' ||
                feature.kind === 'perimeter-zipper-garage' ||
                feature.kind === 'perimeter-zipper-pull'
              ) {
                return null
              }

              if (feature.kind === 'velcro-strap') {
                if (!mmPerPx || !velcroDepthPx || feature.points.length < 1) return null
                const widthMm = feature.widthMm ?? velcroWidthMm
                const widthPx = widthMm / mmPerPx
                if (!(widthPx > 0)) return null
                const marker = velcroMarker(
                  polygon,
                  feature.points[0],
                  widthPx,
                  velcroDepthPx,
                )
                if (!marker) return null
                return (
                  <g
                    key={feature.id}
                    data-color-key={feature.id}
                    style={{
                      pointerEvents: canPickColor ? 'all' : 'none',
                      cursor: canPickColor ? 'pointer' : undefined,
                    }}
                    onClick={(e) => {
                      if (!canPickColor) return
                      e.stopPropagation()
                      setSelectedColorKey(feature.id)
                    }}
                  >
                    <VelcroShape
                      corners={velcroCorners(marker)}
                      strokeWidth={2 * inv}
                      color={featureColor(feature)}
                      fillAlpha={simulate ? 1 : 0.4}
                    />
                  </g>
                )
              }

              if (feature.kind === 'lace-on') {
                if (!laceParamsPx || mmPerPx == null || feature.points.length < 1) return null
                const tabWidthMm = feature.widthMm ?? LACE_TAB_WIDTH_MM
                const layout = laceOnLayout(polygon, feature.points[0], {
                  ...laceParamsPx,
                  tabWidth: tabWidthMm / mmPerPx,
                  depth: tabWidthMm / mmPerPx,
                  targetSpacing:
                    (feature.spacingMm ?? LACE_TARGET_SPACING_MM) / mmPerPx,
                })
                if (!layout) return null
                const tabsColor = featureColor(feature)
                const laceColor = pieceColor(laceCordColorKey(feature.id))
                return (
                  <g key={feature.id}>
                    <g
                      data-color-key={feature.id}
                      style={{
                        pointerEvents: canPickColor ? 'all' : 'none',
                        cursor: canPickColor ? 'pointer' : undefined,
                      }}
                      onClick={(e) => {
                        if (!canPickColor) return
                        e.stopPropagation()
                        setSelectedColorKey(feature.id)
                      }}
                    >
                      <LaceTabs
                        polygons={layout.tabs.map((tab) => tab.corners)}
                        strokeWidth={1.5 * inv}
                        color={tabsColor}
                        fillAlpha={simulate ? 1 : 0.4}
                        shadow={simulate}
                      />
                    </g>
                    <g
                      data-color-key={laceCordColorKey(feature.id)}
                      style={{
                        pointerEvents: canPickColor ? 'all' : 'none',
                        cursor: canPickColor ? 'pointer' : undefined,
                      }}
                      onClick={(e) => {
                        if (!canPickColor) return
                        e.stopPropagation()
                        setSelectedColorKey(laceCordColorKey(feature.id))
                      }}
                    >
                      <LaceCord
                        points={laceCordPath(layout)}
                        strokeWidth={1.5 * inv}
                        color={laceColor}
                        halo={!simulate}
                        shadow={simulate}
                      />
                    </g>
                  </g>
                )
              }

              if (feature.kind === 'hydration-port') {
                if (feature.points.length < 1) return null
                const point = feature.points[0]
                if (simulate) {
                  const hit = nearestOnBoundary(polygon, point)
                  const edgeA = hit ? polygon[hit.edge] : null
                  const edgeB = hit
                    ? polygon[(hit.edge + 1) % polygon.length]
                    : null
                  const edgeDx = edgeA && edgeB ? edgeB.x - edgeA.x : 1
                  const edgeDy = edgeA && edgeB ? edgeB.y - edgeA.y : 0
                  const edgeLen = Math.hypot(edgeDx, edgeDy) || 1
                  const tangent = {
                    x: edgeDx / edgeLen,
                    y: edgeDy / edgeLen,
                  }
                  let normal = { x: -tangent.y, y: tangent.x }
                  if (
                    (point.x - c.x) * normal.x +
                      (point.y - c.y) * normal.y <
                    0
                  ) {
                    normal = { x: -normal.x, y: -normal.y }
                  }
                  const halfLength =
                    mmPerPx != null ? 9 / mmPerPx : 12 * inv
                  const depth = mmPerPx != null ? 5 / mmPerPx : 7 * inv
                  const baseA = {
                    x: point.x + tangent.x * halfLength,
                    y: point.y + tangent.y * halfLength,
                  }
                  const baseB = {
                    x: point.x - tangent.x * halfLength,
                    y: point.y - tangent.y * halfLength,
                  }
                  const outerA = {
                    x: baseA.x + normal.x * depth,
                    y: baseA.y + normal.y * depth,
                  }
                  const outerB = {
                    x: baseB.x + normal.x * depth,
                    y: baseB.y + normal.y * depth,
                  }
                  const tabPath = roundedPath(
                    [baseB, baseA, outerA, outerB],
                    1.5 * inv,
                  )
                  return (
                    <g key={feature.id} style={{ pointerEvents: 'none' }}>
                      <title>Hydration port</title>
                      <path
                        d={tabPath}
                        fill="rgba(0,0,0,0.28)"
                        transform={`translate(0 ${1.5 * inv})`}
                        filter="url(#soft-blur)"
                      />
                      <path
                        d={tabPath}
                        fill={HYDRATION_PORT_COLOR}
                        stroke="#075985"
                        strokeWidth={1.2 * inv}
                        strokeLinejoin="round"
                      />
                      <path
                        d={tabPath}
                        fill="url(#canvas-weave)"
                      />
                      <line
                        x1={baseA.x + normal.x * depth * 0.55}
                        y1={baseA.y + normal.y * depth * 0.55}
                        x2={baseB.x + normal.x * depth * 0.55}
                        y2={baseB.y + normal.y * depth * 0.55}
                        stroke="rgba(255,255,255,0.7)"
                        strokeWidth={1.1 * inv}
                        strokeLinecap="round"
                      />
                    </g>
                  )
                }
                return (
                  <g key={feature.id} style={{ pointerEvents: 'none' }}>
                    <title>Hydration port</title>
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={9 * inv}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={4 * inv}
                      opacity={0.55}
                    />
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={7.5 * inv}
                      fill={withAlpha(HYDRATION_PORT_COLOR, 0.12)}
                      stroke={HYDRATION_PORT_COLOR}
                      strokeWidth={2 * inv}
                      opacity={0.8}
                    />
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={2.5 * inv}
                      fill="#ffffff"
                      stroke={HYDRATION_PORT_COLOR}
                      strokeWidth={1.2 * inv}
                      opacity={0.85}
                    />
                    <text
                      x={point.x}
                      y={point.y + 18 * inv}
                      fontSize={LABEL_FONT_PX * inv}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={HYDRATION_PORT_COLOR}
                      stroke="#ffffff"
                      strokeWidth={LABEL_HALO_PX * inv}
                      paintOrder="stroke"
                      opacity={0.8}
                    >
                      PORT
                    </text>
                  </g>
                )
              }

              if (feature.kind === 'split-piece') return null

              if (feature.points.length < 2) return null
              const garage = zipperGaragePanel(polygon, feature.points[0], feature.points[1])
              const a = garage ? garage.a : feature.points[0]
              const b = garage ? garage.b : feature.points[1]
              const color = featureColor(feature)
              const garagePath = simulate && garage ? roundedPath(garage.polygon, 5 * inv) : null
              const chordMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
              const garageCentroid = garage
                ? {
                    x: garage.polygon.reduce((sum, p) => sum + p.x, 0) / garage.polygon.length,
                    y: garage.polygon.reduce((sum, p) => sum + p.y, 0) / garage.polygon.length,
                  }
                : null
              const edgeDir = garageCentroid
                ? normalizeVec({
                    x: chordMid.x - garageCentroid.x,
                    y: chordMid.y - garageCentroid.y,
                  })
                : { x: 0, y: 0 }
              return (
                <g
                  key={feature.id}
                  data-color-key={feature.id}
                  style={{
                    pointerEvents: canPickColor ? 'all' : 'none',
                    cursor: canPickColor ? 'pointer' : undefined,
                  }}
                  onClick={(e) => {
                    if (!canPickColor) return
                    e.stopPropagation()
                    setSelectedColorKey(feature.id)
                  }}
                >
                  {garagePath && (
                    <>
                      <line
                        x1={a.x + edgeDir.x * inv}
                        y1={a.y + edgeDir.y * inv}
                        x2={b.x + edgeDir.x * inv}
                        y2={b.y + edgeDir.y * inv}
                        stroke="rgba(0,0,0,0.22)"
                        strokeWidth={3 * inv}
                        strokeLinecap="round"
                        filter="url(#soft-blur)"
                      />
                      <path d={garagePath} fill={color} filter="url(#bag-surface)" />
                      <path d={garagePath} fill="url(#canvas-weave)" />
                      <path d={garagePath} fill="url(#ambient-light)" />
                      <path
                        d={garagePath}
                        fill="none"
                        stroke="rgba(0,0,0,0.28)"
                        strokeWidth={inv}
                        strokeLinejoin="round"
                      />
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="rgba(0,0,0,0.22)"
                        strokeWidth={inv}
                        strokeLinecap="round"
                      />
                    </>
                  )}
                  {garage && !simulate && (
                    <polygon
                      points={toPoints(garage.polygon)}
                      fill={withAlpha(color, 0.4)}
                      stroke="none"
                    />
                  )}
                  {!simulate && (
                    <>
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="#ffffff"
                        strokeWidth={5 * inv}
                        strokeLinecap="round"
                        opacity={0.9}
                      />
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={color}
                        strokeWidth={2 * inv}
                        strokeDasharray={`${8 * inv} ${5 * inv}`}
                        strokeLinecap="round"
                      />
                      <circle
                        cx={a.x}
                        cy={a.y}
                        r={3.5 * inv}
                        fill={color}
                        stroke="#ffffff"
                        strokeWidth={1.5 * inv}
                      />
                      <circle
                        cx={b.x}
                        cy={b.y}
                        r={3.5 * inv}
                        fill={color}
                        stroke="#ffffff"
                        strokeWidth={1.5 * inv}
                      />
                    </>
                  )}
                </g>
              )
            })}

            {velcroPreview && (
              <g style={{ pointerEvents: 'none' }}>
                <VelcroShape
                  corners={velcroCorners(velcroPreview)}
                  strokeWidth={2 * inv}
                  color={DEFAULT_COLORS['velcro-strap']}
                />
              </g>
            )}

            {lacePreview && (
              <g style={{ pointerEvents: 'none' }}>
                <LaceTabs
                  polygons={lacePreview.tabs.map((tab) => tab.corners)}
                  strokeWidth={1.5 * inv}
                  color={DEFAULT_COLORS['lace-on']}
                />
                <LaceCord
                  points={laceCordPath(lacePreview)}
                  strokeWidth={1.5 * inv}
                  color={DEFAULT_COLORS['lace-on']}
                  halo={!simulate}
                />
              </g>
            )}

            {hydrationPreview && (
              <g style={{ pointerEvents: 'none' }}>
                <circle
                  cx={hydrationPreview.x}
                  cy={hydrationPreview.y}
                  r={9 * inv}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={4 * inv}
                  opacity={0.55}
                />
                <circle
                  cx={hydrationPreview.x}
                  cy={hydrationPreview.y}
                  r={7.5 * inv}
                  fill={withAlpha(HYDRATION_PORT_COLOR, 0.12)}
                  stroke={HYDRATION_PORT_COLOR}
                  strokeWidth={2 * inv}
                  strokeDasharray={`${3 * inv} ${2 * inv}`}
                  opacity={0.8}
                />
                <circle
                  cx={hydrationPreview.x}
                  cy={hydrationPreview.y}
                  r={2.5 * inv}
                  fill={HYDRATION_PORT_COLOR}
                  stroke="#ffffff"
                  strokeWidth={1.2 * inv}
                  opacity={0.85}
                />
              </g>
            )}

            {pendingFeature &&
              (pendingFeature.kind === 'zipper-garage' ||
                pendingFeature.kind === 'split-piece') && (
                <>
                  {garagePreview && (
                    <polygon
                      points={toPoints(garagePreview.polygon)}
                      fill={withAlpha(DEFAULT_COLORS['zipper-garage'], 0.4)}
                      stroke="none"
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                  {splitPreview && (
                    <polygon
                      points={toPoints(splitPreview.split.newSide)}
                      fill={withAlpha(splitPendingColor, 0.4)}
                      stroke="none"
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                  {pendingFeature.points.map((p, i) => (
                    <circle
                      key={`pending-${i}`}
                      cx={p.x}
                      cy={p.y}
                      r={5 * inv}
                      fill={
                        pendingFeature.kind === 'split-piece'
                          ? splitPendingColor
                          : DEFAULT_COLORS['zipper-garage']
                      }
                      stroke="#ffffff"
                      strokeWidth={2 * inv}
                      style={{ pointerEvents: 'none' }}
                    />
                  ))}
                  {pendingFeature.points.length === 1 && featureHover && (
                    <line
                      x1={pendingFeature.points[0].x}
                      y1={pendingFeature.points[0].y}
                      x2={featureHover.x}
                      y2={featureHover.y}
                      stroke={
                        pendingFeature.kind === 'split-piece'
                          ? splitPendingColor
                          : DEFAULT_COLORS['zipper-garage']
                      }
                      strokeWidth={2 * inv}
                      strokeDasharray={`${8 * inv} ${5 * inv}`}
                      strokeLinecap="round"
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                  {featureHover && (
                    <circle
                      cx={featureHover.x}
                      cy={featureHover.y}
                      r={5 * inv}
                      fill={pendingFeature.kind === 'split-piece' ? '#4ade80' : '#5eead4'}
                      fillOpacity={0.7}
                      stroke={
                        pendingFeature.kind === 'split-piece'
                          ? splitPendingColor
                          : DEFAULT_COLORS['zipper-garage']
                      }
                      strokeWidth={1.5 * inv}
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                </>
              )}

            {!simulate &&
              !pendingFeature &&
              n >= 2 &&
              polygon.map((p, i) => {
                const q = polygon[(i + 1) % n]
                if (!q) return null
                if (pxEdges[i] * view.k < 46) return null
                const mx = (p.x + q.x) / 2
                const my = (p.y + q.y) / 2
                let dx = mx - c.x
                let dy = my - c.y
                const len = Math.hypot(dx, dy) || 1
                dx /= len
                dy /= len
                const lx = mx + dx * 18 * inv
                const ly = my + dy * 18 * inv
                const label = mmPerPx
                  ? formatLength(pxEdges[i] * mmPerPx, units)
                  : `${Math.round(pxEdges[i])} px`
                return (
                  <text
                    key={`label-${i}`}
                    x={lx}
                    y={ly}
                    fontSize={LABEL_FONT_PX * inv}
                    fontWeight={600}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#0f172a"
                    stroke="#ffffff"
                    strokeWidth={LABEL_HALO_PX * inv}
                    paintOrder="stroke"
                    style={{ pointerEvents: 'none' }}
                  >
                    {label}
                  </text>
                )
              })}

            {!simulate &&
              editingBody &&
              polygon.map((p, i) => {
              return (
                <circle
                  key={`vertex-${i}`}
                  cx={p.x}
                  cy={p.y}
                  r={(hover === i ? 7.5 : 5.5) * inv}
                  fill="#ffffff"
                  stroke="#2f6fed"
                  strokeWidth={2 * inv}
                  style={{ cursor: 'grab', pointerEvents: 'all' }}
                  onPointerDown={(e) => onVertexDown(e, i)}
                  onContextMenu={(e) => onVertexContext(e, i)}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                />
              )
            })}

            {!simulate && editingReference && (
              <g style={{ pointerEvents: 'all' }}>
                {pendingReferencePoint && (
                  <circle
                    cx={pendingReferencePoint.x}
                    cy={pendingReferencePoint.y}
                    r={6 * inv}
                    fill="#ffffff"
                    stroke="#f59e0b"
                    strokeWidth={2 * inv}
                    style={{ pointerEvents: 'none' }}
                  />
                )}
                {referenceLine && (
                  <>
                    <line
                      x1={referenceLine.a.x}
                      y1={referenceLine.a.y}
                      x2={referenceLine.b.x}
                      y2={referenceLine.b.y}
                      stroke="#ffffff"
                      strokeWidth={8 * inv}
                      strokeLinecap="round"
                      opacity={0.9}
                      style={{ pointerEvents: 'none' }}
                    />
                    <line
                      x1={referenceLine.a.x}
                      y1={referenceLine.a.y}
                      x2={referenceLine.b.x}
                      y2={referenceLine.b.y}
                      stroke="#f59e0b"
                      strokeWidth={3 * inv}
                      strokeLinecap="round"
                      style={{ pointerEvents: 'none' }}
                    />
                    <line
                      x1={referenceLine.a.x}
                      y1={referenceLine.a.y}
                      x2={referenceLine.b.x}
                      y2={referenceLine.b.y}
                      stroke="transparent"
                      strokeWidth={22 * inv}
                      strokeLinecap="round"
                      pointerEvents="stroke"
                      style={{ cursor: 'move' }}
                      onPointerDown={(e) => onReferenceDragStart(e, 'line')}
                    >
                      <title>Drag the reference line</title>
                    </line>
                    {(
                      [
                        ['a', referenceLine.a],
                        ['b', referenceLine.b],
                      ] as const
                    ).map(([kind, point]) => (
                      <circle
                        key={`reference-${kind}`}
                        cx={point.x}
                        cy={point.y}
                        r={8 * inv}
                        fill="#ffffff"
                        stroke="#f59e0b"
                        strokeWidth={2.5 * inv}
                        style={{ cursor: 'grab' }}
                        onPointerDown={(e) => onReferenceDragStart(e, kind)}
                      >
                        <title>Drag to move the reference endpoint</title>
                      </circle>
                    ))}
                    <text
                      x={(referenceLine.a.x + referenceLine.b.x) / 2}
                      y={(referenceLine.a.y + referenceLine.b.y) / 2 - 12 * inv}
                      fontSize={LABEL_FONT_PX * inv}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#b45309"
                      stroke="#ffffff"
                      strokeWidth={LABEL_HALO_PX * inv}
                      paintOrder="stroke"
                      style={{ pointerEvents: 'none' }}
                    >
                      {referenceLine.lengthMm > 0
                        ? `Reference line · ${formatLength(referenceLine.lengthMm, units)}`
                        : 'Enter the reference length'}
                    </text>
                  </>
                )}
              </g>
            )}
          </g>
        </svg>
      )}

      <div className="stage-tools">
        <button
          type="button"
          className="tool-btn"
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Ctrl/⌘+Z)"
          aria-label="Undo"
        >
          ↺
        </button>
        <button
          type="button"
          className="tool-btn"
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Ctrl/⌘+Shift+Z)"
          aria-label="Redo"
        >
          ↻
        </button>
        <span className="tool-sep" aria-hidden="true" />
        <button
          type="button"
          className="tool-btn"
          onClick={() => zoomBy(1 / 1.25)}
          aria-label="Zoom out"
        >
          −
        </button>
        <button type="button" className="tool-btn" onClick={fit}>
          Fit
        </button>
        <button
          type="button"
          className="tool-btn"
          onClick={() => zoomBy(1.25)}
          aria-label="Zoom in"
        >
          +
        </button>
        {onReplacePhoto && (
          <>
            <span className="tool-sep" aria-hidden="true" />
            <button type="button" className="tool-btn" onClick={onReplacePhoto}>
              Replace photo
            </button>
          </>
        )}
      </div>

      {(!simulate || (!pendingFeature && !editingBody && !editingTarget)) && (
        <div className="stage-hint">
          {pendingFeature
            ? pendingFeature.kind === 'lace-on'
              ? (featureError ??
                (pendingFeature.editId
                  ? 'Click an edge to move the lace-on tabs'
                  : 'Click an edge to place the lace-on tabs'))
              : pendingFeature.kind === 'velcro-strap'
                ? pendingFeature.editId
                  ? 'Click a point on the bag outline to move the strap'
                  : 'Click a point on the bag outline to add a velcro strap'
                : pendingFeature.kind === 'split-piece'
                  ? (featureError ??
                    (pendingFeature.points.length === 0
                      ? 'Click the first point on a piece edge or seam'
                      : splitPreview
                        ? 'Click the second point on the same piece'
                        : 'Pick a second point on the same piece — a split cannot cross a seam'))
                  : pendingFeature.kind === 'hydration-port'
                    ? pendingFeature.editId
                      ? 'Click the perimeter point where the strip ends should meet'
                      : 'Click the bag outline where the perimeter strip ends should meet'
                    : pendingFeature.kind === 'perimeter-zipper-garage'
                      ? (featureError ??
                        'Click the start or end of the zipper to place the garage')
                      : pendingFeature.points.length === 0
                        ? 'Click the first point on the bag outline'
                        : 'Click the second point on the bag outline'
            : editingReference
              ? referenceLine
                ? 'Drag an endpoint or the line to move it · enter its measured length in the sidebar'
                : pendingReferencePoint
                  ? 'Click the second point of the reference line'
                  : 'Click the first point of the reference line'
              : editingBody
              ? polygon.length < 3
                ? 'Click the photo to add points — at least 3 are needed · space/middle-drag to pan'
                : 'Click to add a point · drag to move · right-click to delete · click Done in the sidebar when finished · space/middle-drag to pan'
              : editingZipper
                ? 'Drag the zipper line up or down to change its inset · click Done when finished'
                : 'Click any piece to change its color'}
        </div>
      )}

      {canPickColor && colorKeyIsAvailable && selectedColorKey && (
        <div className="stage-color" role="group" aria-label="Piece colour">
          <span>{selectedColorLabel}</span>
          <input
            type="color"
            value={selectedColorValue}
            onChange={(e) => setPatternColor(selectedColorKey, e.target.value)}
            aria-label={`Colour for ${selectedColorLabel}`}
          />
          <button
            type="button"
            className="stage-color-close"
            onClick={() => setSelectedColorKey(null)}
            aria-label="Close colour picker"
          >
            ×
          </button>
        </div>
      )}

      <div className="stage-mode" role="group" aria-label="View mode">
        <button
          type="button"
          className={mode === 'design' ? 'active' : ''}
          onClick={() => setModeSafe('design')}
        >
          Design
        </button>
        <button
          type="button"
          className={mode === 'simulate' ? 'active' : ''}
          onClick={() => setModeSafe('simulate')}
        >
          Simulate
        </button>
      </div>
    </div>
  )
}
