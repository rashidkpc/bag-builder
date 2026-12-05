import { useEffect, useState } from 'react'
import { useProjectStore } from '../store/project'
import { useUnits } from '../store/units'
import { FEATURE_FLAGS } from '../featureFlags'
import { FEATURE_LABELS } from '../featureLabels'
import { bagTypeDefinition } from '../bagTypes'
import {
  defaultTopTubeZipperSpan,
  topTubePullEnd,
  topTubeSpan,
} from '../geometry/topTube'
import { area, scaleToMm } from '../geometry/polygon'
import {
  ZIPPER_END_FABRIC_MM,
  ZIPPER_INSET_MM,
  ZIPPER_WIDTH_MM,
  clampZipperInset,
  zipperEnds,
  zipperSplit,
  zipperVisibleWidthMm,
} from '../geometry/zipper'
import { zipperGaragePanel } from '../geometry/garage'
import { buildPieces } from '../geometry/pieces'
import {
  LACE_MARGIN_MM,
  LACE_TAB_WIDTH_MM,
  LACE_TARGET_SPACING_MM,
  laceOnLayout,
} from '../geometry/lace'
import {
  HYDRATION_PORT_OVERLAP_MM,
  PULL_TAB_FINISHED_MM,
  PULL_TAB_LENGTH_MM,
  PULL_TAB_WIDTH_MM,
  SEAM_ALLOWANCE_MM,
  TOP_TUBE_ZIPPER_GARAGE_MM,
  VELCRO_STRAP_HEIGHT_MM,
  mmPerPxFromReferenceLine,
  referenceLineComplete,
} from '../model'
import type { BagFeature } from '../model'
import type { Pt } from '../geometry/types'
import {
  formatLength,
  inputLengthValue,
  inputStep,
  parseInputLength,
  unitLabel,
  type UnitSystem,
} from '../lib/units'
import {
  DEFAULT_COLORS,
  HYDRATION_PORT_COLOR,
  PANEL_KEY,
  UPPER_KEY,
  ZIPPER_KEY,
  defaultColorForKind,
} from '../patternColors'
import { fmtVolume, round1 } from '../lib/format'
import { BodyEdgeTable } from './BodyEdgeTable'
import { BodyEditorGuide } from './BodyEditorGuide'
import { DimensionsFields } from './DimensionsFields'
import { ReferenceLineFields } from './ReferenceLineFields'

function colorForFeature(feature: BagFeature, patternColors: Record<string, string>): string {
  if (feature.kind === 'hydration-port') return HYDRATION_PORT_COLOR
  return feature.kind === 'zipper' || feature.kind === 'perimeter-zipper'
    ? (patternColors[ZIPPER_KEY] ?? DEFAULT_COLORS[ZIPPER_KEY])
    : (patternColors[feature.id] ?? defaultColorForKind(feature.kind))
}

/** Slope of a line relative to horizontal, positive when it rises to the right. */
function absoluteAngleFromHorizontal(a: Pt, b: Pt): number {
  let deg = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI
  while (deg <= -90) deg += 180
  while (deg > 90) deg -= 180
  return deg
}

function fmtAbsoluteAngle(deg: number): string {
  const rounded = round1(deg)
  if (rounded === 0) return '0.0°'
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}°`
}

function FeatureLineTable({
  caption,
  length,
  angle,
}: {
  caption: string
  length: string
  angle: number
}) {
  return (
    <div className="edge-table-wrap">
      <table className="dims-table edge-table">
        <caption className="edge-table-caption">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Edge</th>
            <th scope="col" className="num">
              Length
            </th>
            <th scope="col" className="num">
              Absolute
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>1</td>
            <td className="num">{length}</td>
            <td className="num">{fmtAbsoluteAngle(angle)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

const ZIPPER_WIDTH_PRESETS = [
  { id: '#5/#8', label: '#5 / #8', widthMm: 33 },
  { id: '#10', label: '#10', widthMm: 38 },
] as const

function zipperWidthPreset(widthMm: number): string {
  return (
    ZIPPER_WIDTH_PRESETS.find(
      (preset) => Math.abs(preset.widthMm - widthMm) < 0.05,
    )?.id ?? 'custom'
  )
}

function ZipperWidthField({
  widthMm,
  units,
  onChange,
}: {
  widthMm: number
  units: UnitSystem
  onChange: (widthMm: number) => void
}) {
  const [selection, setSelection] = useState(() => zipperWidthPreset(widthMm))

  useEffect(() => {
    setSelection(zipperWidthPreset(widthMm))
  }, [widthMm])

  return (
    <>
      <label className="field">
        <span>Zipper size</span>
        <select
          value={selection}
          onChange={(e) => {
            const next = e.target.value
            setSelection(next)
            const preset = ZIPPER_WIDTH_PRESETS.find(
              (item) => item.id === next,
            )
            if (preset) onChange(preset.widthMm)
          }}
        >
          {ZIPPER_WIDTH_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label} — {formatLength(preset.widthMm, units)}
            </option>
          ))}
          <option value="custom">Custom width</option>
        </select>
      </label>
      <p className="hint">
        Standard tape widths: #5 and #8 are 33 mm, #10 is 38 mm. Choose a preset
        or enter any custom width below.
      </p>
      <label className="field">
        <span>Zipper tape width ({unitLabel(units)})</span>
        <input
          type="number"
          min={units === 'metric' ? 1 : 1 / 16}
          step={inputStep(units)}
          value={inputLengthValue(widthMm, units)}
          onChange={(e) => onChange(parseInputLength(e.target.value, units))}
        />
      </label>
    </>
  )
}

export function FeaturesPanel() {
  const bagType = useProjectStore((s) => s.bagType)
  const typeDef = bagTypeDefinition(bagType)
  const isTopTube = typeDef.id === 'top-tube'
  const zipperKind = isTopTube ? 'perimeter-zipper' : 'zipper'
  const polygon = useProjectStore((s) => s.polygon)
  const referenceLine = useProjectStore((s) => s.referenceLine)
  const features = useProjectStore((s) => s.features)
  const pending = useProjectStore((s) => s.pendingFeature)
  const pendingPreviewPoint = useProjectStore((s) => s.pendingPreviewPoint)
  const editingTarget = useProjectStore((s) => s.editingTarget)
  const velcroWidthMm = useProjectStore((s) => s.velcroWidthMm)
  const patternColors = useProjectStore((s) => s.patternColors)
  const thicknessMm = useProjectStore((s) => s.thicknessMm)
  const startFeature = useProjectStore((s) => s.startFeature)
  const cancelFeature = useProjectStore((s) => s.cancelFeature)
  const removeFeature = useProjectStore((s) => s.removeFeature)
  const startEditBody = useProjectStore((s) => s.startEditBody)
  const startEditReference = useProjectStore((s) => s.startEditReference)
  const startEdit = useProjectStore((s) => s.startEdit)
  const stopEdit = useProjectStore((s) => s.stopEdit)
  const startFeatureEdit = useProjectStore((s) => s.startFeatureEdit)
  const addZipper = useProjectStore((s) => s.addZipper)
  const addZipperPull = useProjectStore((s) => s.addZipperPull)
  const setPullEnd = useProjectStore((s) => s.setPullEnd)
  const setVelcroWidth = useProjectStore((s) => s.setVelcroWidth)
  const setFeatureWidth = useProjectStore((s) => s.setFeatureWidth)
  const setFeatureSpacing = useProjectStore((s) => s.setFeatureSpacing)
  const setGarageEnd = useProjectStore((s) => s.setGarageEnd)
  const setGarageLength = useProjectStore((s) => s.setGarageLength)
  const setZipperInset = useProjectStore((s) => s.setZipperInset)
  const setZipperSpan = useProjectStore((s) => s.setZipperSpan)
  const setZipperWidth = useProjectStore((s) => s.setZipperWidth)
  const setZipperEndFabric = useProjectStore((s) => s.setZipperEndFabric)

  const referenceReady = referenceLineComplete(referenceLine)
  const bodyReady = referenceReady && polygon.length >= 3
  const canPlaceSized = bodyReady && thicknessMm > 0
  const sizedDisabledTitle = !referenceReady
    ? 'Draw and measure the reference line first'
    : !bodyReady
      ? 'Finish the body first'
      : !(thicknessMm > 0)
        ? 'Set the bag thickness first'
        : undefined
  const mmPerPx = referenceReady
    ? mmPerPxFromReferenceLine(referenceLine)
    : null
  const volumeLiters =
    bodyReady && mmPerPx != null && thicknessMm > 0
      ? (area(scaleToMm(polygon, mmPerPx)) * thicknessMm) / 1_000_000
      : null
  const units = useUnits()
  const label = unitLabel(units)
  const zipperFeature = features.find((feature) => feature.kind === zipperKind) ?? null
  const hydrationPortFeature =
    features.find((feature) => feature.kind === 'hydration-port') ?? null
  const zipperGarageFeature =
    features.find((feature) => feature.kind === 'zipper-garage') ?? null
  const perimeterGarageFeature =
    features.find((feature) => feature.kind === 'perimeter-zipper-garage') ??
    null
  const perimeterPullFeature =
    features.find((feature) => feature.kind === 'perimeter-zipper-pull') ??
    null
  const pullEnd = topTubePullEnd(features)
  const zipperVisiblePx = mmPerPx
    ? zipperVisibleWidthMm(
        zipperFeature?.widthMm ?? ZIPPER_WIDTH_MM,
        SEAM_ALLOWANCE_MM,
      ) / mmPerPx
    : 0
  const zipperFits = isTopTube
    ? defaultTopTubeZipperSpan(polygon) != null
    : mmPerPx != null &&
      zipperSplit(polygon, ZIPPER_INSET_MM / mmPerPx, zipperVisiblePx) != null
  const editingReference = editingTarget?.kind === 'reference'
  const editingBody = editingTarget?.kind === 'body'
  const editingFeature =
    editingTarget?.kind === 'feature'
      ? (features.find((feature) => feature.id === editingTarget.id) ?? null)
      : null
  const laceParamsPx = mmPerPx
    ? {
        margin: LACE_MARGIN_MM / mmPerPx,
        tabWidth: LACE_TAB_WIDTH_MM / mmPerPx,
        targetSpacing: LACE_TARGET_SPACING_MM / mmPerPx,
        depth: LACE_TAB_WIDTH_MM / mmPerPx,
      }
    : null

  const instruction =
    pending?.kind === 'lace-on'
      ? pending.editId
        ? 'Click an edge to move the lace-on tabs.'
        : 'Click an edge to place the lace-on tabs.'
      : pending?.kind === 'velcro-strap'
        ? pending.editId
          ? 'Click a point on a bag edge to move the strap.'
          : 'Click a point on a bag edge to add a velcro strap.'
        : pending?.kind === 'split-piece'
          ? pending.points.length === 0
            ? 'Click the first point on the edge or seam of one piece.'
            : 'Click the second point on the same piece — the split cannot cross a seam.'
          : pending?.kind === 'hydration-port'
            ? pending.editId
              ? 'Click the perimeter point where the strip ends should meet.'
              : 'Click the bag outline where the perimeter strip ends should meet.'
            : pending?.kind === 'perimeter-zipper-garage'
              ? 'Click the start or end of the zipper to place the garage.'
              : pending?.points.length === 0
              ? 'Click the first point on a bag edge.'
              : 'Click the second point on a bag edge.'

  const pendingVelcroWidth = pending?.editId
    ? (features.find((feature) => feature.id === pending.editId)?.widthMm ?? velcroWidthMm)
    : velcroWidthMm

  const pendingLine =
    pending &&
    (pending.kind === 'zipper-garage' || pending.kind === 'split-piece') &&
    pending.points.length >= 1 &&
    pendingPreviewPoint
      ? {
          caption: pending.kind === 'zipper-garage' ? 'Free edge' : 'Split',
          lengthPx: Math.hypot(
            pendingPreviewPoint.x - pending.points[0].x,
            pendingPreviewPoint.y - pending.points[0].y,
          ),
          angle: absoluteAngleFromHorizontal(pending.points[0], pendingPreviewPoint),
        }
      : null
  const pendingLineLength =
    pendingLine && pendingLine.lengthPx > 0.5
      ? mmPerPx != null
        ? formatLength(pendingLine.lengthPx * mmPerPx, units)
        : `${Math.round(pendingLine.lengthPx)} px`
      : null

  const effectiveZipperInsetMm = (feature: BagFeature): number => {
    const stored = feature.insetMm ?? ZIPPER_INSET_MM
    if (!mmPerPx) return stored
    const clamped = clampZipperInset(
      polygon,
      stored / mmPerPx,
      zipperVisiblePx,
    )
    return clamped != null ? clamped * mmPerPx : stored
  }
  const zipperWidthOf = (feature: BagFeature): number =>
    feature.widthMm ?? ZIPPER_WIDTH_MM
  const zipperVisibleWidthOf = (feature: BagFeature): number =>
    zipperVisibleWidthMm(zipperWidthOf(feature), SEAM_ALLOWANCE_MM)

  const featureMeta = (feature: BagFeature) => {
    if (feature.kind === 'zipper') {
      return `${formatLength(effectiveZipperInsetMm(feature), units)} from edge`
    }
    if (feature.kind === 'perimeter-zipper') {
      const span = topTubeSpan(polygon, feature)
      if (!span) return null
      const length =
        mmPerPx != null
          ? formatLength(span.length * mmPerPx, units)
          : `${Math.round(span.length)} px`
      return `${length} · ${span.sideCount} side${span.sideCount === 1 ? '' : 's'}`
    }
    if (feature.kind === 'velcro-strap') {
      return formatLength(feature.widthMm ?? velcroWidthMm, units)
    }
    if (feature.kind === 'lace-on') {
      return `${formatLength(
        feature.widthMm ?? LACE_TAB_WIDTH_MM,
        units,
      )} wide · ${formatLength(
        feature.spacingMm ?? LACE_TARGET_SPACING_MM,
        units,
      )} target`
    }
    if (feature.kind === 'perimeter-zipper-garage') {
      return `${formatLength(
        feature.garageLengthMm ?? TOP_TUBE_ZIPPER_GARAGE_MM,
        units,
      )} at ${feature.garageEnd ?? 'end'}`
    }
    if (feature.kind === 'perimeter-zipper-pull') {
      return `${formatLength(
        feature.widthMm ?? PULL_TAB_WIDTH_MM,
        units,
      )} webbing · ${pullEnd} end`
    }
    if (feature.kind === 'hydration-port') {
      return `${formatLength(HYDRATION_PORT_OVERLAP_MM, units)} overlap`
    }
    if (feature.kind === 'zipper-garage' || feature.kind === 'split-piece') {
      if (feature.points.length < 2) return null
      return fmtAbsoluteAngle(
        absoluteAngleFromHorizontal(feature.points[0], feature.points[1]),
      )
    }
    return null
  }

  const editorDetails = (feature: BagFeature) => {
    if (feature.kind === 'zipper') {
      const split =
        mmPerPx != null
          ? zipperSplit(
              polygon,
              effectiveZipperInsetMm(feature) / mmPerPx,
              zipperVisiblePx,
            )
          : null
      const openingPx = split?.zipper.lengthMm ?? null
      const openingMm =
        openingPx != null && mmPerPx != null ? openingPx * mmPerPx : null
      const endFabricMm = feature.endFabricMm ?? ZIPPER_END_FABRIC_MM
      const run =
        openingMm != null
          ? zipperEnds({ x: 0, y: 0 }, { x: openingMm, y: 0 }, endFabricMm)
          : null
      return (
        <>
          <ZipperWidthField
            widthMm={zipperWidthOf(feature)}
            units={units}
            onChange={(width) => setZipperWidth(feature.id, width)}
          />
          <p className="readout">
            Visible width {formatLength(zipperVisibleWidthOf(feature), units)}
          </p>
          <p className="hint">
            Uses the standard {formatLength(SEAM_ALLOWANCE_MM, units)} seam
            allowance on each side.
          </p>
          {zipperVisibleWidthOf(feature) <= 0 && (
            <p className="hint">
              The two {formatLength(SEAM_ALLOWANCE_MM, units)} seam allowances use
              up the tape width, leaving no visible zipper.
            </p>
          )}
          <label className="field">
            <span>Fabric at each end ({label})</span>
            <input
              type="number"
              min={0}
              step={inputStep(units)}
              value={inputLengthValue(endFabricMm, units)}
              onChange={(e) =>
                setZipperEndFabric(
                  feature.id,
                  parseInputLength(e.target.value, units),
                )
              }
            />
          </label>
          <p className="hint">
            The zipper tape stops this far from each edge; fabric tabs fill the
            gap at the same width as the tape.
          </p>
          {run && openingMm != null && (
            <p className="readout">
              {formatLength(run.teethLength, units)} tape in a{' '}
              {formatLength(openingMm, units)} opening
            </p>
          )}
          <label className="field">
            <span>Inset from top edge ({label})</span>
            <input
              type="number"
              min={units === 'metric' ? 1 : 1 / 16}
              step={inputStep(units)}
              value={inputLengthValue(effectiveZipperInsetMm(feature), units)}
              onChange={(e) =>
                setZipperInset(
                  feature.id,
                  parseInputLength(e.target.value, units),
                )
              }
            />
          </label>
          <p className="hint">Or drag the zipper line up or down on the photo.</p>
          {effectiveZipperInsetMm(feature) < zipperWidthOf(feature) / 2 && (
            <p className="hint">
              The inset is smaller than half the tape width, so the zipper tape may
              extend past the top edge. Increase the inset or reduce the tape width.
            </p>
          )}
        </>
      )
    }

    if (feature.kind === 'perimeter-zipper') {
      const span = topTubeSpan(polygon, feature)
      const spanLength =
        span && mmPerPx != null
          ? formatLength(span.length * mmPerPx, units)
          : span
            ? `${Math.round(span.length)} px`
            : null
      return (
        <>
          <ZipperWidthField
            widthMm={zipperWidthOf(feature)}
            units={units}
            onChange={(width) => setZipperWidth(feature.id, width)}
          />
          <p className="readout">
            Visible width {formatLength(zipperVisibleWidthOf(feature), units)}
          </p>
          <p className="hint">
            Uses the standard {formatLength(SEAM_ALLOWANCE_MM, units)} seam
            allowance on each side of the tape.
          </p>
          {thicknessMm <= zipperWidthOf(feature) && (
            <p className="hint">
              The bag width is narrower than the zipper tape. Increase the width or
              reduce the tape width before generating the pattern.
            </p>
          )}
          <p className="readout">
            {span
              ? `${spanLength} over ${span.sideCount} continuous side${span.sideCount === 1 ? '' : 's'}`
              : 'Drag both ends onto the bag outline.'}
          </p>
          <p className="hint">
            Drag either end around the outline to cover one or more continuous
            sides. The highlighted run follows the order of the two ends; use Flip
            ends to choose the other way around.
          </p>
        </>
      )
    }

    if (feature.kind === 'perimeter-zipper-garage') {
      const lengthMm =
        feature.garageLengthMm ?? TOP_TUBE_ZIPPER_GARAGE_MM
      return (
        <>
          <label className="field">
            <span>Garage length ({label})</span>
            <input
              type="number"
              min={units === 'metric' ? 5 : 3 / 16}
              step={inputStep(units)}
              value={inputLengthValue(lengthMm, units)}
              onChange={(e) =>
                setGarageLength(
                  feature.id,
                  parseInputLength(e.target.value, units),
                )
              }
            />
          </label>
          <label className="field">
            <span>Garage end</span>
            <select
              value={feature.garageEnd ?? 'end'}
              onChange={(e) =>
                setGarageEnd(feature.id, e.target.value as 'start' | 'end')
              }
            >
              <option value="start">Start of the zipper</option>
              <option value="end">End of the zipper</option>
            </select>
          </label>
          <p className="hint">
            The flap covers the zipper pull at the chosen end. The default is{' '}
            {formatLength(TOP_TUBE_ZIPPER_GARAGE_MM, units)}.
          </p>
        </>
      )
    }

    if (feature.kind === 'perimeter-zipper-pull') {
      return (
        <>
          <label className="field">
            <span>Webbing width ({label})</span>
            <input
              type="number"
              min={units === 'metric' ? 5 : 3 / 16}
              step={inputStep(units)}
              value={inputLengthValue(
                feature.widthMm ?? PULL_TAB_WIDTH_MM,
                units,
              )}
              onChange={(e) =>
                setFeatureWidth(
                  feature.id,
                  parseInputLength(e.target.value, units),
                )
              }
            />
          </label>
          <p className="readout">
            {formatLength(PULL_TAB_LENGTH_MM, units)} folded in half to a{' '}
            {formatLength(PULL_TAB_FINISHED_MM, units)} tab
          </p>
          <p className="hint">
            Cut about{' '}
            {formatLength(PULL_TAB_LENGTH_MM + 2 * SEAM_ALLOWANCE_MM, units)} of
            webbing to allow for the seam. The raw ends are sewn into the seam
            and the loop extends into the bag.
          </p>
          {perimeterGarageFeature ? (
            <p className="readout">
              At the {pullEnd} end, opposite the garage.
            </p>
          ) : (
            <label className="field">
              <span>Pull tab end</span>
              <select
                value={feature.pullEnd ?? 'start'}
                onChange={(e) =>
                  setPullEnd(feature.id, e.target.value as 'start' | 'end')
                }
              >
                <option value="start">Start of the zipper</option>
                <option value="end">End of the zipper</option>
              </select>
            </label>
          )}
        </>
      )
    }

    if (feature.kind === 'hydration-port') {
      return (
        <p className="hint">
          The strip ends meet here and overlap by{' '}
          {formatLength(HYDRATION_PORT_OVERLAP_MM, units)}. That overlap is
          already included in the strip length.
        </p>
      )
    }

    if (feature.kind === 'velcro-strap') {
      return (
        <>
          <label className="field">
            <span>Strap width ({label})</span>
            <input
              type="number"
              min={units === 'metric' ? 1 : 1 / 16}
              step={inputStep(units)}
              value={inputLengthValue(feature.widthMm ?? velcroWidthMm, units)}
              onChange={(e) =>
                setFeatureWidth(
                  feature.id,
                  parseInputLength(e.target.value, units),
                )
              }
            />
          </label>
          <p className="hint">
            The exposed length is {formatLength(VELCRO_STRAP_HEIGHT_MM, units)},
            enough to wrap a {formatLength(34.9, units)} tube with overlap. Trim
            it to fit.
          </p>
        </>
      )
    }

    if (feature.kind === 'zipper-garage') {
      const garage =
        feature.points.length >= 2
          ? zipperGaragePanel(polygon, feature.points[0], feature.points[1])
          : null
      const freeEdgePx = garage
        ? Math.hypot(garage.a.x - garage.b.x, garage.a.y - garage.b.y)
        : null
      const freeEdgeLabel =
        freeEdgePx != null
          ? mmPerPx != null
            ? formatLength(freeEdgePx * mmPerPx, units)
            : `${Math.round(freeEdgePx)} px`
          : null
      const garageAngle = garage ? absoluteAngleFromHorizontal(garage.a, garage.b) : null
      return (
        <>
          {freeEdgeLabel != null && garageAngle != null ? (
            <FeatureLineTable caption="Free edge" length={freeEdgeLabel} angle={garageAngle} />
          ) : (
            <p className="readout">Free edge set by two outline points.</p>
          )}
          <p className="hint">Move the two anchor points to change the free edge.</p>
        </>
      )
    }

    if (feature.kind === 'split-piece') {
      const zipperInsetPx =
        zipperFeature && mmPerPx
          ? clampZipperInset(
              polygon,
              (zipperFeature.insetMm ?? ZIPPER_INSET_MM) / mmPerPx,
              zipperVisiblePx,
            )
          : null
      const zipper =
        zipperInsetPx != null
          ? zipperSplit(polygon, zipperInsetPx, zipperVisiblePx)
          : null
      const base = zipper
        ? [
            { key: PANEL_KEY, polygon: zipper.main },
            { key: UPPER_KEY, polygon: zipper.upper },
          ]
        : [{ key: PANEL_KEY, polygon }]
      const splitFeatures = features
        .filter((item) => item.kind === 'split-piece' && item.points.length >= 2)
        .map((item) => ({
          id: item.id,
          points: item.points,
          side: item.newSideNormal,
        }))
      const built = buildPieces(base, splitFeatures, 1.5, polygon)
      const applied = built.applied.find((entry) => entry.id === feature.id) ?? null
      const chordPx = applied
        ? applied.segments.reduce(
            (sum, segment) =>
              sum + Math.hypot(segment.a.x - segment.b.x, segment.a.y - segment.b.y),
            0,
          )
        : null
      const firstChord = applied?.segments[0] ?? null
      const lastChord = applied?.segments[applied.segments.length - 1] ?? null
      const splitAngle =
        firstChord && lastChord
          ? absoluteAngleFromHorizontal(firstChord.a, lastChord.b)
          : null
      const splitLengthLabel =
        chordPx != null
          ? mmPerPx != null
            ? formatLength(chordPx * mmPerPx, units)
            : `${Math.round(chordPx)} px`
          : null
      return (
        <>
          {applied && splitLengthLabel != null && splitAngle != null ? (
            <FeatureLineTable caption="Split" length={splitLengthLabel} angle={splitAngle} />
          ) : (
            <p className="readout">
              {applied
                ? 'Split stays inside the pieces.'
                : 'This split does not stay inside one piece.'}
            </p>
          )}
          <p className="hint">
            {applied
              ? 'Use Move to change the split. The smaller side takes the new colour by default; every piece can be coloured on the Pattern pieces page.'
              : 'Move the two anchor points so they sit on one piece. A split cannot cross the zipper or another seam.'}
          </p>
        </>
      )
    }

    const targetSpacing = feature.spacingMm ?? LACE_TARGET_SPACING_MM
    const tabWidthMm = feature.widthMm ?? LACE_TAB_WIDTH_MM
    const layout =
      laceParamsPx && mmPerPx && feature.points.length >= 1
        ? laceOnLayout(polygon, feature.points[0], {
            ...laceParamsPx,
            tabWidth: tabWidthMm / mmPerPx,
            depth: tabWidthMm / mmPerPx,
            targetSpacing: targetSpacing / mmPerPx,
          })
        : null
    const tabCount = layout?.tabs.length ?? 0
    return (
      <>
        <label className="field">
          <span>Tab width ({label})</span>
          <input
            type="number"
            min={units === 'metric' ? 1 : 1 / 16}
            step={inputStep(units)}
            value={inputLengthValue(tabWidthMm, units)}
            onChange={(e) =>
              setFeatureWidth(
                feature.id,
                parseInputLength(e.target.value, units),
              )
            }
          />
        </label>
        <p className="hint">
          Webbing width. The default is {formatLength(LACE_TAB_WIDTH_MM, units)}.
        </p>
        <label className="field">
          <span>Target spacing ({label})</span>
          <input
            type="number"
            min={units === 'metric' ? Math.ceil(LACE_TAB_WIDTH_MM) + 1 : 13 / 16}
            step={inputStep(units)}
            value={inputLengthValue(targetSpacing, units)}
            onChange={(e) =>
              setFeatureSpacing(
                feature.id,
                parseInputLength(e.target.value, units),
              )
            }
          />
        </label>
        <p className="hint">
          Target centre-to-centre spacing. The actual spacing may shift slightly
          so the tabs fit the edge evenly.
        </p>
        <p className="readout">
          {layout
            ? `${tabCount} tab${tabCount === 1 ? '' : 's'} · actual ${formatLength(
                layout.spacing,
                units,
              )} apart`
            : 'Tabs fit to the selected edge.'}
        </p>
        <p className="hint">Select a different edge to move the tabs.</p>
      </>
    )
  }

  return (
    <section>
      {editingReference && <h2>Reference line</h2>}
      {editingBody && <h2>Bag body</h2>}

      {pending ? (
        <>
          <p className="editor-heading">
            {pending.editId ? 'Move' : 'Add'} {FEATURE_LABELS[pending.kind]}
          </p>
          {pending.kind === 'velcro-strap' && (
            <label className="field">
              <span>{pending.editId ? 'Strap width' : 'Default strap width'} ({label})</span>
              <input
                type="number"
                min={units === 'metric' ? 1 : 1 / 16}
                step={inputStep(units)}
                value={inputLengthValue(pendingVelcroWidth, units)}
                onChange={(e) => {
                  const value = parseInputLength(e.target.value, units)
                  if (pending.editId) setFeatureWidth(pending.editId, value)
                  else setVelcroWidth(value)
                }}
              />
            </label>
          )}
          {pending.kind === 'lace-on' && (
            <p className="hint">
              {formatLength(LACE_TAB_WIDTH_MM, units)} webbing,{' '}
              {formatLength(LACE_TARGET_SPACING_MM, units)} target
              centre-to-centre spacing, {formatLength(LACE_MARGIN_MM, units)}{' '}
              from each end. The actual spacing may shift slightly so the tabs fit
              the edge evenly. Edges with velcro or another lace-on can't be used.
            </p>
          )}
          {pending.kind === 'hydration-port' && (
            <p className="hint">
              The strip ends overlap by{' '}
              {formatLength(HYDRATION_PORT_OVERLAP_MM, units)} at this join. Only
              one hydration port is allowed.
            </p>
          )}
          <p className="readout">{instruction}</p>
          {pendingLine && pendingLineLength != null && (
            <FeatureLineTable
              caption={pendingLine.caption}
              length={pendingLineLength}
              angle={pendingLine.angle}
            />
          )}
          <div className="editor-actions">
            <button type="button" className="btn ghost" onClick={cancelFeature}>
              Cancel
            </button>
          </div>
        </>
      ) : editingReference ? (
        <ReferenceLineFields />
      ) : editingBody ? (
        <>
          <BodyEditorGuide />
          <DimensionsFields />
          <BodyEdgeTable polygon={polygon} mmPerPx={mmPerPx} />
          {bodyReady && (
            <div className="editor-actions">
              <button
                type="button"
                className="btn primary"
                onClick={stopEdit}
              >
                Done
              </button>
            </div>
          )}
        </>
      ) : editingFeature ? (
        <>
          <p className="editor-heading">Edit {FEATURE_LABELS[editingFeature.kind]}</p>
          {editorDetails(editingFeature)}
          <div className="editor-actions">
            {editingFeature.kind === 'zipper' ? (
              <button
                type="button"
                className="btn"
                onClick={() => setZipperInset(editingFeature.id, ZIPPER_INSET_MM)}
              >
                Reset inset to {formatLength(ZIPPER_INSET_MM, units)}
              </button>
            ) : editingFeature.kind === 'perimeter-zipper' ? (
              <>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const [a, b] = editingFeature.points
                    if (a && b) setZipperSpan(editingFeature.id, b, a)
                  }}
                >
                  Flip ends
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const span = defaultTopTubeZipperSpan(polygon)
                    if (span) setZipperSpan(editingFeature.id, span[0], span[1])
                  }}
                >
                  Reset to top edge
                </button>
              </>
            ) : editingFeature.kind === 'perimeter-zipper-pull' ? null : (
              <button
                type="button"
                className="btn"
                onClick={() => startFeatureEdit(editingFeature.id)}
              >
                Move
              </button>
            )}
            <button type="button" className="btn primary" onClick={stopEdit}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          {!referenceReady || !bodyReady ? (
            <p className="hint">
              {!referenceReady
                ? 'Draw and measure the reference line before outlining the bag body.'
                : 'Add at least three outline points in the Bag body editor before adding hardware.'}
            </p>
          ) : (
            <>
              <div className="feature-actions">
                {!zipperFeature && (
                  <button
                    type="button"
                    className="btn block"
                    onClick={addZipper}
                    disabled={!canPlaceSized || !zipperFits}
                    title={
                      sizedDisabledTitle ??
                      (!zipperFits
                        ? isTopTube
                          ? 'Add an outline first'
                          : 'The panel is too shallow for the default zipper inset'
                        : undefined)
                    }
                  >
                    + Zipper
                  </button>
                )}
                {typeDef.featureKinds.includes('perimeter-zipper-garage') &&
                  zipperFeature &&
                  !perimeterGarageFeature && (
                    <button
                      type="button"
                      className="btn block"
                      onClick={() => startFeature('perimeter-zipper-garage')}
                      disabled={!bodyReady}
                    >
                      + Zipper garage
                    </button>
                  )}
                {typeDef.featureKinds.includes('perimeter-zipper-pull') &&
                  zipperFeature &&
                  !perimeterPullFeature && (
                    <button
                      type="button"
                      className="btn block"
                      onClick={addZipperPull}
                      disabled={!bodyReady}
                    >
                      + Pull tab
                    </button>
                  )}
                {typeDef.featureKinds.includes('zipper-garage') &&
                  !zipperGarageFeature && (
                    <button
                      type="button"
                      className="btn block"
                      onClick={() => startFeature('zipper-garage')}
                      disabled={!bodyReady}
                    >
                      + Zipper garage
                    </button>
                  )}
                {typeDef.featureKinds.includes('hydration-port') &&
                  !hydrationPortFeature && (
                    <button
                      type="button"
                      className="btn block"
                      onClick={() => startFeature('hydration-port')}
                      disabled={!bodyReady}
                    >
                      + Hydration port
                    </button>
                  )}
                {typeDef.featureKinds.includes('split-piece') &&
                  FEATURE_FLAGS.splits && (
                    <button
                      type="button"
                      className="btn block"
                      onClick={() => startFeature('split-piece')}
                      disabled={!bodyReady}
                    >
                      + Split piece
                    </button>
                  )}
                {typeDef.featureKinds.includes('velcro-strap') && (
                  <button
                    type="button"
                    className="btn block"
                    onClick={() => startFeature('velcro-strap')}
                    disabled={!canPlaceSized}
                    title={sizedDisabledTitle}
                  >
                    + Velcro strap
                  </button>
                )}
                {typeDef.featureKinds.includes('lace-on') && (
                  <button
                    type="button"
                    className="btn block"
                    onClick={() => startFeature('lace-on')}
                    disabled={!canPlaceSized}
                    title={sizedDisabledTitle}
                  >
                    + Lace-on tabs
                  </button>
                )}
              </div>

            </>
          )}

          <ul className="feature-list">
            <li>
              <span className="feature-dot reference-dot" aria-hidden="true" />
              <span className="feature-name">Reference line</span>
              <span className="feature-meta">
                {referenceReady && referenceLine
                  ? formatLength(referenceLine.lengthMm, units)
                  : 'Not measured'}
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={startEditReference}
                aria-label="Edit reference line"
                title="Edit"
              >
                ✎
              </button>
            </li>
            {referenceReady && (
              <li>
                <span className="feature-dot body-dot" aria-hidden="true" />
                <span className="feature-name">Bag body</span>
                <span className="feature-meta">
                  {volumeLiters != null ? fmtVolume(volumeLiters) : `${polygon.length} pts`}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={startEditBody}
                  aria-label="Edit bag body"
                  title="Edit"
                >
                  ✎
                </button>
              </li>
            )}
            {features.map((feature) => {
              const meta = featureMeta(feature)
              return (
                <li key={feature.id}>
                  <span
                    className="feature-dot"
                    style={{ background: colorForFeature(feature, patternColors) }}
                    aria-hidden="true"
                  />
                  <span className="feature-name">{FEATURE_LABELS[feature.kind]}</span>
                  {meta && <span className="feature-meta">{meta}</span>}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => startEdit(feature.id)}
                    aria-label={`Edit ${FEATURE_LABELS[feature.kind]}`}
                    title="Edit"
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="icon-btn remove"
                    onClick={() => removeFeature(feature.id)}
                    aria-label={`Remove ${FEATURE_LABELS[feature.kind]}`}
                    title="Remove"
                  >
                    ×
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
