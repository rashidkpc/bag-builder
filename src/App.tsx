import { useEffect, useRef, useState } from 'react'
import { useProjectStore } from './store/project'
import { useUnitStore } from './store/units'
import { FEATURE_LABELS } from './featureLabels'
import { bagTypeDefinition } from './bagTypes'
import { referenceLineComplete } from './model'
import type { BagType, FeatureKind } from './model'
import {
  clearImage,
  clearStorage,
  loadImage,
  loadProject,
  saveImage,
  saveProject,
} from './lib/persist'
import {
  backupFileName,
  createProjectBackup,
  parseProjectBackup,
} from './lib/backup'
import { loadImageFile } from './lib/image'
import {
  EXAMPLE_IMAGE_SIZE,
  EXAMPLE_PROJECT,
  scaleExampleProject,
} from './exampleProject'
import { TraceStage } from './components/TraceStage'
import { FeaturesPanel } from './components/FeaturesPanel'
import { PatternPage } from './components/PatternPage'
import { AssemblyPage } from './components/AssemblyPage'
import { BagTypeIntro } from './components/BagTypeIntro'
import './App.css'

/** A required feature is present and has the anchors its pattern needs. */
function requiredFeatureSatisfied(
  kind: FeatureKind,
  features: { kind: FeatureKind; points: unknown[] }[],
): boolean {
  const feature = features.find((item) => item.kind === kind)
  if (!feature) return false
  if (kind === 'hydration-port') return feature.points.length >= 1
  if (kind === 'perimeter-zipper') return feature.points.length >= 2
  return true
}

function requiredFeatureName(kind: FeatureKind): string {
  return FEATURE_LABELS[kind].toLowerCase()
}

type View = 'bag' | 'pattern' | 'assembly'

function viewFromHash(): View {
  if (window.location.hash === '#pattern') return 'pattern'
  if (window.location.hash === '#assembly') return 'assembly'
  return 'bag'
}

export default function App() {
  const bagType = useProjectStore((s) => s.bagType)
  const chooseBagType = useProjectStore((s) => s.chooseBagType)
  const image = useProjectStore((s) => s.image)
  const polygon = useProjectStore((s) => s.polygon)
  const referenceLine = useProjectStore((s) => s.referenceLine)
  const thicknessMm = useProjectStore((s) => s.thicknessMm)
  const features = useProjectStore((s) => s.features)
  const units = useUnitStore((s) => s.units)
  const setUnits = useUnitStore((s) => s.setUnits)
  const setImage = useProjectStore((s) => s.setImage)
  const hydrate = useProjectStore((s) => s.hydrate)
  const reset = useProjectStore((s) => s.reset)

  const [view, setView] = useState<View>(() => viewFromHash())
  const [mountedViews, setMountedViews] = useState(() => ({
    pattern: view === 'pattern',
    assembly: view === 'assembly',
  }))
  const [hydrated, setHydrated] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [stageStartMode, setStageStartMode] = useState<'design' | 'simulate'>(
    'design',
  )
  const activeBagType: BagType = bagType ?? 'frame'
  const bagTypeDef = bagTypeDefinition(activeBagType)
  const showIntro = bagType == null && image == null && polygon.length === 0
  const fileRef = useRef<HTMLInputElement | null>(null)
  const backupFileRef = useRef<HTMLInputElement | null>(null)
  const scrollPositions = useRef<Record<View, number>>({
    bag: 0,
    pattern: 0,
    assembly: 0,
  })
  const viewRef = useRef(view)
  viewRef.current = view

  const scrollElementFor = (target: View): HTMLElement | null => {
    const selector =
      target === 'pattern'
        ? '.pattern-page'
        : target === 'assembly'
          ? '.assembly-page'
          : '.workspace'
    return document.querySelector<HTMLElement>(selector)
  }

  const saveScroll = (target: View) => {
    const element = scrollElementFor(target)
    if (element) scrollPositions.current[target] = element.scrollTop
  }

  // Restore any saved project on first load.
  useEffect(() => {
    let alive = true
    void (async () => {
      const [project, img] = await Promise.all([loadProject(), loadImage()])
      if (!alive) return
      if (project || img) {
        hydrate({
          bagType: project?.bagType ?? 'frame',
          polygon: project?.polygon,
          referenceLine: project?.referenceLine,
          thicknessMm: project?.thicknessMm,
          features: project?.features,
          velcroWidthMm: project?.velcroWidthMm,
          mirrorSplitsToFarSide: project?.mirrorSplitsToFarSide,
          patternColors: project?.patternColors,
          image: img,
        })
      }
      setHydrated(true)
    })()
    return () => {
      alive = false
    }
  }, [hydrate])

  useEffect(() => {
    setMountedViews((mounted) => {
      if (view === 'pattern' && !mounted.pattern) {
        return { ...mounted, pattern: true }
      }
      if (view === 'assembly' && !mounted.assembly) {
        return { ...mounted, assembly: true }
      }
      return mounted
    })
  }, [view])

  useEffect(() => {
    const element = scrollElementFor(view)
    if (!element) return
    const frame = window.requestAnimationFrame(() => {
      element.scrollTop = scrollPositions.current[view]
    })
    return () => window.cancelAnimationFrame(frame)
  }, [view])

  useEffect(() => {
    const onHashChange = () => {
      saveScroll(viewRef.current)
      const next = viewFromHash()
      if (next === 'pattern' || next === 'assembly') {
        setMountedViews((m) =>
          m[next] ? m : { ...m, [next]: true },
        )
      }
      setView(next)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Persist edits (debounced) and the image.
  useEffect(() => {
    if (!hydrated) return
    let timer: number | undefined
    const unsubscribe = useProjectStore.subscribe((state, prev) => {
      if (
        state.bagType !== prev.bagType ||
        state.polygon !== prev.polygon ||
        state.referenceLine !== prev.referenceLine ||
        state.thicknessMm !== prev.thicknessMm ||
        state.features !== prev.features ||
        state.velcroWidthMm !== prev.velcroWidthMm ||
        state.mirrorSplitsToFarSide !== prev.mirrorSplitsToFarSide ||
        state.patternColors !== prev.patternColors
      ) {
        if (timer) window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          const s = useProjectStore.getState()
          if (s.bagType == null) return
          saveProject({
            bagType: s.bagType,
            polygon: s.polygon,
            referenceLine: s.referenceLine,
            thicknessMm: s.thicknessMm,
            features: s.features,
            velcroWidthMm: s.velcroWidthMm,
            mirrorSplitsToFarSide: s.mirrorSplitsToFarSide,
            patternColors: s.patternColors,
          })
        }, 300)
      }
      if (state.image !== prev.image) {
        if (state.image) void saveImage(state.image)
      }
    })
    return () => {
      unsubscribe()
      if (timer) window.clearTimeout(timer)
    }
  }, [hydrated])

  const openPattern = () => {
    saveScroll(view)
    setMountedViews((m) => (m.pattern ? m : { ...m, pattern: true }))
    setView('pattern')
    window.location.hash = 'pattern'
  }

  const backToBag = () => {
    saveScroll(view)
    setView('bag')
    window.location.hash = ''
  }

  const openAssembly = () => {
    saveScroll(view)
    setMountedViews((m) => (m.assembly ? m : { ...m, assembly: true }))
    setView('assembly')
    window.location.hash = 'assembly'
  }

  const backToPattern = () => {
    saveScroll(view)
    setMountedViews((m) => (m.pattern ? m : { ...m, pattern: true }))
    setView('pattern')
    window.location.hash = 'pattern'
  }

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('That file does not look like an image.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const img = await loadImageFile(file)
      setStageStartMode('design')
      setImage(img)
      backToBag()
    } catch {
      setError('Could not read that image. Try another file.')
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async () => {
    if (
      !window.confirm(
        'Start over? This clears the photo and the outlined bag and returns to the bag type chooser.',
      )
    ) {
      return
    }
    setStageStartMode('design')
    reset()
    setMountedViews({ pattern: false, assembly: false })
    setView('bag')
    window.location.hash = ''
    await clearStorage()
  }

  const handleLoadExample = async () => {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(
        `${import.meta.env.BASE_URL}example/bike.webp`,
      )
      if (!response.ok) throw new Error('Could not load the example photo.')
      const blob = await response.blob()
      const file = new File([blob], 'example-bike.webp', {
        type: blob.type || 'image/webp',
      })
      const img = await loadImageFile(file)
      const example = scaleExampleProject(
        EXAMPLE_PROJECT,
        img,
        EXAMPLE_IMAGE_SIZE,
      )
      setStageStartMode('simulate')
      hydrate({
        bagType: 'frame',
        polygon: example.polygon,
        referenceLine: example.referenceLine,
        thicknessMm: example.thicknessMm,
        features: example.features,
        velcroWidthMm: example.velcroWidthMm,
        mirrorSplitsToFarSide: example.mirrorSplitsToFarSide,
        patternColors: example.patternColors,
        image: img,
      })
      backToBag()
    } catch {
      setError('Could not load the example bag. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const handleExportBackup = () => {
    const state = useProjectStore.getState()
    if (state.bagType == null && state.image == null && state.polygon.length === 0) {
      setError('There is no design to export yet.')
      return
    }
    const project = {
      version: 1 as const,
      bagType: state.bagType ?? undefined,
      polygon: state.polygon,
      referenceLine: state.referenceLine,
      thicknessMm: state.thicknessMm,
      features: state.features,
      velcroWidthMm: state.velcroWidthMm,
      mirrorSplitsToFarSide: state.mirrorSplitsToFarSide,
      patternColors: state.patternColors,
    }
    const backup = createProjectBackup(project, state.image)
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = backupFileName(state.bagType ?? undefined)
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleImportBackup = async (file: File | null | undefined) => {
    if (!file) return
    setError(null)
    try {
      const { project, image: importedImage } = parseProjectBackup(
        await file.text(),
      )
      setStageStartMode('design')
      hydrate({ ...project, image: importedImage })
      saveProject(project)
      if (importedImage) await saveImage(importedImage)
      else await clearImage()
      setMountedViews({ pattern: false, assembly: false })
      setView('bag')
      window.location.hash = ''
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : 'Could not import that backup.',
      )
    }
  }

  if (!hydrated) {
    return <div className="boot">Loading…</div>
  }

  const missingRequiredFeatures = bagTypeDef.requiredFeatureKinds.filter(
    (kind) => !requiredFeatureSatisfied(kind, features),
  )
  const requiredFeatureHint =
    missingRequiredFeatures.length > 0
      ? `Add ${missingRequiredFeatures
          .map((kind) => `a ${requiredFeatureName(kind)}`)
          .join(' and ')} before generating the pattern.`
      : undefined
  const canOpenPattern =
    polygon.length >= 3 &&
    referenceLineComplete(referenceLine) &&
    thicknessMm > 0 &&
    missingRequiredFeatures.length === 0
  const showSidebar = image != null || polygon.length > 0
  const chooseType = (type: BagType) => {
    chooseBagType(type)
    setMountedViews({ pattern: false, assembly: false })
    setView('bag')
    window.location.hash = ''
  }

  const changeBagType = () => {
    reset()
    setMountedViews({ pattern: false, assembly: false })
    setView('bag')
    window.location.hash = ''
    void clearStorage()
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <div>
            <div className="brand-title">
              <div className="unit-switch" role="group" aria-label="Measurement units">
                <button
                  type="button"
                  className={units === 'metric' ? 'active' : ''}
                  onClick={() => setUnits('metric')}
                >
                  mm
                </button>
                <button
                  type="button"
                  className={units === 'imperial' ? 'active' : ''}
                  onClick={() => setUnits('imperial')}
                >
                  in
                </button>
              </div>
              <h1>{showIntro ? 'Bag Builder' : bagTypeDef.appTitle}</h1>
            </div>
            <p>
              {showIntro
                ? 'Choose a bag type to design a custom bag.'
                : bagTypeDef.tagline}
            </p>
          </div>
        </div>
        <div className="header-actions">
          {!showIntro && view === 'pattern' && (
            <>
              <button type="button" className="btn ghost" onClick={backToBag}>
                ← Back to bag
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={openAssembly}
                disabled={!canOpenPattern}
              >
                Assembly tutorial <span aria-hidden="true">→</span>
              </button>
            </>
          )}
          {!showIntro && view === 'assembly' && (
            <button type="button" className="btn ghost" onClick={backToPattern}>
              ← Back to pattern
            </button>
          )}
          {!showIntro && view === 'bag' && showSidebar && (
            <>
              <button
                type="button"
                className="header-reset"
                onClick={() => void handleReset()}
              >
                Start Over
              </button>
              <span className="pattern-cta">
                <button
                  type="button"
                  className="btn primary"
                  onClick={openPattern}
                  disabled={!canOpenPattern}
                  aria-describedby={
                    requiredFeatureHint ? 'pattern-required-hint' : undefined
                  }
                >
                  Get the Pattern <span aria-hidden="true">→</span>
                </button>
                {requiredFeatureHint && (
                  <span
                    id="pattern-required-hint"
                    className="pattern-cta-tooltip"
                    role="tooltip"
                  >
                    {requiredFeatureHint}
                  </span>
                )}
              </span>
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void handleFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}
      {busy && <div className="banner">Loading image…</div>}

      {showIntro ? (
        <BagTypeIntro onChoose={chooseType} />
      ) : (
      <div className="view-stack">
        <div className="view-pane" hidden={view !== 'bag'}>
      <main className="workspace">
        <section
          className={`stage-wrap${dragOver ? ' drag-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            void handleFile(e.dataTransfer.files?.[0])
          }}
        >
          {image ? (
            <TraceStage
              onReplacePhoto={() => fileRef.current?.click()}
              initialMode={stageStartMode}
            />
          ) : (
            <div className="empty">
              <div className="empty-card">
                <h2>Upload a side-on photo of your bike</h2>
                <p>
                  {activeBagType === 'top-tube'
                    ? 'Shoot the top tube square-on, with the whole bag in view. Then draw and measure the reference line, and trace the bag outline.'
                    : 'Shoot the frame square-on, from a few metres back, with the whole front triangle in view. Then draw and measure the reference line, and trace the bag outline.'}
                </p>
                <div className="empty-actions">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => fileRef.current?.click()}
                  >
                    Choose photo
                  </button>
                  {activeBagType === 'frame' && (
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => void handleLoadExample()}
                      disabled={busy}
                    >
                      See an example
                    </button>
                  )}
                  <button type="button" className="btn ghost" onClick={changeBagType}>
                    Change bag type
                  </button>
                </div>
                <p className="muted">or drag &amp; drop an image here</p>
              </div>
            </div>
          )}
        </section>

        {showSidebar && (
          <aside className="sidebar">
            <div className="sidebar-scroll">
              <FeaturesPanel />
            </div>
            <div className="sidebar-foot">
              <button
                type="button"
                className="sidebar-link"
                onClick={handleExportBackup}
              >
                Export backup
              </button>
              <button
                type="button"
                className="sidebar-link"
                onClick={() => backupFileRef.current?.click()}
              >
                Import backup
              </button>
              <input
                ref={backupFileRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  void handleImportBackup(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </div>
          </aside>
        )}
      </main>
        </div>
        {mountedViews.pattern && (
          <div className="view-pane" hidden={view !== 'pattern'}>
            <PatternPage onBack={backToBag} active={view === 'pattern'} />
          </div>
        )}
        {mountedViews.assembly && (
          <div className="view-pane" hidden={view !== 'assembly'}>
            <AssemblyPage onBack={backToPattern} />
          </div>
        )}
      </div>
      )}
    </div>
  )
}
