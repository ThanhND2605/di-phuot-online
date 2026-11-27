import { describe, expect, it } from 'vitest';
import { createGuardRailLookup, parseGuardRailFile, RIDE_ROAD_HALF_WIDTH_M } from '@phuot/shared';
import guardrailsJson from '../guardrails/ha-giang.json';
import { haGiangGuardRails } from './guardrails.ts';
import { haGiangNetwork } from './network.ts';

describe('haGiangGuardRails generated data', () => {
  it('parses and matches the network and ride road width', () => {
    expect(parseGuardRailFile(guardrailsJson)).toEqual(haGiangGuardRails);
    expect(haGiangGuardRails.networkId).toBe(haGiangNetwork.id);
    expect(haGiangGuardRails.roadHalfWidthM).toBe(RIDE_ROAD_HALF_WIDTH_M);
  });

  it('references existing segments and keeps spans within their lengths', () => {
    for (const segment of haGiangGuardRails.segments) {
      const road = haGiangNetwork.segments.find((entry) => entry.id === segment.id);
      if (!road) throw new Error(`Unknown road segment: ${segment.id}`);
      const endpoint = road.points.at(-1);
      if (!endpoint) throw new Error(`Missing road endpoint: ${segment.id}`);
      for (const span of segment.spans) expect(span.toM).toBeLessThanOrEqual(endpoint.distM + 1e-6);
    }
  });

  it('finds every span midpoint and rejects an unknown segment', () => {
    const lookup = createGuardRailLookup(haGiangGuardRails);
    for (const segment of haGiangGuardRails.segments)
      for (const span of segment.spans)
        expect(lookup(segment.id, (span.fromM + span.toM) / 2, span.side)).toBe(true);
    const unknownId = `${haGiangNetwork.segments.map((segment) => segment.id).join(':')}:unknown`;
    expect(lookup(unknownId, 0, -1)).toBe(false);
    expect(lookup(unknownId, 0, 1)).toBe(false);
  });
});
