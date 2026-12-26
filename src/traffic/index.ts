import type { Scenario, TrafficAircraft } from '../core/types'
import type { Airport } from '../map/data'
import { ambientTraffic } from './ambient'

export { TrafficSim, type Own, type Shown } from './sim'
export type { TPose } from './track'
export { ambientTraffic } from './ambient'

/** Everyone else in the air: the aircraft the scenario names, or quiet background when it names none. */
export const trafficFor = (sc: Scenario, airports: Airport[]): TrafficAircraft[] => [...(sc.traffic ?? []), ...ambientTraffic(sc, airports)]
