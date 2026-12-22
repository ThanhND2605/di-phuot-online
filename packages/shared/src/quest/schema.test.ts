import { expect, it } from 'vitest';
import { parseQuests } from './schema.ts';
import type { Quest } from './types.ts';

function fixture(): Quest {
  const at = { kind: 'poi' as const, segmentId: 'road', id: 'end' };
  return {
    id: 'help',
    giver: { kind: 'stop', segmentId: 'road', id: 'start' },
    seasonIds: ['hoa-dao'],
    rewardVnd: 100_000,
    keepsakeIds: ['scarf'],
    steps: [
      {
        id: 'send',
        type: 'deliver',
        to: at,
        cargo: [{ id: 'box', size: 'small', volumeL: 2, weightKg: 3 }],
      },
      { id: 'picture', type: 'photo', at, poseId: 'wave', window: { fromMin: 1200, toMin: 120 } },
      { id: 'hello', type: 'visit', at },
      { id: 'meal', type: 'do', at, action: 'eat', mealId: 'soup' },
      { id: 'free-photo', type: 'photo', at },
      { id: 'rest', type: 'do', at, action: 'rest', window: { fromMin: 0, toMin: 1439 } },
    ],
  };
}
it.each([50_000, 51_000, 55_000, 200_000])(
  'đọc đủ bốn loại bước, biên thưởng %i và giờ qua đêm',
  (rewardVnd) => {
    const quest = { ...fixture(), rewardVnd };
    expect(parseQuests([quest])).toEqual([quest]);
  },
);
it('cho phép danh sách rỗng và các trường tùy chọn vắng', () => {
  expect(parseQuests([])).toEqual([]);
  const q = fixture();
  delete q.seasonIds;
  q.keepsakeIds = [];
  expect(parseQuests([q])).toEqual([q]);
});
// Mỗi biến thể sửa đúng một đường dẫn; kiểm tra thông báo để stub không thể qua.
type BadCase = [string, unknown];
const bad: BadCase[] = [
  ['0.id', 'Bad_id'],
  ['0.giver.kind', 'city'],
  ['0.giver.id', 'Bad'],
  ['0.giver.segmentId', 'Bad'],
  ['0.extra', true],
  ['0.giver.extra', true],
  ['0.steps', []],
  ['0.steps.0.type', 'unknown'],
  ['0.steps.0.id', 'Bad'],
  ['0.steps.0.to.id', 'Bad'],
  ['0.steps.0.to.segmentId', 'Bad'],
  ['0.steps.0.to.kind', 'city'],
  ['0.steps.0.to.extra', true],
  ['0.steps.0.cargo.0.id', 'Bad'],
  ['0.steps.0.cargo.0.extra', true],
  ['0.steps.0.extra', true],
  ['0.steps.1.extra', true],
  ['0.steps.2.extra', true],
  ['0.steps.3.extra', true],
  ['0.steps.1.window.fromMin', 1440],
  ['0.steps.1.window.toMin', -1],
  ['0.steps.1.poseId', 'Bad'],
  ['0.steps.1.at.id', 'Bad'],
  ['0.steps.1.at.segmentId', 'Bad'],
  ['0.steps.1.at.kind', 'city'],
  ['0.steps.1.at.extra', true],
  ['0.steps.1.window.extra', true],
  ['0.steps.1.window.fromMin', -1],
  ['0.steps.1.window.toMin', 1440],
  ['0.steps.1.window.fromMin', 2.5],
  ['0.steps.1.window.toMin', 2.5],
  ['0.steps.1.window.toMin', 1200],
  ['0.steps.3.action', 'dance'],
  ['0.steps.3.mealId', 'Bad'],
  ['0.seasonIds', []],
  ['0.seasonIds', ['hoa-dao', 'hoa-dao']],
  ['0.seasonIds', ['winter']],
  ['0.keepsakeIds', ['Bad']],
  ['0.keepsakeIds', ['scarf', 'scarf']],
  ...[49_000, 201_000, 100_500, 100_000.5].map((v): BadCase => ['0.rewardVnd', v]),
  ...['volumeL', 'weightKg'].flatMap((key) =>
    [0, -1, Infinity, NaN].map((v): BadCase => [`0.steps.0.cargo.0.${key}`, v]),
  ),
];
function replace(raw: unknown, path: string, value: unknown): void {
  const parts = path.split('.');
  const key = parts.pop();
  if (key === undefined) throw new Error('thiếu khóa');
  let current = raw;
  for (const part of parts) current = (current as Record<string, unknown>)[part];
  (current as Record<string, unknown>)[key] = value;
}
function rejects(raw: unknown, path: string): void {
  expect(() => parseQuests(raw)).toThrow(/^Invalid quests:/);
  expect(() => parseQuests(raw)).toThrow(path);
}
it.each(bad)('từ chối trường sai %s (%s)', (path, value) => {
  const raw = [fixture()];
  replace(raw, path, value);
  rejects(raw, path);
});
it.each(['id', 'giver', 'steps', 'rewardVnd', 'keepsakeIds'])('bắt buộc %s', (key) => {
  const raw: Record<string, unknown> = { ...fixture() };
  delete raw[key];
  rejects([raw], `0.${key}`);
});
it.each([null, {}, 'x'])('không nhận dữ liệu không phải mảng %s', (raw) => {
  expect(() => parseQuests(raw)).toThrow(/^Invalid quests:/);
});
it('không trùng id nhiệm vụ', () => rejects([fixture(), fixture()], '1.id'));
it('không trùng id bước', () => {
  const q = fixture();
  replace(q, 'steps.1.id', 'send');
  rejects([q], '0.steps.1.id');
});
it('chỉ hành động ăn mới được chỉ định món', () => {
  const q = fixture();
  replace(q, 'steps.3.action', 'boat');
  rejects([q], '0.steps.3.mealId');
});
it('nơi giao khác nơi nhận theo cả ba trường', () => {
  const q = fixture();
  replace(q, 'steps.0.to', q.giver);
  rejects([q], '0.steps.0.to');
});

it.each(['kind', 'segmentId'] as const)('nơi giao được cùng id nhưng khác %s với giver', (key) => {
  const q = fixture();
  replace(q, 'steps.0.to', { ...q.giver, [key]: key === 'kind' ? 'poi' : 'other' });
  expect(parseQuests([q])).toEqual([q]);
});

function multi(): Quest {
  const q = fixture();
  q.steps.push({
    id: 'second',
    type: 'deliver',
    to: { kind: 'poi', segmentId: 'road', id: 'next' },
    cargo: [
      { id: 'crate', size: 'bulky', slots: 1, weightKg: 15 },
      { id: 'basket', size: 'bulky', slots: 2, weightKg: 25 },
    ],
  });
  return q;
}
it('nhiều deliver, nhiều món đúng biên tổng 3 chỗ 40 kg', () => {
  const q = multi();
  expect(parseQuests([q])).toEqual([q]);
});
const cargoBad: BadCase[] = [
  ['0.steps.0.cargo', []],
  ['0.steps.0.cargo.0.size', 'large'],
  ['0.steps.0.cargo.0.slots', 1],
  ['0.steps.6.cargo.0.volumeL', 1],
  ...[0, 4, 1.5].map((v): BadCase => ['0.steps.6.cargo.0.slots', v]),
  ...[0, -1, Infinity, NaN].map((v): BadCase => ['0.steps.6.cargo.0.weightKg', v]),
  ['0.steps.6.cargo.0.id', 'Bad'],
  ['0.steps.6.cargo.0.extra', true],
  ['0.steps.6.cargo.1.id', 'crate'],
  ['0.steps.6.cargo.0.id', 'box'],
  ['0.steps.6.to', fixture().giver],
];
it.each(cargoBad)('union strict và id toàn nhiệm vụ: %s (%s)', (path, value) => {
  const raw = [multi()];
  replace(raw, path, value);
  rejects(raw, path);
});
it.each(['slots', 'weightKg'] as const)('tổng bulky vượt %s báo ở steps', (key) => {
  const raw = [multi()];
  replace(raw, `0.steps.6.cargo.0.${key}`, key === 'slots' ? 2 : 16);
  rejects(raw, '0.steps');
});
it.each(['size', 'id', 'weightKg', 'volumeL'])('small bắt buộc %s', (key) => {
  const raw = [fixture()];
  const step = raw[0]?.steps[0];
  if (!step || step.type !== 'deliver' || !step.cargo[0]) throw new Error('thiếu hàng');
  const cargo: Record<string, unknown> = { ...step.cargo[0] };
  delete cargo[key];
  replace(raw, '0.steps.0.cargo.0', cargo);
  rejects(raw, `0.steps.0.cargo.0.${key}`);
});
it.each(['size', 'id', 'weightKg', 'slots'])('bulky bắt buộc %s', (key) => {
  const raw = [multi()];
  const step = raw[0]?.steps[6];
  if (!step || step.type !== 'deliver' || !step.cargo[0]) throw new Error('thiếu hàng');
  const cargo: Record<string, unknown> = { ...step.cargo[0] };
  delete cargo[key];
  replace(raw, '0.steps.6.cargo.0', cargo);
  rejects(raw, `0.steps.6.cargo.0.${key}`);
});
