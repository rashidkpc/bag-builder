// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AssemblyPage } from './AssemblyPage'
import { useProjectStore } from '../store/project'

describe('AssemblyPage', () => {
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
      confirmedMeasurements: { referenceLengthMm: 500, referenceLengthPx: 100, thicknessMm: 30 },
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
      ],
    })
  })

  it('shows the base assembly steps and the binding finish', () => {
    render(<AssemblyPage onBack={() => {}} />)

    expect(
      screen.getByRole('heading', { name: 'Assembly tutorial' }),
    ).toBeTruthy()
    expect(screen.getByText(/basic spatial reasoning/i)).toBeTruthy()
    expect(
      screen.queryByRole('navigation', { name: 'Assembly steps' }),
    ).toBeNull()
    expect(
      screen.getByRole('heading', { name: 'Test-fit the non-zipper side' }),
    ).toBeTruthy()
    expect(
      document
        .querySelector('#assembly-step-test-fit .assembly-piece-grid')
        ?.classList.contains('is-large'),
    ).toBe(true)
    expect(
      screen.getByRole('heading', { name: 'Cut the fabric pieces' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', {
        name: 'Mark the hardware and strip checkpoints',
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Build the padded perimeter strip' }),
    ).toBeTruthy()
    const stripStep = document.querySelector('#assembly-step-strip')
    expect(
      stripStep?.querySelectorAll('.assembly-strip-figure').length,
    ).toBe(1)
    expect(stripStep?.querySelector('.assembly-strip-legend')).toBeTruthy()
    expect(stripStep?.textContent).toContain('Stitch both long edges')
    expect(
      screen.getByRole('heading', {
        name: 'Join the zipper side and close the strip',
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', {
        name: 'Join the far side to the assembled camera side',
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', {
        name: 'Turn the bag right side out and test-fit it',
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Bind the inner seams' }),
    ).toBeTruthy()
    expect(screen.getAllByText('Edge binding').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Perimeter strip/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/lace cord/i)).toBeNull()
  })

  it('keeps pre-assembly and join steps greyscale', () => {
    render(<AssemblyPage onBack={() => {}} />)

    const testFit = document.querySelector('#assembly-step-test-fit')
    expect(testFit?.querySelectorAll('[fill="#fee2e2"]').length).toBe(0)

    const cut = document.querySelector('#assembly-step-cut')
    expect(cut?.querySelectorAll('[fill="#fee2e2"]').length).toBe(0)
    expect(cut?.querySelectorAll('.assembly-piece-grid').length).toBe(1)
    const cutStrip = cut?.querySelector('.assembly-strip-bar')
    expect(cutStrip?.textContent).toContain('Perimeter strip')
    expect(cutStrip?.textContent).toContain('2030 mm long')
    expect(
      cutStrip?.querySelectorAll('.assembly-strip-break').length,
    ).toBe(2)
    expect(
      cutStrip?.querySelectorAll('.assembly-strip-notch.is-corner').length,
    ).toBeGreaterThan(0)
    expect(cutStrip?.textContent).toContain('C1')

    const mark = document.querySelector('#assembly-step-mark')
    expect(mark?.querySelectorAll('[fill="#fee2e2"]').length).toBe(0)
    const stripDrawing = mark?.querySelector('.assembly-strip-bar')
    expect(
      stripDrawing?.querySelectorAll('.assembly-strip-seam').length,
    ).toBe(2)
    expect(
      stripDrawing?.querySelectorAll('.assembly-strip-break').length,
    ).toBe(2)
    expect(stripDrawing?.textContent).toContain('2030 mm long')

    const joinCamera = document.querySelector('#assembly-step-join-camera')
    expect(joinCamera?.querySelectorAll('[fill="#fee2e2"]').length).toBe(0)

    const joinFar = document.querySelector('#assembly-step-join-far')
    expect(joinFar?.querySelectorAll('[fill="#fee2e2"]').length).toBe(0)
    expect(joinFar?.querySelectorAll('.assembly-panel').length).toBe(2)
    expect(joinFar?.querySelector('.assembly-attached-strip')).toBeTruthy()
    expect(joinFar?.textContent).toContain('Assembled camera side')
    expect(joinFar?.textContent).toContain('Far side')
  })

  it('adds the optional body-hardware and zipper steps for a featured bag', () => {
    useProjectStore.setState({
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
          id: 'garage',
          kind: 'zipper-garage',
          points: [
            { x: 0, y: 10 },
            { x: 10, y: 0 },
          ],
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

    render(<AssemblyPage onBack={() => {}} />)

    expect(
      screen.getByRole('heading', { name: 'Sew and topstitch the splits' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Assemble the Zipper' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Install the zipper' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Add the zipper garage' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', {
        name: 'Mark the hardware and strip checkpoints',
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Attach the body hardware' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', {
        name: 'Join the zipper side and close the strip',
      }),
    ).toBeTruthy()
    expect(screen.getAllByText(/V1/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/L1/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Velcro strap/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Lace-on webbing tabs/).length).toBeGreaterThan(0)

    const markPill = (id: string) =>
      Array.from(document.querySelectorAll<HTMLElement>('.assembly-chip.mark')).find(
        (pill) => pill.textContent?.startsWith(id),
      )
    expect(markPill('V1')?.style.getPropertyValue('--mark-color')).toBe('#a21caf')
    expect(markPill('L1')?.style.getPropertyValue('--mark-color')).toBe('#ea580c')

    const materialPill = (stepId: string, name: string) => {
      const step = document.querySelector(`#assembly-step-${stepId}`)
      return Array.from(
        step?.querySelectorAll<HTMLElement>('.assembly-chip.material') ?? [],
      ).find((pill) => pill.textContent === name)
    }
    expect(
      materialPill('zipper-ends', 'Zipper')?.style.getPropertyValue(
        '--material-color',
      ),
    ).toBe('#dc2626')
    expect(
      materialPill('zipper', 'Zipper')?.style.getPropertyValue(
        '--material-color',
      ),
    ).toBe('#dc2626')
    expect(
      materialPill('hardware', 'Velcro strap')?.style.getPropertyValue(
        '--material-color',
      ),
    ).toBe('#a21caf')
    expect(
      materialPill('hardware', 'Lace-on webbing tabs')?.style.getPropertyValue(
        '--material-color',
      ),
    ).toBe('#ea580c')

    const zipperStep = document.querySelector('#assembly-step-zipper')
    const newZipperLine = Array.from(
      zipperStep?.querySelectorAll('line') ?? [],
    ).find((line) => line.querySelector('title')?.textContent === 'Zipper')
    expect(newZipperLine?.getAttribute('stroke')).toBe('#dc2626')

    const zipperEndsStep = document.querySelector('#assembly-step-zipper-ends')
    expect(
      zipperEndsStep?.querySelectorAll('path[fill="#fee2e2"]').length,
    ).toBe(0)
    expect(
      zipperEndsStep?.querySelectorAll('path[fill="#f0efeb"]').length,
    ).toBeGreaterThan(0)
    const zipperEndLabels = Array.from(
      zipperEndsStep?.querySelectorAll('.assembly-piece-thumb-label') ?? [],
    ).map((label) => label.textContent ?? '')
    expect(zipperEndLabels.length).toBe(2)
    expect(zipperEndLabels.some((label) => label.includes('×2'))).toBe(false)
    const zipperFigure = zipperEndsStep?.querySelector(
      '.assembly-zipper-figure',
    )
    expect(zipperFigure?.textContent).toContain('Zipper')
    expect(zipperFigure?.querySelector('svg')?.getAttribute('viewBox')).toBe(
      '0 0 360 76',
    )
    expect(zipperFigure?.querySelector('title')?.textContent).toContain(
      'Closed zipper',
    )

    const garageStep = document.querySelector('#assembly-step-garage')
    expect(
      garageStep?.querySelector('.assembly-chip.piece')?.classList.contains(
        'is-new',
      ),
    ).toBe(true)
    const installedZipperLine = Array.from(
      garageStep?.querySelectorAll('line') ?? [],
    ).find((line) => line.querySelector('title')?.textContent === 'Zipper')
    expect(installedZipperLine?.getAttribute('stroke')).toBe('#6d6254')
    expect(
      garageStep?.querySelector('polyline[stroke-dasharray="6 3"]'),
    ).toBeTruthy()
    const freeEdgeLine = Array.from(
      garageStep?.querySelectorAll('line') ?? [],
    ).find((line) =>
      line.querySelector('title')?.textContent?.startsWith('Free edge'),
    )
    expect(freeEdgeLine?.getAttribute('stroke-dasharray')).toBeNull()
    expect(
      garageStep?.querySelector('polygon[fill="#fee2e2"]'),
    ).toBeTruthy()
  })

  it('marks the hydration port on both side-panel diagrams', () => {
    useProjectStore.setState({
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
      ],
    })
    render(<AssemblyPage onBack={() => {}} />)

    const hasPortMarker = (stepId: string) => {
      const step = document.querySelector(`#assembly-step-${stepId}`)
      return Array.from(step?.querySelectorAll('g') ?? []).some(
        (group) =>
          group.querySelector('title')?.textContent === 'H1 Hydration port',
      )
    }
    expect(hasPortMarker('join-camera')).toBe(true)
    expect(hasPortMarker('join-far')).toBe(true)
  })
})

describe('AssemblyPage top tube', () => {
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

  it('shows the top tube assembly steps and no garage step', () => {
    render(<AssemblyPage onBack={() => {}} />)

    expect(
      screen.getByRole('heading', { name: 'Assemble the zipper panel' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', {
        name: 'Join the zip panel to the bottom panel',
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', {
        name: 'Join the camera side to the gusset loop',
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Bind the inner seams' }),
    ).toBeTruthy()
    expect(
      screen.queryByRole('heading', { name: 'Add the zipper garage' }),
    ).toBeNull()
    expect(
      document.querySelector('#assembly-step-gusset-loop .assembly-diagram'),
    ).toBeTruthy()
  })
})
