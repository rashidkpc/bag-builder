import { describe, expect, it } from 'vitest'
import { withAlpha } from './color'

describe('withAlpha', () => {
  it('converts 6-digit hex', () => {
    expect(withAlpha('#2f6fed', 0.5)).toBe('rgba(47, 111, 237, 0.5)')
  })

  it('expands 3-digit hex', () => {
    expect(withAlpha('#fff', 0.2)).toBe('rgba(255, 255, 255, 0.2)')
  })

  it('falls back on invalid input', () => {
    expect(withAlpha('nope', 0.4)).toBe('rgba(0, 0, 0, 0.4)')
  })
})
