import { z } from 'zod';

export const CHAT_MAX_CHARS = 120;
export const CHAT_HISTORY_SIZE = 50;
export const CHAT_RATE_LIMIT = 5;
export const CHAT_RATE_WINDOW_MS = 10000;

export function normalizeChatText(raw: string): string | null {
  const cleaned = raw
    // Convert whitespace first so removing controls cannot join words across a newline.
    .replace(/\s/gu, ' ')
    // Preserve ZWJ and FE0F because joined emoji and their presentation depend on them.
    .replace(/[\p{Cc}\p{Cf}]/gu, (character) =>
      character === '\u200d' || character === '\ufe0f' ? character : '',
    )
    .replace(/ +/g, ' ')
    .trim();
  // Code points avoid splitting surrogate pairs or charging an emoji two UTF-16 units.
  const text = Array.from(cleaned).slice(0, CHAT_MAX_CHARS).join('').trim();
  return text === '' ? null : text;
}

export const ChatMessageSchema = z
  .object({
    id: z.uuid(),
    userId: z.uuid(),
    text: z.string().refine((text) => text === normalizeChatText(text), {
      message: 'Text must be nonempty, normalized and within the chat length limit',
    }),
  })
  .strict();

export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export type ChatEntry = ChatMessage & { nickname: string; atMs: number; self: boolean };

export function appendChat(history: readonly ChatEntry[], entry: ChatEntry): readonly ChatEntry[] {
  const next = history.some((existing) => existing.id === entry.id)
    ? [...history]
    : [...history, entry];
  // Receipt order remains reliable even when the local clock moves backwards.
  return next.slice(-CHAT_HISTORY_SIZE);
}

export function canSendChat(sentAtMs: readonly number[], nowMs: number): boolean {
  // Future timestamps still count so clock rollback cannot bypass the rate limit.
  return sentAtMs.filter((atMs) => atMs > nowMs - CHAT_RATE_WINDOW_MS).length < CHAT_RATE_LIMIT;
}
