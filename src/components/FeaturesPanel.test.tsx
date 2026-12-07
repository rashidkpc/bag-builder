// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FEATURE_FLAGS } from '../featureFlags'
import { FeaturesPanel } from './FeaturesPanel'
import { useProjectStore } from '../store/project'
import { useUnitStore } from '../store/units'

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
      useProjectStore.getState().setReferenceLine({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 })
      useProjectStore.getState().continueToBody()
    })
  })

  it('shows edge lengths and both angles while editing the body', () => {
    render(<FeaturesPanel />)

    expect(screen.getByText('Edge lengths and angles')).toBeTruthy()
    expect(screen.getByText('Absolute')).toBeTruthy()
    expect(screen.getByText('Relative')).toBeTruthy()
    expect(screen.getByText('Dimensions', { selector: 'p.subsection-heading' })).toBeTruthy()
    expect(screen.getByLabelText('Thickness (mm)')).toBeTruthy()
    // At three points the trace guidance is gone and dimensions lead the editor.
    expect(screen.queryByText('Trace the bag outline')).toBeNull()
    expect(screen.queryByText('Confirm the measurements')).toBeNull()
    // 500 mm across 100 px => 5 mm/px, so each 100 px edge is 500 mm.
    expect(screen.getAllByText('500 mm').length).toBeGreaterThanOrEqual(4)
  })

  it('opens Done as soon as the body is ready, without a confirmation step', () => {
    render(<FeaturesPanel />)

    const done = screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement
    expect(done.disabled).toBe(false)
    expect(screen.getByLabelText('Thickness (mm)')).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: /Confirm measurements/i }),
    ).toBeNull()

    fireEvent.click(done)
    expect(useProjectStore.getState().editingTarget).toBeNull()
  })

  it('lists the reference line as a permanent editable item', () => {
    act(() => {
      useProjectStore.getState().stopEdit()
    })

    render(<FeaturesPanel />)

    expect(screen.getByText('Reference line')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit reference line' })).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: /Remove Reference line/i }),
    ).toBeNull()
  })

  it('shows the bag volume in the bag body editor', () => {
    render(<FeaturesPanel />)

    expect(screen.queryByText('Calculations')).toBeNull()
    expect(screen.getByText('Volume')).toBeTruthy()
    expect(screen.getByText('12.50 L')).toBeTruthy()
  })

  it('offers a hydration port once the measurements are confirmed', () => {
    useProjectStore.setState({
      editingTarget: null,
    })

    render(<FeaturesPanel />)

    expect(
      screen.getByRole('button', { name: '+ Hydration port' }),
    ).toBeTruthy()
  })

  it('hides the zipper garage action once one exists', () => {
    useProjectStore.setState({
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
    expect(screen.getByText(/Target centre-to-centre spacing/i)).toBeTruthy()
    expect(screen.getByText('7 tabs · actual 72 mm apart')).toBeTruthy()

    fireEvent.change(input, { target: { value: '100' } })
    expect(useProjectStore.getState().features[0].spacingMm).toBe(100)
  })

  it('keeps decimal imperial width input intact while typing', () => {
    useUnitStore.setState({ units: 'imperial' })
    useProjectStore.setState({
      features: [
        {
          id: 'velcro-1',
          kind: 'velcro-strap',
          points: [{ x: 50, y: 0 }],
          widthMm: 50.8,
        },
      ],
      editingTarget: { kind: 'feature', id: 'velcro-1' },
    })

    render(<FeaturesPanel />)

    const input = screen.getByLabelText('Strap width (in)') as HTMLInputElement
    expect(input.value).toBe('2')

    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '1.' } })
    expect(input.value).toBe('1.')

    fireEvent.change(input, { target: { value: '1.5' } })
    expect(input.value).toBe('1.5')
    expect(
      useProjectStore.getState().features[0].widthMm,
    ).toBeCloseTo(38.1, 6)
  })

  it('shows only the zipper distance from the edge in the feature list', () => {
    useProjectStore.setState({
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

  it('keeps dimensions inside the body editor once the body is ready', () => {
    act(() => {
      useProjectStore.getState().stopEdit()
    })

    render(<FeaturesPanel />)

    expect(screen.queryByRole('heading', { name: 'Hardware' })).toBeNull()
    expect(screen.queryByText('Dimensions')).toBeNull()
    expect(screen.queryByLabelText('Thickness (mm)')).toBeNull()
    expect(screen.getByRole('button', { name: '+ Zipper' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '+ Velcro strap' })).toBeTruthy()
    // The bag body is listed as a feature with its volume instead of a point count.
    expect(screen.getByText('Bag body')).toBeTruthy()
    expect(screen.getByText('12.50 L')).toBeTruthy()
    expect(screen.queryByText(/pts/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Edit bag body' }))
    expect(screen.getByText('Dimensions')).toBeTruthy()
    expect(screen.getByLabelText('Thickness (mm)')).toBeTruthy()
  })
})

describe('FeaturesPanel top tube feature set', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    FEATURE_FLAGS.splits = false
    useProjectStore.getState().reset()
    act(() => {
      useProjectStore.getState().chooseBagType('top-tube')
      useProjectStore.getState().setImage({ src: 'photo.png', width: 100, height: 100 })
      useProjectStore.getState().addVertex({ x: 0, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 100 })
      useProjectStore.getState().addVertex({ x: 0, y: 100 })
      useProjectStore.getState().setReferenceLine({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 })
      useProjectStore.getState().stopEdit()
    })
  })

  it('offers only the zipper and velcro features', () => {
    render(<FeaturesPanel />)

    expect(screen.getByRole('button', { name: '+ Zipper' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '+ Velcro strap' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '+ Zipper garage' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+ Hydration port' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+ Lace-on tabs' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+ Split piece' })).toBeNull()
  })

  it('creates a perimeter zipper and edits its tape width', () => {
    render(<FeaturesPanel />)
    fireEvent.click(screen.getByRole('button', { name: '+ Zipper' }))

    const zipper = useProjectStore
      .getState()
      .features.find((feature) => feature.kind === 'perimeter-zipper')!
    expect(zipper.points).toHaveLength(2)

    expect(screen.getByLabelText('Zipper tape width (mm)')).toBeTruthy()
    expect(screen.queryByLabelText(/Inset from top edge/)).toBeNull()
    expect(screen.getByText(/over 1 continuous side/)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Zipper tape width (mm)'), {
      target: { value: '40' },
    })
    expect(
      useProjectStore.getState().features[0].widthMm,
    ).toBe(40)
  })

  it('offers standard zipper widths and still allows a custom width', () => {
    render(<FeaturesPanel />)
    fireEvent.click(screen.getByRole('button', { name: '+ Zipper' }))

    const size = screen.getByLabelText('Zipper size') as HTMLSelectElement
    fireEvent.change(size, { target: { value: '#10' } })
    expect(
      useProjectStore.getState().features[0].widthMm,
    ).toBe(38)

    const tape = screen.getByLabelText('Zipper tape width (mm)')
    fireEvent.change(tape, { target: { value: '36' } })
    expect(
      useProjectStore.getState().features[0].widthMm,
    ).toBe(36)
    expect(size.value).toBe('custom')
  })
})

describe('FeaturesPanel top tube zipper garage', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    FEATURE_FLAGS.splits = false
    useProjectStore.getState().reset()
    act(() => {
      useProjectStore.getState().chooseBagType('top-tube')
      useProjectStore.getState().setImage({ src: 'photo.png', width: 100, height: 100 })
      useProjectStore.getState().addVertex({ x: 0, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 100 })
      useProjectStore.getState().addVertex({ x: 0, y: 100 })
      useProjectStore.getState().setReferenceLine({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 })
      useProjectStore.getState().stopEdit()
    })
  })

  it('adds a 40 mm garage and lets the length and end change', () => {
    render(<FeaturesPanel />)
    fireEvent.click(screen.getByRole('button', { name: '+ Zipper' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    const zipper = useProjectStore
      .getState()
      .features.find((feature) => feature.kind === 'perimeter-zipper')!
    fireEvent.click(screen.getByRole('button', { name: '+ Zipper garage' }))
    act(() => {
      useProjectStore
        .getState()
        .addFeaturePoint(zipper.points[1], { garageEnd: 'end' })
    })

    const lengthInput = screen.getByLabelText(
      'Garage length (mm)',
    ) as HTMLInputElement
    expect(lengthInput.value).toBe('40')
    fireEvent.change(lengthInput, { target: { value: '55' } })

    const endSelect = screen.getByLabelText('Garage end') as HTMLSelectElement
    expect(endSelect.value).toBe('end')
    fireEvent.change(endSelect, { target: { value: 'start' } })

    const garage = useProjectStore
      .getState()
      .features.find((feature) => feature.kind === 'perimeter-zipper-garage')!
    expect(garage.garageLengthMm).toBe(55)
    expect(garage.garageEnd).toBe('start')

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByText(/55 mm at start/)).toBeTruthy()
  })
})

describe('FeaturesPanel top tube pull tab', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    FEATURE_FLAGS.splits = false
    useProjectStore.getState().reset()
    act(() => {
      useProjectStore.getState().chooseBagType('top-tube')
      useProjectStore.getState().setImage({ src: 'photo.png', width: 100, height: 100 })
      useProjectStore.getState().addVertex({ x: 0, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 100 })
      useProjectStore.getState().addVertex({ x: 0, y: 100 })
      useProjectStore.getState().setReferenceLine({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 })
      useProjectStore.getState().stopEdit()
    })
  })

  it('adds a 20 mm pull tab and edits its width', () => {
    render(<FeaturesPanel />)
    fireEvent.click(screen.getByRole('button', { name: '+ Zipper' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    fireEvent.click(screen.getByRole('button', { name: '+ Pull tab' }))

    const widthInput = screen.getByLabelText(
      'Webbing width (mm)',
    ) as HTMLInputElement
    expect(widthInput.value).toBe('20')
    expect(screen.getByText(/folded in half to a/)).toBeTruthy()
    expect(
      (screen.getByLabelText('Pull tab end') as HTMLSelectElement).value,
    ).toBe('start')

    fireEvent.change(widthInput, { target: { value: '25' } })
    expect(
      useProjectStore
        .getState()
        .features.find((feature) => feature.kind === 'perimeter-zipper-pull')
        ?.widthMm,
    ).toBe(25)
  })
})
