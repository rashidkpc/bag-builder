export function round1(v: number): number {
  return Math.round(v * 10) / 10
}

export function fmtMm(v: number, digits = 0): string {
  if (!Number.isFinite(v)) return '—'
  return `${v.toFixed(digits)} mm`
}

export function fmtVolume(liters: number): string {
  if (!Number.isFinite(liters)) return '—'
  return `${liters.toFixed(2)} L`
}
