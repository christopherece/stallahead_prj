import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BRAND } from './brand';
import { AdminPage } from './components/AdminPage';
import { CategoryIcon } from './components/Icon';
import { SignIn } from './components/SignIn';
import { StallForm } from './components/StallForm';
import { StallList } from './components/StallList';
import { StallMap } from './components/StallMap';
import { StallPage } from './components/StallPage';
import { loadMe, loadStalls, signOut, type Me } from './lib/api';
import { findMe } from './lib/location';
import { REGIONS } from './lib/regions';
import { NO_FILTERS, searchStalls, type Filters } from './lib/stalls';
import { CATEGORIES, CATEGORY_LABELS, type Position, type Stall } from './types';

const DISTANCES = [5, 10, 25, 50, 100];
const PARKED_KEY = 'parked-reminder-seen';

const SIGNED_OUT: Me = { email: null, isAdmin: false, stallIds: [] };

type Route = { page: 'home' | 'add' | 'admin' } | { page: 'stall' | 'edit'; id: string };

function readRoute(): Route {
  if (window.location.hash === '#/add') return { page: 'add' };
  if (window.location.hash === '#/admin') return { page: 'admin' };
  const match = /^#\/(stall|edit)\/([^/]+)$/.exec(window.location.hash);
  if (!match) return { page: 'home' };
  let id = match[2]!;
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep it as written; it won't match a stall.
  }
  return { page: match[1] as 'stall' | 'edit', id };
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
  const [route, setRoute] = useState(readRoute);
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState('');
  const [parked, setParked] = useState(() => sessionStorage.getItem(PARKED_KEY) === 'yes');
  const openedHere = useRef(false);

  useEffect(() => {
    loadStalls().then(setStalls, () => setLoadFailed(true));
    loadMe().then(setMe, () => setMe(SIGNED_OUT));
  }, []);

  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      window.scrollTo(0, 0);
    };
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

  const nearMe = async () => {
    setLocating(true);
    setMessage('');
    try {
      setHere(await findMe());
    } catch (error) {
      setMessage(`${(error as Error).message} You can search by town instead.`);
    } finally {
      setLocating(false);
    }
  };

  const replaceStall = (stall: Stall) =>
    setStalls((old) => [stall, ...(old ?? []).filter((s) => s.id !== stall.id)]);

  const saved = (stall: Stall) => {
    replaceStall(stall);
    setMe((old) => old && { ...old, stallIds: [...new Set([...old.stallIds, stall.id])] });
    if (route.page === 'edit') {
      setNotice('Your changes are saved.');
      goBack();
      return;
    }
    setNotice("Thanks! It's on the map for everyone to see.");
    // Replaces the form in the history, so Back goes to the map and not to a finished form.
    window.location.replace(`#/stall/${encodeURIComponent(stall.id)}`);
  };

  const panelCount = [filters.region, filters.inStockOnly, filters.withinKm].filter(Boolean).length;
  const filtering = panelCount > 0 || filters.query.trim() !== '' || filters.category !== null;
  const loading = stalls === null && !loadFailed;
  const editing = route.page === 'edit' ? stalls?.find((s) => s.id === route.id) : undefined;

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
            : 'The map is ready and waiting. Know a good one? Pin the first stall.'}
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
      <div className={`home home-${view}`} hidden={route.page !== 'home'}>
        <header className="top">
          <h1 className="brand">
            <img src="/icon.svg" alt="" width="44" height="44" />
            <span>{BRAND.name}</span>
            {me?.isAdmin && (
              <a className="button admin-link" href="#/admin" onClick={() => (openedHere.current = true)}>Admin</a>
            )}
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

        <nav className="bottom" aria-label="Main">
          <button type="button" className="switch" aria-pressed={view === 'map'} onClick={() => setView('map')}>Map</button>
          <button type="button" className="switch" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
          <button type="button" className="near" onClick={nearMe} disabled={locating}>
            {locating ? 'Finding…' : 'Near me'}
          </button>
          <a className="add" href="#/add" onClick={() => (openedHere.current = true)}>Add stall</a>
        </nav>
      </div>

      {route.page === 'stall' && !loading && (
        <StallPage
          stall={stalls?.find((s) => s.id === route.id)}
          canEdit={me?.stallIds.includes(route.id) ?? false}
          notice={notice}
          onChecked={replaceStall}
          onEdit={() => {
            openedHere.current = true;
            setNotice('');
          }}
          onBack={() => {
            setNotice('');
            goBack();
          }}
        />
      )}
      {route.page === 'admin' && me && (
        <main className="stall-page">
          <button type="button" className="button back" onClick={goBack}>
            <span aria-hidden="true">←</span> Back
          </button>
          <h1>Admin</h1>
          {!me.email ? (
            <SignIn intro="Sign in with your admin email." onDone={async () => setMe(await loadMe())} />
          ) : me.isAdmin ? (
            <AdminPage onChanged={() => void loadStalls().then(setStalls, () => undefined)} />
          ) : (
            <p>This page is only for admins. You're signed in as {me.email}.</p>
          )}
        </main>
      )}
      {(route.page === 'add' || route.page === 'edit') && !loading && me && (
        <main className="stall-page">
          <button type="button" className="button back" onClick={goBack}>
            <span aria-hidden="true">←</span> Back
          </button>
          <h1>{route.page === 'add' ? 'Add a stall' : 'Change your stall'}</h1>
          {!me.email ? (
            <SignIn intro="Sign in once on this phone to add stalls." onDone={async () => setMe(await loadMe())} />
          ) : route.page === 'edit' && !(editing && me.stallIds.includes(route.id)) ? (
            <p>Only the person who added this stall can change it.</p>
          ) : (
            <>
              <StallForm key={editing?.id ?? 'new'} stall={editing} onSaved={saved} onSignedOut={() => setMe(SIGNED_OUT)} />
              <p className="signed-in">
                Signed in as {me.email}
                <button
                  type="button"
                  className="button"
                  onClick={() => signOut().then(() => setMe(SIGNED_OUT), () => undefined)}
                >
                  Sign out
                </button>
              </p>
            </>
          )}
        </main>
      )}
    </>
  );
}
