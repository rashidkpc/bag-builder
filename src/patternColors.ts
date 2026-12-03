import type { BagFeature, FeatureKind } from './model'
import { splitCellOwner } from './geometry/pieces'
import { FEATURE_LABELS } from './featureLabels'

export const PANEL_KEY = 'panel'
export const UPPER_KEY = 'upper'
export const ZIPPER_KEY = 'zipper'

export const DEFAULT_COLORS: Record<string, string> = {
  [PANEL_KEY]: '#2f6fed',
  [UPPER_KEY]: '#d97706',
  [ZIPPER_KEY]: '#111827',
  'perimeter-zipper': '#111827',
  'perimeter-zipper-garage': '#0d9488',
  'perimeter-zipper-pull': '#b45309',
  'zipper-garage': '#0d9488',
  'split-piece': '#16a34a',
  'velcro-strap': '#7c3aed',
  'lace-on': '#ea580c',
}

/** Hydration ports are markers, not colourable pieces; use a fixed high-contrast tone. */
export const HYDRATION_PORT_COLOR = '#0284c7'

export function defaultColorForKind(kind: FeatureKind): string {
  return DEFAULT_COLORS[kind] ?? '#6b7280'
}

/**
 * Colour key for the lace cord of a lace-on feature. The tabs use the feature
 * id itself, so the two can be coloured independently.
 */
export function laceCordColorKey(featureId: string): string {
  return `${featureId}:lace`
}

/** Resolve the colour shown for any leaf piece or feature colour key. */
export function patternColorFor(
  key: string,
  features: BagFeature[],
  colors: Record<string, string>,
): string {
  if (colors[key]) return colors[key]
  if (key === PANEL_KEY || key === UPPER_KEY || key === ZIPPER_KEY) {
    return DEFAULT_COLORS[key]
  }

  const ownerId = splitCellOwner(key)
  if (ownerId) {
    const owner = features.find((feature) => feature.id === ownerId)
    return (
      colors[ownerId] ??
      (owner ? defaultColorForKind(owner.kind) : DEFAULT_COLORS['split-piece'])
    )
  }

  const laceFeature = features.find(
    (feature) => feature.kind === 'lace-on' && laceCordColorKey(feature.id) === key,
  )
  if (laceFeature) {
    return colors[laceFeature.id] ?? defaultColorForKind('lace-on')
  }

  const feature = features.find((item) => item.id === key)
  if (!feature) return DEFAULT_COLORS[PANEL_KEY]
  if (feature.kind === 'zipper') {
    return colors[ZIPPER_KEY] ?? DEFAULT_COLORS[ZIPPER_KEY]
  }
  return defaultColorForKind(feature.kind)
}

/** Readable name for a leaf piece or feature colour key. */
export function patternColorLabel(key: string, features: BagFeature[]): string {
  if (key === PANEL_KEY) return 'Side panel'
  if (key === UPPER_KEY) return 'Upper strip'
  if (key === ZIPPER_KEY) return 'Zipper'

  const ownerId = splitCellOwner(key)
  if (ownerId) {
    const owner = features.find((feature) => feature.id === ownerId)
    return owner ? FEATURE_LABELS[owner.kind] : 'Split piece'
  }

  const laceFeature = features.find(
    (feature) => feature.kind === 'lace-on' && laceCordColorKey(feature.id) === key,
  )
  if (laceFeature) return 'Lace'

  const feature = features.find((item) => item.id === key)
  if (!feature) return 'Item'
  return feature.kind === 'lace-on' ? 'Tabs' : FEATURE_LABELS[feature.kind]
}
