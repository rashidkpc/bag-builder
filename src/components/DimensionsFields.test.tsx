// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DimensionsFields } from './DimensionsFields'
import { useProjectStore } from '../store/project'

const referenceLine = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 575 }

function seedBody() {
  const store = useProjectStore.getState()
  store.addVertex({ x: 0, y: 0 })
  store.addVertex({ x: 100, y: 0 })
  store.addVertex({ x: 100, y: 100 })
}

describe('DimensionsFields', () => {
  beforeEach(() => {
    useProjectStore.getState().reset()
  })

  afterEach(() => cleanup())

  it('shows the reference line and clears the confirmation for a new photo', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      useProjectStore.getState().setReferenceLine(referenceLine)
      seedBody()
      useProjectStore.getState().confirmMeasurements()
    })

    render(<DimensionsFields />)
    expect(screen.getByText(/Reference line 575 mm/)).toBeTruthy()
    expect(screen.getByText(/50 mm deep/)).toBeTruthy()

    act(() => {
      useProjectStore.getState().setImage({ src: 'b', width: 200, height: 200 })
      seedBody()
    })

    // A new photo has no reference line, so there is nothing to confirm.
    expect(screen.queryByText(/Reference line 575 mm/)).toBeNull()
  })

  it('collapses after confirming and expands again on Change', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      useProjectStore.getState().setReferenceLine(referenceLine)
      seedBody()
    })

    render(<DimensionsFields />)

    const confirm = screen.getByRole('button', {
      name: /Confirm measurements/i,
    }) as HTMLButtonElement
    expect(confirm.disabled).toBe(false)
    fireEvent.click(confirm)

    expect(screen.queryByLabelText('Thickness (mm)')).toBeNull()
    expect(screen.getByText(/Reference line 575 mm · 50 mm deep/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByLabelText('Thickness (mm)')).toBeTruthy()
  })

  it('invalidates the confirmation when the reference line moves', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      useProjectStore.getState().setReferenceLine(referenceLine)
      seedBody()
      useProjectStore.getState().confirmMeasurements()
    })

    render(<DimensionsFields />)
    expect(screen.getByText(/Reference line 575 mm/)).toBeTruthy()

    act(() => {
      useProjectStore.getState().setReferenceLine({
        a: { x: 0, y: 0 },
        b: { x: 80, y: 0 },
        lengthMm: 575,
      })
    })

    expect(screen.queryByText(/Reference line 575 mm · 50 mm deep/)).toBeNull()
    expect(screen.getByLabelText('Thickness (mm)')).toBeTruthy()
  })

  it('disables confirmation until a reference line exists', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      seedBody()
    })

    const { container } = render(<DimensionsFields />)
    expect(container.querySelector('.dimensions-fields')).toBeNull()
  })

  it('stays hidden until the outline has three points', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      useProjectStore.getState().setReferenceLine(referenceLine)
      useProjectStore.getState().addVertex({ x: 0, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 0 })
    })

    const { container } = render(<DimensionsFields />)
    expect(container.querySelector('.dimensions-fields')).toBeNull()
  })
})
