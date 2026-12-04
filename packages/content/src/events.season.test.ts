import {
  SEASON_IDS,
  SeasonIdSchema,
  parseEventDefs,
  type EventDef,
  type SeasonId,
} from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { eventDefs } from './events.ts';

// Structural view until the schema task adds this optional field to EventDef.
const definitions: readonly (EventDef & { seasons?: SeasonId[] })[] = eventDefs;
const seasonalEvents = definitions.filter((event) => event.seasons !== undefined);

describe('T21-S3 seasonal content acceptance', () => {
  it.each(SEASON_IDS)('provides at least one random seasonal event for %s', (seasonId) => {
    const event = seasonalEvents.find((candidate) => candidate.seasons?.includes(seasonId));
    if (event === undefined) throw new Error(`Missing seasonal event for ${seasonId}`);
    expect(event.trigger.kind).toBe('random');
  });

  it('adds at least six distinct seasonal events', () => {
    expect(new Set(seasonalEvents.map(({ id }) => id)).size).toBeGreaterThanOrEqual(6);
  });

  it('validates every seasonal definition and its nonempty, unique season IDs', () => {
    expect(seasonalEvents.length).toBeGreaterThanOrEqual(6);
    for (const event of seasonalEvents) {
      const seasons = event.seasons;
      if (seasons === undefined) throw new Error(`Missing seasons for ${event.id}`);
      expect(event.trigger.kind).toBe('random');
      expect(seasons.length).toBeGreaterThan(0);
      expect(new Set(seasons).size).toBe(seasons.length);
      for (const season of seasons) expect(SeasonIdSchema.parse(season)).toBe(season);
      expect(parseEventDefs([event])).toEqual([event]);
    }
  });

  // apps/web/src/i18n/content-keys.test.ts already checks event.<id>.title,
  // event.<id>.body and event.<id>.<choice> in vi/en for every eventDef.
});
