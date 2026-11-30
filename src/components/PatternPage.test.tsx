// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PatternPage } from './PatternPage'
import { useProjectStore } from '../store/project'

describe('PatternPage', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    useProjectStore.getState().reset()
    useProjectStore.setState({
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      calibration: { edge: 0, lengthMm: 500 },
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
        {
          id: 'split',
          kind: 'split-piece',
          points: [
            { x: 30, y: 0 },
            { x: 70, y: 100 },
          ],
        },
        {
          id: 'garage',
          kind: 'zipper-garage',
          points: [
            { x: 0, y: 10 },
            { x: 10, y: 0 },
          ],
        },
        {
          id: 'velcro',
          kind: 'velcro-strap',
          points: [{ x: 75, y: 0 }],
          widthMm: 50.8,
        },
        {
          id: 'lace',
          kind: 'lace-on',
          points: [{ x: 50, y: 100 }],
        },
      ],
    })
  })

  it('shows the body pieces, identifiers, garage and bill of materials', () => {
    const { container } = render(<PatternPage onBack={() => {}} />)

    expect(screen.getByRole('heading', { name: 'Pattern pieces' })).toBeTruthy()
    expect(screen.getByText('Upper strip')).toBeTruthy()
    expect(screen.getByText('Split piece 1')).toBeTruthy()
    expect(screen.getByText('Far-side panel')).toBeTruthy()
    expect(screen.getByText('Perimeter strip')).toBeTruthy()
    expect(document.querySelector('.pattern-group-strip')).toBeTruthy()
    expect(screen.getByText(/Suggested cut length: 2080 mm/)).toBeTruthy()
    expect(screen.getByText(/different fabric; it acts as a lining/i)).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Zipper end fabric' }),
    ).toBeTruthy()
    expect(screen.getByText('Construction')).toBeTruthy()
    expect(screen.getByText('Foam padding')).toBeTruthy()
    expect(screen.queryByText('Inner perimeter strip')).toBeNull()
    expect(screen.getByText(/outer perimeter strip.*sandwich/i)).toBeTruthy()
    expect(screen.getAllByText('Zipper garage').length).toBeGreaterThan(0)
    expect(screen.getByText('Bill of materials')).toBeTruthy()
    expect(screen.getByText('Lace-on webbing tabs')).toBeTruthy()
    expect(screen.getAllByText(/Velcro strap/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Lace-on tabs/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('V1').length).toBeGreaterThan(0)
    expect(screen.getAllByText('L1').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Mirrored').length).toBeGreaterThan(0)

    const svgLabels = Array.from(container.querySelectorAll('svg text')).map(
      (node) => node.textContent,
    )
    expect(svgLabels).toContain('V1')
    expect(svgLabels).toContain('L1')
    expect(svgLabels).toContain('C1')
    expect(container.querySelectorAll('.piece-corner-notch').length).toBeGreaterThan(
      0,
    )
  })

  it('updates the far-side mirror setting', () => {
    render(<PatternPage onBack={() => {}} />)
    fireEvent.click(screen.getByLabelText('Mirror splits to far side'))
    expect(useProjectStore.getState().mirrorSplitsToFarSide).toBe(true)
  })

  it('hides the far-side mirror setting when there are no splits', () => {
    useProjectStore.setState({ features: [] })
    render(<PatternPage onBack={() => {}} />)

    expect(screen.queryByLabelText('Mirror splits to far side')).toBeNull()
  })

  it('offers A4 and Letter PDF export', () => {
    render(<PatternPage onBack={() => {}} />)

    const pageSize = screen.getByLabelText('PDF page size') as HTMLSelectElement
    expect(pageSize.value).toBe('a4')
    fireEvent.change(pageSize, { target: { value: 'letter' } })
    expect(pageSize.value).toBe('letter')

    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeTruthy()
  })

  it('warns when the bag has no attachment mechanism', () => {
    const features = useProjectStore
      .getState()
      .features.filter(
        (feature) =>
          feature.kind !== 'velcro-strap' && feature.kind !== 'lace-on',
      )
    useProjectStore.setState({ features })

    render(<PatternPage onBack={() => {}} />)
    expect(screen.getByText(/No attachment mechanism/i)).toBeTruthy()
    expect(screen.getByText(/velcro straps or lace-on tabs/i)).toBeTruthy()
  })

  it('requires a zipper and a hydration port', () => {
    useProjectStore.setState({ features: [] })

    render(<PatternPage onBack={() => {}} />)
    expect(screen.getByText(/Add a zipper and a hydration port/i)).toBeTruthy()
  })
})
