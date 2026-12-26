/* The modules the radio stands on, behind one door. */
import { lazy } from 'react'
import * as audio from '../../audio/index.ts'
import * as core from '../../core/index.ts'
import { usePrefs } from '../settings/prefs'

export { audio, core }
export type { Line, ListenSession } from '../../audio/index.ts'
export type Callsign = core.Callsign
export type DrillInfo = Omit<(typeof core.DRILL_KINDS)[number], 'kind'> & { kind: core.DrillKind | 'mixed' }
export const ChartMap = lazy(() => import('../../map/ChartMap'))

audio.setRadioAmount(usePrefs.getState().radio)
usePrefs.subscribe((p, was) => { if (p.radio !== was.radio) audio.setRadioAmount(p.radio) })
