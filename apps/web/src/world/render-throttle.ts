export interface RenderThrottleFlags {
  paused: boolean;
  cutscene: boolean;
  photo: boolean;
  activeCrash: boolean;
}

export function shouldThrottleRender({
  paused,
  cutscene,
  photo,
  activeCrash,
}: RenderThrottleFlags): boolean {
  // Presentation keeps animating while the simulation remains paused.
  return paused && !cutscene && !photo && !activeCrash;
}
