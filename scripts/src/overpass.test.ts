import { describe, expect, it, vi } from 'vitest';
import { buildRoadNetworkQuery, fetchOverpassWays, parseOverpassWays } from './overpass.ts';

const way = {
  type: 'way',
  id: 7,
  nodes: [1, 2],
  geometry: [
    { lat: 22, lon: 105 },
    { lat: 22.1, lon: 105.1 },
  ],
  tags: { highway: 'primary', ref: 'QL4C' },
};
const success = () => new Response(JSON.stringify({ elements: [way] }), { status: 200 });

describe('Overpass client', () => {
  it('parses only valid ways from an unknown response', () => {
    const log = vi.fn();
    expect(
      parseOverpassWays({ elements: [way, { ...way, nodes: [1] }, { type: 'node' }] }, log),
    ).toEqual([way]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('2'));
    expect(() => parseOverpassWays({ elements: 'bad' })).toThrow('elements array');
  });

  it('retries a stalled fetch at the next endpoint and reports exhausted timeouts', async () => {
    const stalled = (_url: string | URL | Request, init?: RequestInit): Promise<Response> =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(stalled)
      .mockResolvedValueOnce(success());
    const options = {
      fetchImpl,
      endpoints: ['https://one.test', 'https://two.test'],
      timeoutMs: 20,
      sleep: async () => {},
    };
    expect(await fetchOverpassWays('query', options)).toEqual([way]);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual(options.endpoints);
    await expect(
      fetchOverpassWays('query', {
        ...options,
        fetchImpl: vi.fn<typeof fetch>().mockImplementation(stalled),
        maxAttempts: 2,
      }),
    ).rejects.toThrow('timeout after 20ms');
  });

  it('builds the complete road query with the correct bbox order', () => {
    const query = buildRoadNetworkQuery({ south: 22, west: 104, north: 24, east: 106 });
    expect(query).toContain('(22,104,24,106)');
    expect(query).toContain('[out:json][timeout:180]');
    expect(query).toContain('out body geom;');
    expect(query).toContain('unclassified');
  });

  it('posts encoded query and User-Agent, succeeding on the first attempt', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(success());
    const query = 'way["ref"="QL4C"](22,104,24,106);out body geom;';
    expect(await fetchOverpassWays(query, { fetchImpl })).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://overpass-api.de/api/interpreter');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ 'User-Agent': 'phuot-chibi-route-script/0.1' });
    expect(new URLSearchParams(init?.body as string).get('data')).toBe(query);
    expect(init?.body).toContain('%22ref%22');
  });

  it('retries 502 text and 429 on rotating endpoints with exponential delays', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('at capacity', { status: 502 }))
      .mockResolvedValueOnce(new Response('at capacity', { status: 429 }))
      .mockResolvedValueOnce(success());
    const sleep = vi.fn(async (ms: number) => {
      void ms;
    });
    const endpoints = ['https://one.test', 'https://two.test'];
    await fetchOverpassWays('query', { fetchImpl, sleep, endpoints });
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      'https://one.test',
      'https://two.test',
      'https://one.test',
    ]);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([5000, 10000]);
  });

  it('retries network failures and invalid JSON', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response('<html>capacity</html>'))
      .mockResolvedValueOnce(success());
    expect(await fetchOverpassWays('query', { fetchImpl, sleep: async () => {} })).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('throws immediately on HTTP 400', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('bad query', { status: 400 }));
    await expect(fetchOverpassWays('query', { fetchImpl, sleep: async () => {} })).rejects.toThrow(
      'HTTP 400',
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('includes every failure reason after maxAttempts', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response('busy', { status: 503 }));
    await expect(
      fetchOverpassWays('query', { fetchImpl, maxAttempts: 2, sleep: async () => {} }),
    ).rejects.toThrow(/offline.*HTTP 503/);
  });

  it('filters invalid and non-way elements and reports their count', async () => {
    const log = vi.fn();
    const response = new Response(
      JSON.stringify({
        elements: [
          way,
          { type: 'node', id: 3 },
          { ...way, id: 8, geometry: [way.geometry[0]] },
          { ...way, id: 9, geometry: [{ lat: Infinity, lon: 105 }, way.geometry[1]] },
        ],
      }),
    );
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
    expect(await fetchOverpassWays('query', { fetchImpl, log })).toEqual([way]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('3'));
  });
});
