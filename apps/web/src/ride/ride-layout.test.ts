import { describe, expect, it } from 'vitest';
import { rideScreen } from './ride-layout';

describe('the layout of the ride screen', () => {
  it.each([
    ['a phone upright', true, 390, 844, 'upright'],
    ['a small phone upright', true, 360, 640, 'upright'],
    ['a phone on its side', true, 844, 390, 'sideways'],
    ['a small phone on its side', true, 667, 375, 'sideways'],
    ['a tablet upright', true, 768, 1024, 'upright'],
    ['a tablet on its side', true, 1024, 768, 'sideways'],
    ['a computer', false, 1280, 720, 'computer'],
    ['an old monitor', false, 1024, 768, 'computer'],
    ['a narrow window', false, 390, 844, 'upright'],
    ['a low window', false, 844, 390, 'sideways'],
  ] as const)('%s', (_name, touch, width, height, layout) => {
    expect(rideScreen(touch, width, height)).toEqual({ touch, layout });
  });
});
