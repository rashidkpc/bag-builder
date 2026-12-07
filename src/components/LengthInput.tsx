import { useEffect, useRef, useState } from 'react'
import {
  MM_PER_INCH,
  inputLengthValue,
  inputStep,
  parseInputLength,
  type UnitSystem,
} from '../lib/units'

function formattedLength(valueMm: number, units: UnitSystem): string {
  return Number.isFinite(valueMm) ? inputLengthValue(valueMm, units) : ''
}

/**
 * A length field that keeps what the user is typing instead of reformatting the
 * value on every keystroke. The store is still updated as soon as the draft
 * parses, so previews stay live; blur snapshots the canonical value.
 */
export function LengthInput({
  valueMm,
  units,
  onChange,
  id,
}: {
  valueMm: number
  units: UnitSystem
  onChange: (mm: number) => void
  id?: string
}) {
  const [draft, setDraft] = useState(() => formattedLength(valueMm, units))
  const [focused, setFocused] = useState(false)
  const previousUnits = useRef(units)

  useEffect(() => {
    if (previousUnits.current === units) return
    previousUnits.current = units
    setDraft(formattedLength(valueMm, units))
  }, [units, valueMm])

  const value = focused ? draft : formattedLength(valueMm, units)

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      value={value}
      onFocus={() => {
        setDraft(formattedLength(valueMm, units))
        setFocused(true)
      }}
      onChange={(event) => {
        const next = event.target.value
        setDraft(next)
        const parsed = parseInputLength(next, units)
        if (Number.isFinite(parsed)) onChange(parsed)
      }}
      onBlur={() => setFocused(false)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
          return
        }
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return

        event.preventDefault()
        const parsedDraft = parseInputLength(draft, units)
        const baseMm = Number.isFinite(parsedDraft) ? parsedDraft : valueMm
        if (!Number.isFinite(baseMm)) return

        const stepMm =
          inputStep(units) * (units === 'metric' ? 1 : MM_PER_INCH)
        const nextMm =
          baseMm + (event.key === 'ArrowUp' ? stepMm : -stepMm)
        onChange(nextMm)
        setDraft(formattedLength(nextMm, units))
      }}
    />
  )
}
