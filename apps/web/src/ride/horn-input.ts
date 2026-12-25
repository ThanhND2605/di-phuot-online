import type { SimSession } from './sim-session';

type HornRide = Pick<SimSession, 'preparing' | 'paused' | 'finished' | 'tandemRole'> & {
  photo?: object;
  cutscene?: object;
  activeCrash?: object;
  activeRescue?: object;
};

export function hornRideEnabled(sim: HornRide | undefined, fly = false): boolean {
  return Boolean(
    sim &&
    !fly &&
    !sim.preparing &&
    !sim.paused &&
    !sim.photo &&
    !sim.cutscene &&
    !sim.activeCrash &&
    !sim.activeRescue &&
    !sim.finished &&
    sim.tandemRole !== 'walker',
  );
}

export function hornKeyAllowed(event: KeyboardEvent): boolean {
  return signalKeyAllowed(event, 'KeyH');
}

/** Horn and wave: a plain key press that is not typing and not a browser shortcut. */
export function signalKeyAllowed(event: KeyboardEvent, code: string): boolean {
  return (
    event.code === code &&
    !event.repeat &&
    !event.defaultPrevented &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey &&
    !(
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable || event.target.closest('input, textarea, select'))
    )
  );
}
