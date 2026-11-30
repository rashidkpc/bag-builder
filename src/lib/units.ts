export type UnitSystem = 'metric' | 'imperial'

export const MM_PER_INCH = 25.4
export const UNITS_STORAGE_KEY = 'framebag:units:v1'

export function unitLabel(units: UnitSystem): 'mm' | 'in' {
  return units === 'metric' ? 'mm' : 'in'
}

export function unitName(units: UnitSystem): 'millimetres' | 'inches' {
  return units === 'metric' ? 'millimetres' : 'inches'
}

/** Round an imperial value to the nearest 1/16 in. */
export function roundToSixteenthInches(mm: number): number {
  return Math.round((mm / MM_PER_INCH) * 16) / 16
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

/** Format a length as a fraction rounded to the nearest 1/16 in. */
export function formatInches(mm: number): string {
  const totalSixteenths = Math.round((mm / MM_PER_INCH) * 16)
  const negative = totalSixteenths < 0
  const abs = Math.abs(totalSixteenths)
  const whole = Math.floor(abs / 16)
  const remainder = abs % 16
  let fraction = ''
  if (remainder > 0) {
    const divisor = gcd(remainder, 16)
    fraction = `${remainder / divisor}/${16 / divisor}`
  }
  const value = [whole > 0 ? String(whole) : '', fraction]
    .filter(Boolean)
    .join(' ')
  return `${negative ? '-' : ''}${value || '0'} in`
}

export function formatLength(mm: number, units: UnitSystem): string {
  return units === 'metric' ? `${Math.round(mm)} mm` : formatInches(mm)
}

/** Value to show inside a length input. */
export function inputLengthValue(mm: number, units: UnitSystem): string {
  if (units === 'metric') return String(Math.round(mm))
  return String(roundToSixteenthInches(mm))
}

/** Convert a length input back to millimetres. */
export function parseInputLength(value: string, units: UnitSystem): number {
  const parsed = Number.parseFloat(value.replace(',', '.'))
  if (!Number.isFinite(parsed)) return Number.NaN
  return units === 'metric' ? parsed : parsed * MM_PER_INCH
}

export function inputStep(units: UnitSystem): number {
  return units === 'metric' ? 1 : 1 / 16
}
