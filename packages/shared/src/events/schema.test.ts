import { describe, expect, it } from 'vitest';
import { EventDefsSchema, ForecastSchema, parseEventDefs, parseForecast } from './schema.ts';
import type { Effect, EventDef, Trigger } from './schema.ts';

function event(): EventDef {
  return {
    id: 'rain-start',
    trigger: { kind: 'rainStart' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      { id: 'shelter', effects: [{ type: 'money', delta: -20_000 }] },
      { id: 'continue', effects: [{ type: 'stamina', delta: -10 }] },
    ],
  };
}
const forecast = {
  hourly: {
    time: ['2026-11-11T00:00', '2026-11-11T01:00'],
    precipitation: [0, 0.3],
    weather_code: [3, 45],
  },
};

describe('EventDefsSchema / parseEventDefs', () => {
  it.each<Trigger>([
    { kind: 'random' },
    { kind: 'fault', fault: 'flatTyre' },
    { kind: 'rainStart' },
    { kind: 'fogZone' },
  ])('parses trigger $kind and preserves the contract data', (trigger) => {
    const defs = [{ ...event(), trigger }];
    expect(EventDefsSchema.safeParse(defs).success).toBe(true);
    expect(parseEventDefs(defs)).toEqual(defs);
  });

  it('accepts every effect variant, all item IDs and all fault IDs', () => {
    const effects: Effect[] = [
      { type: 'money', delta: 100 },
      { type: 'stamina', delta: -10 },
      { type: 'satiety', delta: 20 },
      { type: 'hydration', delta: 10 },
      { type: 'fuel', delta: 1 },
      { type: 'wait', minutes: 20, activity: 'resting' },
      { type: 'wait', minutes: 15, activity: 'idle' },
      ...(
        [
          'raincoat',
          'patch-kit',
          'tool-kit',
          'fuel-can',
          'water',
          'dry-food',
          'warm-jacket',
          'first-aid',
          'power-bank',
          'camera',
        ] as const
      ).flatMap((item): Effect[] => [
        { type: 'consumeItem', item },
        { type: 'gainItem', item },
      ]),
      ...(['flatTyre', 'brokenChain', 'brakeFade', 'overheat'] as const).map((fault): Effect => ({
        type: 'repair',
        fault,
      })),
    ];
    const defs = [
      {
        ...event(),
        choices: [
          { id: 'all', requires: ['camera'] as const, effects },
          { id: 'leave', effects: [] },
        ],
      },
    ];
    expect(parseEventDefs(defs)).toEqual(defs);
  });

  it.each([2, 3, 4])('accepts exactly %s choices', (count) => {
    const choices = Array.from({ length: count }, (_, i) => ({ id: `choice-${i}`, effects: [] }));
    expect(parseEventDefs([{ ...event(), choices }])).toEqual([{ ...event(), choices }]);
  });

  it.each([0, 1, 5])('rejects %s choices', (count) => {
    const choices = Array.from({ length: count }, (_, i) => ({ id: `choice-${i}`, effects: [] }));
    expect(() => parseEventDefs([{ ...event(), choices }])).toThrow();
  });

  it('rejects duplicate event IDs', () => {
    expect(() => parseEventDefs([event(), event()])).toThrow(/Event IDs must be unique/);
  });
  it('rejects duplicate choice IDs within one event', () => {
    expect(() =>
      parseEventDefs([
        {
          ...event(),
          choices: [
            { id: 'same', effects: [] },
            { id: 'same', effects: [] },
          ],
        },
      ]),
    ).toThrow(/Choice IDs/);
  });
  it('allows choice IDs to recur in different events', () => {
    const defs = [event(), { ...event(), id: 'other' }];
    expect(parseEventDefs(defs)).toEqual(defs);
  });
  it('rejects events where every choice requires an item', () => {
    const choices = event().choices.map((choice) => ({ ...choice, requires: ['camera'] }));
    expect(() => parseEventDefs([{ ...event(), choices }])).toThrow(/no items/);
  });
  it('rejects a nominal free exit with a negative money effect even if net money is positive', () => {
    const choices = event().choices.map((choice) => ({
      ...choice,
      effects: [
        { type: 'money', delta: 100 },
        { type: 'money', delta: -1 },
      ],
    }));
    expect(() => parseEventDefs([{ ...event(), choices }])).toThrow(/no money payment/);
  });
  it('accepts an empty requires list as requiring no items', () => {
    const def = event();
    def.choices[1] = { id: 'leave', requires: [], effects: [] };
    expect(parseEventDefs([def])).toEqual([def]);
  });
  it.each([
    { trigger: { kind: 'unknown' } },
    { trigger: { kind: 'fault', fault: 'puncture' } },
    {
      choices: [
        { id: 'bad', requires: ['umbrella'], effects: [] },
        { id: 'exit', effects: [] },
      ],
    },
    {
      choices: [
        { id: 'bad', effects: [{ type: 'consumeItem', item: 'umbrella' }] },
        { id: 'exit', effects: [] },
      ],
    },
    {
      choices: [
        { id: 'bad', effects: [{ type: 'wait', minutes: -1, activity: 'resting' }] },
        { id: 'exit', effects: [] },
      ],
    },
    {
      choices: [
        { id: 'bad', effects: [{ type: 'wait', minutes: 1, activity: 'sleeping' }] },
        { id: 'exit', effects: [] },
      ],
    },
    {
      choices: [
        { id: 'bad', effects: [{ type: 'money', delta: Infinity }] },
        { id: 'exit', effects: [] },
      ],
    },
    { weight: NaN },
    { weight: -1 },
    { maxPerTrip: 1.5 },
    { id: '' },
  ])('rejects invalid contract fields: %j', (overrides) => {
    expect(() => parseEventDefs([{ ...event(), ...overrides }])).toThrow();
  });
});

describe('ForecastSchema / parseForecast', () => {
  it('parses Open-Meteo hourly data and tolerates response metadata', () => {
    expect(parseForecast({ ...forecast, latitude: 23.05, timezone: 'Asia/Bangkok' })).toEqual(
      forecast,
    );
    expect(ForecastSchema.safeParse(forecast).success).toBe(true);
  });
  it.each(['precipitation', 'weather_code'] as const)('rejects unequal %s length', (field) => {
    expect(() => parseForecast({ hourly: { ...forecast.hourly, [field]: [0] } })).toThrow(
      /equal lengths/,
    );
  });
  it.each(['time', 'precipitation', 'weather_code'] as const)(
    'rejects missing hourly.%s',
    (field) => {
      const hourly: Record<string, unknown> = { ...forecast.hourly };
      delete hourly[field];
      expect(() => parseForecast({ hourly })).toThrow();
    },
  );
  it('rejects a missing hourly object', () => {
    expect(() => parseForecast({})).toThrow();
  });
  it.each([
    { precipitation: [0, '0.3'] },
    { precipitation: [0, NaN] },
    { weather_code: [3, '45'] },
    { time: [0, 1] },
  ])('rejects invalid hourly element types: %j', (overrides) => {
    expect(() => parseForecast({ hourly: { ...forecast.hourly, ...overrides } })).toThrow();
  });
});
