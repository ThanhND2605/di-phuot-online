import { z } from 'zod';
import { MusicTrackSchema, type MusicTrack } from './schema.ts';

type YouTubeTrack = Extract<MusicTrack, { source: 'youtube' }>;

export interface MusicQueue {
  items: YouTubeTrack[];
  current: number;
  repeat: boolean;
}

export const MAX_QUEUE = 200;

export function createQueue(): MusicQueue {
  return { items: [], current: -1, repeat: false };
}

function validateIndex(queue: MusicQueue, index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= queue.items.length) {
    throw new RangeError('index must refer to an existing queue item');
  }
}

export function addTrack(
  queue: MusicQueue,
  track: YouTubeTrack,
  options: { next?: boolean } = {},
): MusicQueue {
  // A duplicate is harmless even at capacity, so check identity before the limit.
  if (queue.items.some((item) => item.id === track.id)) return queue;
  if (queue.items.length >= MAX_QUEUE) throw new RangeError('queue is full');
  const items = [...queue.items];
  items.splice(options.next ? queue.current + 1 : items.length, 0, track);
  return { ...queue, items };
}

export function removeAt(queue: MusicQueue, index: number): MusicQueue {
  validateIndex(queue, index);
  const items = queue.items.filter((_, i) => i !== index);
  let current = queue.current;
  if (index < current) current--;
  // Removing the last playing item stops playback instead of wrapping implicitly.
  if (current >= items.length) current = -1;
  return { ...queue, items, current };
}

export function moveTrack(queue: MusicQueue, from: number, to: number): MusicQueue {
  validateIndex(queue, from);
  validateIndex(queue, to);
  const items = [...queue.items];
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved!);
  let current = queue.current;
  // Track the original position so dragging across the selection preserves playback.
  if (current === from) current = to;
  else if (from < current && to >= current) current--;
  else if (from > current && to <= current) current++;
  return { ...queue, items, current };
}

export function playAt(queue: MusicQueue, index: number): MusicQueue {
  validateIndex(queue, index);
  return { ...queue, current: index };
}

export function nextIndex(queue: MusicQueue): number | null {
  if (queue.items.length === 0) return null;
  if (queue.current + 1 < queue.items.length) return queue.current + 1;
  return queue.repeat ? 0 : null;
}

export function previousIndex(queue: MusicQueue): number | null {
  if (queue.items.length === 0) return null;
  if (queue.current > 0) return queue.current - 1;
  return queue.repeat ? queue.items.length - 1 : 0;
}

export function setRepeat(queue: MusicQueue, on: boolean): MusicQueue {
  return { ...queue, repeat: on };
}

export function shuffleQueue(queue: MusicQueue, random: () => number): MusicQueue {
  const items = queue.items.filter((_, index) => index !== queue.current);
  // Inject randomness so both runtimes can reproduce shuffles without global state.
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  if (queue.current !== -1) items.unshift(queue.items[queue.current]!);
  return { ...queue, items, current: queue.current === -1 ? -1 : 0 };
}

const StoredQueueSchema = z.object({
  items: z.array(z.unknown()),
  current: z.unknown().refine((value) => value !== undefined),
  repeat: z.unknown().refine((value) => value !== undefined),
});

export function parseStoredQueue(raw: unknown): MusicQueue {
  const stored = StoredQueueSchema.safeParse(raw);
  if (!stored.success) return createQueue();
  const queue = createQueue();
  queue.repeat = stored.data.repeat === true;
  const seen = new Set<string>();
  for (const [index, item] of stored.data.items.entries()) {
    const parsed = MusicTrackSchema.safeParse(item);
    if (!parsed.success || parsed.data.source !== 'youtube' || seen.has(parsed.data.id)) {
      continue;
    }
    if (queue.items.length === MAX_QUEUE) break;
    seen.add(parsed.data.id);
    // Map the original row, not just its ID: a selected duplicate must stay rejected.
    if (index === stored.data.current) queue.current = queue.items.length;
    queue.items.push(parsed.data);
  }
  return queue;
}
