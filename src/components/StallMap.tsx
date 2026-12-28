import { useEffect, useRef, useState } from 'react';
import * as maplibre from 'maplibre-gl';
import Supercluster from 'supercluster';
import { createMap, NZ_BOUNDS, NZ_PADDING } from '../lib/map';
import { REGIONS } from '../lib/regions';
import { isStale, type StallResult } from '../lib/stalls';
import type { Position, Stall } from '../types';
import { iconSvg } from './Icon';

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
  const stale = isStale(stall.checkedAt);
  button.className = `pin${soldOut ? ' pin-out' : ''}${stale ? ' pin-stale' : ''}`;
  button.setAttribute('aria-label', `${stall.name}, ${stall.town}${soldOut ? ', sold out' : ''}${stale ? ', may be out of date' : ''}`);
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
    const created = createMap(
      box.current!,
      { bounds: NZ_BOUNDS, fitBoundsOptions: { padding: NZ_PADDING } },
      () => setOutlineOnly(true),
    );
    if (!created) {
      setFailed(true); // The list still works.
      return;
    }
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
