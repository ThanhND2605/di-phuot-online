import { HUD_RESOURCES, INJURY_MAX_STAMINA, SIM_CONSTANTS } from '@phuot/shared';
import type { FaultId, HudLevel, HudLevels, HudResource, InjuryLevel } from '@phuot/shared';

export type { HudResource };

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

// Missing telemetry is neutral; an empty known resource still needs a warning.
export function resourceGaugeLevel(
  resource: HudResource,
  value: number | undefined,
  injury: InjuryLevel,
): HudLevel {
  if (value === undefined) return 'ok';
  const model = resourceBarModel(resource, value, injury);
  if (model.danger || model.fillPercent < 25) return 'low';
  return model.fillPercent < 50 ? 'warn' : 'ok';
}

/** The part of the ride the gauges look at. */
type Drained = Readonly<Record<HudResource, number>> & { injury?: InjuryLevel | undefined };

/** How full all four are, for the rules on what the ride screen shows. */
export function hudLevels(sim: Drained): HudLevels {
  const levels: HudLevels = {};
  for (const resource of HUD_RESOURCES)
    levels[resource] = resourceGaugeLevel(resource, sim[resource], sim.injury ?? 'none');
  return levels;
}

/** Whole percent for people to read. Only an empty one says 0: the last drop still counts. */
export function percentLeft(
  resource: HudResource,
  value: number | undefined,
  injury: InjuryLevel,
): number {
  const { fillPercent } = resourceBarModel(resource, value, injury);
  return fillPercent > 0 ? Math.max(1, Math.round(fillPercent)) : 0;
}

/**
 * The gauges that need a word, most urgent first. An empty tank and an empty rider have a message
 * of their own, which would only be said twice.
 */
export function gaugePills(
  shown: readonly HudResource[],
  sim: Drained,
  most: number,
): HudResource[] {
  const levels = hudLevels(sim);
  const urgent = (level: HudLevel) =>
    shown.filter(
      (resource) =>
        levels[resource] === level &&
        !(sim[resource] <= 0 && (resource === 'fuelL' || resource === 'stamina')),
    );
  return [...urgent('low'), ...urgent('warn')].slice(0, most);
}
