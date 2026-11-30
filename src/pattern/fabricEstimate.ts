export const FABRIC_WIDTH_MM = 1524

/** Space left around the layout and between pieces: 12.7 mm. */
const EDGE_MM = 12.7
const GAP_MM = 12.7

export interface FabricPieceSize {
  widthMm: number
  heightMm: number
  quantity?: number
}

export interface FabricLayout {
  /** Width of the piece to cut, across the fabric. */
  widthMm: number
  /** Length of the piece to cut, along the bolt. */
  lengthMm: number
  /** False when a piece is too wide to fit the assumed fabric width. */
  fitsWidth: boolean
}

/**
 * Rough shelf layout of cut-piece bounding boxes into fabric of the given
 * width. Pieces may be rotated. This is only an estimate: grain direction and
 * real nesting will change the result.
 */
export function estimateFabricLayout(
  sizes: FabricPieceSize[],
  binWidthMm = FABRIC_WIDTH_MM,
): FabricLayout | null {
  const items: { width: number; height: number }[] = []
  let fitsWidth = true

  for (const size of sizes) {
    const quantity = Math.max(1, size.quantity ?? 1)
    for (let i = 0; i < quantity; i++) {
      const options = [
        { width: size.widthMm, height: size.heightMm },
        { width: size.heightMm, height: size.widthMm },
      ]
      const fitting = options.filter(
        (option) => option.width <= binWidthMm - 2 * EDGE_MM,
      )
      let chosen: { width: number; height: number }
      if (fitting.length === 0) {
        fitsWidth = false
        chosen =
          options[0].width <= options[1].width ? options[0] : options[1]
      } else {
        // Prefer the orientation that uses the least length.
        chosen = fitting.reduce((a, b) => (a.height <= b.height ? a : b))
      }
      items.push(chosen)
    }
  }

  if (items.length === 0) return null

  items.sort((a, b) => b.height - a.height || b.width - a.width)
  const shelves: { height: number; right: number }[] = []

  for (const item of items) {
    let shelf = shelves.find(
      (candidate) =>
        item.height <= candidate.height + 1e-6 &&
        candidate.right + GAP_MM + item.width <= binWidthMm - EDGE_MM,
    )
    if (!shelf) {
      shelf = { height: item.height, right: EDGE_MM + item.width }
      shelves.push(shelf)
    } else {
      shelf.right += GAP_MM + item.width
    }
  }

  const usedWidth = Math.max(...shelves.map((shelf) => shelf.right))
  const lengthMm =
    shelves.reduce((sum, shelf) => sum + shelf.height, 0) +
    GAP_MM * Math.max(0, shelves.length - 1) +
    2 * EDGE_MM

  return {
    widthMm: Math.min(binWidthMm, usedWidth + EDGE_MM),
    lengthMm,
    fitsWidth,
  }
}
