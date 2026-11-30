import { describe, expect, it } from 'vitest'
import {
  EXAMPLE_IMAGE_SIZE,
  EXAMPLE_PROJECT,
  scaleExampleProject,
} from './exampleProject'

describe('scaleExampleProject', () => {
  it('scales the traced polygon and feature points onto the loaded image', () => {
    const actual = { width: 2048, height: 1535 }
    const sx = actual.width / EXAMPLE_IMAGE_SIZE.width
    const sy = actual.height / EXAMPLE_IMAGE_SIZE.height
    const scaled = scaleExampleProject(EXAMPLE_PROJECT, actual)
    const first = EXAMPLE_PROJECT.polygon[0]

    expect(scaled.polygon).toHaveLength(EXAMPLE_PROJECT.polygon.length)
    expect(scaled.polygon[0].x).toBeCloseTo(first.x * sx, 9)
    expect(scaled.polygon[0].y).toBeCloseTo(first.y * sy, 9)

    const originalVelcro = EXAMPLE_PROJECT.features.find(
      (feature) => feature.kind === 'velcro-strap',
    )!
    const scaledVelcro = scaled.features.find(
      (feature) => feature.kind === 'velcro-strap',
    )!
    expect(scaledVelcro.points[0].x).toBeCloseTo(
      originalVelcro.points[0].x * sx,
      9,
    )
    expect(scaledVelcro.points[0].y).toBeCloseTo(
      originalVelcro.points[0].y * sy,
      9,
    )

    // The source state is not mutated.
    expect(EXAMPLE_PROJECT.polygon[0].x).toBe(first.x)
  })

  it('returns the project unchanged at the recorded size', () => {
    expect(scaleExampleProject(EXAMPLE_PROJECT, EXAMPLE_IMAGE_SIZE)).toBe(
      EXAMPLE_PROJECT,
    )
  })
})
