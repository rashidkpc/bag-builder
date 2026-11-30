import { HYDRATION_PORT_COLOR } from '../patternColors'
import { MARK_PREFIX } from './marks'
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

/** Diagram colours used by assembly material chips. */
export const MATERIAL_COLORS = {
  zipper: '#dc2626',
  velcro: PLACEMENT_COLORS.velcro,
  lace: PLACEMENT_COLORS.lace,
  foam: '#d97706',
} as const

/** Colour for a BOM/material chip, matched to the same item on the diagrams. */
export function materialColorForName(name: string): string | null {
  if (/^zipper$/i.test(name)) return MATERIAL_COLORS.zipper
  if (/^velcro/i.test(name)) return MATERIAL_COLORS.velcro
  if (/^lace/i.test(name)) return MATERIAL_COLORS.lace
  if (/^foam padding/i.test(name)) return MATERIAL_COLORS.foam
  return null
}

/** Colour used for a mark ID such as V1, L1 or H1 on diagrams and pills. */
export function markColorForId(id: string): string | null {
  const prefix = id.trim().charAt(0).toUpperCase()
  if (!prefix) return null
  const source = (
    Object.keys(MARK_PREFIX) as PatternMarkSource[]
  ).find((candidate) => MARK_PREFIX[candidate] === prefix)
  return source ? NOTCH_COLORS[source] : null
}
