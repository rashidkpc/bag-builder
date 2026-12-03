/**
 * Pattern line weights are tuned for the export's real use: projected at the
 * full width of a 1080p frame onto a 36 in (914.4 mm) surface.
 *
 * The whole pattern is fitted to the projector's 1920 px width, so one
 * projector pixel covers `renderWidthMm / 1920` millimetres of the export.
 * Fixed millimetre weights therefore look heavy on a small top-tube canvas
 * (which is scaled up more) and faint on an A0 sheet (which is scaled down).
 * Scaling the strokes to the rendered width keeps them one pixel wide in both.
 */
export const PROJECTOR_WIDTH_PX = 1920
/** Width of the projection surface: 36 in. */
export const PROJECTOR_SURFACE_MM = 36 * 25.4
/** Physical size of one projector pixel on that surface. */
export const PROJECTOR_PIXEL_MM = PROJECTOR_SURFACE_MM / PROJECTOR_WIDTH_PX

/** Stroke widths in projector pixels. */
const CUT_PX = 1
const SEAM_PX = 0.75
const NOTCH_PX = 1
const MARK_PX = 0.75
const FRAME_PX = 0.6
const SCALE_PX = 1

export interface LineWeights {
  /** Cut outline. */
  cut: number
  /** Seam line and special seams. */
  seam: number
  /** Notch cuts and their labels. */
  notch: number
  /** Hardware placement marks. */
  mark: number
  /** Tiling, overlap and join guides. */
  frame: number
  /** Printed scale bar. */
  scale: number
}

/** Weights that stay one projector pixel wide at a given rendered width. */
export function projectionLineWeights(renderWidthMm: number): LineWeights {
  const mmPerPixel = renderWidthMm / PROJECTOR_WIDTH_PX
  const round = (value: number) => Math.round(value * 1000) / 1000
  return {
    cut: round(mmPerPixel * CUT_PX),
    seam: round(mmPerPixel * SEAM_PX),
    notch: round(mmPerPixel * NOTCH_PX),
    mark: round(mmPerPixel * MARK_PX),
    frame: round(mmPerPixel * FRAME_PX),
    scale: round(mmPerPixel * SCALE_PX),
  }
}

/** Conventional print weights for the small tiled sheets. */
export const PRINT_LINE_WEIGHTS: LineWeights = {
  cut: 0.35,
  seam: 0.18,
  notch: 0.22,
  mark: 0.2,
  frame: 0.15,
  scale: 0.35,
}
