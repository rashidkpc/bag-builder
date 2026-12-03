// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { BodyEditorGuide } from './BodyEditorGuide'
import { useProjectStore } from '../store/project'

describe('BodyEditorGuide', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    useProjectStore.getState().reset()
    useProjectStore.setState({
      image: { src: 'photo.png', width: 100, height: 100 },
      polygon: [],
      referenceLine: null,
      editingTarget: { kind: 'body' },
    })
  })

  it('tracks the three-point minimum and disappears at three points', () => {
    const { container } = render(<BodyEditorGuide />)

    expect(screen.getByText('Trace the bag outline')).toBeTruthy()
    expect(screen.getByText('0 of 3 minimum points')).toBeTruthy()
    expect(screen.getByText(/Add at least 3 points to continue/i)).toBeTruthy()

    act(() => {
      useProjectStore.getState().addVertex({ x: 10, y: 10 })
      useProjectStore.getState().addVertex({ x: 90, y: 10 })
    })

    expect(screen.getByText('2 of 3 minimum points')).toBeTruthy()
    expect(screen.getByText(/Add 1 more point to continue/i)).toBeTruthy()

    act(() => {
      useProjectStore.getState().addVertex({ x: 90, y: 90 })
    })

    expect(container.querySelector('.body-guide')).toBeNull()
  })
})
