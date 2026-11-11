import type { SimEvent } from '../sim/types.ts';
import type { EventDef, EventState, Weather } from './schema.ts';

export function initEventState(seed: number): EventState {
  void seed;
  throw new Error('not implemented');
}

export function nextEvent(
  es: EventState,
  ctx: {
    prevDistM: number;
    nextDistM: number;
    weather: Weather;
    prevWeather: Weather;
    simEvents: SimEvent[];
    fogZone: boolean;
  },
  defs: readonly EventDef[],
  ratePerKm: number,
): { eventState: EventState; event?: EventDef } {
  void es;
  void ctx;
  void defs;
  void ratePerKm;
  throw new Error('not implemented');
}
