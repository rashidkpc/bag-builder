import { beforeEach } from 'vitest'
import { useUnitStore } from './store/units'

/**
 * Size assertions in the suite are written in millimetres, so pin the unit
 * system instead of inheriting the product default (inches).
 */
beforeEach(() => {
  useUnitStore.setState({ units: 'metric' })
})
