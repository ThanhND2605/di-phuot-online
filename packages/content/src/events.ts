import { parseEventDefs, type DifficultyId } from '@phuot/shared';

export const eventDefs = parseEventDefs([
  {
    id: 'flat-tyre',
    trigger: { kind: 'fault', fault: 'flatTyre' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      {
        id: 'patch',
        requires: ['patch-kit'],
        effects: [
          { type: 'consumeItem', item: 'patch-kit' },
          { type: 'wait', minutes: 20, activity: 'idle' },
          { type: 'repair', fault: 'flatTyre' },
        ],
      },
      {
        id: 'mechanic',
        effects: [
          { type: 'money', delta: -150_000 },
          { type: 'wait', minutes: 45, activity: 'idle' },
          { type: 'repair', fault: 'flatTyre' },
        ],
      },
      { id: 'walk', effects: [] },
    ],
  },
  {
    id: 'broken-chain',
    trigger: { kind: 'fault', fault: 'brokenChain' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      {
        id: 'fix',
        requires: ['tool-kit'],
        effects: [
          { type: 'consumeItem', item: 'tool-kit' },
          { type: 'wait', minutes: 30, activity: 'idle' },
          { type: 'repair', fault: 'brokenChain' },
        ],
      },
      {
        id: 'rescue',
        effects: [
          { type: 'money', delta: -300_000 },
          { type: 'wait', minutes: 90, activity: 'idle' },
          { type: 'repair', fault: 'brokenChain' },
        ],
      },
      { id: 'walk', effects: [] },
    ],
  },
  {
    id: 'brake-fade',
    trigger: { kind: 'fault', fault: 'brakeFade' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      {
        id: 'cool',
        effects: [
          { type: 'wait', minutes: 30, activity: 'resting' },
          { type: 'repair', fault: 'brakeFade' },
        ],
      },
      {
        id: 'adjust',
        requires: ['tool-kit'],
        effects: [
          { type: 'consumeItem', item: 'tool-kit' },
          { type: 'wait', minutes: 10, activity: 'idle' },
          { type: 'repair', fault: 'brakeFade' },
        ],
      },
    ],
  },
  {
    id: 'overheat',
    trigger: { kind: 'fault', fault: 'overheat' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      {
        id: 'rest',
        effects: [
          { type: 'wait', minutes: 40, activity: 'resting' },
          { type: 'repair', fault: 'overheat' },
        ],
      },
      { id: 'continue', effects: [] },
    ],
  },
  {
    id: 'rain-start',
    trigger: { kind: 'rainStart' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      { id: 'raincoat', requires: ['raincoat'], effects: [] },
      {
        id: 'shelter',
        effects: [
          { type: 'money', delta: -20_000 },
          { type: 'wait', minutes: 60, activity: 'resting' },
          { type: 'hydration', delta: 10 },
        ],
      },
      { id: 'ride', effects: [{ type: 'stamina', delta: -10 }] },
    ],
  },
  {
    id: 'fog-ma-pi-leng',
    trigger: { kind: 'fogZone' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      { id: 'lights', effects: [{ type: 'wait', minutes: 20, activity: 'idle' }] },
      {
        id: 'jacket',
        requires: ['warm-jacket'],
        effects: [
          { type: 'wait', minutes: 45, activity: 'resting' },
          { type: 'stamina', delta: 5 },
        ],
      },
      { id: 'continue', effects: [{ type: 'stamina', delta: -10 }] },
    ],
  },
  {
    id: 'corn-seller',
    trigger: { kind: 'random' },
    weight: 3,
    maxPerTrip: 2,
    roadside: true,
    choices: [
      {
        id: 'buy',
        effects: [
          { type: 'money', delta: -20_000 },
          { type: 'satiety', delta: 20 },
        ],
      },
      { id: 'pass', effects: [] },
    ],
  },
  {
    id: 'tea-invite',
    trigger: { kind: 'random' },
    weight: 2,
    maxPerTrip: 2,
    roadside: true,
    choices: [
      {
        id: 'join',
        effects: [
          { type: 'wait', minutes: 20, activity: 'resting' },
          { type: 'hydration', delta: 20 },
          { type: 'stamina', delta: 5 },
        ],
      },
      { id: 'pass', effects: [] },
    ],
  },
  {
    id: 'photo-kids',
    trigger: { kind: 'random' },
    weight: 2,
    maxPerTrip: 1,
    roadside: true,
    choices: [
      { id: 'photo', requires: ['camera'], effects: [{ type: 'stamina', delta: 5 }] },
      { id: 'wave', effects: [] },
    ],
  },
  {
    id: 'lost-way',
    trigger: { kind: 'random' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      { id: 'map', requires: ['power-bank'], effects: [] },
      { id: 'ask', effects: [{ type: 'wait', minutes: 15, activity: 'idle' }] },
    ],
  },
  // tại sao: trọng số và giới hạn cùng mức sự kiện cũ để cảnh mùa không lấn át cả chuyến đi.
  {
    id: 'cho-tet',
    seasons: ['hoa-dao'],
    trigger: { kind: 'random' },
    weight: 2,
    maxPerTrip: 1,
    roadside: true,
    choices: [
      {
        id: 'ghe',
        effects: [
          { type: 'money', delta: -20_000 },
          { type: 'wait', minutes: 20, activity: 'resting' },
          { type: 'satiety', delta: 20 },
        ],
      },
      { id: 'di-tiep', effects: [] },
    ],
  },
  {
    id: 'trau-qua-duong',
    seasons: ['nuoc-do'],
    trigger: { kind: 'random' },
    weight: 2,
    maxPerTrip: 1,
    choices: [
      { id: 'cho', effects: [{ type: 'wait', minutes: 10, activity: 'resting' }] },
      {
        id: 'dat-xe',
        effects: [
          { type: 'wait', minutes: 5, activity: 'idle' },
          { type: 'stamina', delta: -5 },
        ],
      },
    ],
  },
  {
    id: 'dan-de-qua-duong',
    // tại sao: mùa nước đổ đã có trâu qua đường, thêm dê nữa thì hai sự kiện giống hệt nhau.
    seasons: ['hoa-dao', 'he-lua-xanh', 'lua-chin', 'tam-giac-mach', 'hoa-cai'],
    trigger: { kind: 'random' },
    weight: 2,
    maxPerTrip: 2,
    choices: [
      { id: 'cho', effects: [{ type: 'wait', minutes: 10, activity: 'resting' }] },
      {
        id: 'dat-xe',
        effects: [
          { type: 'wait', minutes: 5, activity: 'idle' },
          { type: 'stamina', delta: -5 },
        ],
      },
    ],
  },
  {
    id: 'sat-lo-nho',
    seasons: ['he-lua-xanh'],
    trigger: { kind: 'random' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      { id: 'cho', effects: [{ type: 'wait', minutes: 30, activity: 'resting' }] },
      {
        id: 'giup-don',
        effects: [
          { type: 'wait', minutes: 20, activity: 'idle' },
          { type: 'stamina', delta: -10 },
        ],
      },
    ],
  },
  {
    id: 'mua-gat',
    seasons: ['lua-chin'],
    trigger: { kind: 'random' },
    weight: 2,
    maxPerTrip: 2,
    roadside: true,
    choices: [
      {
        id: 'uong-nuoc',
        effects: [
          { type: 'wait', minutes: 15, activity: 'resting' },
          { type: 'hydration', delta: 15 },
        ],
      },
      {
        id: 'chup-anh',
        requires: ['camera'],
        effects: [
          { type: 'wait', minutes: 10, activity: 'idle' },
          { type: 'stamina', delta: 5 },
        ],
      },
      { id: 'di-tiep', effects: [] },
    ],
  },
  {
    id: 'banh-tam-giac-mach',
    seasons: ['tam-giac-mach'],
    trigger: { kind: 'random' },
    weight: 3,
    maxPerTrip: 2,
    roadside: true,
    choices: [
      {
        id: 'mua',
        effects: [
          { type: 'money', delta: -20_000 },
          { type: 'satiety', delta: 20 },
        ],
      },
      { id: 'di-tiep', effects: [] },
    ],
  },
  {
    id: 'suong-muoi',
    seasons: ['hoa-cai'],
    trigger: { kind: 'random' },
    weight: 1,
    maxPerTrip: 1,
    choices: [
      { id: 'cho-nang', effects: [{ type: 'wait', minutes: 30, activity: 'resting' }] },
      { id: 'dat-xe', effects: [{ type: 'wait', minutes: 15, activity: 'idle' }] },
    ],
  },
]);

export const eventRatePerKm: Record<DifficultyId, number> = {
  relaxed: 1 / 30,
  phuot: 1 / 18,
  real: 1 / 12,
};
