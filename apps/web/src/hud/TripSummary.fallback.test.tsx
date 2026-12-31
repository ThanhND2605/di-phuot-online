import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TripSummary } from './TripSummary';

vi.mock('../state/game-store', () => ({
  useGameStore: () => ({
    seed: 1,
    tripId: 'unreadable-ending',
    endedByCliff: false,
    tripTitles: [],
    persistent: false,
    groupPersistent: false,
    toSave: () => ({
      tripId: 'unreadable-ending',
      savedAt: 1,
      stats: { finished: true, startClockMin: 500, playS: 0, breakdowns: 0 },
      sim: { clockMin: 400, odometerM: 0, moneyVnd: 0 },
    }),
  }),
}));
vi.mock('../photo/photo-service', () => ({ albumTripId: () => 'unreadable-ending' }));
vi.mock('../journal/TripBook', () => ({
  TripBook: () => {
    throw new Error('Invalid trip reached the book');
  },
}));

describe('TripSummary with an unreadable ending', () => {
  it('keeps the ending dialog and restart action when finishedTripFrom returns null', () => {
    const markup = renderToStaticMarkup(<TripSummary />);
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('id="summary-welcome"');
    expect(markup).toContain('Chuyến đi đã khép lại');
    expect(markup).toContain('Đi chuyến mới');
  });
});
