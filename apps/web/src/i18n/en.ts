import type { vi } from './vi';

export const en: Record<keyof typeof vi, string> = {
  'app.title': 'Chibi Road Trip',
  'world.fps': 'FPS',
  'world.km': 'km',
  'world.roads': 'Road chunks',
  'world.tiles': 'Terrain tiles',
  'world.loadingTerrain': 'Loading terrain…',
  'world.ready': 'Flying',
  'world.error': 'Unable to load data — reload the page',
  'world.controls': '+ / − speed · Space pause / resume',
  'ride.ready': 'Riding',
  'ride.stopped': 'Stopped',
  'ride.controls': 'W/↑ throttle · S/↓ brake · A/D steer',
  'ride.speedUnit': 'km/h',
  'world.attribution': '© OpenStreetMap contributors',
  'app.loading': 'Loading...',
};
