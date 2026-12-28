import { describe, expect, it } from 'vitest';
import { exampleStalls } from '../dev/exampleStalls';
import { guessRegion } from './guessRegion';
import { REGIONS } from './regions';
import { distanceKm, fold, formatDistance, googleMapsUrl, isStale, lastChecked, NO_FILTERS, searchStalls } from './stalls';

const now = new Date('2026-12-29T00:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const stalls = exampleStalls(now.getTime());
const towns = (patch: Partial<typeof NO_FILTERS>, here = null as null | { lat: number; lng: number }) =>
  searchStalls(stalls, { ...NO_FILTERS, ...patch }, here).map((r) => r.stall.town);

describe('search', () => {
  it('finds macron names with or without macrons', () => {
    expect(fold('Ōtaki')).toBe('otaki');
    expect(towns({ query: 'otaki' })).toEqual(['Ōtaki']);
    expect(towns({ query: 'ŌTAKI' })).toEqual(['Ōtaki']);
  });
  it('matches product, region, and several words together', () => {
    expect(towns({ query: 'honey' })).toEqual(['Raglan']);
    expect(towns({ query: 'eggs canterbury' })).toEqual(['Geraldine']);
    expect(towns({ query: "hawke’s bay" })).toEqual(['Hastings']);
    expect(towns({ query: 'zzz' })).toEqual([]);
  });
  it('filters by region, category and stock', () => {
    expect(towns({ region: 'Northland' }).sort()).toEqual(['Kerikeri', 'Whangārei']);
    expect(towns({ region: 'Northland', inStockOnly: true })).toEqual(['Kerikeri']);
    expect(towns({ category: 'firewood' }).sort()).toEqual(['Cambridge', 'Gore']);
  });
  it('sorts by distance and limits by distance once the location is known', () => {
    const hamilton = { lat: -37.787, lng: 175.279 };
    expect(towns({}, hamilton)[0]).toBe('Cambridge');
    expect(towns({ withinKm: 50 }, hamilton)).toEqual(['Cambridge', 'Raglan']);
  });
});

describe('distance', () => {
  it('is about right for Auckland to Wellington', () => {
    expect(distanceKm({ lat: -36.848, lng: 174.763 }, { lat: -41.286, lng: 174.776 })).toBeCloseTo(493.5, 0);
  });
  it('reads naturally', () => {
    expect(formatDistance(0.01)).toBe('50 m');
    expect(formatDistance(0.42)).toBe('400 m');
    expect(formatDistance(3.26)).toBe('3.3 km');
    expect(formatDistance(42.4)).toBe('42 km');
  });
});

describe('freshness', () => {
  it('flags stock at exactly 3 days', () => {
    expect(isStale(hoursAgo(71.9), now)).toBe(false);
    expect(isStale(hoursAgo(72), now)).toBe(true);
  });
  it('describes the time since the last check', () => {
    expect(lastChecked(hoursAgo(0), now)).toBe('just now');
    expect(lastChecked(hoursAgo(1), now)).toBe('1 hour ago');
    expect(lastChecked(hoursAgo(50), now)).toBe('2 days ago');
  });
});

it('links to the exact spot in Google Maps', () => {
  expect(googleMapsUrl({ lat: -40.758, lng: 175.15 })).toBe(
    'https://www.google.com/maps/search/?api=1&query=-40.758000%2C175.150000',
  );
});

it('labels every example as an example, in a known region', () => {
  for (const s of stalls) {
    expect(s.isExample).toBe(true);
    expect(s.name).toMatch(/^Example /);
    expect(REGIONS.map((r) => r.name)).toContain(s.region);
  }
});

it('guesses the right region for every example', () => {
  for (const s of stalls) expect([s.town, guessRegion(s)]).toEqual([s.town, s.region]);
  expect(guessRegion({ lat: -43.35, lng: 170.18 })).toBe('West Coast');
  expect(guessRegion({ lat: -42.4, lng: 173.68 })).toBe('Canterbury');
});
