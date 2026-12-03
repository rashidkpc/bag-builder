import { normalizeStoredProject } from './persist'
import type { ImageInfo, StoredProject } from '../model'

export const BACKUP_FORMAT = 'bag-builder-backup'
export const BACKUP_VERSION = 1

export interface ProjectBackup {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  project: StoredProject
  image: ImageInfo | null
}

export interface ParsedBackup {
  project: StoredProject
  image: ImageInfo | null
}

function normalizeImage(raw: unknown): ImageInfo | null {
  if (!raw || typeof raw !== 'object') return null
  const image = raw as Partial<ImageInfo>
  if (typeof image.src !== 'string' || !image.src.startsWith('data:image/')) {
    return null
  }
  const width = Number(image.width)
  const height = Number(image.height)
  if (!(width > 0) || !(height > 0)) return null
  return {
    src: image.src,
    width: Math.round(width),
    height: Math.round(height),
  }
}

/** Build the JSON payload written to a design backup file. */
export function createProjectBackup(
  project: StoredProject,
  image: ImageInfo | null,
): ProjectBackup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    project,
    image,
  }
}

/** Parse a design backup, also accepting a bare saved project for convenience. */
export function parseProjectBackup(text: string): ParsedBackup {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('That file is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('That file does not look like a design backup.')
  }

  const data = parsed as {
    format?: unknown
    project?: unknown
    image?: unknown
  }
  const projectSource =
    data.format === BACKUP_FORMAT ? data.project : (data.project ?? parsed)
  const project = normalizeStoredProject(projectSource)
  if (!project) {
    throw new Error('That backup does not contain a valid bag design.')
  }

  let image: ImageInfo | null = null
  if (data.image != null) {
    image = normalizeImage(data.image)
    if (!image) {
      throw new Error('The backup image could not be read.')
    }
  }

  return { project, image }
}

/** Suggested download name for a design backup. */
export function backupFileName(
  bagType: StoredProject['bagType'],
  now = new Date(),
): string {
  const date = now.toISOString().slice(0, 10)
  const type = bagType === 'top-tube' ? 'top-tube-bag' : 'frame-bag'
  return `${type}-design-${date}.json`
}
