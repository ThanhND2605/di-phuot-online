import type { BufferGeometry } from 'three';
import type { LifeKind } from '@phuot/shared';
import { buffalo, chicken, dog, goat, pig } from './crowd-animals';
import { child, farmer, HIP_Y, sitter, walker } from './crowd-people';

const white = '#ffffff';

interface LifeModelSpec {
  build(): BufferGeometry;
  /** Hip height, which is also the leg length because soles stand at 0. */
  legM: number;
  halfStrideM: number;
  /** Ground distance between front and back feet; tilts long animals along a slope. */
  wheelbaseM: number;
  /** Size of a body relative to the sculpture; seeded within this range. */
  scale: { min: number; max: number };
  /** Reach of the unscaled resting body from its centre; group members keep it inside radiusM. */
  reachM: number;
  heightM: number;
  coats: readonly string[];
  accents: readonly string[];
}

const jackets = ['#3e5590', '#4a9aad', '#d98e4a', '#7d6bb0', '#5b9c78', '#c4677f'] as const;
const scarves = ['#e4573d', '#ffc53d', '#d8447a', '#6db49a', '#f4ead8'] as const;

export const lifeModels: Record<LifeKind, LifeModelSpec> = {
  walker: {
    build: walker,
    legM: HIP_Y,
    halfStrideM: 0.2,
    wheelbaseM: 0,
    scale: { min: 0.93, max: 1 },
    reachM: 0.4,
    heightM: 2.04,
    coats: jackets,
    accents: scarves,
  },
  child: {
    build: child,
    legM: HIP_Y,
    halfStrideM: 0.2,
    wheelbaseM: 0,
    scale: { min: 0.58, max: 0.7 },
    reachM: 0.46,
    heightM: 2.3,
    coats: ['#ff8f72', '#4f9fd0', '#7cc98f', '#f07fa6', '#ffd050', '#8f7fd0'],
    accents: ['#ffc53d', '#3fb6a2', '#fff6e3', '#e4573d', '#d8447a'],
  },
  farmer: {
    build: farmer,
    legM: HIP_Y,
    halfStrideM: 0.2,
    wheelbaseM: 0,
    scale: { min: 0.94, max: 1 },
    reachM: 0.6,
    heightM: 2.14,
    coats: ['#8a7bb8', '#5b9c78', '#b9784a', '#4a68a8'],
    accents: ['#e4573d', '#6db49a', '#fff6e3', '#ffc53d'],
  },
  sitter: {
    build: sitter,
    legM: HIP_Y,
    halfStrideM: 0.2,
    wheelbaseM: 0,
    scale: { min: 0.93, max: 1 },
    reachM: 0.4,
    heightM: 1.7,
    coats: jackets,
    accents: ['#e4573d', '#4f93d0', '#5fb482'],
  },
  buffalo: {
    build: buffalo,
    legM: 0.62,
    halfStrideM: 0.24,
    wheelbaseM: 0.92,
    scale: { min: 0.94, max: 1.05 },
    reachM: 1.2,
    heightM: 1.9,
    coats: ['#6d6275', '#5f566a', '#7b6d74', '#dcae9f'],
    accents: [white],
  },
  goat: {
    build: goat,
    legM: 0.5,
    halfStrideM: 0.15,
    wheelbaseM: 0.51,
    scale: { min: 0.82, max: 1 },
    reachM: 0.62,
    heightM: 1.4,
    coats: ['#fff4e4', '#a5714c', '#eccfa2', '#5d4c4a'],
    accents: [white],
  },
  pig: {
    build: pig,
    legM: 0.24,
    halfStrideM: 0.08,
    wheelbaseM: 0.37,
    scale: { min: 0.85, max: 1.12 },
    reachM: 0.48,
    heightM: 0.65,
    coats: ['#4b4450', '#453f48', '#5a4f55'],
    accents: [white],
  },
  dog: {
    build: dog,
    legM: 0.32,
    halfStrideM: 0.13,
    wheelbaseM: 0.32,
    scale: { min: 0.88, max: 1 },
    reachM: 0.4,
    heightM: 0.85,
    coats: ['#c98a4e', '#54484a', '#e5c08c', '#8a6248'],
    accents: ['#fff6e3', '#f3dfba'],
  },
  chicken: {
    build: chicken,
    legM: 0.14,
    halfStrideM: 0.05,
    wheelbaseM: 0,
    scale: { min: 0.95, max: 1.2 },
    reachM: 0.27,
    heightM: 0.5,
    coats: ['#d97a3c', '#fff3dd', '#a0623c', '#5d4b58'],
    accents: ['#8a4a34', '#3f5a57', '#e2a457'],
  },
};
