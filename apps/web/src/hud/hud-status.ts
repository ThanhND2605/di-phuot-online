import type { FaultId, InjuryLevel } from '@phuot/shared';

export type HudResource = 'fuelL' | 'stamina' | 'satiety' | 'hydration';

export interface ResourceBarModel {
  fillPercent: number;
  capPercent: number | null;
  max: number;
  danger: boolean;
}

export function resourceBarModel(
  resource: HudResource,
  value: number | undefined,
  injury: InjuryLevel,
): ResourceBarModel;
export function resourceBarModel(): ResourceBarModel {
  throw new Error('not implemented');
}

export type HudAlertKey = 'hud.outOfFuel' | 'hud.exhausted' | 'hud.breakdown';

export function hudAlertKey(sim: {
  fuelL: number;
  stamina: number;
  faults: readonly FaultId[];
}): HudAlertKey | undefined;
export function hudAlertKey(): HudAlertKey | undefined {
  throw new Error('not implemented');
}
