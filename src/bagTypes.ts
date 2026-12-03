import {
  DEFAULT_VELCRO_WIDTH_MM,
  TOP_TUBE_DEFAULT_VELCRO_WIDTH_MM,
  type BagType,
  type FeatureKind,
} from './model'

/**
 * Everything that differs between bag types. The UI, store validation, pattern
 * builders and assembly guides read from this definition instead of treating
 * one bag as the default and hiding pieces of it for the other.
 */
export interface BagTypeDefinition {
  id: BagType
  /** Short name used in labels and the intro cards. */
  label: string
  appTitle: string
  tagline: string
  description: string
  /** Feature kinds that exist for this bag. */
  featureKinds: FeatureKind[]
  /** Feature kinds that must be present before a pattern can be generated. */
  requiredFeatureKinds: FeatureKind[]
  /** Feature kinds that can attach the bag to the bike. */
  attachmentFeatureKinds: FeatureKind[]
  defaultVelcroWidthMm: number
}

export const BAG_TYPES: Record<BagType, BagTypeDefinition> = {
  frame: {
    id: 'frame',
    label: 'Frame bag',
    appTitle: 'Frame Bag Generator',
    tagline:
      'Design your own frame bag. Get a printable pattern and a customized assembly guide',
    description:
      'Fills the front triangle. Side-panel zipper, padded perimeter strip, hydration port, and velcro or lace-on attachment.',
    featureKinds: [
      'zipper',
      'zipper-garage',
      'split-piece',
      'hydration-port',
      'velcro-strap',
      'lace-on',
    ],
    requiredFeatureKinds: ['zipper', 'hydration-port'],
    attachmentFeatureKinds: ['velcro-strap', 'lace-on'],
    defaultVelcroWidthMm: DEFAULT_VELCRO_WIDTH_MM,
  },
  'top-tube': {
    id: 'top-tube',
    label: 'Top tube bag',
    appTitle: 'Top Tube Bag Generator',
    tagline:
      'Design your own top tube bag. Get a printable pattern and a customized assembly guide',
    description:
      'Sits along the top tube. Perimeter zipper, a multi-piece gusset, and velcro attachment.',
    featureKinds: [
      'perimeter-zipper',
      'perimeter-zipper-garage',
      'perimeter-zipper-pull',
      'velcro-strap',
    ],
    requiredFeatureKinds: ['perimeter-zipper'],
    attachmentFeatureKinds: ['velcro-strap'],
    defaultVelcroWidthMm: TOP_TUBE_DEFAULT_VELCRO_WIDTH_MM,
  },
}

export const BAG_TYPE_ORDER: BagType[] = ['frame', 'top-tube']

export function bagTypeDefinition(type: BagType | null | undefined): BagTypeDefinition {
  return BAG_TYPES[type ?? 'frame']
}

export function featureExistsForBag(
  type: BagType | null | undefined,
  kind: FeatureKind,
): boolean {
  return bagTypeDefinition(type).featureKinds.includes(kind)
}
