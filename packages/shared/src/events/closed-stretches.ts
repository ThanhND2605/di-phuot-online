import type { RoadNetwork } from '../network/schema.ts';
import { poiSegmentId } from '../poi/network.ts';
import type { Poi } from '../poi/schema.ts';
import type { GuardRailFile } from '../world/guard-rail-file.ts';

/** Riders look for the way at a junction, not for a stall. */
const JUNCTION_CLEAR_M = 150;
/** Beyond the reach of the buttons of stops (200 m) and shops (120 m), so one shows at a time. */
const STOP_CLEAR_M = 240;
const POI_CLEAR_M = 160;

export interface ClosedStretch {
  readonly fromM: number;
  readonly toM: number;
  /** Both sides when missing. */
  readonly side?: 1 | -1 | undefined;
}
export interface ClosedStretchInput {
  readonly network: Pick<RoadNetwork, 'segments' | 'junctions'>;
  readonly pois: readonly Poi[];
  /** The road of the places that do not name one. */
  readonly mainSegmentId: string;
  readonly guardRails: Pick<GuardRailFile, 'segments'>;
  /** Room to pull over and to walk around whoever waits there. */
  readonly railClearM: number;
}

/** Where nobody waits beside a road, whatever the ground looks like. */
export function closedStretches({
  network,
  pois,
  mainSegmentId,
  guardRails,
  railClearM,
}: ClosedStretchInput): Map<string, ClosedStretch[]> {
  const around = (distM: number, clearM: number): ClosedStretch => ({
    fromM: distM - clearM,
    toM: distM + clearM,
  });
  const attachments = network.junctions.flatMap((junction) => junction.attachments);
  return new Map(
    network.segments.map(({ id, lengthM, stops }) => {
      const junctions = attachments.filter(({ segmentId }) => segmentId === id);
      const rails = guardRails.segments.find((segment) => segment.id === id)?.spans ?? [];
      return [
        id,
        [
          ...[0, lengthM, ...junctions.map(({ distM }) => distM)].map((distM) =>
            around(distM, JUNCTION_CLEAR_M),
          ),
          ...stops.map(({ distM }) => around(distM, STOP_CLEAR_M)),
          ...pois
            .filter((poi) => poiSegmentId(poi, mainSegmentId) === id)
            .map(({ distM }) => around(distM, POI_CLEAR_M)),
          ...rails.map(({ fromM, toM, side }) => ({
            fromM: fromM - railClearM,
            toM: toM + railClearM,
            side,
          })),
        ],
      ];
    }),
  );
}

export const isClosed = (
  stretches: readonly ClosedStretch[] | undefined,
  distM: number,
  side: 1 | -1,
): boolean =>
  stretches?.some(
    (stretch) =>
      distM >= stretch.fromM &&
      distM <= stretch.toM &&
      (stretch.side === undefined || stretch.side === side),
  ) ?? false;
