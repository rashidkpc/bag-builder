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

  it('shows the reference line and editable thickness', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      useProjectStore.getState().setReferenceLine(referenceLine)
      seedBody()
    })

    render(<DimensionsFields />)
    expect(screen.getByText(/Reference line/)).toBeTruthy()
    expect(screen.getByText('575 mm')).toBeTruthy()
    expect(screen.getByText(/5\.750 mm\/px/)).toBeTruthy()
    expect(screen.getByLabelText('Thickness (mm)')).toBeTruthy()
    // 100 px right triangle at 5.75 mm/px and 50 mm deep.
    expect(screen.getByText('8.27 L')).toBeTruthy()
  })

  it('updates the bag thickness', () => {
    act(() => {
      useProjectStore.getState().setImage({ src: 'a', width: 200, height: 200 })
      useProjectStore.getState().setReferenceLine(referenceLine)
      seedBody()
    })

    render(<DimensionsFields />)
    fireEvent.change(screen.getByLabelText('Thickness (mm)'), {
      target: { value: '40' },
    })
    expect(useProjectStore.getState().thicknessMm).toBe(40)
  })

  it('stays hidden without a reference line', () => {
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
