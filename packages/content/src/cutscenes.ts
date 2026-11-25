import { parseCutscene } from '@phuot/shared';

// Presentation only: no simulation time, money, or resource effects belong here.
export const cutscenes = [
  parseCutscene({
    id: 'nghi-chan',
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
        subtitles: [],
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
];
