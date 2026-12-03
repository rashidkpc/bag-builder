// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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
      referenceLine: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, lengthMm: 500 },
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
      screen.getByRole('heading', { name: /Zipper end fabric/ }),
    ).toBeTruthy()
    expect(screen.getByText('Foam padding')).toBeTruthy()
    expect(screen.queryByText('Inner perimeter strip')).toBeNull()
    expect(screen.getAllByText('Zipper garage').length).toBeGreaterThan(0)
    expect(screen.getByText('Bill of materials')).toBeTruthy()
    expect(screen.getByText(/Fabric amounts are estimates/i)).toBeTruthy()
    expect(screen.getByText('Lace-on webbing tabs')).toBeTruthy()
    expect(screen.getAllByText(/Velcro strap/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Lace-on tabs/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('V1').length).toBeGreaterThan(0)
    expect(screen.getAllByText('L1').length).toBeGreaterThan(0)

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

  it('offers an SVG export with an annotations toggle', () => {
    render(<PatternPage onBack={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: 'Pattern PDF' }))
    const dialog = screen.getByRole('dialog', { name: 'Export pattern' })
    fireEvent.click(within(dialog).getByLabelText('SVG'))

    expect(within(dialog).queryByLabelText('A4')).toBeNull()
    expect(within(dialog).queryByLabelText('Separate by colour')).toBeNull()
    const annotations = within(dialog).getByLabelText(
      'Annotations',
    ) as HTMLInputElement
    expect(annotations.checked).toBe(true)
    expect(
      within(dialog).getByRole('button', { name: 'Pattern SVG' }),
    ).toBeTruthy()

    fireEvent.click(within(dialog).getByLabelText('PDF'))
    expect(within(dialog).getByLabelText('A4')).toBeTruthy()
    expect(within(dialog).queryByLabelText('Annotations')).toBeNull()
  })

  it('opens the export modal and shows rotation optimization for A0/A1', () => {
    render(<PatternPage onBack={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: 'Pattern PDF' }))
    expect(
      screen.getByRole('dialog', { name: 'Export pattern' }),
    ).toBeTruthy()
    expect(
      (screen.getByLabelText('A4') as HTMLInputElement).checked,
    ).toBe(true)
    expect(screen.queryByLabelText('Rotation optimization')).toBeNull()

    fireEvent.click(screen.getByLabelText('A1'))
    expect(screen.getByLabelText('Rotation optimization')).toBeTruthy()
    expect(
      (screen.getByLabelText('Rotation optimization') as HTMLInputElement)
        .checked,
    ).toBe(true)
    expect(screen.getByText(/ripstop/i)).toBeTruthy()
    expect(
      (screen.getByLabelText('Separate by colour') as HTMLInputElement).checked,
    ).toBe(false)

    fireEvent.click(screen.getByLabelText('A0'))
    expect(screen.getByLabelText('Rotation optimization')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('A4'))
    expect(screen.queryByLabelText('Rotation optimization')).toBeNull()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Export pattern' })).toBeNull()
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

describe('PatternPage top tube pieces', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    useProjectStore.getState().reset()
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
        {
          id: 'velcro',
          kind: 'velcro-strap',
          points: [{ x: 50, y: 100 }],
          widthMm: 38,
        },
      ],
    })
  })

  it('shows the side panels, zip panel and bottom panel', () => {
    render(<PatternPage onBack={() => {}} />)

    expect(screen.getByText('Camera-side panel')).toBeTruthy()
    expect(screen.getByText('Far-side panel')).toBeTruthy()
    expect(screen.getByText('Zip panel strip (camera side)')).toBeTruthy()
    expect(screen.getByText('Zip panel strip (far side)')).toBeTruthy()
    expect(screen.getByText('Bottom panel strip')).toBeTruthy()
    expect(screen.getAllByText('Zipper panel').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Bottom panel').length).toBeGreaterThan(0)
  })

  it('does not show frame-bag-only legend or BOM items', () => {
    render(<PatternPage onBack={() => {}} />)

    expect(screen.queryByText(/Hydration port/)).toBeNull()
    expect(screen.queryByText(/Lace mark/)).toBeNull()
    expect(screen.getByText(/Free edge/)).toBeTruthy()
    expect(screen.getByText('Zipper')).toBeTruthy()
    expect(screen.getAllByText(/Velcro strap/).length).toBeGreaterThan(0)
  })
})
