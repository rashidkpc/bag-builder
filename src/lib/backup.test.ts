import { describe, expect, it } from 'vitest'
import {
  backupFileName,
  createProjectBackup,
  parseProjectBackup,
} from './backup'
import type { ImageInfo, StoredProject } from '../model'

const project: StoredProject = {
  version: 1,
  bagType: 'frame',
  polygon: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ],
  referenceLine: {
    a: { x: 0, y: 0 },
    b: { x: 100, y: 0 },
    lengthMm: 500,
  },
  thicknessMm: 40,
  features: [],
  velcroWidthMm: 50.8,
  mirrorSplitsToFarSide: false,
  patternColors: { panel: '#123456' },
}

const image: ImageInfo = {
  src: 'data:image/png;base64,AAAA',
  width: 100,
  height: 80,
}

describe('project backups', () => {
  it('round-trips a design and its photo', () => {
    const text = JSON.stringify(createProjectBackup(project, image))
    const parsed = parseProjectBackup(text)
    expect(parsed.project).toEqual(project)
    expect(parsed.image).toEqual(image)
  })

  it('accepts a bare saved project without a backup envelope', () => {
    const parsed = parseProjectBackup(JSON.stringify(project))
    expect(parsed.project).toEqual(project)
    expect(parsed.image).toBeNull()
  })

  it('normalises missing optional values', () => {
    const parsed = parseProjectBackup(
      JSON.stringify({
        format: 'bag-builder-backup',
        version: 1,
        project: {
          version: 1,
          polygon: project.polygon,
          referenceLine: project.referenceLine,
        },
      }),
    )
    expect(parsed.project.bagType).toBe('frame')
    expect(parsed.project.thicknessMm).toBeGreaterThan(0)
    expect(parsed.project.features).toEqual([])
    expect(parsed.project.velcroWidthMm).toBeGreaterThan(0)
  })

  it('rejects invalid JSON and invalid designs', () => {
    expect(() => parseProjectBackup('{')).toThrow(/valid JSON/i)
    expect(() => parseProjectBackup('{"hello":true}')).toThrow(/valid bag design/i)
  })

  it('rejects an unreadable backup image', () => {
    const backup = createProjectBackup(project, {
      src: 'https://example.com/photo.jpg',
      width: 100,
      height: 80,
    })
    expect(() => parseProjectBackup(JSON.stringify(backup))).toThrow(
      /image could not be read/i,
    )
  })

  it('builds a readable download filename', () => {
    expect(backupFileName('top-tube', new Date('2026-12-03T00:00:00Z'))).toBe(
      'top-tube-bag-design-2026-12-03.json',
    )
    expect(backupFileName(undefined, new Date('2026-12-03T00:00:00Z'))).toBe(
      'frame-bag-design-2026-12-03.json',
    )
  })
})
