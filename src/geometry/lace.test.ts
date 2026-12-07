import { describe, expect, it } from 'vitest'
import {
  LACE_MARGIN_MM,
  LACE_TAB_WIDTH_MM,
  LACE_TARGET_SPACING_MM,
  laceCordPath,
  laceOnLayout,
} from './lace'

const params = {
  margin: LACE_MARGIN_MM,
  tabWidth: LACE_TAB_WIDTH_MM,
  targetSpacing: LACE_TARGET_SPACING_MM,
  depth: LACE_TAB_WIDTH_MM,
}

const rectangle = [
  { x: 0, y: 0 },
  { x: 300, y: 0 },
  { x: 300, y: 100 },
  { x: 0, y: 100 },
]

describe('laceOnLayout', () => {
  it('keeps the end tabs fixed and spaces all tabs evenly', () => {
    const layout = laceOnLayout(rectangle, { x: 150, y: 0 }, params)
    expect(layout).not.toBeNull()
    if (!layout) return

    expect(layout.edge).toBe(0)
    expect(layout.tabs.length).toBeGreaterThanOrEqual(2)

    const first = layout.tabs[0]
    const last = layout.tabs[layout.tabs.length - 1]
    const firstMargin = Math.min(...first.corners.map((c) => c.x))
    const lastMargin = 300 - Math.max(...last.corners.map((c) => c.x))
    expect(firstMargin).toBeCloseTo(LACE_MARGIN_MM, 6)
    expect(lastMargin).toBeCloseTo(LACE_MARGIN_MM, 6)

    // Every centre-to-centre interval is equal; the end tabs stay anchored.
    for (let i = 1; i < layout.tabs.length; i++) {
      const dx = layout.tabs[i].center.x - layout.tabs[i - 1].center.x
      expect(dx).toBeCloseTo(layout.spacing, 6)
    }
  })

  it('fits exactly two tabs on a short edge', () => {
    const short = [
      { x: 0, y: 0 },
      { x: 80, y: 0 },
      { x: 80, y: 100 },
      { x: 0, y: 100 },
    ]
    const layout = laceOnLayout(short, { x: 40, y: 0 }, params)
    expect(layout).not.toBeNull()
    expect(layout?.tabs).toHaveLength(2)
  })

  it('chooses the even spacing closest to the target when more than one count fits', () => {
    const centreSpan = 7.48 * 78
    const edgeLength = centreSpan + 2 * LACE_MARGIN_MM + LACE_TAB_WIDTH_MM
    const longRectangle = [
      { x: 0, y: 0 },
      { x: edgeLength, y: 0 },
      { x: edgeLength, y: 100 },
      { x: 0, y: 100 },
    ]
    const layout = laceOnLayout(longRectangle, { x: edgeLength / 2, y: 0 }, {
      ...params,
      targetSpacing: 78,
    })
    expect(layout).not.toBeNull()
    if (!layout) return

    // Eight gaps yield 72.93 mm, closer to 78 than seven gaps at 83.35 mm.
    expect(layout.tabs).toHaveLength(9)
    expect(layout.spacing).toBeCloseTo(centreSpan / 8, 6)
    expect(Math.abs(layout.spacing - 78)).toBeLessThan(
      Math.abs(centreSpan / 7 - 78),
    )
  })

  it('does not make a large spacing jump for nearby targets when a count fits both', () => {
    const centreSpan = 658
    const edgeLength = centreSpan + 2 * LACE_MARGIN_MM + LACE_TAB_WIDTH_MM
    const longRectangle = [
      { x: 0, y: 0 },
      { x: edgeLength, y: 0 },
      { x: edgeLength, y: 100 },
      { x: 0, y: 100 },
    ]
    const at78 = laceOnLayout(longRectangle, { x: edgeLength / 2, y: 0 }, {
      ...params,
      targetSpacing: 78,
    })
    const at79 = laceOnLayout(longRectangle, { x: edgeLength / 2, y: 0 }, {
      ...params,
      targetSpacing: 79,
    })

    expect(at78?.tabs).toHaveLength(9)
    expect(at79?.tabs).toHaveLength(9)
    expect(at78?.spacing).toBeCloseTo(centreSpan / 8, 6)
    expect(at79?.spacing).toBeCloseTo(centreSpan / 8, 6)
  })

  it('returns null when two tabs cannot fit', () => {
    const short = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 100 },
      { x: 0, y: 100 },
    ]
    expect(laceOnLayout(short, { x: 30, y: 0 }, params)).toBeNull()
  })

  it('runs the end sections away from the first and last tab corners', () => {
    const layout = laceOnLayout(rectangle, { x: 150, y: 0 }, params)
    expect(layout).not.toBeNull()
    if (!layout) return

    const path = laceCordPath(layout)
    expect(path).toHaveLength(layout.tabs.length * 2 + 1)

    const first = layout.tabs[0]
    const last = layout.tabs[layout.tabs.length - 1]

    // The path starts outward from the first tab's leading corner and runs
    // straight in to that corner, perpendicular to the edge.
    expect(path[0].x).toBeCloseTo(
      first.corners[3].x + layout.normal.x * layout.depth,
      6,
    )
    expect(path[0].y).toBeCloseTo(
      first.corners[3].y + layout.normal.y * layout.depth,
      6,
    )
    expect(path[1].x).toBeCloseTo(first.corners[3].x, 6)
    expect(path[1].y).toBeCloseTo(first.corners[3].y, 6)
    expect(path[0].x).toBeCloseTo(path[1].x, 6)

    // The path ends outward from the last tab's trailing corner.
    expect(path[path.length - 2].x).toBeCloseTo(last.corners[2].x, 6)
    expect(path[path.length - 2].y).toBeCloseTo(last.corners[2].y, 6)
    expect(path[path.length - 1].x).toBeCloseTo(
      last.corners[2].x + layout.normal.x * layout.depth,
      6,
    )
    expect(path[path.length - 1].y).toBeCloseTo(
      last.corners[2].y + layout.normal.y * layout.depth,
      6,
    )
    expect(path[path.length - 1].x).toBeCloseTo(path[path.length - 2].x, 6)

    // Odd indices are the low points: the first and last sit on the end
    // corners, the intermediate ones on each tab's outer tip.
    for (let i = 0; i < layout.tabs.length; i++) {
      const tab = layout.tabs[i]
      const expected =
        i === 0
          ? first.corners[3]
          : i === layout.tabs.length - 1
            ? last.corners[2]
            : {
                x: tab.center.x + layout.normal.x * layout.depth,
                y: tab.center.y + layout.normal.y * layout.depth,
              }
      expect(path[i * 2 + 1].x).toBeCloseTo(expected.x, 6)
      expect(path[i * 2 + 1].y).toBeCloseTo(expected.y, 6)
    }

    // Outward is negative y: gaps bow farther out than the tab tips.
    expect(path[2].y).toBeLessThan(path[1].y)
  })

  it('points the tabs outward from the panel', () => {
    const layout = laceOnLayout(rectangle, { x: 150, y: 0 }, params)
    expect(layout).not.toBeNull()
    if (!layout) return
    // Top edge: outward is up (negative y).
    expect(layout.tabs[0].corners[2].y).toBeLessThan(0)
    expect(layout.tabs[0].corners[3].y).toBeLessThan(0)
  })
})
