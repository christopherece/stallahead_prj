import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BRAND } from './brand';
import { CategoryIcon } from './components/Icon';
import { StallList } from './components/StallList';
import { StallMap } from './components/StallMap';
import { StallPage } from './components/StallPage';
import { loadStalls } from './lib/loadStalls';
import { REGIONS } from './lib/regions';
import { NO_FILTERS, searchStalls, type Filters } from './lib/stalls';
import { CATEGORIES, CATEGORY_LABELS, type Position, type Stall } from './types';

const DISTANCES = [5, 10, 25, 50, 100];
const PARKED_KEY = 'parked-reminder-seen';

function stallIdFromHash(): string | null {
  const match = /^#\/stall\/([^/]+)$/.exec(window.location.hash);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return match[1]!;
  }
}

function locationError(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED)
    return 'Location is turned off for this site. Allow it in your browser settings, or search by town.';
  if (error.code === error.TIMEOUT) return 'Finding you took too long. Try again, or search by town.';
  return "We couldn't find your location. Try again, or search by town.";
}

export function App() {
  const [stalls, setStalls] = useState<Stall[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [here, setHere] = useState<Position | null>(null);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('');
  const [view, setView] = useState<'map' | 'list'>('map');
  const [showFilters, setShowFilters] = useState(false);
  const [openId, setOpenId] = useState(stallIdFromHash);
  const [parked, setParked] = useState(() => sessionStorage.getItem(PARKED_KEY) === 'yes');
  const openedHere = useRef(false);

  useEffect(() => {
    loadStalls().then(setStalls, () => setLoadFailed(true));
  }, []);

  useEffect(() => {
    const onHash = () => setOpenId(stallIdFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const results = useMemo(() => searchStalls(stalls ?? [], filters, here), [stalls, filters, here]);
  const change = (patch: Partial<Filters>) => setFilters((old) => ({ ...old, ...patch }));

  const openStall = useCallback((id: string) => {
    openedHere.current = true;
    window.location.hash = `#/stall/${encodeURIComponent(id)}`;
  }, []);

  const goBack = () => {
    // Someone who arrived on a shared link has no earlier page of ours to return to.
    if (openedHere.current) window.history.back();
    else window.location.hash = '#/';
  };

  const nearMe = () => {
    if (!('geolocation' in navigator)) {
      setMessage("This browser can't share your location. Search by town instead.");
      return;
    }
    setLocating(true);
    setMessage('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        setHere({ lat: coords.latitude, lng: coords.longitude });
      },
      (error) => {
        setLocating(false);
        setMessage(locationError(error));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  };

  const panelCount = [filters.region, filters.inStockOnly, filters.withinKm].filter(Boolean).length;
  const filtering = panelCount > 0 || filters.query.trim() !== '' || filters.category !== null;
  const loading = stalls === null && !loadFailed;

  const emptyState = !loading && results.length === 0 && (
    <div className="empty" role="status">
      <h2>
        {loadFailed
          ? "The stalls didn't load"
          : filters.region && !stalls?.some((s) => s.region === filters.region)
            ? `No ${filters.region} stalls yet`
            : filtering
              ? 'No stalls match'
              : 'No stalls pinned yet'}
      </h2>
      <p>
        {loadFailed
          ? 'Check your connection, then reload the page.'
          : filtering
            ? 'Try a wider search, or clear the filters to see the whole country.'
            : 'The map is ready and waiting. Soon you can pin the first stall.'}
      </p>
      {filtering && !loadFailed && (
        <button type="button" className="button" onClick={() => setFilters(NO_FILTERS)}>
          Clear search and filters
        </button>
      )}
    </div>
  );

  return (
    <>
      <div className={`home home-${view}`} hidden={openId !== null}>
        <header className="top">
          <h1 className="brand">
            <img src="/icon.svg" alt="" width="44" height="44" />
            <span>{BRAND.name}</span>
          </h1>
          <div className="search-row">
            <input
              type="search"
              aria-label="Search by product, town or region"
              placeholder="Eggs, Ōtaki, Waikato…"
              value={filters.query}
              onChange={(e) => change({ query: e.target.value })}
            />
            <button
              type="button"
              className="button"
              aria-expanded={showFilters}
              aria-controls="filters"
              onClick={() => setShowFilters((open) => !open)}
            >
              Filters{panelCount > 0 && ` (${panelCount})`}
            </button>
          </div>

          <div id="filters" className="filters" hidden={!showFilters}>
            <label>
              Region
              <select value={filters.region} onChange={(e) => change({ region: e.target.value })}>
                <option value="">All of New Zealand</option>
                {REGIONS.map((r) => (
                  <option key={r.name}>{r.name}</option>
                ))}
              </select>
            </label>
            <label>
              Distance
              <select
                value={filters.withinKm ?? ''}
                disabled={!here}
                onChange={(e) => change({ withinKm: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{here ? 'Any distance' : 'Tap Near me first'}</option>
                {DISTANCES.map((km) => (
                  <option key={km} value={km}>Within {km} km</option>
                ))}
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={filters.inStockOnly}
                onChange={(e) => change({ inStockOnly: e.target.checked })}
              />
              In stock only
            </label>
          </div>

          <div className="chips" role="group" aria-label="Product">
            {CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                className="chip"
                aria-pressed={filters.category === category}
                onClick={() => change({ category: filters.category === category ? null : category })}
              >
                <CategoryIcon category={category} />
                {CATEGORY_LABELS[category]}
              </button>
            ))}
          </div>
        </header>

        <main className="content">
          <section className="map-pane" aria-label="Map">
            <StallMap results={results} region={filters.region} here={here} onOpen={openStall} />
            {view === 'map' && emptyState}
          </section>
          <section className="list-pane" aria-label="List of stalls">
            <p className="count" role="status">
              {loading ? 'Loading stalls…' : `${results.length} stall${results.length === 1 ? '' : 's'}`}
              {here && results.length > 0 && ', nearest first'}
            </p>
            <div onClick={() => (openedHere.current = true)}>
              <StallList results={results} />
            </div>
            {view === 'list' && emptyState}
          </section>
        </main>

        {message && (
          <div className="toast" role="alert">
            <span>{message}</span>
            <button type="button" className="button" onClick={() => setMessage('')}>OK</button>
          </div>
        )}
        {!parked && (
          <div className="toast parked" role="note">
            <span><strong>Driving?</strong> Pull over somewhere safe before you use this.</span>
            <button
              type="button"
              className="button"
              onClick={() => {
                sessionStorage.setItem(PARKED_KEY, 'yes');
                setParked(true);
              }}
            >
              I'm parked
            </button>
          </div>
        )}

        <nav className="bottom" aria-label="View">
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>Map</button>
          <button type="button" className="near" onClick={nearMe} disabled={locating}>
            {locating ? 'Finding you…' : 'Near me'}
          </button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
        </nav>
      </div>

      {openId !== null && !loading && (
        <StallPage stall={stalls?.find((s) => s.id === openId)} onBack={goBack} />
      )}
    </>
  );
}
