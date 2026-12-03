import type { FeatureKind } from './model'

export const FEATURE_LABELS: Record<FeatureKind, string> = {
  zipper: 'Zipper',
  'perimeter-zipper': 'Zipper',
  'perimeter-zipper-garage': 'Zipper garage',
  'perimeter-zipper-pull': 'Pull tab',
  'zipper-garage': 'Zipper garage',
  'split-piece': 'Split piece',
  'velcro-strap': 'Velcro strap',
  'lace-on': 'Lace-on tabs',
  'hydration-port': 'Hydration port',
}
