import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

// MapLibre loads its worker from a separate file, which the bundler has to be told about.
maplibre.setWorkerUrl(workerUrl);

const STYLE_URL: string =
  import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';

export const NZ_BOUNDS: [[number, number], [number, number]] = [[166.2, -47.4], [178.8, -34.2]];

/** Extra room at the top, because pins stand above their point. */
export const NZ_PADDING = { top: 60, right: 24, bottom: 24, left: 24 };

/** Used when the street map can't load: a bundled outline of New Zealand. */
const OUTLINE_STYLE: maplibre.StyleSpecification = {
  version: 8,
  sources: { coast: { type: 'geojson', data: '/nz-coast.json', attribution: 'Natural Earth' } },
  layers: [
    { id: 'sea', type: 'background', paint: { 'background-color': '#b5dcea' } },
    { id: 'land', type: 'fill', source: 'coast', paint: { 'fill-color': '#e3eed3' } },
    { id: 'shore', type: 'line', source: 'coast', paint: { 'line-color': '#0f4d33', 'line-width': 1.2 } },
  ],
};

/** Returns null when the browser can't draw maps (no WebGL). */
export function createMap(
  container: HTMLElement,
  options: Partial<maplibre.MapOptions>,
  onOutlineOnly: () => void,
): maplibre.Map | null {
  let map: maplibre.Map;
  try {
    map = new maplibre.Map({
      container,
      style: STYLE_URL,
      maxZoom: 18,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: false },
      ...options,
    });
  } catch {
    return null;
  }
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');

  let styleReady = false;
  map.once('style.load', () => (styleReady = true));
  map.on('error', () => {
    if (styleReady) return; // One missing tile is not worth swapping the whole map.
    styleReady = true;
    onOutlineOnly();
    map.setStyle(OUTLINE_STYLE);
  });
  return map;
}

/** The nearest town or village name drawn on the loaded map, macrons included. */
export function nearestPlaceName(map: maplibre.Map, lat: number, lng: number): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const source of Object.keys(map.getStyle()?.sources ?? {})) {
    for (const place of map.querySourceFeatures(source, { sourceLayer: 'place' })) {
      const { class: kind, name } = place.properties as { class?: string; name?: string };
      if (!name || !['city', 'town', 'village', 'hamlet', 'suburb'].includes(kind ?? '')) continue;
      if (place.geometry.type !== 'Point') continue;
      const [x, y] = place.geometry.coordinates as [number, number];
      const distance = Math.hypot((x - lng) * Math.cos((lat * Math.PI) / 180), y - lat);
      if (distance < bestDistance) [best, bestDistance] = [name, distance];
    }
  }
  return best;
}
