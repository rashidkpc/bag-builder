import { del, get, set } from 'idb-keyval'
import { DEFAULT_VELCRO_WIDTH_MM } from '../model'
import {
  referenceLineFromCalibration,
  referenceLinePx,
} from '../model'
import type { ConfirmedMeasurements, ImageInfo, StoredProject } from '../model'

const PROJECT_KEY = 'framebag:project:v1'
const IMAGE_KEY = 'framebag:image:v1'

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
    const data = JSON.parse(raw) as StoredProject
    if (!data || data.version !== 1 || !Array.isArray(data.polygon)) return null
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
    const savedConfirmed = data.confirmedMeasurements as
      | (ConfirmedMeasurements & { edge?: number; lengthMm?: number })
      | null
      | undefined
    let confirmedMeasurements: ConfirmedMeasurements | null =
      savedConfirmed ?? null
    if (
      savedConfirmed &&
      savedConfirmed.referenceLengthPx === undefined &&
      referenceLine
    ) {
      confirmedMeasurements = {
        referenceLengthMm: referenceLine.lengthMm,
        referenceLengthPx: referenceLinePx(referenceLine),
        thicknessMm: savedConfirmed.thicknessMm,
      }
    }
    return {
      ...data,
      bagType:
        data.bagType === 'top-tube' || data.bagType === 'frame'
          ? data.bagType
          : 'frame',
      referenceLine,
      confirmedMeasurements,
      features,
      velcroWidthMm:
        typeof data.velcroWidthMm === 'number' ? data.velcroWidthMm : DEFAULT_VELCRO_WIDTH_MM,
      mirrorSplitsToFarSide: data.mirrorSplitsToFarSide === true,
      patternColors:
        data.patternColors && typeof data.patternColors === 'object' ? data.patternColors : {},
    }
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

export async function clearStorage(): Promise<void> {
  try {
    localStorage.removeItem(PROJECT_KEY)
  } catch {
    /* ignore */
  }
  try {
    await del(IMAGE_KEY)
  } catch {
    /* ignore */
  }
}
