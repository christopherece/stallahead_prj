import { useEffect, useRef, useState } from 'react';
import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import Supercluster from 'supercluster';
import { REGIONS } from '../lib/regions';
import type { StallResult } from '../lib/stalls';
import type { Position, Stall } from '../types';
import { iconSvg } from './Icon';

// MapLibre loads its worker from a separate file, which the bundler has to be told about.
maplibre.setWorkerUrl(workerUrl);

const STYLE_URL: string =
  import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';

const NZ_BOUNDS: [[number, number], [number, number]] = [[166.2, -47.4], [178.8, -34.2]];

/** Extra room at the top, because pins stand above their point. */
const NZ_PADDING = { top: 60, right: 24, bottom: 24, left: 24 };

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

interface Props {
  results: StallResult[];
  region: string;
  here: Position | null;
  onOpen: (id: string) => void;
}

function stallPin(stall: Stall, onOpen: (id: string) => void): HTMLElement {
  const soldOut = stall.stock === 'sold_out';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `pin${soldOut ? ' pin-out' : ''}`;
  button.setAttribute('aria-label', `${stall.name}, ${stall.town}${soldOut ? ', sold out' : ''}`);
  button.innerHTML = `<span class="pin-board">${iconSvg(stall.products[0]?.category ?? 'other')}</span>`;
  button.addEventListener('click', () => onOpen(stall.id));
  return button;
}

export function StallMap({ results, region, here, onOpen }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(results);
  useEffect(() => void (latest.current = results), [results]);
  const [map, setMap] = useState<maplibre.Map | null>(null);
  const [outlineOnly, setOutlineOnly] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let created: maplibre.Map;
    try {
      created = new maplibre.Map({
        container: box.current!,
        style: STYLE_URL,
        bounds: NZ_BOUNDS,
        fitBoundsOptions: { padding: NZ_PADDING },
        maxZoom: 18,
        dragRotate: false,
        pitchWithRotate: false,
        attributionControl: { compact: false },
      });
    } catch {
      setFailed(true); // No WebGL: the list still works.
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');

    let styleReady = false;
    created.once('style.load', () => (styleReady = true));
    created.on('error', () => {
      if (styleReady) return; // One missing tile is not worth swapping the whole map.
      styleReady = true;
      setOutlineOnly(true);
      created.setStyle(OUTLINE_STYLE);
    });
    setMap(created);
    return () => created.remove();
  }, []);

  useEffect(() => {
    if (!map) return;
    const index = new Supercluster<{ stall: Stall }>({ radius: 56, maxZoom: 15 });
    index.load(
      results.map(({ stall }) => ({
        type: 'Feature',
        properties: { stall },
        geometry: { type: 'Point', coordinates: [stall.lng, stall.lat] },
      })),
    );

    let markers: maplibre.Marker[] = [];
    const draw = () => {
      const focusedLabel = document.activeElement?.closest('.pin, .cluster')?.getAttribute('aria-label');
      markers.forEach((m) => m.remove());
      const b = map.getBounds();
      markers = index
        .getClusters([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], Math.floor(map.getZoom()))
        .map((feature) => {
          const [lng, lat] = feature.geometry.coordinates as [number, number];
          const props = feature.properties;
          let element: HTMLElement;
          if ('cluster_id' in props) {
            element = document.createElement('button');
            element.className = 'cluster';
            element.textContent = String(props.point_count);
            element.setAttribute('aria-label', `${props.point_count} stalls here. Zoom in`);
            element.addEventListener('click', () =>
              map.easeTo({ center: [lng, lat], zoom: index.getClusterExpansionZoom(props.cluster_id) + 0.3 }),
            );
          } else {
            element = stallPin((props as { stall: Stall }).stall, onOpen);
          }
          const marker = new maplibre.Marker({
            element,
            anchor: element.className === 'cluster' ? 'center' : 'bottom',
          })
            .setLngLat([lng, lat])
            .addTo(map);
          if (focusedLabel && element.getAttribute('aria-label') === focusedLabel) element.focus();
          return marker;
        });
    };
    draw();
    map.on('moveend', draw);
    return () => {
      map.off('moveend', draw);
      markers.forEach((m) => m.remove());
    };
  }, [map, results, onOpen]);

  const hadRegion = useRef(false);
  useEffect(() => {
    if (!map) return;
    const target = REGIONS.find((r) => r.name === region);
    if (target) map.easeTo({ center: [target.lng, target.lat], zoom: target.zoom });
    else if (hadRegion.current) map.fitBounds(NZ_BOUNDS, { padding: NZ_PADDING });
    hadRegion.current = Boolean(target);
  }, [map, region]);

  useEffect(() => {
    if (!map || !here) return;
    const dot = document.createElement('div');
    dot.className = 'here';
    dot.setAttribute('role', 'img');
    dot.setAttribute('aria-label', 'You are here');
    const marker = new maplibre.Marker({ element: dot }).setLngLat([here.lng, here.lat]).addTo(map);
    const near = latest.current.filter(({ km }) => km !== null && km <= 100).slice(0, 3);
    const bounds = new maplibre.LngLatBounds([here.lng, here.lat], [here.lng, here.lat]);
    near.forEach(({ stall }) => bounds.extend([stall.lng, stall.lat]));
    map.fitBounds(bounds, { padding: { top: 90, right: 70, bottom: 50, left: 50 }, maxZoom: near.length > 0 ? 14 : 9 });
    return () => void marker.remove();
  }, [map, here]);

  return (
    <div className="map-wrap">
      <div ref={box} className="map" role="region" aria-label="Map of stalls" />
      {failed && <p className="map-note" role="status">The map can't open in this browser. The list still works.</p>}
      {outlineOnly && (
        <p className="map-note" role="status">Street map unavailable</p>
      )}
    </div>
  );
}
