// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LengthInput } from './LengthInput'

describe('LengthInput', () => {
  afterEach(() => cleanup())

  it('keeps a partial decimal while the parent value updates', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <LengthInput valueMm={25.4} units="imperial" onChange={onChange} />,
    )
    const input = screen.getByRole('textbox') as HTMLInputElement

    expect(input.value).toBe('1')

    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '1.' } })

    expect(input.value).toBe('1.')
    expect(onChange).toHaveBeenLastCalledWith(25.4)

    rerender(<LengthInput valueMm={25.4} units="imperial" onChange={onChange} />)
    expect(input.value).toBe('1.')

    fireEvent.change(input, { target: { value: '1.5' } })
    expect(input.value).toBe('1.5')
    expect(onChange.mock.lastCall?.[0]).toBeCloseTo(38.1, 6)

    rerender(<LengthInput valueMm={38.1} units="imperial" onChange={onChange} />)
    expect(input.value).toBe('1.5')

    fireEvent.blur(input)
    expect(input.value).toBe('1.5')
  })

  it('lets the field be cleared and retyped', () => {
    const onChange = vi.fn()
    render(<LengthInput valueMm={50.8} units="imperial" onChange={onChange} />)
    const input = screen.getByRole('textbox') as HTMLInputElement

    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '' } })
    expect(input.value).toBe('')
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '3' } })
    expect(input.value).toBe('3')
    expect(onChange.mock.lastCall?.[0]).toBeCloseTo(76.2, 6)
  })

  it('steps with the arrow keys in the current unit', () => {
    const onChange = vi.fn()
    render(<LengthInput valueMm={25.4} units="imperial" onChange={onChange} />)
    const input = screen.getByRole('textbox') as HTMLInputElement

    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'ArrowUp' })

    expect(input.value).toBe('1.0625')
    expect(onChange.mock.lastCall?.[0]).toBeCloseTo(26.9875, 6)

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.value).toBe('1')
    expect(onChange.mock.lastCall?.[0]).toBeCloseTo(25.4, 6)
  })

  it('keeps a trailing decimal in metric mode', () => {
    const onChange = vi.fn()
    render(<LengthInput valueMm={38} units="metric" onChange={onChange} />)
    const input = screen.getByRole('textbox') as HTMLInputElement

    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '38.' } })

    expect(input.value).toBe('38.')
    expect(onChange).toHaveBeenLastCalledWith(38)
  })

  it('shows an empty field for a non-finite value', () => {
    render(<LengthInput valueMm={Number.NaN} units="metric" onChange={() => {}} />)

    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('')
  })
})
