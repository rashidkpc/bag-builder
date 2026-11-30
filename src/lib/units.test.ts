import { describe, expect, it } from 'vitest'
import {
  formatLength,
  inputLengthValue,
  parseInputLength,
} from './units'

describe('units', () => {
  it('rounds metric lengths to full millimetres', () => {
    expect(formatLength(499.6, 'metric')).toBe('500 mm')
    expect(inputLengthValue(499.6, 'metric')).toBe('500')
  })

  it('formats imperial lengths to the nearest 1/16 in', () => {
    expect(formatLength(25.4, 'imperial')).toBe('1 in')
    expect(formatLength(12.7, 'imperial')).toBe('1/2 in')
    expect(formatLength(3.175, 'imperial')).toBe('1/8 in')
    expect(formatLength(50.8, 'imperial')).toBe('2 in')
    expect(formatLength(500, 'imperial')).toBe('19 11/16 in')
    expect(formatLength(1524, 'imperial')).toBe('60 in')
  })

  it('converts imperial input values back to millimetres', () => {
    expect(inputLengthValue(25.4, 'imperial')).toBe('1')
    expect(inputLengthValue(500, 'imperial')).toBe('19.6875')
    expect(parseInputLength('19.6875', 'imperial')).toBeCloseTo(500.0625, 6)
  })
})
