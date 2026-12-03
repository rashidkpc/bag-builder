// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { TraceStage } from './TraceStage'
import { useProjectStore } from '../store/project'
import { DEFAULT_COLORS, PANEL_KEY } from '../patternColors'

const originalResizeObserver = globalThis.ResizeObserver

class FakeResizeObserver {
  private callback: ResizeObserverCallback

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
  }

  observe() {
    this.callback(
      [{ contentRect: { width: 640, height: 480 } } as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    )
  }

  disconnect() {}
  unobserve() {}
}

beforeAll(() => {
  globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver
})

afterAll(() => {
  globalThis.ResizeObserver = originalResizeObserver
})

describe('TraceStage colour editing', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    useProjectStore.getState().reset()
    useProjectStore.setState({
      image: { src: 'photo.png', width: 100, height: 100 },
      polygon: [
        { x: 10, y: 10 },
        { x: 90, y: 10 },
        { x: 90, y: 90 },
        { x: 10, y: 90 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      editingTarget: null,
    })
  })

  it('opens a colour picker when a leaf piece is clicked and saves the choice', () => {
    const { container } = render(<TraceStage />)
    const piece = container.querySelector(`[data-color-key="${PANEL_KEY}"]`)
    expect(piece).toBeTruthy()

    fireEvent.click(piece!)
    const picker = screen.getByLabelText('Colour for Side panel') as HTMLInputElement
    expect(picker.value).toBe(DEFAULT_COLORS[PANEL_KEY])

    fireEvent.change(picker, { target: { value: '#ff0000' } })
    expect(useProjectStore.getState().patternColors[PANEL_KEY]).toBe('#ff0000')
  })

  it('dismisses the picker with Escape', () => {
    const { container } = render(<TraceStage />)
    fireEvent.click(container.querySelector(`[data-color-key="${PANEL_KEY}"]`)!)

    expect(screen.getByLabelText('Colour for Side panel')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByLabelText('Colour for Side panel')).toBeNull()
  })

  it('shows the reference line only while it is being edited', () => {
    render(<TraceStage />)
    expect(screen.queryByText(/Reference line · 500 mm/)).toBeNull()

    act(() => {
      useProjectStore.getState().startEditReference()
    })

    expect(screen.getByText(/Reference line · 500 mm/)).toBeTruthy()
  })

  it('switches to design while editing a feature and restores simulate afterward', () => {
    useProjectStore.setState({
      features: [
        {
          id: 'velcro-1',
          kind: 'velcro-strap',
          points: [{ x: 50, y: 10 }],
          widthMm: 50.8,
        },
      ],
    })
    render(<TraceStage />)

    fireEvent.click(screen.getByRole('button', { name: 'Simulate' }))
    expect(
      screen.getByRole('button', { name: 'Simulate' }).className,
    ).toContain('active')

    act(() => {
      useProjectStore.getState().startEdit('velcro-1')
    })
    expect(
      screen.getByRole('button', { name: 'Design' }).className,
    ).toContain('active')
    expect(
      screen.getByRole('button', { name: 'Simulate' }).className,
    ).not.toContain('active')

    act(() => {
      useProjectStore.getState().stopEdit()
    })
    expect(
      screen.getByRole('button', { name: 'Simulate' }).className,
    ).toContain('active')
  })

  it('switches to design while editing the bag body and restores simulate afterward', () => {
    render(<TraceStage />)

    fireEvent.click(screen.getByRole('button', { name: 'Simulate' }))
    act(() => {
      useProjectStore.getState().startEditBody()
    })
    expect(
      screen.getByRole('button', { name: 'Design' }).className,
    ).toContain('active')

    act(() => {
      useProjectStore.getState().stopEdit()
    })
    expect(
      screen.getByRole('button', { name: 'Simulate' }).className,
    ).toContain('active')
  })
})

describe('TraceStage top tube zipper', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    useProjectStore.getState().reset()
    act(() => {
      useProjectStore.getState().chooseBagType('top-tube')
    })
    useProjectStore.setState({
      image: { src: 'photo.png', width: 100, height: 100 },
      polygon: [
        { x: 10, y: 10 },
        { x: 90, y: 10 },
        { x: 90, y: 90 },
        { x: 10, y: 90 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      features: [
        {
          id: 'perimeter-zip',
          kind: 'perimeter-zipper',
          points: [
            { x: 10, y: 10 },
            { x: 90, y: 10 },
          ],
          widthMm: 33.3,
        },
      ],
      editingTarget: { kind: 'feature', id: 'perimeter-zip' },
    })
  })

  it('draws the zipper on the top panel with draggable ends', () => {
    const { container } = render(<TraceStage />)

    expect(screen.getByText(/zipper · /)).toBeTruthy()
    const titles = Array.from(container.querySelectorAll('title')).map(
      (title) => title.textContent,
    )
    expect(
      titles.filter((title) => title === 'Drag to change the zipper end'),
    ).toHaveLength(2)
  })

  it('extends the zipper over more than one continuous edge', () => {
    const { container } = render(<TraceStage />)
    const handles = Array.from(container.querySelectorAll('title'))
      .filter((title) => title.textContent === 'Drag to change the zipper end')
      .map((title) => title.parentElement as unknown as SVGCircleElement)
    expect(handles).toHaveLength(2)

    const svg = container.querySelector('svg.stage-svg')!
    fireEvent.pointerDown(handles[1], {
      button: 0,
      pointerId: 1,
      clientX: 512,
      clientY: 48,
    })
    fireEvent.pointerMove(svg, {
      pointerId: 1,
      clientX: 512,
      clientY: 432,
    })
    fireEvent.pointerUp(svg, { pointerId: 1, clientX: 512, clientY: 432 })

    expect(useProjectStore.getState().features[0].points).toEqual([
      { x: 10, y: 10 },
      { x: 90, y: 90 },
    ])
  })
})

describe('TraceStage top tube zipper garage placement', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    useProjectStore.getState().reset()
    act(() => {
      useProjectStore.getState().chooseBagType('top-tube')
    })
    useProjectStore.setState({
      image: { src: 'photo.png', width: 100, height: 100 },
      polygon: [
        { x: 10, y: 10 },
        { x: 90, y: 10 },
        { x: 90, y: 90 },
        { x: 10, y: 90 },
      ],
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
      features: [
        {
          id: 'perimeter-zip',
          kind: 'perimeter-zipper',
          points: [
            { x: 10, y: 10 },
            { x: 90, y: 10 },
          ],
          widthMm: 33.3,
        },
      ],
      pendingFeature: { kind: 'perimeter-zipper-garage', points: [] },
      editingTarget: null,
    })
  })

  it('places the garage at the clicked zipper end', () => {
    const { container } = render(<TraceStage />)
    const svg = container.querySelector('svg.stage-svg')!

    expect(screen.getByText(/Click the start or end of the zipper/)).toBeTruthy()
    fireEvent.pointerDown(svg, {
      button: 0,
      pointerId: 1,
      clientX: 512,
      clientY: 48,
    })

    const garage = useProjectStore
      .getState()
      .features.find((feature) => feature.kind === 'perimeter-zipper-garage')!
    expect(garage.garageEnd).toBe('end')
    expect(garage.garageLengthMm).toBe(40)
  })
})
