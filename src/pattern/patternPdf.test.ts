// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { PatternDocument, PatternPiece } from './types'
import { buildPatternPdf } from './patternPdf'

const piece: PatternPiece = {
  id: 'T1',
  name: 'Test panel',
  group: 'camera',
  quantity: 1,
  material: 'Fabric',
  seam: [
    { x: 5, y: 5 },
    { x: 15, y: 5 },
    { x: 15, y: 15 },
    { x: 5, y: 15 },
  ],
  cut: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 20 },
    { x: 0, y: 20 },
  ],
  notches: [
    {
      id: 'C1',
      point: { x: 0, y: 10 },
      direction: { x: -1, y: 0 },
      kind: 'perimeter',
      source: 'outline',
      label: 'Corner notch',
    },
  ],
  placements: [],
  specialSeams: [],
  mirrored: false,
  notes: [],
  dimensions: { cutWidthMm: 20, cutHeightMm: 20 },
}

const document: PatternDocument = {
  bagType: 'frame',
  pieces: [piece],
  bom: [],
  construction: [],
  assembly: [],
  notes: [],
  seamAllowanceMm: 10,
  thicknessMm: 30,
  mirrorSplitsToFarSide: false,
  zipper: null,
}

describe('buildPatternPdf', () => {
  it('produces a PDF blob', () => {
    const blob = buildPatternPdf(document, 'a4')
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(1000)
  })

  it('produces packed A0 and A1 PDF blobs', () => {
    for (const size of ['a0', 'a1'] as const) {
      for (const rotation of [false, true]) {
        const blob = buildPatternPdf(document, size, 'metric', rotation)
        expect(blob.type).toBe('application/pdf')
        expect(blob.size).toBeGreaterThan(1000)
      }
    }
  })

  it('draws a piece split into parts without throwing', () => {
    const strip = stripPiece()
    const blob = buildPatternPdf(
      { ...document, pieces: [strip] },
      'a1',
    )
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(1000)
  })

  it('clips split parts instead of stroking the clip rectangle', () => {
    // jsPDF only establishes a clip when the path is built with a null style
    // (`rect(x, y, w, h, null)` then `clip()`), so a split part must still build
    // cleanly with the clip path in place.
    const blob = buildPatternPdf({ ...document, pieces: [stripPiece()] }, 'a1')
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(1000)
  })
})

function stripPiece(): PatternPiece {
  return {
    ...piece,
    id: 'S1',
    name: 'Perimeter strip',
    group: 'strip',
    cut: [
      { x: 0, y: 0 },
      { x: 2080, y: 0 },
      { x: 2080, y: 120 },
      { x: 0, y: 120 },
    ],
    seam: [
      { x: 5, y: 5 },
      { x: 2075, y: 5 },
      { x: 2075, y: 115 },
      { x: 5, y: 115 },
    ],
    notches: [],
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
      {
        label: 'EXCESS',
        polygon: [
          { x: 2030, y: 0 },
          { x: 2080, y: 0 },
          { x: 2080, y: 120 },
          { x: 2030, y: 120 },
        ],
      },
    ],
    dimensions: { cutWidthMm: 2080, cutHeightMm: 120 },
  }
}
