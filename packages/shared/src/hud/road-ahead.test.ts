import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '../network/schema.ts';
import { roadSign, stripHeights, stripWindow } from './road-ahead.ts';

type Segment = RoadNetwork['segments'][number];
const stop = (id: string, distM: number) => ({ id, name: id, distM });

/** A straight road that climbs one metre every ten to its middle and falls again. */
function road(id: string, lengthM: number, stops: [string, number][] = []): Segment {
  const points = Array.from({ length: lengthM / 100 + 1 }, (_, i) => ({
    distM: i * 100,
    x: 0,
    y: i * 100,
    elevM: Math.min(i * 100, lengthM - i * 100) / 10,
  }));
  return {
    id,
    name: id,
    lengthM,
    points,
    stops: stops.map(([name, at]) => stop(name, at)),
  } as Segment;
}
const main = road('main', 10_000, [
  ['town', 0],
  ['hill', 3000],
  ['pass', 6000],
  ['market', 9900],
]);
// main 5000 -> up-a (2 km) -> fork -> flag (4 km, ends nowhere) or up-b (1 km) -> main 7000
const network = {
  segments: [
    main,
    road('up-a', 2000),
    road('up-b', 1000),
    road('flag', 4000, [['tower', 4000]]),
    road('loop', 20_000, [['valley', 12_000]]),
  ],
  junctions: [
    { id: 'j1', attachments: [at('up-a', 0), at('main', 5000)] },
    { id: 'fork', attachments: [at('up-a', 2000), at('up-b', 1000), at('flag', 0)] },
    { id: 'j2', attachments: [at('up-b', 0), at('main', 7000)] },
    { id: 'j3', attachments: [at('loop', 0), at('main', 10_000)] },
    { id: 'j4', attachments: [at('loop', 20_000), at('main', 500)] },
  ],
} as unknown as RoadNetwork;
function at(segmentId: string, distM: number) {
  return { segmentId, distM };
}
const sign = (segmentId: string, distM: number, dir: 1 | -1 = 1) => {
  const found = roadSign(network, { segmentId, distM, dir }, 'main');
  return found && [found.stop.id, Math.round(found.distM)];
};

describe('the sign for the next place', () => {
  it('names the next stop the way the bike faces, and how far it is', () => {
    expect(sign('main', 1000)).toEqual(['hill', 2000]);
    expect(sign('main', 1000, -1)).toEqual(['town', 1000]);
    expect(sign('main', 5999)).toEqual(['pass', 1]);
  });

  it('turns to the next one on reaching a stop', () => {
    expect(sign('main', 6000)).toEqual(['market', 3900]);
    expect(sign('main', 6000, -1)).toEqual(['hill', 3000]);
  });

  it('looks past the end of the road, at the junction there', () => {
    expect(sign('main', 9950)).toEqual(['valley', 12_050]);
    expect(sign('loop', 100, -1)).toEqual(['market', 200]);
  });

  it('chooses the nearest stop where the road ends in the middle of another', () => {
    expect(sign('loop', 19_000)).toEqual(['town', 1500]);
    // One kilometre down to the fork, then 3 km to the pass over up-a or 2 km over up-b.
    expect(sign('flag', 1000, -1)).toEqual(['pass', 3000]);
  });

  it('points up a side road to the place it leads to, though the main road is nearer', () => {
    expect(sign('up-a', 500)).toEqual(['tower', 5500]);
    expect(sign('up-b', 500)).toEqual(['tower', 4500]);
    expect(sign('up-a', 500, -1)).toEqual(['pass', 1500]);
  });

  it('says nothing where there is nothing left to reach', () => {
    expect(sign('flag', 4000)).toBeUndefined();
    expect(sign('main', 0, -1)).toBeUndefined();
    expect(sign('nowhere', 10)).toBeUndefined();
  });

  it('never leads round in circles', () => {
    const ring = {
      segments: [road('one', 1000), road('two', 1000)],
      junctions: [
        { id: 'a', attachments: [at('one', 1000), at('two', 0)] },
        { id: 'b', attachments: [at('two', 1000), at('one', 0)] },
      ],
    } as unknown as RoadNetwork;
    expect(roadSign(ring, { segmentId: 'one', distM: 10, dir: 1 }, 'one')).toBeUndefined();
  });
});

describe('the strip of heights', () => {
  const window = (distM: number, dir: 1 | -1 = 1, segment = main) => {
    const found = stripWindow(segment, distM, dir);
    return {
      fromM: found.fromM,
      toM: found.toM,
      rider: +found.rider.toFixed(3),
      stops: found.stops.map((entry) => [entry.stop.id, +entry.at.toFixed(3)]),
    };
  };

  it('runs from the last stop to the one after the next', () => {
    expect(window(4000)).toEqual({
      fromM: 3000,
      toM: 9900,
      rider: 0.145,
      stops: [
        ['hill', 0],
        ['pass', 0.435],
        ['market', 1],
      ],
    });
  });

  it('starts at the stop where the bike stands', () => {
    expect(window(3000)).toMatchObject({ fromM: 3000, rider: 0 });
    expect(window(3000, -1)).toMatchObject({ fromM: 3000, rider: 0, toM: 0 });
  });

  it('is drawn the way the bike faces: what lies behind is on the left', () => {
    expect(window(4000, -1)).toEqual({
      fromM: 6000,
      toM: 0,
      rider: 0.333,
      stops: [
        ['pass', 0],
        ['hill', 0.5],
        ['town', 1],
      ],
    });
  });

  it('ends with the road when there are fewer stops', () => {
    expect(window(7000)).toMatchObject({ fromM: 6000, toM: 10_000 });
    expect(window(9950)).toMatchObject({ fromM: 9900, toM: 10_000, stops: [['market', 0]] });
    expect(window(500, 1, road('plain', 2000))).toEqual({
      fromM: 0,
      toM: 2000,
      rider: 0.25,
      stops: [],
    });
  });

  it('keeps showing the way that led to the very end of the road', () => {
    expect(window(0, -1)).toEqual({
      fromM: 3000,
      toM: 0,
      rider: 1,
      stops: [
        ['hill', 0],
        ['town', 1],
      ],
    });
    expect(window(4000, 1, network.segments[3])).toEqual({
      fromM: 0,
      toM: 4000,
      rider: 1,
      stops: [['tower', 1]],
    });
  });

  it('keeps the bike on the strip even when it has left the road at its end', () => {
    expect(window(10_050).rider).toBe(1);
    expect(window(-20, -1).rider).toBe(1);
  });

  it('samples the real heights evenly from left to right', () => {
    const up = stripWindow(main, 4000, 1);
    expect(stripHeights(main, up, 4).map(Math.round)).toEqual([300, 470, 240, 10]);
    expect(stripHeights(main, stripWindow(main, 4000, -1), 3)).toEqual([400, 300, 0]);
    for (const bad of [1, 0, 2.5, NaN])
      expect(() => stripHeights(main, up, bad)).toThrow(RangeError);
  });
});
