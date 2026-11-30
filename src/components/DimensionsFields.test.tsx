// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DimensionsFields } from './DimensionsFields'
import { useProjectStore } from '../store/project'

function seedPolygon() {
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

  it('shows a saved calibration and clears it for a new photo', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      seedPolygon()
      useProjectStore.getState().setCalibration({ edge: 0, lengthMm: 575 })
    })

    render(<DimensionsFields />)
    expect(
      (screen.getByLabelText('Measured length (mm)') as HTMLInputElement).value,
    ).toBe('575')

    act(() => {
      useProjectStore.getState().setImage({ src: 'b', width: 200, height: 200 })
      seedPolygon()
    })

    // The old 575 mm must not linger as an apparent default.
    expect(
      (screen.getByLabelText('Measured length (mm)') as HTMLInputElement).value,
    ).toBe('')
  })

  it('clears the field when calibration is removed by undo or reset', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      seedPolygon()
      useProjectStore.getState().setCalibration({ edge: 0, lengthMm: 575 })
    })

    render(<DimensionsFields />)
    expect(
      (screen.getByLabelText('Measured length (mm)') as HTMLInputElement).value,
    ).toBe('575')

    act(() => {
      useProjectStore.getState().setCalibration(null)
    })

    expect(
      (screen.getByLabelText('Measured length (mm)') as HTMLInputElement).value,
    ).toBe('')
  })

  it('collapses after confirming and expands again on Change', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      seedPolygon()
      useProjectStore.getState().setCalibration({ edge: 0, lengthMm: 575 })
    })

    render(<DimensionsFields />)

    const confirm = screen.getByRole('button', {
      name: /Confirm measurements/i,
    }) as HTMLButtonElement
    expect(confirm.disabled).toBe(false)
    fireEvent.click(confirm)

    expect(screen.queryByLabelText('Measured length (mm)')).toBeNull()
    expect(screen.getByText(/Edge 1 · 575 mm · 50 mm deep/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByLabelText('Measured length (mm)')).toBeTruthy()
  })

  it('disables confirmation until a length is supplied', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      seedPolygon()
    })

    render(<DimensionsFields />)

    const confirm = screen.getByRole('button', {
      name: /Confirm measurements/i,
    }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
  })

  it('stays hidden until the outline has three points', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      useProjectStore.getState().addVertex({ x: 0, y: 0 })
      useProjectStore.getState().addVertex({ x: 100, y: 0 })
    })

    const { container } = render(<DimensionsFields />)
    expect(container.querySelector('.dimensions-fields')).toBeNull()
  })
})
