import type { Position } from '../types';
import { distanceKm } from './stalls';
// Town positions from GeoNames (https://www.geonames.org), CC BY 4.0, plus a few extra points.
import points from './regionPoints.json';

/** The region of the nearest known town. Only a starting guess: people can change it. */
export function guessRegion(here: Position): string {
  let best = '';
  let bestKm = Infinity;
  for (const [region, list] of Object.entries(points)) {
    for (const [lat, lng] of list as [number, number][]) {
      const km = distanceKm(here, { lat, lng });
      if (km < bestKm) [best, bestKm] = [region, km];
    }
  }
  return best;
}
