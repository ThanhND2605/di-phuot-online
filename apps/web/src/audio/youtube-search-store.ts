import { normalizeSearchQuery, type SearchReply, type YouTubeSearchResult } from '@phuot/shared';
import { createSupabaseYouTubeSearchTransport } from '../lib/supabase';
import type { YouTubeSearchTransport } from '../lib/youtube-search-transport';
import { RoomTransportError } from '../net/room-transport';

export type YouTubeSearchReason =
  Extract<SearchReply, { status: 'error' }>['reason'] | 'unconfigured' | 'network' | 'timeout';

export interface YouTubeSearchSnapshot {
  readonly status: 'idle' | 'loading' | 'ok' | 'error';
  readonly query: string;
  readonly results: readonly YouTubeSearchResult[];
  readonly cached: boolean;
  readonly remaining: number | null;
  readonly reason?: YouTubeSearchReason;
}

const EMPTY_RESULTS: readonly YouTubeSearchResult[] = Object.freeze([]);

function thrownReason(error: unknown): YouTubeSearchReason {
  if (error instanceof RoomTransportError && error.code === 'unconfigured') return 'unconfigured';
  // The current adapter folds timeouts into upstream replies; retain a distinct
  // reason if an injected transport exposes its timeout instead.
  if (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.message === 'youtube-search timeout')
  )
    return 'timeout';
  return 'network';
}

export class YouTubeSearchStore {
  private readonly transportFactory: () => YouTubeSearchTransport;
  private transport: YouTubeSearchTransport | undefined;
  private controller: AbortController | undefined;
  private readonly listeners = new Set<() => void>();
  private disposed = false;
  private snapshot: YouTubeSearchSnapshot = Object.freeze({
    status: 'idle',
    query: '',
    results: EMPTY_RESULTS,
    cached: false,
    remaining: null,
  });

  constructor(transportFactory: () => YouTubeSearchTransport) {
    this.transportFactory = transportFactory;
  }

  getSnapshot = (): YouTubeSearchSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    if (!this.disposed) this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(next: YouTubeSearchSnapshot): void {
    const previous = this.snapshot;
    const sameResults =
      previous.results.length === next.results.length &&
      previous.results.every((result, index) => {
        const other = next.results[index];
        return (
          other !== undefined &&
          result.videoId === other.videoId &&
          result.title === other.title &&
          result.channel === other.channel &&
          result.thumbnailUrl === other.thumbnailUrl
        );
      });
    if (
      sameResults &&
      previous.status === next.status &&
      previous.query === next.query &&
      previous.cached === next.cached &&
      previous.remaining === next.remaining &&
      previous.reason === next.reason
    )
      return;
    this.snapshot = Object.freeze({
      ...next,
      // Copy before freezing so callers cannot mutate snapshots through a reply.
      results: sameResults
        ? previous.results
        : Object.freeze(next.results.map((result) => Object.freeze({ ...result }))),
    });
    this.listeners.forEach((listener) => listener());
  }

  private cancel(): void {
    const controller = this.controller;
    // Invalidate before aborting, including transports that reject synchronously.
    this.controller = undefined;
    controller?.abort();
  }

  search = async (text: string): Promise<void> => {
    if (this.disposed) return;
    this.cancel();
    const query = normalizeSearchQuery(text);
    const base = {
      query: query ?? text,
      results: EMPTY_RESULTS,
      cached: false,
      remaining: this.snapshot.remaining,
    };
    if (query === null) {
      this.update({ ...base, status: 'error', reason: 'badQuery' });
      return;
    }
    const controller = new AbortController();
    this.controller = controller;
    const current = () => this.controller === controller && !this.disposed;
    // Clear old results so the next UI never labels old songs with the new query.
    this.update({ ...base, status: 'loading' });
    if (!current()) return;
    try {
      this.transport ??= this.transportFactory();
      const reply = await this.transport.search(query, controller.signal);
      // Some transports ignore abort; identity still enforces latest-search wins.
      if (!current()) return;
      if (reply.status === 'ok') {
        this.update({ ...base, ...reply });
      } else {
        this.update({
          ...base,
          ...reply,
          remaining: reply.reason === 'rateLimited' ? 0 : base.remaining,
        });
      }
    } catch (error) {
      if (!current()) return;
      this.update({ ...base, status: 'error', reason: thrownReason(error) });
    } finally {
      if (current()) this.controller = undefined;
    }
  };

  clear = (): void => {
    if (this.disposed) return;
    this.cancel();
    this.update({
      status: 'idle',
      query: '',
      results: EMPTY_RESULTS,
      cached: false,
      remaining: this.snapshot.remaining,
    });
  };

  dispose = (): void => {
    this.disposed = true;
    this.cancel();
    this.listeners.clear();
  };
}

export const youtubeSearch = new YouTubeSearchStore(createSupabaseYouTubeSearchTransport);
