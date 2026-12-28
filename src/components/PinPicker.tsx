import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { findMe } from '../lib/location';
import { createMap, nearestPlaceName, NZ_BOUNDS } from '../lib/map';
import type { Position } from '../types';

/** Below this zoom a pin could be off by a whole town. */
const CLOSE_ENOUGH = 13;

interface Props {
  start: Position | null;
  error?: string;
  /** Null while the map is too far out to be sure of the spot. */
  onChange: (position: Position | null, nearestTown: string | null) => void;
}

/** The pin stays in the middle and the map moves under it, which suits thumbs better than dragging a pin. */
export function PinPicker({ start, error, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const report = useRef(onChange);
  useEffect(() => void (report.current = onChange), [onChange]);
  const firstStart = useRef(start);
  const [close, setClose] = useState(start !== null);
  const [status, setStatus] = useState('');
  const [finding, setFinding] = useState(false);

  useEffect(() => {
    const from = firstStart.current;
    const map = createMap(
      box.current!,
      from ? { center: [from.lng, from.lat], zoom: 16 } : { bounds: NZ_BOUNDS, fitBoundsOptions: { padding: 12 } },
      () => setStatus('The street map is unavailable, so use your location if you are at the stall.'),
    );
    if (!map) {
      setStatus("The map can't open in this browser. Use your location if you are at the stall.");
      return;
    }
    mapRef.current = map;
    const update = () => {
      const isClose = map.getZoom() >= CLOSE_ENOUGH;
      const { lat, lng } = map.getCenter();
      setClose(isClose);
      report.current(isClose ? { lat, lng } : null, isClose ? nearestPlaceName(map, lat, lng) : null);
    };
    map.on('moveend', update);
    // Place names arrive with the tiles, a moment after the map stops moving.
    map.on('idle', update);
    return () => {
      mapRef.current = null;
      map.remove();
    };
  }, []);

  const locate = async () => {
    setFinding(true);
    setStatus('');
    try {
      const { lat, lng } = await findMe();
      if (mapRef.current) mapRef.current.jumpTo({ center: [lng, lat], zoom: 17 });
      else {
        setClose(true);
        report.current({ lat, lng }, null);
      }
    } catch (problem) {
      setStatus(`${(problem as Error).message} You can move the map to the stall instead.`);
    } finally {
      setFinding(false);
    }
  };

  return (
    <div>
      <button type="button" className="button button-wide" onClick={locate} disabled={finding}>
        {finding ? 'Finding you…' : 'Use my location'}
      </button>
      <p className="hint">Or move and zoom the map until the pin sits on the stall.</p>
      <div className={`picker${error ? ' picker-error' : ''}`}>
        <div ref={box} className="map" role="region" aria-label="Map for placing the pin" />
        <span className={`picker-pin${close ? '' : ' picker-pin-far'}`} aria-hidden="true" />
      </div>
      <p className="hint" role="status">
        {status || (close ? 'Pin placed. Move the map to adjust it.' : 'Zoom in closer to place the pin.')}
      </p>
    </div>
  );
}
