import { CATEGORY_LABELS, type Category, type Position, type Stall } from '../types';

/** Lower-cases and drops macrons, so "Otaki" finds "Ōtaki". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase()
    .trim();
}

export function distanceKm(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export interface Filters {
  query: string;
  region: string;
  category: Category | null;
  inStockOnly: boolean;
  withinKm: number | null;
}

export const NO_FILTERS: Filters = {
  query: '',
  region: '',
  category: null,
  inStockOnly: false,
  withinKm: null,
};

export interface StallResult {
  stall: Stall;
  /** Straight-line distance; null until the person shares their location. */
  km: number | null;
}

export function searchStalls(stalls: Stall[], filters: Filters, here: Position | null): StallResult[] {
  const words = fold(filters.query).split(/\s+/).filter(Boolean);
  const results: StallResult[] = [];

  for (const stall of stalls) {
    if (filters.region && stall.region !== filters.region) continue;
    if (filters.category && !stall.products.some((p) => p.category === filters.category)) continue;
    if (filters.inStockOnly && stall.stock !== 'in_stock') continue;

    if (words.length > 0) {
      const haystack = fold(
        [
          stall.name,
          stall.town,
          stall.region,
          ...stall.products.flatMap((p) => [p.name, p.category, CATEGORY_LABELS[p.category]]),
        ].join(' '),
      );
      if (!words.every((word) => haystack.includes(word))) continue;
    }

    const km = here ? distanceKm(here, stall) : null;
    if (filters.withinKm !== null && km !== null && km > filters.withinKm) continue;
    results.push({ stall, km });
  }

  return results.sort((a, b) =>
    a.km !== null && b.km !== null ? a.km - b.km : a.stall.name.localeCompare(b.stall.name, 'en-NZ'),
  );
}

export const STALE_AFTER_DAYS = 3;
const DAY_MS = 86_400_000;

export function isStale(checkedAt: string, now: Date = new Date()): boolean {
  return now.getTime() - new Date(checkedAt).getTime() >= STALE_AFTER_DAYS * DAY_MS;
}

export function lastChecked(checkedAt: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(checkedAt).getTime()) / 60_000));
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return ago(minutes, 'minute');
  if (minutes < 1440) return ago(Math.floor(minutes / 60), 'hour');
  return ago(Math.floor(minutes / 1440), 'day');
}

export function googleMapsUrl({ lat, lng }: Position): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)}%2C${lng.toFixed(6)}`;
}
