import { beforeEach, describe, expect, it } from 'vitest'
import { FEATURE_FLAGS } from '../featureFlags'
import {
  ZIPPER_END_FABRIC_MM,
  ZIPPER_INSET_MM,
  ZIPPER_WIDTH_MM,
} from '../geometry/zipper'
import { laceCordColorKey } from '../patternColors'
import { DEFAULT_THICKNESS_MM, useProjectStore } from './project'

function reset() {
  FEATURE_FLAGS.splits = false
  useProjectStore.getState().reset()
}

const store = () => useProjectStore.getState()

function seedTriangle() {
  store().addVertex({ x: 0, y: 0 })
  store().addVertex({ x: 10, y: 0 })
  store().addVertex({ x: 10, y: 10 })
}

const completeReference = {
  a: { x: 0, y: 0 },
  b: { x: 10, y: 0 },
  lengthMm: 500,
}

function continueWithBody() {
  store().setReferenceLine(completeReference)
  store().continueToBody()
}

describe('polygon undo / redo', () => {
  beforeEach(reset)

  it('undoes and redoes accidental clicks (added vertices)', () => {
    store().addVertex({ x: 0, y: 0 })
    store().addVertex({ x: 10, y: 0 })
    expect(store().polygon).toHaveLength(2)

    store().undo()
    expect(store().polygon).toHaveLength(1)
    store().undo()
    expect(store().polygon).toHaveLength(0)

    store().redo()
    expect(store().polygon).toHaveLength(1)
    store().redo()
    expect(store().polygon).toHaveLength(2)
  })

  it('restores the exact previous vertex positions after a drag', () => {
    store().addVertex({ x: 0, y: 0 })
    store().addVertex({ x: 10, y: 0 })
    const pastBefore = store().past.length

    store().beginBatch()
    store().moveVertex(0, { x: 2, y: 2 })
    store().moveVertex(0, { x: 5, y: 5 })
    store().endBatch()

    expect(store().past).toHaveLength(pastBefore + 1)
    expect(store().polygon[0]).toEqual({ x: 5, y: 5 })
    store().undo()
    expect(store().polygon[0]).toEqual({ x: 0, y: 0 })
  })

  it('does not record a snapshot when a drag did not change anything', () => {
    store().addVertex({ x: 0, y: 0 })
    const pastBefore = store().past.length
    store().beginBatch()
    store().moveVertex(0, { x: 0, y: 0 })
    store().endBatch()
    expect(store().past).toHaveLength(pastBefore)
  })

  it('undoes a deleted vertex', () => {
    seedTriangle()
    store().removeVertex(1)
    expect(store().polygon).toHaveLength(2)
    store().undo()
    expect(store().polygon).toHaveLength(3)
  })

  it('inserts a vertex into an existing edge, undoing back to the original', () => {
    seedTriangle()
    store().insertVertex(1, { x: 5, y: 0 })
    expect(store().polygon.map((p) => `${p.x},${p.y}`)).toEqual([
      '0,0',
      '5,0',
      '10,0',
      '10,10',
    ])
    store().undo()
    expect(store().polygon).toHaveLength(3)
  })

  it('leaves the independent reference line untouched when inserting a vertex', () => {
    seedTriangle()
    const line = { a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, lengthMm: 100 }
    store().setReferenceLine(line)
    store().insertVertex(1, { x: 5, y: 0 })
    expect(store().referenceLine).toEqual(line)
  })

  it('restores the reference line together with the polygon on undo', () => {
    seedTriangle()
    const line = { a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, lengthMm: 500 }
    store().setReferenceLine(line)
    store().addVertex({ x: 0, y: 20 })
    store().undo()
    expect(store().polygon).toHaveLength(3)
    expect(store().referenceLine).toEqual(line)
  })

  it('clears the redo stack after a new edit', () => {
    store().addVertex({ x: 0, y: 0 })
    store().addVertex({ x: 10, y: 0 })
    store().undo()
    expect(store().future).toHaveLength(1)
    store().addVertex({ x: 20, y: 0 })
    expect(store().future).toHaveLength(0)
  })

  it('resets history when a new image is loaded', () => {
    store().addVertex({ x: 0, y: 0 })
    expect(store().past).toHaveLength(1)
    store().setImage({ src: 'x', width: 10, height: 10 })
    expect(store().past).toHaveLength(0)
    expect(store().polygon).toHaveLength(0)
  })
})

describe('features', () => {
  beforeEach(reset)

  it('creates a zipper garage from two points', () => {
    seedTriangle()
    store().startFeature('zipper-garage')
    store().addFeaturePoint({ x: 0, y: 0 })
    expect(store().pendingFeature?.points).toHaveLength(1)
    expect(store().features).toHaveLength(0)

    store().addFeaturePoint({ x: 10, y: 0 })
    expect(store().pendingFeature).toBeNull()
    expect(store().features).toHaveLength(1)
    expect(store().features[0].kind).toBe('zipper-garage')
    expect(store().features[0].points).toHaveLength(2)
  })

  it('creates a velcro strap from a single point with the default width', () => {
    seedTriangle()
    store().setVelcroWidth(40)
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    expect(store().pendingFeature).toBeNull()
    expect(store().features).toHaveLength(1)
    expect(store().features[0].kind).toBe('velcro-strap')
    expect(store().features[0].points).toHaveLength(1)
    expect(store().features[0].widthMm).toBe(40)
  })

  it('adds one zipper at the default inset', () => {
    seedTriangle()
    store().addZipper()
    expect(store().features).toHaveLength(1)
    const zipper = store().features[0]
    expect(zipper.kind).toBe('zipper')
    expect(zipper.insetMm).toBeCloseTo(ZIPPER_INSET_MM, 6)
    expect(zipper.widthMm).toBeCloseTo(ZIPPER_WIDTH_MM, 6)
    expect(zipper.endFabricMm).toBeCloseTo(ZIPPER_END_FABRIC_MM, 6)
    expect(zipper.points).toHaveLength(0)

    // A second zipper is not added.
    store().addZipper()
    expect(store().features).toHaveLength(1)
  })

  it('moves the zipper to a new inset and clamps it positive', () => {
    seedTriangle()
    store().addZipper()
    const id = store().features[0].id

    store().setZipperInset(id, 42)
    expect(store().features[0].insetMm).toBe(42)

    store().setZipperInset(id, -10)
    expect(store().features[0].insetMm).toBe(1)
  })

  it('changes the zipper width and clamps it positive', () => {
    seedTriangle()
    store().addZipper()
    const id = store().features[0].id

    store().setZipperWidth(id, 25.4)
    expect(store().features[0].widthMm).toBeCloseTo(25.4, 6)

    store().setZipperWidth(id, 0)
    expect(store().features[0].widthMm).toBe(1)
  })

  it('changes the zipper end fabric and clamps it non-negative', () => {
    seedTriangle()
    store().addZipper()
    const id = store().features[0].id

    store().setZipperEndFabric(id, 22.5)
    expect(store().features[0].endFabricMm).toBeCloseTo(22.5, 6)

    store().setZipperEndFabric(id, -4)
    expect(store().features[0].endFabricMm).toBe(0)
  })

  it('ignores startFeature for the directly-added zipper', () => {
    seedTriangle()
    store().startFeature('zipper')
    expect(store().pendingFeature).toBeNull()
  })

  it('allows only one hydration port and reopens its editor', () => {
    seedTriangle()
    store().startFeature('hydration-port')
    store().addFeaturePoint({ x: 50, y: 0 })

    expect(
      store().features.filter((feature) => feature.kind === 'hydration-port'),
    ).toHaveLength(1)
    const id = store().features[0].id
    expect(store().editingTarget).toEqual({ kind: 'feature', id })

    store().startFeature('hydration-port')
    expect(store().pendingFeature).toBeNull()
    expect(store().editingTarget).toEqual({ kind: 'feature', id })
    expect(store().features).toHaveLength(1)
  })

  it('allows only one zipper garage and reopens its editor', () => {
    seedTriangle()
    store().startFeature('zipper-garage')
    store().addFeaturePoint({ x: 0, y: 0 })
    store().addFeaturePoint({ x: 10, y: 0 })

    expect(
      store().features.filter((feature) => feature.kind === 'zipper-garage'),
    ).toHaveLength(1)
    const id = store().features[0].id
    expect(store().editingTarget).toEqual({ kind: 'feature', id })

    store().startFeature('zipper-garage')
    expect(store().pendingFeature).toBeNull()
    expect(store().editingTarget).toEqual({ kind: 'feature', id })
    expect(store().features).toHaveLength(1)
  })

  it('keeps only the first single-instance feature when hydrating', () => {
    store().hydrate({
      features: [
        { id: 'garage-1', kind: 'zipper-garage', points: [] },
        { id: 'garage-2', kind: 'zipper-garage', points: [] },
        { id: 'hydration-1', kind: 'hydration-port', points: [] },
        { id: 'hydration-2', kind: 'hydration-port', points: [] },
        { id: 'velcro-1', kind: 'velcro-strap', points: [] },
      ],
    })

    expect(store().features.map((feature) => feature.id)).toEqual([
      'garage-1',
      'hydration-1',
      'velcro-1',
    ])
  })

  it('stores each velcro strap width independently of the default', () => {
    seedTriangle()
    store().setVelcroWidth(50)
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 5, y: 0 })

    expect(store().features).toHaveLength(2)
    const [first, second] = store().features
    expect(first.widthMm).toBe(50)
    expect(second.widthMm).toBe(50)

    store().setFeatureWidth(first.id, 25)
    expect(store().features[0].widthMm).toBe(25)
    expect(store().features[1].widthMm).toBe(50)
  })

  it('opens the editor for a newly added feature and closes it on stop', () => {
    seedTriangle()
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    const id = store().features[0].id
    expect(store().editingTarget).toEqual({ kind: 'feature', id })

    store().stopEdit()
    expect(store().editingTarget).toBeNull()

    store().startEdit(id)
    expect(store().editingTarget).toEqual({ kind: 'feature', id })
  })

  it('moves an existing feature by re-placing its anchor point', () => {
    seedTriangle()
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    const id = store().features[0].id
    store().setFeatureWidth(id, 30)

    store().startFeatureEdit(id)
    expect(store().pendingFeature?.editId).toBe(id)
    store().addFeaturePoint({ x: 7, y: 0 })

    expect(store().features).toHaveLength(1)
    expect(store().features[0].id).toBe(id)
    expect(store().features[0].points).toEqual([{ x: 7, y: 0 }])
    expect(store().features[0].widthMm).toBe(30)
    expect(store().pendingFeature).toBeNull()
    expect(store().editingTarget).toEqual({ kind: 'feature', id })
  })

  it('keeps the editor open when a re-place is cancelled', () => {
    seedTriangle()
    store().startFeature('zipper-garage')
    store().addFeaturePoint({ x: 0, y: 0 })
    store().addFeaturePoint({ x: 10, y: 0 })
    const id = store().features[0].id

    store().startFeatureEdit(id)
    store().addFeaturePoint({ x: 0, y: 0 })
    store().cancelFeature()

    expect(store().pendingFeature).toBeNull()
    expect(store().editingTarget).toEqual({ kind: 'feature', id })
    expect(store().features).toHaveLength(1)
    expect(store().features[0].points).toHaveLength(2)
  })

  it('opens the zipper editor when adding the zipper', () => {
    seedTriangle()
    store().addZipper()
    const id = store().features[0].id
    expect(store().editingTarget).toEqual({ kind: 'feature', id })
  })

  it('clears the editor when the feature is removed', () => {
    seedTriangle()
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    const id = store().features[0].id
    store().removeFeature(id)
    expect(store().editingTarget).toBeNull()
  })

  it('closes the editor when starting a new feature', () => {
    seedTriangle()
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    expect(store().editingTarget).not.toBeNull()

    store().startFeature('lace-on')
    expect(store().editingTarget).toBeNull()
  })

  it('does not start a split piece while splits are disabled', () => {
    seedTriangle()
    store().startFeature('split-piece')
    expect(store().pendingFeature).toBeNull()
    expect(store().features).toHaveLength(0)
  })

  it('creates a split piece from two points and stores its new-side normal', () => {
    FEATURE_FLAGS.splits = true
    seedTriangle()
    store().startFeature('split-piece')
    store().addFeaturePoint({ x: 0, y: 0 })
    expect(store().pendingFeature?.points).toHaveLength(1)
    expect(store().features).toHaveLength(0)

    store().addFeaturePoint({ x: 10, y: 10 }, { newSideNormal: { x: -1, y: 0 } })
    expect(store().pendingFeature).toBeNull()
    expect(store().features).toHaveLength(1)
    expect(store().features[0].kind).toBe('split-piece')
    expect(store().features[0].points).toHaveLength(2)
    expect(store().features[0].newSideNormal).toEqual({ x: -1, y: 0 })
    FEATURE_FLAGS.splits = false
  })

  it('creates a lace-on from a single edge point', () => {
    seedTriangle()
    store().startFeature('lace-on')
    store().addFeaturePoint({ x: 5, y: 0 })
    expect(store().pendingFeature).toBeNull()
    expect(store().features).toHaveLength(1)
    expect(store().features[0].kind).toBe('lace-on')
    expect(store().features[0].points).toHaveLength(1)
  })

  it('can cancel a feature and remove an existing one', () => {
    seedTriangle()
    store().startFeature('zipper-garage')
    store().addFeaturePoint({ x: 0, y: 0 })
    store().cancelFeature()
    expect(store().pendingFeature).toBeNull()

    store().startFeature('zipper-garage')
    store().addFeaturePoint({ x: 0, y: 0 })
    store().addFeaturePoint({ x: 10, y: 0 })
    const id = store().features[0].id
    store().removeFeature(id)
    expect(store().features).toHaveLength(0)
  })

  it('stores pattern colours and drops them when the feature is removed', () => {
    seedTriangle()
    store().setPatternColor('panel', '#ff0000')
    expect(store().patternColors.panel).toBe('#ff0000')

    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    const id = store().features[0].id
    store().setPatternColor(id, '#00ff00')
    expect(store().patternColors[id]).toBe('#00ff00')

    store().removeFeature(id)
    expect(store().patternColors[id]).toBeUndefined()
  })

  it('drops a lace-on tab colour and its separate lace colour when removed', () => {
    seedTriangle()
    store().startFeature('lace-on')
    store().addFeaturePoint({ x: 0, y: 0 })
    const id = store().features[0].id
    const laceKey = laceCordColorKey(id)

    store().setPatternColor(id, '#111111')
    store().setPatternColor(laceKey, '#222222')
    expect(store().patternColors[id]).toBe('#111111')
    expect(store().patternColors[laceKey]).toBe('#222222')

    store().removeFeature(id)
    expect(store().patternColors[id]).toBeUndefined()
    expect(store().patternColors[laceKey]).toBeUndefined()
  })

  it('clears features when a new image is loaded', () => {
    seedTriangle()
    store().startFeature('zipper-garage')
    store().addFeaturePoint({ x: 0, y: 0 })
    store().addFeaturePoint({ x: 10, y: 0 })
    expect(store().features).toHaveLength(1)

    store().setImage({ src: 'x', width: 10, height: 10 })
    expect(store().features).toHaveLength(0)
    expect(store().pendingFeature).toBeNull()
  })
})

describe('document undo / redo', () => {
  beforeEach(reset)

  it('undoes and redoes thickness changes', () => {
    store().setThickness(30)
    expect(store().thicknessMm).toBe(30)
    store().undo()
    expect(store().thicknessMm).toBe(DEFAULT_THICKNESS_MM)
    store().redo()
    expect(store().thicknessMm).toBe(30)
  })

  it('undoes pattern colours, including per-feature colours', () => {
    seedTriangle()
    store().setPatternColor('panel', '#ff0000')
    expect(store().patternColors.panel).toBe('#ff0000')
    store().undo()
    expect(store().patternColors.panel).toBeUndefined()

    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    const id = store().features[0].id
    store().setPatternColor(id, '#00ff00')
    expect(store().patternColors[id]).toBe('#00ff00')

    store().undo()
    expect(store().patternColors[id]).toBeUndefined()
    expect(store().features).toHaveLength(1)
  })

  it('undoes per-strap width, zipper width and zipper inset changes', () => {
    seedTriangle()
    store().setVelcroWidth(40)
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    const strap = store().features[0]

    store().setFeatureWidth(strap.id, 25)
    expect(store().features[0].widthMm).toBe(25)
    store().undo()
    expect(store().features[0].widthMm).toBe(40)

    store().addZipper()
    const zipper = store().features.find((f) => f.kind === 'zipper')
    expect(zipper).toBeTruthy()
    if (!zipper) return

    store().setZipperInset(zipper.id, 10)
    expect(store().features.find((f) => f.id === zipper.id)?.insetMm).toBe(10)
    store().undo()
    expect(store().features.find((f) => f.id === zipper.id)?.insetMm).toBeCloseTo(
      ZIPPER_INSET_MM,
    )

    store().setZipperWidth(zipper.id, 20)
    expect(store().features.find((f) => f.id === zipper.id)?.widthMm).toBe(20)
    store().undo()
    expect(store().features.find((f) => f.id === zipper.id)?.widthMm).toBeCloseTo(
      ZIPPER_WIDTH_MM,
    )
  })

  it('toggles far-side split mirroring and undoes it', () => {
    seedTriangle()
    expect(store().mirrorSplitsToFarSide).toBe(false)

    store().setMirrorSplitsToFarSide(true)
    expect(store().mirrorSplitsToFarSide).toBe(true)

    store().undo()
    expect(store().mirrorSplitsToFarSide).toBe(false)
  })

  it('undoes adding, removing, and moving features', () => {
    seedTriangle()
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    expect(store().features).toHaveLength(1)
    const id = store().features[0].id

    store().removeFeature(id)
    expect(store().features).toHaveLength(0)
    store().undo()
    expect(store().features).toHaveLength(1)
    expect(store().features[0].id).toBe(id)

    store().startFeatureEdit(id)
    store().addFeaturePoint({ x: 5, y: 0 })
    expect(store().features[0].points[0]).toEqual({ x: 5, y: 0 })
    store().undo()
    expect(store().features[0].points[0]).toEqual({ x: 0, y: 0 })
  })

  it('coalesces rapid edits to the same control but not across controls', () => {
    store().setThickness(30)
    store().setThickness(40)
    store().setThickness(45)
    expect(store().past).toHaveLength(1)

    store().setVelcroWidth(40)
    expect(store().past).toHaveLength(2)

    store().undo()
    expect(store().velcroWidthMm).not.toBe(40)
    store().undo()
    expect(store().thicknessMm).toBe(DEFAULT_THICKNESS_MM)
  })

  it('clears transient editor/placement state on undo', () => {
    seedTriangle()
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    expect(store().editingTarget).toEqual({
      kind: 'feature',
      id: store().features[0].id,
    })

    store().undo()
    expect(store().features).toHaveLength(0)
    expect(store().editingTarget).toBeNull()
    expect(store().pendingFeature).toBeNull()

    store().redo()
    expect(store().features).toHaveLength(1)
    expect(store().pendingFeature).toBeNull()
  })

  it('keeps the editor open when undoing a property change', () => {
    seedTriangle()
    store().startFeature('velcro-strap')
    store().addFeaturePoint({ x: 0, y: 0 })
    const id = store().features[0].id

    store().setFeatureWidth(id, 25)
    expect(store().editingTarget).toEqual({ kind: 'feature', id })
    store().undo()
    expect(store().features[0].widthMm).not.toBe(25)
    expect(store().editingTarget).toEqual({ kind: 'feature', id })
  })
})

describe('body editor target', () => {
  beforeEach(reset)

  it('starts with the reference line and opens the body once it is measured', () => {
    store().setImage({ src: 'x', width: 10, height: 10 })
    expect(store().editingTarget).toEqual({ kind: 'reference' })

    store().setReferenceLine(completeReference)
    store().continueToBody()
    expect(store().editingTarget).toEqual({ kind: 'body' })

    seedTriangle()
    store().stopEdit()
    expect(store().editingTarget).toBeNull()

    store().clearPolygon()
    expect(store().editingTarget).toEqual({ kind: 'body' })
    expect(store().polygon).toHaveLength(0)
  })

  it('does not let the body editor open before the reference line is complete', () => {
    store().setImage({ src: 'x', width: 10, height: 10 })
    store().startEditBody()
    expect(store().editingTarget).toEqual({ kind: 'reference' })
  })

  it('does not open the body editor without an image', () => {
    store().addVertex({ x: 0, y: 0 })
    store().clearPolygon()
    expect(store().editingTarget).toBeNull()
  })

  it('stays open across undo and redo of body points', () => {
    store().setImage({ src: 'x', width: 10, height: 10 })
    continueWithBody()
    store().addVertex({ x: 0, y: 0 })
    expect(store().editingTarget).toEqual({ kind: 'body' })

    store().undo()
    expect(store().polygon).toHaveLength(0)
    expect(store().editingTarget).toEqual({ kind: 'body' })

    store().redo()
    expect(store().polygon).toHaveLength(1)
    expect(store().editingTarget).toEqual({ kind: 'body' })
  })

  it('opens for an incomplete hydrated outline but not a complete one', () => {
    store().hydrate({
      image: { src: 'x', width: 10, height: 10 },
      polygon: [{ x: 0, y: 0 }],
      referenceLine: completeReference,
      thicknessMm: 50,
      features: [],
      velcroWidthMm: 50.8,
      patternColors: {},
    })
    expect(store().editingTarget).toEqual({ kind: 'body' })

    store().hydrate({
      polygon: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
    })
    expect(store().editingTarget).toBeNull()
  })

  it('opens the reference line for an unmeasured hydrated project', () => {
    store().hydrate({
      image: { src: 'x', width: 10, height: 10 },
      polygon: [],
      referenceLine: null,
      thicknessMm: 50,
      features: [],
      velcroWidthMm: 50.8,
      patternColors: {},
    })
    expect(store().editingTarget).toEqual({ kind: 'reference' })
  })

  it('closes the body editor when a feature is added', () => {
    store().setImage({ src: 'x', width: 10, height: 10 })
    continueWithBody()
    seedTriangle()
    expect(store().editingTarget).toEqual({ kind: 'body' })

    store().startFeature('velcro-strap')
    expect(store().editingTarget).toBeNull()

    store().addFeaturePoint({ x: 0, y: 0 })
    expect(store().editingTarget?.kind).toBe('feature')
  })
})

describe('reference line', () => {
  beforeEach(reset)

  it('starts a new photo in reference mode and builds the line from two clicks', () => {
    store().setImage({ src: 'x', width: 10, height: 10 })
    expect(store().editingTarget).toEqual({ kind: 'reference' })

    store().setPendingReferencePoint({ x: 0, y: 0 })
    store().setReferenceLine({
      a: { x: 0, y: 0 },
      b: { x: 10, y: 0 },
      lengthMm: 0,
    })
    expect(store().referenceLine?.lengthMm).toBe(0)
    expect(store().pendingReferencePoint).toBeNull()

    store().setReferenceLength(500)
    expect(store().referenceLine).toEqual(completeReference)
  })

  it('will not continue to the body until the line is measured', () => {
    store().setImage({ src: 'x', width: 10, height: 10 })
    store().setReferenceLine({
      a: { x: 0, y: 0 },
      b: { x: 10, y: 0 },
      lengthMm: 0,
    })
    store().continueToBody()
    expect(store().editingTarget).toEqual({ kind: 'reference' })

    store().setReferenceLength(500)
    store().continueToBody()
    expect(store().editingTarget).toEqual({ kind: 'body' })
  })

  it('does not mix reference points into the bag outline', () => {
    store().setImage({ src: 'x', width: 10, height: 10 })
    store().setReferenceLine(completeReference)
    expect(store().polygon).toHaveLength(0)
  })

  it('invalidates confirmed measurements when the line moves', () => {
    store().setImage({ src: 'x', width: 10, height: 10 })
    store().setReferenceLine(completeReference)
    store().confirmMeasurements()
    expect(store().confirmedMeasurements).not.toBeNull()

    store().setReferenceLine({
      a: { x: 0, y: 0 },
      b: { x: 8, y: 0 },
      lengthMm: 500,
    })
    expect(store().confirmedMeasurements).toBeNull()
  })

  it('migrates an old calibrated project to a reference line', () => {
    store().hydrate({
      image: { src: 'x', width: 10, height: 10 },
      polygon: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      calibration: { edge: 0, lengthMm: 500 },
      thicknessMm: 50,
      features: [],
      velcroWidthMm: 50.8,
      patternColors: {},
    })
    expect(store().referenceLine).toEqual(completeReference)
  })
})

describe('bag types', () => {
  beforeEach(reset)

  function seedSquare() {
    store().addVertex({ x: 0, y: 0 })
    store().addVertex({ x: 100, y: 0 })
    store().addVertex({ x: 100, y: 100 })
    store().addVertex({ x: 0, y: 100 })
  }

  it('choosing a top tube bag clears the project and uses 38 mm velcro', () => {
    store().chooseBagType('top-tube')
    expect(store().bagType).toBe('top-tube')
    expect(store().polygon).toHaveLength(0)
    expect(store().image).toBeNull()
    expect(store().velcroWidthMm).toBe(38)
  })

  it('adds a perimeter zipper with the top edge as its default span', () => {
    store().chooseBagType('top-tube')
    seedSquare()
    store().addZipper()

    const zipper = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper',
    )!
    expect(zipper.points).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ])
    expect(zipper.insetMm).toBeUndefined()
  })

  it('keeps a frame bag zipper on the side panel', () => {
    store().chooseBagType('frame')
    seedSquare()
    store().addZipper()

    const zipper = store().features.find((feature) => feature.kind === 'zipper')!
    expect(zipper.points).toHaveLength(0)
    expect(zipper.insetMm).toBe(25.4)
  })

  it('spans any continuous run of edges, not just the top edge', () => {
    store().chooseBagType('top-tube')
    seedSquare()
    store().addZipper()
    const id = store().features[0].id

    store().setZipperSpan(id, { x: 0, y: 0 }, { x: 100, y: 100 })
    expect(store().features[0].points).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 100 },
    ])

    // The right edge alone, which does not include the topmost edge.
    store().setZipperSpan(id, { x: 100, y: 0 }, { x: 100, y: 100 })
    expect(store().features[0].points).toEqual([
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ])
  })

  it('filters hydrated features to the selected bag type', () => {
    store().hydrate({
      bagType: 'top-tube',
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      thicknessMm: 50,
      features: [
        { id: 'zipper', kind: 'zipper', points: [] },
        { id: 'port', kind: 'hydration-port', points: [{ x: 50, y: 0 }] },
        { id: 'perimeter', kind: 'perimeter-zipper', points: [] },
        { id: 'velcro', kind: 'velcro-strap', points: [{ x: 50, y: 100 }] },
      ],
      patternColors: {},
    })

    expect(store().bagType).toBe('top-tube')
    expect(store().velcroWidthMm).toBe(38)
    expect(store().features.map((feature) => feature.kind).sort()).toEqual([
      'perimeter-zipper',
      'velcro-strap',
    ])
    const perimeter = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper',
    )!
    expect(perimeter.points).toHaveLength(2)
  })

  it('loads older projects as frame bags', () => {
    store().hydrate({
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 0, y: 100 },
      ],
      features: [],
    })
    expect(store().bagType).toBe('frame')
  })
})

describe('top tube zipper garage', () => {
  beforeEach(reset)

  function seedWithZipper() {
    store().chooseBagType('top-tube')
    store().addVertex({ x: 0, y: 0 })
    store().addVertex({ x: 100, y: 0 })
    store().addVertex({ x: 100, y: 100 })
    store().addVertex({ x: 0, y: 100 })
    store().addZipper()
  }

  it('places a 40 mm garage at the chosen end of the zipper', () => {
    seedWithZipper()
    const zipper = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper',
    )!
    store().startFeature('perimeter-zipper-garage')
    store().addFeaturePoint(zipper.points[1], { garageEnd: 'end' })

    const garage = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper-garage',
    )!
    expect(garage.garageEnd).toBe('end')
    expect(garage.garageLengthMm).toBe(40)
    expect(garage.points).toEqual([zipper.points[1]])
  })

  it('changes the garage length and end', () => {
    seedWithZipper()
    const zipper = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper',
    )!
    store().startFeature('perimeter-zipper-garage')
    store().addFeaturePoint(zipper.points[1], { garageEnd: 'end' })
    const garage = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper-garage',
    )!

    store().setGarageLength(garage.id, 55)
    store().setGarageEnd(garage.id, 'start')

    const updated = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper-garage',
    )!
    expect(updated.garageLengthMm).toBe(55)
    expect(updated.garageEnd).toBe('start')
    expect(updated.points).toEqual([zipper.points[0]])
  })

  it('requires the perimeter zipper before placing the garage', () => {
    store().chooseBagType('top-tube')
    store().startFeature('perimeter-zipper-garage')
    expect(store().pendingFeature).toBeNull()
  })
})

describe('top tube zipper pull tab', () => {
  beforeEach(reset)

  function seedWithZipper() {
    store().chooseBagType('top-tube')
    store().addVertex({ x: 0, y: 0 })
    store().addVertex({ x: 100, y: 0 })
    store().addVertex({ x: 100, y: 100 })
    store().addVertex({ x: 0, y: 100 })
    store().addZipper()
  }

  it('adds a 20 mm pull tab opposite the garage', () => {
    seedWithZipper()
    const zipper = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper',
    )!
    store().startFeature('perimeter-zipper-garage')
    store().addFeaturePoint(zipper.points[0], { garageEnd: 'start' })

    store().addZipperPull()
    const pull = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper-pull',
    )!
    expect(pull.widthMm).toBe(20)
    expect(pull.pullEnd).toBe('end')
    expect(pull.points).toEqual([zipper.points[1]])
  })

  it('defaults to the start end without a garage and can switch', () => {
    seedWithZipper()
    store().addZipperPull()
    let pull = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper-pull',
    )!
    expect(pull.pullEnd).toBe('start')

    store().setPullEnd(pull.id, 'end')
    pull = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper-pull',
    )!
    expect(pull.pullEnd).toBe('end')
  })

  it('changes the pull tab webbing width', () => {
    seedWithZipper()
    store().addZipperPull()
    const pull = store().features.find(
      (feature) => feature.kind === 'perimeter-zipper-pull',
    )!
    store().setFeatureWidth(pull.id, 25)
    expect(
      store().features.find((feature) => feature.id === pull.id)?.widthMm,
    ).toBe(25)
  })
})
