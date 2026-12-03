import type { StoredProject } from './model'
import { referenceLinePx } from './model'
import type { Pt } from './geometry/types'

/**
 * The example polygon was traced against the app's 2400 px-wide resize of the
 * 3933×2949 original photo. The bundled sample image is smaller, so the project
 * points are scaled onto the loaded image before hydrating.
 */
export const EXAMPLE_IMAGE_SIZE = { width: 2400, height: 1799 }

export function scaleExampleProject(
  project: StoredProject,
  actualSize: { width: number; height: number },
  recordedSize = EXAMPLE_IMAGE_SIZE,
): StoredProject {
  const sx = actualSize.width / recordedSize.width
  const sy = actualSize.height / recordedSize.height
  if (Math.abs(sx - 1) < 1e-9 && Math.abs(sy - 1) < 1e-9) return project

  const scalePoint = (point: Pt): Pt => ({
    x: point.x * sx,
    y: point.y * sy,
  })

  return {
    ...project,
    polygon: project.polygon.map(scalePoint),
    referenceLine: project.referenceLine
      ? {
          ...project.referenceLine,
          a: scalePoint(project.referenceLine.a),
          b: scalePoint(project.referenceLine.b),
        }
      : project.referenceLine,
    confirmedMeasurements: project.confirmedMeasurements
      ? {
          ...project.confirmedMeasurements,
          referenceLengthPx: referenceLinePx(
            project.referenceLine
              ? {
                  ...project.referenceLine,
                  a: scalePoint(project.referenceLine.a),
                  b: scalePoint(project.referenceLine.b),
                }
              : null,
          ),
        }
      : project.confirmedMeasurements,
    features: project.features.map((feature) => ({
      ...feature,
      points: feature.points.map(scalePoint),
    })),
  }
}

/** A complete example bag, loaded from the fresh-state "See an example" action. */
export const EXAMPLE_PROJECT: StoredProject = {
  version: 1,
  polygon: [
    { x: 729.6659482758621, y: 452.39224137931035 },
    { x: 1564.3561422413793, y: 378.03879310344826 },
    { x: 1611.942349137931, y: 522.5511853448276 },
    { x: 1454.2564655172414, y: 696.9100215517242 },
    { x: 1252.5808189655172, y: 632.6993534482758 },
    { x: 786.6756465517242, y: 632.8933189655172 },
  ],
  referenceLine: {
    a: { x: 729.6659482758621, y: 452.39224137931035 },
    b: { x: 1564.3561422413793, y: 378.03879310344826 },
    lengthMm: 575,
  },
  thicknessMm: 40,
  features: [
    {
      id: 'feature-mx3hzbo1-dmr5yywe',
      kind: 'zipper',
      points: [],
      insetMm: 25.4,
      widthMm: 33.3,
      endFabricMm: 15,
    },
    {
      id: 'feature-mx3hzjzy-wgb73s14',
      kind: 'hydration-port',
      points: [{ x: 1591.395386438353, y: 460.15304675257954 }],
    },
    {
      id: 'feature-mx3hzofw-3v6m1s1g',
      kind: 'lace-on',
      points: [{ x: 1147.0110452586207, y: 415.2155172413793 }],
    },
    {
      id: 'feature-mx3hzw05-yd4z17oe',
      kind: 'velcro-strap',
      points: [{ x: 1504.6491040716287, y: 641.189105956811 }],
      widthMm: 50.8,
    },
    {
      id: 'feature-mx3i02qj-uh1tfy6z',
      kind: 'velcro-strap',
      points: [{ x: 765.9443272520158, y: 567.254917315434 }],
      widthMm: 50.8,
    },
    {
      id: 'feature-mx3i0qwt-9rzr93w9',
      kind: 'zipper-garage',
      points: [
        { x: 1423.3633053750307, y: 390.5983076143402 },
        { x: 1574.6593038516096, y: 563.7763618610029 },
      ],
    },
  ],
  velcroWidthMm: 50.8,
  mirrorSplitsToFarSide: false,
  patternColors: {
    panel: '#000000',
    'feature-mx3i0qwt-9rzr93w9': '#666100',
    upper: '#38571a',
    'feature-mx3hzofw-3v6m1s1g': '#000000',
    'feature-mx3i02qj-uh1tfy6z': '#000000',
    'feature-mx3hzw05-yd4z17oe': '#000000',
  },
  confirmedMeasurements: {
    referenceLengthMm: 575,
    referenceLengthPx: 837.9953193023837,
    thicknessMm: 40,
  },
}
