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
      calibration: { edge: 0, lengthMm: 500 },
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
