// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import App from './App'
import { useProjectStore } from './store/project'
import { useUnitStore } from './store/units'

vi.mock('./lib/image', () => ({
  loadImageFile: vi.fn(async () => ({
    src: 'data:image/webp;base64,example',
    width: 2048,
    height: 1535,
  })),
}))

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    cleanup()
  })

  beforeEach(() => {
    localStorage.clear()
    window.location.hash = ''
    useProjectStore.getState().reset()
    useUnitStore.setState({ units: 'metric' })
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
  })

  it('starts on the bag type intro without a project', async () => {
    render(<App />)
    expect(
      await screen.findByRole('heading', { name: 'What are you making?' }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: /Frame bag/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Top tube bag/ })).toBeTruthy()
  })

  it('renders the frame upload empty state after choosing a frame bag', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Frame bag/ }))
    expect(await screen.findByText(/upload a side-on photo/i)).toBeTruthy()
    expect(useProjectStore.getState().bagType).toBe('frame')
    expect(useProjectStore.getState().velcroWidthMm).toBe(50.8)
    expect(screen.queryByRole('heading', { name: 'Bag body' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Hardware' })).toBeNull()
    expect(screen.queryByText('Dimensions')).toBeNull()
  })

  it('chooses a top tube bag and shows its empty state', async () => {
    render(<App />)
    fireEvent.click(
      await screen.findByRole('button', { name: /Top tube bag/ }),
    )

    expect(await screen.findByText(/top tube square-on/i)).toBeTruthy()
    expect(useProjectStore.getState().bagType).toBe('top-tube')
    expect(useProjectStore.getState().velcroWidthMm).toBe(38)
    expect(screen.queryByRole('button', { name: 'See an example' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Change bag type' }))
    expect(
      await screen.findByRole('heading', { name: 'What are you making?' }),
    ).toBeTruthy()
  })

  it('loads the example bag from the frame empty state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['example'], { type: 'image/webp' }),
      }),
    )

    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Frame bag/ }))
    fireEvent.click(
      await screen.findByRole('button', { name: 'See an example' }),
    )

    expect(
      await screen.findByRole('button', { name: 'Get the Pattern' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Simulate' }).className,
    ).toContain('active')
    const state = useProjectStore.getState()
    expect(state.polygon).toHaveLength(6)
    expect(state.polygon[0].x).toBeCloseTo(622.65, 1)
    expect(state.polygon[0].y).toBeCloseTo(386.0, 1)
    expect(state.referenceLine?.lengthMm).toBe(575)
    expect(state.thicknessMm).toBe(40)
    expect(state.features.some((feature) => feature.kind === 'zipper')).toBe(
      true,
    )
    expect(
      state.features.some((feature) => feature.kind === 'hydration-port'),
    ).toBe(true)
    expect(state.image?.width).toBe(2048)
    expect(state.image?.height).toBe(1535)
  })

  it('enables Get the Pattern only after the measurements are confirmed', async () => {
    useProjectStore.setState({
      image: null,
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: null,
      thicknessMm: 30,
      features: [
        {
          id: 'zip',
          kind: 'zipper',
          points: [],
          insetMm: 25.4,
          widthMm: 33.3,
        },
        {
          id: 'hydration',
          kind: 'hydration-port',
          points: [{ x: 50, y: 0 }],
        },
      ],
    })

    render(<App />)

    expect(
      await screen.findByText(/Draw and measure the reference line before outlining the bag body/i),
    ).toBeTruthy()
    expect(screen.queryByText('Dimensions')).toBeNull()

    const patternButton = () =>
      screen.getByRole('button', { name: 'Get the Pattern' }) as HTMLButtonElement
    expect(patternButton().disabled).toBe(true)

    act(() => {
      useProjectStore.getState().setReferenceLine({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 })
    })
    expect(patternButton().disabled).toBe(true)

    act(() => {
      useProjectStore.getState().confirmMeasurements()
    })

    expect(patternButton().disabled).toBe(false)
  })

  it('disables Get the Pattern and hints at missing required features', async () => {
    useProjectStore.setState({
      image: null,
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      thicknessMm: 30,
      confirmedMeasurements: { referenceLengthMm: 500, referenceLengthPx: 100, thicknessMm: 30 },
      features: [],
    })

    render(<App />)

    const button = (await screen.findByRole('button', {
      name: 'Get the Pattern',
    })) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(
      button
        .closest('.pattern-cta')
        ?.querySelector('.pattern-cta-tooltip')?.textContent,
    ).toBe('Add a zipper and a hydration port before generating the pattern.')
  })

  it('asks for confirmation before starting a new bag from the header link', async () => {
    useProjectStore.setState({
      image: null,
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: null,
      thicknessMm: 30,
    })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)

    render(<App />)

    const startOver = await screen.findByRole('button', { name: 'Start Over' })
    expect(startOver.closest('header')).toBeTruthy()

    fireEvent.click(startOver)
    expect(confirm).toHaveBeenCalledWith(
      'Start over? This clears the photo and the outlined bag and returns to the bag type chooser.',
    )
    expect(useProjectStore.getState().polygon).toHaveLength(4)

    confirm.mockReturnValue(true)
    fireEvent.click(startOver)
    expect(useProjectStore.getState().polygon).toHaveLength(0)
  })

  it('computes volume from a calibrated outline without area or perimeter readouts', async () => {
    // 100 px square, top edge calibrated to 500 mm => 5 mm/px => 500 mm square.
    useProjectStore.setState({
      image: null,
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      thicknessMm: 30,
      confirmedMeasurements: { referenceLengthMm: 500, referenceLengthPx: 100, thicknessMm: 30 },
      editingTarget: { kind: 'body' },
    })

    render(<App />)

    // 500 × 500 × 30 mm = 7 500 000 mm³ = 7.5 L.
    expect(await screen.findByText('7.50 L')).toBeTruthy()
    expect(screen.queryByText(/fabric area/i)).toBeNull()
    expect(screen.queryByText(/perimeter strip length/i)).toBeNull()
    expect(screen.queryByText(/cm²/)).toBeNull()
    // The duplicate flat side-panel preview is gone; colours are edited in the stage.
    expect(screen.queryByRole('img', { name: /side panel/i })).toBeNull()
  })

  it('generates a top tube pattern and opens its assembly guide', async () => {
    useProjectStore.getState().chooseBagType('top-tube')
    useProjectStore.setState({
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      thicknessMm: 50,
      confirmedMeasurements: { referenceLengthMm: 500, referenceLengthPx: 100, thicknessMm: 50 },
      features: [
        {
          id: 'zip',
          kind: 'perimeter-zipper',
          points: [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
          ],
          widthMm: 33.3,
        },
      ],
    })

    render(<App />)

    fireEvent.click(
      await screen.findByRole('button', { name: /Get the Pattern/ }),
    )
    expect(
      await screen.findByRole('heading', { name: 'Pattern pieces' }),
    ).toBeTruthy()
    expect(screen.getByText('Camera-side panel')).toBeTruthy()
    expect(screen.getByText('Bottom panel strip')).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: /Assembly tutorial/ }),
    )
    expect(
      await screen.findByRole('heading', { name: 'Assembly tutorial' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Assemble the zipper panel' }),
    ).toBeTruthy()
  })

  it('opens the separate pattern-pieces page from the header', async () => {
    useProjectStore.setState({
      image: null,
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      thicknessMm: 30,
      confirmedMeasurements: { referenceLengthMm: 500, referenceLengthPx: 100, thicknessMm: 30 },
      features: [
        {
          id: 'zip',
          kind: 'zipper',
          points: [],
          insetMm: 25.4,
          widthMm: 33.3,
        },
        {
          id: 'hydration',
          kind: 'hydration-port',
          points: [{ x: 50, y: 0 }],
        },
        {
          id: 'split',
          kind: 'split-piece',
          points: [
            { x: 30, y: 0 },
            { x: 70, y: 100 },
          ],
        },
      ],
    })

    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: 'Get the Pattern' }))

    expect(
      await screen.findByRole('heading', { name: 'Pattern pieces' }),
    ).toBeTruthy()
    expect(screen.getByText('Main panel')).toBeTruthy()
    expect(screen.getByText('Far-side panel')).toBeTruthy()
    expect(screen.getByText('Perimeter strip')).toBeTruthy()
    expect(screen.getAllByText('Camera side').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByLabelText('Mirror splits to far side'))
    expect(useProjectStore.getState().mirrorSplitsToFarSide).toBe(true)
  })

  it('opens the assembly tutorial from the pattern page and goes back', async () => {
    useProjectStore.setState({
      image: null,
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      thicknessMm: 30,
      confirmedMeasurements: { referenceLengthMm: 500, referenceLengthPx: 100, thicknessMm: 30 },
      features: [
        {
          id: 'zip',
          kind: 'zipper',
          points: [],
          insetMm: 25.4,
          widthMm: 33.3,
        },
        {
          id: 'hydration',
          kind: 'hydration-port',
          points: [{ x: 50, y: 0 }],
        },
      ],
    })

    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: 'Get the Pattern' }))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Assembly tutorial' }),
    )

    expect(
      await screen.findByRole('heading', { name: 'Assembly tutorial' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Bind the inner seams' }),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Back to pattern/ }))
    expect(
      await screen.findByRole('heading', { name: 'Pattern pieces' }),
    ).toBeTruthy()
  })

  it('switches displayed measurements between metric and imperial', async () => {
    useProjectStore.setState({
      image: null,
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      thicknessMm: 50,
      confirmedMeasurements: null,
      editingTarget: { kind: 'reference' },
      features: [
        {
          id: 'zip',
          kind: 'zipper',
          points: [],
          insetMm: 25.4,
          widthMm: 33.3,
        },
        {
          id: 'hydration',
          kind: 'hydration-port',
          points: [{ x: 50, y: 0 }],
        },
      ],
    })

    render(<App />)
    expect(await screen.findByLabelText('Measured length (mm)')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'in' }))

    expect(
      (screen.getByLabelText('Measured length (in)') as HTMLInputElement).value,
    ).toBe('19.6875')
    act(() => {
      useProjectStore.getState().continueToBody()
    })
    expect(
      (screen.getByLabelText('Thickness (in)') as HTMLInputElement).value,
    ).toBe('1.9375')

    fireEvent.click(screen.getByRole('button', { name: 'mm' }))
    expect(screen.getByLabelText('Thickness (mm)')).toBeTruthy()
  })
})
