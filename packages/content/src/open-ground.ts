import { parseOpenGroundFile } from '@phuot/shared';
import type { GroundKind, OpenGround } from '@phuot/shared';
import meadowsJson from '../meadows/ha-giang.json' with { type: 'json' };
import { haGiangNetwork } from './network.ts';

export const haGiangOpenGround = parseOpenGroundFile(meadowsJson, haGiangNetwork);

/** Scenes that are too wide for the verge, and the ground they need. */
export const EVENT_GROUND: Readonly<Partial<Record<string, GroundKind>>> = {
  'cho-tet': 'market',
  'mua-gat': 'field',
  'photo-kids': 'meadow',
};

export function groundsOf(eventId: string): readonly OpenGround[] | undefined {
  const kind = EVENT_GROUND[eventId];
  return kind && haGiangOpenGround.grounds[kind];
}
