// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { BodyEdgeTable } from './BodyEdgeTable'

const rectangle = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

describe('BodyEdgeTable', () => {
  afterEach(() => cleanup())

  it('lists each edge length and both angles in mm when scaled', () => {
    render(<BodyEdgeTable polygon={rectangle} mmPerPx={2} />)

    const rows = screen.getAllByRole('row').slice(1)
    const cells = rows.map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent),
    )

    expect(cells).toEqual([
      ['1', '200 mm', '0.0°', '+90.0°'],
      ['2', '200 mm', '+90.0°', '+90.0°'],
      ['3', '200 mm', '0.0°', '+90.0°'],
      ['4', '200 mm', '+90.0°', '+90.0°'],
    ])
  })

  it('falls back to photo pixels before calibration', () => {
    render(<BodyEdgeTable polygon={rectangle} mmPerPx={null} />)

    expect(screen.getAllByText('100 px')).toHaveLength(4)
  })

  it('renders nothing until the outline has three points', () => {
    const { container } = render(
      <BodyEdgeTable
        polygon={[
          { x: 0, y: 0 },
          { x: 100, y: 100 },
        ]}
        mmPerPx={null}
      />,
    )

    expect(container.querySelector('table')).toBeNull()
  })
})
