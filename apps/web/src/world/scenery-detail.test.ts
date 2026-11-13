import { describe, expect, it } from 'vitest';
import { SCENERY_DETAIL_MIN, SceneryDetail, sceneryDetailKeeps } from './scenery-detail';
import { sceneryModels } from './scenery-models';

function feed(detail: SceneryDetail, frameMs: number, seconds: number) {
  let changes = 0;
  for (let t = 0; t < seconds * 1000; t += frameMs) if (detail.sample(frameMs)) changes += 1;
  return changes;
}

describe('SceneryDetail', () => {
  it('stays at full detail at 60 fps and at 30 fps', () => {
    for (const frameMs of [1000 / 60, 1000 / 30]) {
      const detail = new SceneryDetail();
      expect(feed(detail, frameMs, 60)).toBe(0);
      expect(detail.level).toBe(1);
    }
  });

  it('halves after a slow 3 s window, then again, and stops at the minimum', () => {
    const detail = new SceneryDetail();
    expect(feed(detail, 100, 2.9)).toBe(0);
    expect(detail.level).toBe(1);
    expect(feed(detail, 100, 0.2)).toBe(1);
    expect(detail.level).toBe(0.5);
    feed(detail, 100, 3.1);
    expect(detail.level).toBe(0.25);
    expect(feed(detail, 100, 60)).toBe(0);
    expect(detail.level).toBe(SCENERY_DETAIL_MIN);
  });

  it('ignores a loading hitch: a few very long frames among fast ones', () => {
    const detail = new SceneryDetail();
    for (let i = 0; i < 20; i++) {
      detail.sample(900);
      feed(detail, 1000 / 60, 1);
    }
    expect(detail.level).toBe(1);
  });

  it('never recovers, so the level cannot oscillate', () => {
    const detail = new SceneryDetail();
    feed(detail, 100, 3.1);
    feed(detail, 1000 / 60, 120);
    expect(detail.level).toBe(0.5);
  });
});

describe('sceneryDetailKeeps', () => {
  it('draws everything at full detail', () => {
    for (const model of sceneryModels)
      for (let i = 0; i < 16; i++) expect(sceneryDetailKeeps(model, i, 1)).toBe(true);
  });

  it('thins trees, shrubs and rocks to the detail share, keeping a subset of the fuller level', () => {
    for (const model of ['tree', 'shrub', 'karst', 'spire'] as const) {
      const kept = (detail: number) =>
        Array.from({ length: 400 }, (_, i) => i).filter((i) =>
          sceneryDetailKeeps(model, i, detail),
        );
      expect(kept(0.5)).toHaveLength(200);
      expect(kept(0.25)).toHaveLength(100);
      for (const i of kept(0.25)) expect(kept(0.5)).toContain(i);
    }
  });

  it('always keeps houses, corn fields and terraces', () => {
    for (const model of ['house', 'corn', 'terrace'] as const)
      for (let i = 0; i < 16; i++) expect(sceneryDetailKeeps(model, i, 0.25)).toBe(true);
  });
});
