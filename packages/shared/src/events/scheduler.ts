import { nextRandom } from '../sim/bike.ts';
import type { SeasonId } from '../season/season.ts';
import type { SimEvent } from '../sim/types.ts';
import type { EventDef, EventState, Weather } from './schema.ts';

// tại sao: sự kiện cần luồng RNG riêng để không thay đổi kết quả hỏng xe của sim.
const EVENT_SEED_SALT = 0x27d4eb2f;
// tại sao: giãn sự kiện ngẫu nhiên ít nhất 5 km để tránh liên tục chặn chuyến đi.
const RANDOM_COOLDOWN_M = 5000;
// tại sao: vị trí tính bằng mét nhưng xác suất được content cung cấp theo kilomet.
const METERS_PER_KM = 1000;

export function initEventState(seed: number): EventState {
  return { rngSeed: (seed ^ EVENT_SEED_SALT) >>> 0, lastEventM: 0, counts: {}, fogSeen: false };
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
    seasonId?: SeasonId;
  },
  defs: readonly EventDef[],
  ratePerKm: number,
): { eventState: EventState; event?: EventDef } {
  const eventState = { ...es, counts: { ...es.counts } };
  // tại sao: lọc mùa trước cả ưu tiên sự cố/thời tiết, không rút thêm RNG hay đổi thứ tự pool.
  const eligible = defs.filter(
    (def) =>
      (def.seasons === undefined ||
        (ctx.seasonId !== undefined && def.seasons.includes(ctx.seasonId))) &&
      (es.counts[def.id] ?? 0) < def.maxPerTrip,
  );
  const emit = (event: EventDef) => ({
    event,
    eventState: {
      ...eventState,
      lastEventM: ctx.nextDistM,
      counts: { ...eventState.counts, [event.id]: (eventState.counts[event.id] ?? 0) + 1 },
      fogSeen: es.fogSeen || event.trigger.kind === 'fogZone',
    },
  });
  for (const simEvent of ctx.simEvents) {
    if (simEvent.type !== 'breakdown') continue;
    const event = eligible.find(
      (def) => def.trigger.kind === 'fault' && def.trigger.fault === simEvent.fault,
    );
    if (event !== undefined) return emit(event);
  }
  if (!ctx.prevWeather.raining && ctx.weather.raining) {
    const event = eligible.find((def) => def.trigger.kind === 'rainStart');
    if (event !== undefined) return emit(event);
  }
  if (ctx.weather.fog && ctx.fogZone && !es.fogSeen) {
    const event = eligible.find((def) => def.trigger.kind === 'fogZone');
    if (event !== undefined) return emit(event);
  }
  if (ctx.nextDistM - es.lastEventM < RANDOM_COOLDOWN_M) return { eventState };
  const chance = 1 - (1 - ratePerKm) ** ((ctx.nextDistM - ctx.prevDistM) / METERS_PER_KM);
  const hit = nextRandom(eventState.rngSeed);
  eventState.rngSeed = hit.seed;
  if (hit.value >= chance) return { eventState };
  const pool = eligible.filter((def) => def.trigger.kind === 'random' && def.weight > 0);
  const totalWeight = pool.reduce((sum, def) => sum + def.weight, 0);
  if (totalWeight === 0) return { eventState };
  const selection = nextRandom(eventState.rngSeed);
  eventState.rngSeed = selection.seed;
  let threshold = selection.value * totalWeight;
  for (const event of pool) {
    threshold -= event.weight;
    if (threshold >= 0) continue;
    const picked = emit(event);
    // tại sao: vẫn rút từ cả nhóm rồi mới im lặng; bỏ khỏi nhóm thì sự kiện chặn xe sẽ dày hơn trước.
    return event.roadside ? { eventState: picked.eventState } : picked;
  }
  return { eventState };
}
