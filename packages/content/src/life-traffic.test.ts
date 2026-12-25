import { describe, expect, it } from 'vitest';
import { createTraffic, followVehicle, stepTraffic, vehiclePose } from '@phuot/shared';
import type { Dir, TrafficState, Vehicle, VehicleTrack } from '@phuot/shared';
import { haGiangLifeRules } from './life.ts';
import { haGiangNetwork } from './network.ts';

const DT_S = 0.1;
const FROM_M = 60;
const { junctions, segments } = haGiangNetwork;
const angle = (rad: number): number => Math.abs(Math.atan2(Math.sin(rad), Math.cos(rad)));

const approaches = junctions.flatMap((junction) =>
  junction.attachments.flatMap(({ segmentId, distM }) =>
    ([1, -1] as Dir[]).flatMap((dir) => {
      const lengthM = segments.find((segment) => segment.id === segmentId)?.lengthM ?? 0;
      const startM = distM - dir * FROM_M;
      return startM < 0 || startM > lengthM ? [] : [{ id: junction.id, segmentId, startM, dir }];
    }),
  ),
);

describe('traffic through the real junctions', () => {
  it('covers every way into every junction', () => {
    expect(approaches).toHaveLength(14);
  });

  it.each(approaches)('steers smoothly into $id from $segmentId, direction $dir', (approach) => {
    for (const profile of haGiangLifeRules.vehicles) {
      const start: Vehicle = {
        id: 1,
        kind: profile.kind,
        segmentId: approach.segmentId,
        distM: approach.startM,
        dir: approach.dir,
        speedMps: 4,
        flashing: false,
      };
      let state: TrafficState = { ...createTraffic(1), vehicles: [start] };
      let track: VehicleTrack | undefined;
      let travelledM = 0;
      for (let i = 0; i < 900 && travelledM < 2 * FROM_M; i++) {
        const vehicle = state.vehicles[0];
        if (!vehicle) throw new Error('The vehicle vanished in the junction');
        const before = track?.pose;
        track = followVehicle(haGiangNetwork, track, vehicle, profile);
        const { pose } = track;
        // Height comes from the surveyed road even while the body cuts the corner.
        const roadM = vehiclePose(haGiangNetwork, vehicle, profile).elevM;
        expect(Math.abs(pose.elevM - roadM)).toBeLessThan(0.3);
        const movedM = i === 0 ? 0 : vehicle.speedMps * DT_S;
        travelledM += movedM;
        if (before && movedM > 0.02) {
          const dx = pose.x - before.x;
          const dy = pose.y - before.y;
          expect(Math.hypot(dx, dy)).toBeLessThan(1.6 * movedM + 0.01);
          expect(Math.hypot(dx, dy)).toBeGreaterThan(0.2 * movedM);
          expect(angle(pose.headingRad - before.headingRad)).toBeLessThan(0.6 * movedM + 0.01);
          expect(angle(Math.atan2(dx, dy) - before.headingRad)).toBeLessThan(0.5);
        }
        state = stepTraffic(state, {
          network: haGiangNetwork,
          rider: { segmentId: approach.segmentId, distM: approach.startM, dir: approach.dir },
          dtS: DT_S,
          density: 0,
          vehicles: haGiangLifeRules.vehicles,
          holds: [],
        });
      }
      expect(travelledM).toBeGreaterThanOrEqual(2 * FROM_M);
    }
  });
});
