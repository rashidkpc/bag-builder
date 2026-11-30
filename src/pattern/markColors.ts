import { HYDRATION_PORT_COLOR } from '../patternColors'
import type { PatternMarkSource } from './types'

export const PLACEMENT_COLORS: Record<'velcro' | 'lace', string> = {
  velcro: '#a21caf',
  lace: '#ea580c',
}

export const NOTCH_COLORS: Record<PatternMarkSource, string> = {
  outline: '#1f2937',
  zipper: '#7c3aed',
  garage: '#0d9488',
  split: '#16a34a',
  velcro: '#a21caf',
  lace: '#ea580c',
  'hydration-port': HYDRATION_PORT_COLOR,
  'strip-end': '#475467',
}
