// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Pt } from '../geometry/types'
import type { PatternDocument, PatternPiece } from './types'
import { buildPatternSvg } from './patternSvg'

function pieceOfSize(id: string, width: number, height: number): PatternPiece {
  const cut: Pt[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ]
  return {
    id,
    name: `Piece ${id}`,
    group: 'camera',
    quantity: 1,
    material: 'Fabric',
    cut,
    seam: [
      { x: 10, y: 10 },
      { x: width - 10, y: 10 },
      { x: width - 10, y: height - 10 },
      { x: 10, y: height - 10 },
    ],
    notches: [
      {
        id: 'C1',
        point: { x: 0, y: height / 2 },
        direction: { x: -1, y: 0 },
        kind: 'perimeter',
        source: 'outline',
        label: 'Corner notch',
      },
    ],
    placements: [
      {
        id: 'V1',
        kind: 'velcro',
        label: 'Velcro strap',
        detail: 'Velcro strap',
        point: { x: width / 2, y: 0 },
        normal: { x: 0, y: -1 },
        footprints: [],
      },
    ],
    specialSeams: [],
    mirrored: false,
    notes: [],
    dimensions: { cutWidthMm: width, cutHeightMm: height },
  }
}

const document: PatternDocument = {
  bagType: 'frame',
  pieces: [
    pieceOfSize('A1', 400, 260),
    pieceOfSize('A2', 300, 200),
    pieceOfSize('B1', 240, 240),
  ],
  bom: [],
  construction: [],
  assembly: [],
  notes: [],
  seamAllowanceMm: 10,
  thicknessMm: 30,
  mirrorSplitsToFarSide: false,
  zipper: null,
}

function canvasOf(svg: string): { width: number; height: number } {
  const match = svg.match(
    /width="([0-9.]+)mm" height="([0-9.]+)mm" viewBox="0 0 [0-9.]+ [0-9.]+"/,
  )
  if (!match) throw new Error('missing canvas size')
  return { width: Number(match[1]), height: Number(match[2]) }
}

describe('buildPatternSvg', () => {
  it('packs the pieces onto a 16:9 canvas', () => {
    const svg = buildPatternSvg(document, {
      annotate: false,
      allowRotation: true,
    })
    const canvas = canvasOf(svg)
    expect(canvas.width / canvas.height).toBeCloseTo(16 / 9, 2)
    expect(canvas.width).toBeGreaterThan(0)
    expect(svg.startsWith('<?xml')).toBe(true)
    expect(svg).toContain('</svg>')
  })

  it('draws only the cut outlines without annotations', () => {
    const svg = buildPatternSvg(document, {
      annotate: false,
      allowRotation: true,
    })
    expect(svg).not.toContain('<text')
    expect(svg).not.toContain('stroke-dasharray')
    expect(svg.match(/<path /g)).toHaveLength(document.pieces.length)
  })

  it('draws labels, seam lines and marks with annotations', () => {
    const svg = buildPatternSvg(document, {
      annotate: true,
      allowRotation: true,
    })
    expect(svg).toContain('<text')
    expect(svg).toContain('stroke-dasharray')
    expect(svg).toContain('V1')
    expect(svg).toContain('C1')
    expect(svg).toContain('>A1</text>')
  })

  it('keeps the outlines inside the canvas', () => {
    const svg = buildPatternSvg(document, {
      annotate: false,
      allowRotation: true,
    })
    const canvas = canvasOf(svg)
    for (const coordinates of svg.matchAll(/[ML]([0-9.-]+) ([0-9.-]+)/g)) {
      const x = Number(coordinates[1])
      const y = Number(coordinates[2])
      expect(x).toBeGreaterThanOrEqual(-1)
      expect(y).toBeGreaterThanOrEqual(-1)
      expect(x).toBeLessThanOrEqual(canvas.width + 1)
      expect(y).toBeLessThanOrEqual(canvas.height + 1)
    }
  })

  it('scales cut strokes to the projected canvas width', () => {
    const svg = buildPatternSvg(document, {
      annotate: false,
      allowRotation: true,
    })
    const canvas = canvasOf(svg)
    const stroke = svg.match(/stroke-width="([0-9.]+)"/)
    expect(stroke).not.toBeNull()
    // One projector pixel across a 1920 px frame.
    expect(Number(stroke![1])).toBeCloseTo(canvas.width / 1920, 2)
  })

  it('keeps annotations inside each piece group', () => {
    const svg = buildPatternSvg(document, {
      annotate: true,
      allowRotation: true,
    })
    const dom = new DOMParser().parseFromString(svg, 'image/svg+xml')
    const groups = Array.from(dom.querySelectorAll('svg > g'))
    expect(groups).toHaveLength(document.pieces.length)
    for (const group of groups) {
      expect(group.querySelector('path')).not.toBeNull()
      expect(group.querySelector('text')).not.toBeNull()
    }
  })

  it('marks excess zones with cross-hatching and a label', () => {
    const base = pieceOfSize('E1', 300, 120)
    const svg = buildPatternSvg(
      {
        ...document,
        pieces: [
          {
            ...base,
            excessZones: [
              {
                label: 'EXCESS',
                polygon: [
                  { x: 0, y: 0 },
                  { x: 50, y: 0 },
                  { x: 50, y: 120 },
                  { x: 0, y: 120 },
                ],
              },
            ],
          },
        ],
      },
      { annotate: true, allowRotation: false },
    )
    expect(svg).toContain('id="excess-hatch"')
    expect(svg).toContain('url(#excess-hatch)')
    expect(svg).toContain('>EXCESS</text>')
  })
})
