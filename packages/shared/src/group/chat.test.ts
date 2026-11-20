import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

interface ChatMessage {
  id: string;
  userId: string;
  text: string;
}

interface ChatEntry extends ChatMessage {
  nickname: string;
  atMs: number;
  self: boolean;
}

interface ChatModule {
  CHAT_MAX_CHARS: number;
  CHAT_HISTORY_SIZE: number;
  CHAT_RATE_LIMIT: number;
  CHAT_RATE_WINDOW_MS: number;
  ChatMessageSchema: {
    parse(input: unknown): ChatMessage;
    safeParse(input: unknown): { success: boolean };
  };
  normalizeChatText(raw: string): string | null;
  appendChat(history: readonly ChatEntry[], entry: ChatEntry): readonly ChatEntry[];
  canSendChat(sentAtMs: readonly number[], nowMs: number): boolean;
}

// A variable import keeps the test-first contract typecheckable before chat.ts exists.
const modulePath = './chat.ts';
const mod = (await import(modulePath).catch(() => ({}))) as Partial<ChatModule>;

function requireFunction<T>(fn: T | undefined): T {
  expect(typeof fn).toBe('function');
  if (fn === undefined) throw new Error('Missing chat function');
  return fn;
}

function messageSchema(): ChatModule['ChatMessageSchema'] {
  const schema = mod.ChatMessageSchema;
  requireFunction(schema?.safeParse);
  requireFunction(schema?.parse);
  if (schema === undefined) throw new Error('Missing ChatMessageSchema');
  return schema;
}

const USER = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const message: ChatMessage = { id: ID, userId: USER, text: 'hi' };

function entry(index: number, atMs = index): ChatEntry {
  return {
    id: `22222222-2222-4222-8222-${String(index).padStart(12, '0')}`,
    userId: USER,
    text: `hi ${index}`,
    nickname: 'Lan',
    atMs,
    self: false,
  };
}

describe('chat constants (group-chat-photo-design §2.1)', () => {
  it.each([
    ['CHAT_MAX_CHARS', 120],
    ['CHAT_HISTORY_SIZE', 50],
    ['CHAT_RATE_LIMIT', 5],
    ['CHAT_RATE_WINDOW_MS', 10000],
  ] as const)('exports %s = %s', (name, expected) => {
    expect(mod[name]).toBe(expected);
  });
});

describe('normalizeChatText (group-chat-photo-design §2.1)', () => {
  it.each([
    ['  xin   chào  ', 'xin chào'],
    // Whitespace controls become spaces; other Cc/Cf characters are removed.
    ['a\nb\tc', 'a b c'],
    ['\u0007ok', 'ok'],
    ['', null],
    ['   ', null],
    ['\n\t', null],
    ['a\u200bb', 'ab'],
    ['👨‍👩‍👧', '👨‍👩‍👧'],
    ['❤️', '❤️'],
    ['a'.repeat(130), 'a'.repeat(120)],
    ['a'.repeat(119) + '👍👍', 'a'.repeat(119) + '👍'],
    ['a'.repeat(119) + ' b', 'a'.repeat(119)],
  ] as const)('normalizes %j to %j', (raw, expected) => {
    const normalize = requireFunction(mod.normalizeChatText);
    expect(normalize(raw)).toBe(expected);
  });

  it('is idempotent and returns trimmed, control-free text of at most 120 code points', () => {
    const normalize = requireFunction(mod.normalizeChatText);
    const rawText = fc.oneof(
      fc.string(),
      fc
        .array(fc.integer({ min: 0, max: 0x10ffff }), { maxLength: 200 })
        .map((points) => String.fromCodePoint(...points)),
      fc
        .array(fc.constantFrom('a', ' ', '\n', '\t', '\u0007', '\u200b', '👨‍👩‍👧', '❤️', '👍'), {
          maxLength: 200,
        })
        .map((parts) => parts.join('')),
    );
    fc.assert(
      fc.property(rawText, (raw) => {
        const normalized = normalize(raw);
        if (normalized !== null) {
          expect(normalize(normalized)).toBe(normalized);
          expect(normalized).not.toMatch(/\p{Cc}/u);
          expect(normalized).toBe(normalized.trim());
          expect(Array.from(normalized).length).toBeGreaterThan(0);
          expect(Array.from(normalized).length).toBeLessThanOrEqual(120);
        }
      }),
      { seed: 20261119, numRuns: 200 },
    );
  });
});

describe('ChatMessageSchema (group-chat-photo-design §2.1)', () => {
  it('parses exactly id, userId and normalized text', () => {
    const schema = messageSchema();
    expect(schema.parse(message)).toEqual(message);
  });

  it.each([
    ['missing id', { userId: USER, text: 'hi' }],
    ['missing userId', { id: ID, text: 'hi' }],
    ['missing text', { id: ID, userId: USER }],
    ['extra field', { ...message, nickname: 'Lan' }],
    ['invalid id', { ...message, id: 'not-a-uuid' }],
    ['invalid userId', { ...message, userId: 'not-a-uuid' }],
    ['empty text', { ...message, text: '' }],
    ['121 code points', { ...message, text: 'a'.repeat(121) }],
    ['121 emoji code points', { ...message, text: '👍'.repeat(121) }],
    ['leading space', { ...message, text: ' hi' }],
    ['repeated spaces', { ...message, text: 'a  b' }],
    ['newline', { ...message, text: 'a\nb' }],
  ])('rejects %s', (_label, input) => {
    const schema = messageSchema();
    expect(schema.safeParse(input).success).toBe(false);
  });

  it.each(['a'.repeat(120), '👍'.repeat(120), '👨‍👩‍👧', '❤️'])(
    'accepts normalized text %j, counting code points rather than UTF-16 units',
    (text) => {
      const schema = messageSchema();
      const input = { ...message, text };
      expect(schema.parse(input)).toEqual(input);
    },
  );
});

describe('appendChat (group-chat-photo-design §2.1)', () => {
  it('appends to a fresh array without changing frozen history or entries', () => {
    const append = requireFunction(mod.appendChat);
    const first = Object.freeze(entry(1));
    const history = Object.freeze([first]);
    const next = Object.freeze({ ...entry(2), self: true });
    const result = append(history, next);
    expect(result).toEqual([entry(1), { ...entry(2), self: true }]);
    expect(result).not.toBe(history);
    expect(history).toEqual([entry(1)]);
    expect(next).toEqual({ ...entry(2), self: true });
  });

  it('discards a duplicate id, preserving the original content in a fresh array', () => {
    const append = requireFunction(mod.appendChat);
    const history = Object.freeze([Object.freeze(entry(1))]);
    const duplicate = Object.freeze({ ...entry(1), text: 'changed', atMs: 9000, self: true });
    const result = append(history, duplicate);
    expect(result).toEqual([entry(1)]);
    expect(result).not.toBe(history);
    expect(history).toEqual([entry(1)]);
    expect(duplicate).toEqual({ ...entry(1), text: 'changed', atMs: 9000, self: true });
  });

  it('keeps exactly the newest 50 receipts when adding entry 51', () => {
    const append = requireFunction(mod.appendChat);
    const history = Object.freeze(Array.from({ length: 50 }, (_, i) => Object.freeze(entry(i))));
    const next = Object.freeze(entry(50));
    const result = append(history, next);
    expect(result).toHaveLength(50);
    expect(result).toEqual([...history.slice(1), next]);
    expect(result[0]).toEqual(entry(1));
    expect(result[49]).toEqual(entry(50));
    expect(result).not.toBe(history);
    expect(history).toEqual(Array.from({ length: 50 }, (_, i) => entry(i)));
  });

  it('keeps receipt order even when atMs goes backwards', () => {
    const append = requireFunction(mod.appendChat);
    const history = Object.freeze([Object.freeze(entry(1, 3000)), Object.freeze(entry(2, 1000))]);
    expect(append(history, Object.freeze(entry(3, 2000)))).toEqual([
      entry(1, 3000),
      entry(2, 1000),
      entry(3, 2000),
    ]);
  });
});

describe('canSendChat (group-chat-photo-design §2.1)', () => {
  it.each([
    { sent: [], now: 20000, expected: true, label: 'empty history' },
    { sent: [11000, 12000, 13000, 20000], now: 20000, expected: true, label: 'four in window' },
    {
      sent: [11000, 12000, 13000, 14000, 20000],
      now: 20000,
      expected: false,
      label: 'five in window including now',
    },
    {
      sent: [10000, 11000, 12000, 13000, 14000],
      now: 20000,
      expected: true,
      label: '10000 excluded at open boundary',
    },
    {
      sent: [10001, 11000, 12000, 13000, 14000],
      now: 20000,
      expected: false,
      label: '10001 included',
    },
    {
      sent: [0, 100, 200, 300, 5000],
      now: 1000,
      expected: false,
      label: 'future receipt counts after clock rollback',
    },
  ])('$label', ({ sent, now, expected }) => {
    const canSend = requireFunction(mod.canSendChat);
    const input = Object.freeze([...sent]);
    expect(canSend(input, now)).toBe(expected);
    expect(input).toEqual(sent);
  });
});
