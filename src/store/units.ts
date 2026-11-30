import { create } from 'zustand'
import { UNITS_STORAGE_KEY, type UnitSystem } from '../lib/units'

interface UnitStore {
  units: UnitSystem
  setUnits: (units: UnitSystem) => void
}

function initialUnits(): UnitSystem {
  try {
    return localStorage.getItem(UNITS_STORAGE_KEY) === 'imperial'
      ? 'imperial'
      : 'metric'
  } catch {
    return 'metric'
  }
}

export const useUnitStore = create<UnitStore>((set) => ({
  units: initialUnits(),
  setUnits: (units) => {
    try {
      localStorage.setItem(UNITS_STORAGE_KEY, units)
    } catch {
      /* storage may be unavailable */
    }
    set({ units })
  },
}))

export function useUnits(): UnitSystem {
  return useUnitStore((state) => state.units)
}
