import { describe, expect, it } from 'vitest'
import { velcroCorners, velcroMarker } from './velcro'

const rectangle = [
  { x: 0, y: 0 },
  { x: 150, y: 0 },
  { x: 150, y: 50 },
  { x: 0, y: 50 },
]

describe('velcroMarker', () => {
  it('centres a width-wise strap on the nearest edge, pointing outward', () => {
    const marker = velcroMarker(rectangle, { x: 75, y: 3 }, 20, 12)
    expect(marker).not.toBeNull()
    if (!marker) return

    expect(marker.center).toEqual({ x: 75, y: 0 })
    expect(marker.a.x).toBeCloseTo(65, 6)
    expect(marker.b.x).toBeCloseTo(85, 6)
    expect(marker.a.y).toBeCloseTo(0, 6)
    expect(marker.b.y).toBeCloseTo(0, 6)
    // Top edge interior is below, so outward points up (negative y).
    expect(marker.normal.y).toBeCloseTo(-1, 6)
    expect(marker.width).toBe(20)
    expect(marker.depth).toBe(12)
  })

  it('builds a rectangle projecting outward from the seam', () => {
    const marker = velcroMarker(rectangle, { x: 75, y: 0 }, 20, 12)
    expect(marker).not.toBeNull()
    if (!marker) return

    const corners = velcroCorners(marker)
    expect(corners).toHaveLength(4)
    // The depth is independent of the strap width.
    expect(corners[2].x).toBeCloseTo(85, 6)
    expect(corners[2].y).toBeCloseTo(-12, 6)
    expect(corners[3].x).toBeCloseTo(65, 6)
    expect(corners[3].y).toBeCloseTo(-12, 6)
  })

  it('keeps the outward depth constant when the strap width changes', () => {
    const narrow = velcroMarker(rectangle, { x: 75, y: 0 }, 10, 12)
    const wide = velcroMarker(rectangle, { x: 75, y: 0 }, 40, 12)
    expect(narrow).not.toBeNull()
    expect(wide).not.toBeNull()
    if (!narrow || !wide) return

    expect(velcroCorners(narrow)[2].y).toBeCloseTo(-12, 6)
    expect(velcroCorners(wide)[2].y).toBeCloseTo(-12, 6)
    expect(velcroCorners(narrow)[2].x).toBeCloseTo(80, 6)
    expect(velcroCorners(wide)[2].x).toBeCloseTo(95, 6)
  })

  it('rejects invalid widths, depths, and empty polygons', () => {
    expect(velcroMarker(rectangle, { x: 75, y: 0 }, 0, 12)).toBeNull()
    expect(velcroMarker(rectangle, { x: 75, y: 0 }, 20, 0)).toBeNull()
    expect(velcroMarker([], { x: 0, y: 0 }, 20, 12)).toBeNull()
  })
})
