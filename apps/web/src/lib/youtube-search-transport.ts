import type { SearchReply } from '@phuot/shared';

export interface YouTubeSearchTransport {
  search(query: string, signal?: AbortSignal): Promise<SearchReply>;
}
