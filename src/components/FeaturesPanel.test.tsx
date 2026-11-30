// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FEATURE_FLAGS } from '../featureFlags'
import { FeaturesPanel } from './FeaturesPanel'
import { useProjectStore } from '../store/project'

describe('FeaturesPanel body editor', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    FEATURE_FLAGS.splits = false
    useProjectStore.getState().reset()
    act(() => {
      useProjectStore.getState().setImage({ src: 'photo.png', width: 100, height: 100 })
      useProjectStore.getState().addVertex({ x: 0, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 100 })
      useProjectStore.getState().addVertex({ x: 0, y: 100 })
      useProjectStore.getState().setCalibration({ edge: 0, lengthMm: 500 })
    })
  })

  it('shows edge lengths and both angles while editing the body', () => {
    render(<FeaturesPanel />)

    expect(screen.getByText('Edge lengths and angles')).toBeTruthy()
    expect(screen.getByText('Absolute')).toBeTruthy()
    expect(screen.getByText('Relative')).toBeTruthy()
    expect(screen.getByText('Dimensions', { selector: 'p.subsection-heading' })).toBeTruthy()
    expect(screen.getByLabelText('Measured length (mm)')).toBeTruthy()
    expect(screen.getByLabelText('Thickness (mm)')).toBeTruthy()
    // At three points the trace guidance is gone and dimensions lead the editor.
    expect(screen.queryByText('Trace the bag outline')).toBeNull()
    expect(screen.queryByText('Confirm the measurements')).toBeNull()
    // 500 mm across 100 px => 5 mm/px, so each 100 px edge is 500 mm.
    expect(screen.getAllByText('500 mm')).toHaveLength(4)
  })

  it('shows Done only after measurements are confirmed and collapses them', () => {
    render(<FeaturesPanel />)

    const done = screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement
    expect(done.disabled).toBe(true)
    expect(screen.getByLabelText('Measured length (mm)')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Confirm measurements/i }))

    expect(screen.queryByLabelText('Measured length (mm)')).toBeNull()
    expect(screen.getByText(/Edge 1 · 500 mm · 50 mm deep/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(
      false,
    )

    // Adding outline points must not reopen the confirmed measurements.
    act(() => {
      useProjectStore.getState().addVertex({ x: 200, y: 100 })
    })
    expect(screen.queryByLabelText('Measured length (mm)')).toBeNull()
    expect(screen.getByText(/Edge 1 · 500 mm · 50 mm deep/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(useProjectStore.getState().editingTarget).toBeNull()
  })

  it('shows the bag volume in the bag body editor', () => {
    render(<FeaturesPanel />)

    expect(screen.queryByText('Calculations')).toBeNull()
    expect(screen.getByText('Volume')).toBeTruthy()
    expect(screen.getByText('12.50 L')).toBeTruthy()
  })

  it('offers a hydration port once the measurements are confirmed', () => {
    useProjectStore.setState({
      confirmedMeasurements: { edge: 0, lengthMm: 500, thicknessMm: 50 },
      editingTarget: null,
    })

    render(<FeaturesPanel />)

    expect(
      screen.getByRole('button', { name: '+ Hydration port' }),
    ).toBeTruthy()
  })

  it('hides the zipper garage action once one exists', () => {
    useProjectStore.setState({
      confirmedMeasurements: { edge: 0, lengthMm: 500, thicknessMm: 50 },
      editingTarget: null,
      features: [
        {
          id: 'garage-1',
          kind: 'zipper-garage',
          points: [
            { x: 10, y: 10 },
            { x: 50, y: 10 },
          ],
        },
      ],
    })

    render(<FeaturesPanel />)

    expect(screen.queryByRole('button', { name: '+ Zipper garage' })).toBeNull()
  })

  it('shows the hydration port editor', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'hydration-1',
          kind: 'hydration-port',
          points: [{ x: 50, y: 0 }],
        },
      ],
      editingTarget: { kind: 'feature', id: 'hydration-1' },
    })

    render(<FeaturesPanel />)

    expect(screen.getByText(/overlap by 10 mm/i)).toBeTruthy()
    expect(screen.getByText(/already included in the strip length/i)).toBeTruthy()
  })

  it('enters move mode when editing the hydration port', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'hydration-1',
          kind: 'hydration-port',
          points: [{ x: 50, y: 0 }],
        },
      ],
      editingTarget: null,
    })

    render(<FeaturesPanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Hydration port' }))

    expect(useProjectStore.getState().editingTarget).toEqual({
      kind: 'feature',
      id: 'hydration-1',
    })
    expect(useProjectStore.getState().pendingFeature).toEqual({
      kind: 'hydration-port',
      points: [],
      editId: 'hydration-1',
    })
    expect(screen.getByText('Move Hydration port')).toBeTruthy()
  })

  it('shows and edits the lace-on target spacing', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'lace-1',
          kind: 'lace-on',
          points: [{ x: 50, y: 0 }],
          spacingMm: 75,
          widthMm: 30,
        },
      ],
      editingTarget: { kind: 'feature', id: 'lace-1' },
    })

    render(<FeaturesPanel />)

    const widthInput = screen.getByLabelText('Tab width (mm)') as HTMLInputElement
    expect(widthInput.value).toBe('30')
    fireEvent.change(widthInput, { target: { value: '40' } })
    expect(useProjectStore.getState().features[0].widthMm).toBe(40)

    const input = screen.getByLabelText('Target spacing (mm)') as HTMLInputElement
    expect(input.value).toBe('75')
    expect(screen.getByText(/may shift slightly/i)).toBeTruthy()

    fireEvent.change(input, { target: { value: '100' } })
    expect(useProjectStore.getState().features[0].spacingMm).toBe(100)
  })

  it('shows only the zipper distance from the edge in the feature list', () => {
    useProjectStore.setState({
      confirmedMeasurements: { edge: 0, lengthMm: 500, thicknessMm: 50 },
      editingTarget: null,
      features: [
        {
          id: 'zip-1',
          kind: 'zipper',
          points: [],
          insetMm: 25.4,
          widthMm: 33.3,
        },
      ],
    })

    render(<FeaturesPanel />)

    expect(screen.getByText('25 mm from edge')).toBeTruthy()
    expect(screen.queryByText(/13 mm wide/)).toBeNull()
  })

  it('shows and edits the fabric tabs at each end of the zipper', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'zip-1',
          kind: 'zipper',
          points: [],
          insetMm: 25.4,
          widthMm: 33.3,
          endFabricMm: 15,
        },
      ],
      editingTarget: { kind: 'feature', id: 'zip-1' },
    })

    render(<FeaturesPanel />)

    const input = screen.getByLabelText('Fabric at each end (mm)') as HTMLInputElement
    expect(input.value).toBe('15')
    expect(screen.getByText(/470 mm tape in a 500 mm opening/)).toBeTruthy()

    fireEvent.change(input, { target: { value: '20' } })

    expect(useProjectStore.getState().features[0].endFabricMm).toBe(20)
    expect(screen.getByText(/460 mm tape in a 500 mm opening/)).toBeTruthy()
  })

  it('warns when the zipper inset is smaller than half the tape width', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'zip-1',
          kind: 'zipper',
          points: [],
          insetMm: 10,
          widthMm: 33.3,
        },
      ],
      editingTarget: { kind: 'feature', id: 'zip-1' },
    })

    render(<FeaturesPanel />)

    expect(
      screen.getByText(/zipper tape may extend past the top edge/i),
    ).toBeTruthy()
  })

  it('shows the garage free-edge length and angles at both outline edges', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'garage-1',
          kind: 'zipper-garage',
          points: [
            { x: 50, y: 0 },
            { x: 100, y: 50 },
          ],
        },
      ],
      editingTarget: { kind: 'feature', id: 'garage-1' },
    })

    render(<FeaturesPanel />)

    expect(screen.getByText('Free edge')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Length' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Absolute' })).toBeTruthy()
    expect(screen.queryByRole('columnheader', { name: 'Relative' })).toBeNull()
    expect(screen.getByText('354 mm')).toBeTruthy()
    expect(screen.getByText('-45.0°')).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('shows the split length and angles at both piece boundaries', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'split-1',
          kind: 'split-piece',
          points: [
            { x: 50, y: 0 },
            { x: 50, y: 100 },
          ],
        },
      ],
      editingTarget: { kind: 'feature', id: 'split-1' },
    })

    render(<FeaturesPanel />)

    expect(screen.getByText('Split')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Length' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Absolute' })).toBeTruthy()
    expect(screen.queryByRole('columnheader', { name: 'Relative' })).toBeNull()
    expect(screen.getByText('500 mm')).toBeTruthy()
    expect(screen.getByText('+90.0°')).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('shows the garage line table while drawing', () => {
    act(() => {
      useProjectStore.getState().startFeature('zipper-garage')
      useProjectStore.getState().addFeaturePoint({ x: 50, y: 0 })
      useProjectStore.getState().setPendingPreviewPoint({ x: 100, y: 50 })
    })

    render(<FeaturesPanel />)

    expect(screen.getByText('Free edge')).toBeTruthy()
    expect(screen.getByText('354 mm')).toBeTruthy()
    expect(screen.getByText('-45.0°')).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('shows the split line table while drawing', () => {
    FEATURE_FLAGS.splits = true
    act(() => {
      useProjectStore.getState().startFeature('split-piece')
      useProjectStore.getState().addFeaturePoint({ x: 50, y: 0 })
      useProjectStore.getState().setPendingPreviewPoint({ x: 50, y: 100 })
    })

    render(<FeaturesPanel />)

    expect(screen.getByText('Split')).toBeTruthy()
    expect(screen.getByText('500 mm')).toBeTruthy()
    expect(screen.getByText('+90.0°')).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(2)
    FEATURE_FLAGS.splits = false
  })

  it('shows garage and split angles on their feature pills', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'garage-1',
          kind: 'zipper-garage',
          points: [
            { x: 50, y: 0 },
            { x: 100, y: 50 },
          ],
        },
        {
          id: 'split-1',
          kind: 'split-piece',
          points: [
            { x: 50, y: 0 },
            { x: 50, y: 100 },
          ],
        },
      ],
      editingTarget: null,
    })

    render(<FeaturesPanel />)

    expect(screen.getByText('-45.0°')).toBeTruthy()
    expect(screen.getByText('+90.0°')).toBeTruthy()
  })

  it('does not expose dimension controls outside the body editor', () => {
    act(() => {
      useProjectStore.getState().stopEdit()
    })

    render(<FeaturesPanel />)

    expect(screen.queryByRole('heading', { name: 'Hardware' })).toBeNull()
    expect(screen.queryByText('Dimensions')).toBeNull()
    expect(screen.queryByLabelText('Measured length (mm)')).toBeNull()
    expect(screen.getByText(/Confirm the reference edge/i)).toBeTruthy()
    // The add-hardware controls stay hidden until the body is ready.
    expect(screen.queryByRole('button', { name: /\+ Zipper/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /\+ Velcro strap/i })).toBeNull()
    // The bag body is listed as a feature with its volume instead of a point count.
    expect(screen.getByText('Bag body')).toBeTruthy()
    expect(screen.getByText('12.50 L')).toBeTruthy()
    expect(screen.queryByText(/pts/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Edit bag body' }))
    expect(screen.getByLabelText('Measured length (mm)')).toBeTruthy()
  })
})
