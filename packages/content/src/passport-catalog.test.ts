import { describe, expect, it } from 'vitest';
import { buildPassportCatalog, findArrivalStamp, parseStampKey } from '@phuot/shared';
import { haGiangNetwork } from './network.ts';

describe('Ha Giang passport catalog acceptance', () => {
  it('contains all 11 real stops in segment/stop order with valid composite keys', () => {
    const catalog = buildPassportCatalog(haGiangNetwork);
    expect(catalog).toHaveLength(11);
    expect(haGiangNetwork.id).toBe('ha-giang');
    expect(catalog.map(({ segmentId, stopId }) => `${segmentId}:${stopId}`)).toEqual([
      'ha-giang:tp-ha-giang',
      'ha-giang:doc-bac-sum',
      'ha-giang:cong-troi-quan-ba',
      'ha-giang:yen-minh',
      'ha-giang:doc-tham-ma',
      'ha-giang:dinh-thu-ho-vuong',
      'ha-giang:pho-co-dong-van',
      'ha-giang:ma-pi-leng',
      'ha-giang:meo-vac',
      'lung-cu-cot-co:cot-co-lung-cu',
      'vong-du-gia:du-gia',
    ]);
    for (const { networkId, segmentId, stopId } of catalog) {
      expect(networkId).toBe(haGiangNetwork.id);
      const key = { networkId, segmentId, stopId };
      expect(parseStampKey(key)).toEqual(key);
    }
  });
  it('stamps Du Gia only on its own segment using the real stop distance', () => {
    const segment = haGiangNetwork.segments.find((s) => s.id === 'vong-du-gia');
    if (segment === undefined) throw new Error('Missing vong-du-gia segment');
    const stop = segment.stops.find((s) => s.id === 'du-gia');
    if (stop === undefined) throw new Error('Missing du-gia stop');
    const catalog = buildPassportCatalog(haGiangNetwork);
    const arrival = findArrivalStamp(
      catalog,
      { segmentId: segment.id, distM: stop.distM },
      new Set(),
    );
    if (arrival === undefined) throw new Error('Expected Du Gia arrival');
    expect(arrival).toEqual({
      networkId: haGiangNetwork.id,
      segmentId: segment.id,
      stopId: stop.id,
      name: stop.name,
      kind: stop.kind,
      distM: stop.distM,
    });
    const mainArrival = findArrivalStamp(
      catalog,
      { segmentId: 'ha-giang', distM: stop.distM },
      new Set(),
    );
    expect(mainArrival?.stopId).not.toBe('du-gia');
  });
  it('stamps TP Ha Giang at the main segment origin', () => {
    const catalog = buildPassportCatalog(haGiangNetwork);
    const arrival = findArrivalStamp(catalog, { segmentId: 'ha-giang', distM: 0 }, new Set());
    if (arrival === undefined) throw new Error('Expected TP Ha Giang arrival');
    expect(arrival.stopId).toBe('tp-ha-giang');
    expect(arrival.segmentId).toBe('ha-giang');
    expect(arrival.networkId).toBe(haGiangNetwork.id);
  });
});
