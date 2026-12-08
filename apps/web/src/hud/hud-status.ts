import { INJURY_MAX_STAMINA, SIM_CONSTANTS } from '@phuot/shared';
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
): ResourceBarModel {
  const max = resource === 'fuelL' ? SIM_CONSTANTS.tankL : 100;
  // Scaling by one preserves the exact readout on the 100-point bars without rounding drift.
  const fillPercent = Math.min(100, Math.max(0, (value ?? 0) * (100 / max)));
  return {
    fillPercent,
    capPercent: resource === 'stamina' && injury !== 'none' ? INJURY_MAX_STAMINA[injury] : null,
    max,
    danger:
      value !== undefined &&
      (resource === 'fuelL' ? value / max < 0.15 : resource === 'stamina' && value < 30),
  };
}

export type HudAlertKey = 'hud.outOfFuel' | 'hud.exhausted' | 'hud.breakdown';

export function hudAlertKey(sim: {
  fuelL: number;
  stamina: number;
  faults: readonly FaultId[];
}): HudAlertKey | undefined {
  if (sim.fuelL <= 0) return 'hud.outOfFuel';
  if (sim.stamina <= 0) return 'hud.exhausted';
  if (sim.faults.length > 0) return 'hud.breakdown';
  return undefined;
}
