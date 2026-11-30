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
      const blob = buildPatternPdf(document, size)
      expect(blob.type).toBe('application/pdf')
      expect(blob.size).toBeGreaterThan(1000)
    }
  })
})
