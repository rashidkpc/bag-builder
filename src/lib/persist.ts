import { del, get, set } from 'idb-keyval'
import {
  DEFAULT_THICKNESS_MM,
  DEFAULT_VELCRO_WIDTH_MM,
  referenceLineFromCalibration,
} from '../model'
import type { ImageInfo, StoredProject } from '../model'

const PROJECT_KEY = 'framebag:project:v1'
const IMAGE_KEY = 'framebag:image:v1'

/**
 * Read and normalise a stored project from either localStorage or an imported
 * backup. Keeps old saved projects working as the schema evolves.
 */
export function normalizeStoredProject(raw: unknown): StoredProject | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Partial<StoredProject> & {
    calibration?: { edge: number; lengthMm: number } | null
  }
  if (data.version !== 1 || !Array.isArray(data.polygon)) return null

  const features = Array.isArray(data.features)
    ? data.features.map((feature) => {
        const kind = (feature as { kind?: string }).kind
        return kind === 'panel-split'
          ? { ...feature, kind: 'split-piece' as const }
          : feature
      })
    : []
  const referenceLine =
    data.referenceLine !== undefined
      ? data.referenceLine
      : referenceLineFromCalibration(data.polygon, data.calibration)

  return {
    version: 1,
    bagType:
      data.bagType === 'top-tube' || data.bagType === 'frame'
        ? data.bagType
        : 'frame',
    polygon: data.polygon,
    referenceLine,
    thicknessMm:
      typeof data.thicknessMm === 'number' && data.thicknessMm > 0
        ? data.thicknessMm
        : DEFAULT_THICKNESS_MM,
    features,
    velcroWidthMm:
      typeof data.velcroWidthMm === 'number'
        ? data.velcroWidthMm
        : DEFAULT_VELCRO_WIDTH_MM,
    mirrorSplitsToFarSide: data.mirrorSplitsToFarSide === true,
    patternColors:
      data.patternColors && typeof data.patternColors === 'object'
        ? data.patternColors
        : {},
  }
}

export function saveProject(project: Omit<StoredProject, 'version'>): void {
  try {
    const data: StoredProject = { version: 1, ...project }
    localStorage.setItem(PROJECT_KEY, JSON.stringify(data))
  } catch {
    /* storage may be full or unavailable */
  }
}

export function loadProject(): StoredProject | null {
  try {
    const raw = localStorage.getItem(PROJECT_KEY)
    if (!raw) return null
    return normalizeStoredProject(JSON.parse(raw))
  } catch {
    return null
  }
}

export async function saveImage(image: ImageInfo): Promise<void> {
  try {
    await set(IMAGE_KEY, image)
  } catch {
    /* ignore */
  }
}

export async function loadImage(): Promise<ImageInfo | null> {
  try {
    return (await get<ImageInfo>(IMAGE_KEY)) ?? null
  } catch {
    return null
  }
}

export async function clearImage(): Promise<void> {
  try {
    await del(IMAGE_KEY)
  } catch {
    /* ignore */
  }
}

export async function clearStorage(): Promise<void> {
  try {
    localStorage.removeItem(PROJECT_KEY)
  } catch {
    /* ignore */
  }
  await clearImage()
}
