import { afterEach, expect, it } from 'vitest';
import { defaultMotorbike, difficulties, economy, haGiangPois, haGiangRoute } from '@phuot/content';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

const ride = () => ({ distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 });
function session(query: string) {
  return new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(`km=0&seed=1&${query}`),
    ride(),
    { economy, haGiangPois },
    haGiangRoute,
  );
}
afterEach(() => useGameStore.setState(null, true));
it.each([0, 7, 12, 23])('starts hour %i in day zero', (hour) => {
  expect(session(`hour=${hour}`).state.clockMin).toBe(hour * 60);
});
it.each(['', '-1', '24', '12.5', 'noon', 'Infinity'])('ignores invalid hour %s', (hour) => {
  expect(session(`hour=${hour}`).state.clockMin).toBe(session('').state.clockMin);
});
it.each([
  ['clear', false, false],
  ['rain', true, false],
  ['fog', false, true],
] as const)('forces %s across simulation steps', (name, raining, fog) => {
  const sim = session(`weather=${name}`);
  expect(sim.weather).toEqual({ raining, fog });
  sim.commit(ride(), ride(), 0.05, 0, 0);
  expect(sim.weather).toEqual({ raining, fog });
});
it('ignores unknown weather', () => {
  expect(session('weather=snow').weather).toEqual(session('').weather);
});
