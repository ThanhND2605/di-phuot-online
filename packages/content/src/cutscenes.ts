import { type Actor, type Shot, parseCutscene } from '@phuot/shared';

// Shared blocking keeps feet on the ground and cameras outside the actors' silhouettes.
const point = (right: number, forward: number, up = 0) => ({ right, up, forward });
const frame = (
  atS: number,
  right: number,
  forward: number,
  action: Actor['keyframes'][number]['action'] = 'idle',
  headingRad = 0,
  up = 0,
): Actor['keyframes'][number] => ({ atS, position: point(right, forward, up), headingRad, action });
const actor = (
  id: string,
  kind: Actor['kind'],
  look: string,
  ...keyframes: Actor['keyframes']
): Actor => ({ id, kind, look, keyframes });
const prop = (look: string, right: number, forward: number, up = 0): Actor =>
  actor(look, 'prop', look, frame(0, right, forward, 'idle', 0, up));
const shot = (
  durationS: number,
  key: string,
  actors: Actor[],
  light: Shot['light'] = 'day',
  wide = false,
): Shot => ({
  durationS,
  light,
  camera: {
    keyframes: [
      {
        atS: 0,
        position: point(4.8, 6.5, wide ? 4.6 : 3.8),
        lookAt: point(0, 0, 0.9),
      },
      {
        atS: durationS,
        position: point(4.5, 6.2, wide ? 4.4 : 3.6),
        lookAt: point(0, 0, 0.9),
      },
    ],
  },
  actors,
  subtitles: [{ key, fromS: 0, toS: durationS }],
});

// Lying extends two metres towards local forward; the mat is centred under the body.
function homestay(care: boolean) {
  const key = care ? 'homestayCare' : 'homestay';
  return parseCutscene({
    id: care ? 'ngu-homestay-cham-soc' : 'ngu-homestay',
    groupActivity: 'sleeping',
    shots: [
      shot(
        2,
        `cutscene.${key}.line1`,
        [
          prop('house-front', 0, -2),
          prop('bike', 2.4, 0.4),
          actor('host', 'villager', 'dao-red', frame(0, -1, -0.3, 'wave')),
          actor(
            'player',
            'rider',
            'rider',
            frame(0, 1, 1.5, 'walk', Math.PI),
            frame(2, 1, 0.2, 'idle', Math.PI),
          ),
        ],
        'day',
        true,
      ),
      shot(
        3,
        `cutscene.${key}.line2`,
        [
          prop('house-front', 0, -2),
          prop('sleeping-mat', 0, 0.6),
          prop('lantern', -1.2, 0),
          prop('bike', 2.4, -0.2),
          actor('player', 'rider', 'rider', frame(0, 0, -0.35, 'lie', 0, 0.06)),
          ...(care
            ? [
                actor('host', 'villager', 'dao-red', frame(0, 0.95, 0.8, 'kneel', -Math.PI / 2)),
                prop('first-aid-kit', 1.5, 1.5),
              ]
            : []),
        ],
        'night',
      ),
      shot(
        2,
        `cutscene.${key}.line3`,
        [
          prop('house-front', 0, -2),
          actor('host', 'villager', 'dao-red', frame(0, -1, -0.3, 'wave')),
          actor('player', 'rider', 'rider', frame(0, 0.7, 0.3, 'walk'), frame(2, 0.7, 2, 'walk')),
          actor('bike', 'prop', 'bike', frame(0, 1.5, 0.3), frame(2, 1.5, 2)),
        ],
        'dawn',
        true,
      ),
    ],
  });
}

export const mealCutscenes: Readonly<Record<string, string>> = {
  'com-pho': 'an-com-pho',
  'thang-co': 'an-thang-co',
  'chao-au-tau': 'an-chao-au-tau',
  tra: 'uong-tra',
};

// A closer view keeps the serving hands, steam and pump digits legible on small screens.
function closeShot(duration: number, key: string, actors: Actor[]) {
  const result = shot(duration, key, actors);
  for (const camera of result.camera.keyframes) {
    camera.position.right *= 0.68;
    camera.position.forward *= 0.68;
    camera.position.up *= 0.72;
  }
  return result;
}

function meal(id: string, key: string, dish: string) {
  const furniture = () => [
    prop('house-front', 0, -2.8),
    prop('cafe-table', 0, 0),
    prop('stool', 0, -0.95),
  ];
  return parseCutscene({
    id,
    groupActivity: 'eating',
    shots: [
      closeShot(3, `cutscene.${key}.line1`, [
        ...furniture(),
        actor('player', 'rider', 'rider', frame(0, 0, -0.95, 'sit')),
        actor('host', 'villager', 'tay-plain', frame(0, -0.8, 0, 'hand-over', Math.PI / 2)),
        // The serving hand reaches the tabletop; the dish settles without passing through it.
        actor(
          dish,
          'prop',
          dish,
          frame(0, -0.3, 0, 'idle', 0, 0.86),
          frame(1.2, 0, 0, 'idle', 0, 0.72),
        ),
      ]),
      closeShot(3, `cutscene.${key}.line2`, [
        ...furniture(),
        prop(dish, 0, 0, 0.72),
        actor('player', 'rider', 'rider', frame(0, 0, -0.95, 'eat')),
        actor('host', 'villager', 'tay-plain', frame(0, -1.2, 0, 'wave', Math.PI / 3)),
      ]),
    ],
  });
}

function refueling() {
  const setting = () => [
    prop('fuel-pump', -2.4, -0.8),
    prop('bike', 0, 0),
    actor('player', 'rider', 'rider', frame(0, 1.2, -0.6, 'idle', -Math.PI / 6)),
  ];
  const pumpShot = (duration: number, key: string, action: 'hand-over' | 'wave') => {
    const result = closeShot(duration, key, [
      ...setting(),
      // Leave room for the whole standing silhouette, not just its origin, beside the bike.
      actor('attendant', 'villager', 'tay-plain', frame(0, -1.05, 0.3, action, Math.PI / 2)),
    ]);
    // Viewing from the attendant's side exposes both feet and the gap to the bike.
    result.camera.keyframes = [
      { atS: 0, position: point(-3.8, 6.8, 3), lookAt: point(-0.5, 0, 0.95) },
      { atS: duration, position: point(-3.6, 6.5, 2.9), lookAt: point(-0.5, 0, 0.95) },
    ];
    return result;
  };
  return parseCutscene({
    id: 'do-xang',
    groupActivity: 'refueling',
    shots: [
      pumpShot(4, 'cutscene.refueling.line1', 'hand-over'),
      pumpShot(2, 'cutscene.refueling.line2', 'wave'),
    ],
  });
}

// Presentation only: no simulation time, money, or resource effects belong here.
export const cutscenes = [
  parseCutscene({
    id: 'nghi-chan',
    groupActivity: 'resting',
    shots: [
      {
        durationS: 3,
        camera: {
          keyframes: [
            {
              atS: 0,
              position: { right: 4, up: 2, forward: 4 },
              lookAt: { right: 0, up: 0.8, forward: 0 },
            },
            {
              atS: 3,
              position: { right: 3, up: 1.6, forward: 3 },
              lookAt: { right: 0, up: 0.8, forward: 0 },
            },
          ],
        },
        actors: [
          {
            id: 'player',
            kind: 'rider',
            keyframes: [
              {
                atS: 0,
                position: { right: -0.8, up: 0, forward: 0 },
                headingRad: 0,
                action: 'sit',
              },
            ],
          },
          {
            id: 'bike',
            kind: 'prop',
            look: 'bike',
            keyframes: [
              {
                atS: 0,
                position: { right: 0.5, up: 0, forward: 0 },
                headingRad: 0,
                action: 'idle',
              },
            ],
          },
          {
            id: 'neighbour',
            kind: 'villager',
            look: 'indigo',
            keyframes: [
              {
                atS: 0,
                position: { right: -2, up: 0, forward: 5 },
                headingRad: Math.PI,
                action: 'walk',
              },
              {
                atS: 3,
                position: { right: -2, up: 0, forward: 1.5 },
                headingRad: Math.PI,
                action: 'wave',
              },
            ],
          },
        ],
        subtitles: [{ key: 'cutscene.restStop.arrival', fromS: 0, toS: 3 }],
      },
      {
        durationS: 3,
        camera: {
          keyframes: [
            {
              atS: 0,
              position: { right: 2.5, up: 1.5, forward: 2.5 },
              lookAt: { right: -1, up: 0.9, forward: 0.7 },
            },
          ],
        },
        actors: [
          {
            id: 'player',
            kind: 'rider',
            keyframes: [
              {
                atS: 0,
                position: { right: -0.8, up: 0, forward: 0 },
                headingRad: 0,
                action: 'sit',
              },
            ],
          },
          {
            id: 'bike',
            kind: 'prop',
            look: 'bike',
            keyframes: [
              {
                atS: 0,
                position: { right: 0.5, up: 0, forward: 0 },
                headingRad: 0,
                action: 'idle',
              },
            ],
          },
          {
            id: 'neighbour',
            kind: 'villager',
            look: 'indigo',
            keyframes: [
              {
                atS: 0,
                position: { right: -2, up: 0, forward: 1.5 },
                headingRad: Math.PI,
                action: 'wave',
              },
            ],
          },
        ],
        subtitles: [{ key: 'cutscene.restStop.line1', fromS: 0, toS: 3 }],
      },
    ],
  }),

  parseCutscene({
    id: 'ngo-nuong',
    groupActivity: 'eating',
    shots: [
      // Hands reach the grill from its far edge, then turn towards the waiting rider.
      shot(2, 'cutscene.cornGrill.line1', [
        prop('corn-grill', -0.9, 0.3),
        prop('bike', 2, 0),
        // The same grip anchor follows the seller's left palm through the turn.
        actor(
          'corn-cob',
          'prop',
          'corn-cob',
          frame(0, -1.15, 0.3, 'idle', 0, 0.78),
          frame(0.4, -1.15, 0.3, 'idle', 0, 0.78),
          frame(1, -1.187, 0.1, 'idle', 0.2, 0.946),
          frame(1.4, -1.187, 0.1, 'idle', 0.2, 0.946),
          frame(2, 0.135, 0.706, 'idle', Math.PI / 3, 0.946),
        ),
        actor(
          'seller',
          'villager',
          'hmong-indigo',
          frame(0, -0.9, -0.4, 'hand-over'),
          frame(1, -0.9, -0.4, 'hand-over', 0.2),
          frame(1.4, -0.9, -0.4, 'hand-over', 0.2),
          frame(2, -0.05, 0.16, 'hand-over', Math.PI / 3),
        ),
        actor('player', 'rider', 'rider', frame(0, 0.7, 0.6, 'idle', -Math.PI / 2)),
      ]),
      shot(2, 'cutscene.cornGrill.line2', [
        prop('corn-grill', -0.9, 0.3),
        prop('bike', 2, 0),
        actor(
          'seller',
          'villager',
          'hmong-indigo',
          frame(0, -0.05, 0.16, 'hand-over', Math.PI / 3),
        ),
        // Both palms meet here; turn the skewer before the rider lifts it to eat.
        actor(
          'corn-cob',
          'prop',
          'corn-cob',
          frame(0, 0.135, 0.706, 'idle', Math.PI / 3, 0.946),
          frame(0.7, 0.135, 0.713, 'idle', (-2 * Math.PI) / 3, 0.946),
          frame(1.2, 0.135, 0.713, 'idle', (-2 * Math.PI) / 3, 0.946),
          frame(1.4, 0.267, 0.981, 'idle', -Math.PI / 2, 0.946),
          frame(1.6, 0.515, 1.146, 'idle', -Math.PI / 3, 0.946),
          frame(1.8, 0.813, 1.165, 'idle', -Math.PI / 6, 0.946),
          frame(1.99, 1.081, 1.033, 'idle', 0, 0.946),
          frame(2, 1.053, 0.902, 'idle', 0, 1.23),
        ),
        actor(
          'player',
          'rider',
          'rider',
          frame(0, 0.7, 0.6, 'hand-over', (-2 * Math.PI) / 3),
          frame(1.2, 0.7, 0.6, 'hand-over', (-2 * Math.PI) / 3),
          frame(1.4, 0.7, 0.6, 'hand-over', -Math.PI / 2),
          frame(1.6, 0.7, 0.6, 'hand-over', -Math.PI / 3),
          frame(1.8, 0.7, 0.6, 'hand-over', -Math.PI / 6),
          frame(1.99, 0.7, 0.6, 'hand-over'),
          frame(2, 0.7, 0.6, 'eat'),
        ),
      ]),
      shot(2, 'cutscene.cornGrill.line3', [
        prop('corn-grill', -0.9, 0.3),
        prop('bike', 2, 0),
        actor('seller', 'villager', 'hmong-indigo', frame(0, -0.9, -0.4, 'wave')),
        actor('player', 'rider', 'rider', frame(0, 0.7, 0.6, 'eat')),
        // Sample the subtle elbow motion so the grip stays inside the eating hand.
        actor(
          'corn-cob',
          'prop',
          'corn-cob',
          frame(0, 1.053, 0.902, 'idle', 0, 1.23),
          frame(0.5, 1.051, 0.876, 'idle', 0, 1.248),
          frame(1, 1.053, 0.899, 'idle', 0, 1.233),
          frame(1.5, 1.055, 0.926, 'idle', 0, 1.21),
          frame(2, 1.054, 0.91, 'idle', 0, 1.225),
        ),
      ]),
    ],
  }),
  parseCutscene({
    id: 'so-cuu',
    groupActivity: 'first-aid',
    shots: [
      shot(4, 'cutscene.firstAid.line1', [
        prop('bike', -1.8, 0),
        prop('first-aid-kit', 1.6, 1.1),
        actor('player', 'rider', 'rider', frame(0, 0, -0.6, 'lie')),
        actor('helper', 'villager', 'dao-red', frame(0, 0.95, 0.6, 'kneel', -Math.PI / 2)),
      ]),
      shot(2, 'cutscene.firstAid.line2', [
        prop('bike', -1.8, 0),
        prop('first-aid-kit', 1.6, 1.1),
        actor('player', 'rider', 'rider', frame(0, 0, 0, 'wave')),
        actor('helper', 'villager', 'dao-red', frame(0, 1.1, 0.3, 'wave')),
      ]),
    ],
  }),
  parseCutscene({
    id: 'keo-xe',
    groupActivity: 'rescue',
    shots: [
      // The bike's tyres sit on the 0.535 m cart deck; every moving actor climbs together.
      shot(
        3.5,
        'cutscene.rescue.line1',
        [
          actor('cart', 'prop', 'tow-cart', frame(0, 0, -1.4, 'idle', 0, -0.4), frame(3.5, 0, 0.5)),
          actor(
            'bike',
            'prop',
            'bike',
            frame(0, 0, -1.4, 'idle', 0, 0.135),
            frame(3.5, 0, 0.5, 'idle', 0, 0.535),
          ),
          actor(
            'helper-left',
            'villager',
            'hmong-indigo',
            frame(0, -1, -2.2, 'push', 0, -0.4),
            frame(3.5, -1, -0.3, 'push'),
          ),
          actor(
            'helper-right',
            'villager',
            'tay-plain',
            frame(0, 1, -2.2, 'push', 0, -0.4),
            frame(3.5, 1, -0.3, 'push'),
          ),
          actor(
            'player',
            'rider',
            'rider',
            frame(0, 2.2, -1.8, 'walk', 0, -0.4),
            frame(3.5, 2.2, 0.1, 'walk'),
          ),
        ],
        'day',
        true,
      ),
      shot(
        1.5,
        'cutscene.rescue.line2',
        [
          prop('tow-cart', 0, 0.5),
          prop('bike', 0, 0.5, 0.535),
          actor('helper-left', 'villager', 'hmong-indigo', frame(0, -1, -0.3, 'wave')),
          actor('helper-right', 'villager', 'tay-plain', frame(0, 1, -0.3, 'wave')),
          actor('player', 'rider', 'rider', frame(0, 2.2, 0.1, 'wave')),
        ],
        'day',
        true,
      ),
    ],
  }),
  parseCutscene({
    id: 'sua-xe',
    groupActivity: 'repairing',
    shots: [
      shot(4, 'cutscene.repair.line1', [
        prop('bike', 0, 0),
        prop('toolbox', -1.5, 1),
        actor('mechanic', 'villager', 'tay-plain', frame(0, -0.85, 0, 'fix', Math.PI / 2)),
        actor('player', 'rider', 'rider', frame(0, 1.3, 0.2, 'idle', -Math.PI / 3)),
      ]),
      shot(2, 'cutscene.repair.line2', [
        prop('bike', 0, 0),
        prop('toolbox', -1.5, 1),
        actor('mechanic', 'villager', 'tay-plain', frame(0, -0.85, 0, 'wave')),
        actor('player', 'rider', 'rider', frame(0, 1.3, 0.2, 'wave')),
      ]),
    ],
  }),
  refueling(),
  meal('an-com-pho', 'ricePho', 'noodle-bowl'),
  meal('an-thang-co', 'thangCo', 'thang-co-pot'),
  meal('an-chao-au-tau', 'auTau', 'porridge-bowl'),
  meal('uong-tra', 'tea', 'tea-set'),
  homestay(false),
  homestay(true),
];
