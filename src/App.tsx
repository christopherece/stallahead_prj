import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BRAND } from './brand';
import { AboutPage } from './components/AboutPage';
import { AdminPage } from './components/AdminPage';
import { CategoryIcon } from './components/Icon';
import { InstallBar } from './components/InstallBar';
import { SignIn } from './components/SignIn';
import { StallForm } from './components/StallForm';
import { StallList } from './components/StallList';
import { StallMap } from './components/StallMap';
import { StallPage } from './components/StallPage';
import { ApiError, loadMe, loadStalls, signOut, type Me } from './lib/api';
import { readSaved, writeSaved } from './lib/deviceStore';
import { findMe } from './lib/location';
import { discardUnsent, readUnsent, sendUnsent, withUnsent, type Unsent } from './lib/outbox';
import { REGIONS } from './lib/regions';
import { lastChecked, NO_FILTERS, searchStalls, type Filters } from './lib/stalls';
import { CATEGORIES, CATEGORY_LABELS, type Position, type Stall } from './types';

const DISTANCES = [5, 10, 25, 50, 100];
const PARKED_KEY = 'parked-reminder-seen';

interface SavedStalls {
  stalls: Stall[];
  at: string;
}

const SIGNED_OUT: Me = { email: null, isAdmin: false, stallIds: [] };

type Route = { page: 'home' | 'add' | 'admin' | 'about' } | { page: 'stall' | 'edit'; id: string };

function readRoute(): Route {
  if (window.location.hash === '#/add') return { page: 'add' };
  if (window.location.hash === '#/admin') return { page: 'admin' };
  if (window.location.hash === '#/about') return { page: 'about' };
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
  const [loaded, setLoaded] = useState<Stall[] | null>(null);
  /** When the stalls on show were saved, if we couldn't get newer ones. */
  const [savedAt, setSavedAt] = useState<string | null>(null);
  /** True while the last try for newer stalls failed. */
  const behind = useRef(false);
  const fetchedAt = useRef<string | null>(null);
  const [unsent, setUnsent] = useState<Unsent[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [here, setHere] = useState<Position | null>(null);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('');
  const [view, setView] = useState<'map' | 'list'>('map');
  const [showFilters, setShowFilters] = useState(false);
  const [route, setRoute] = useState(readRoute);
  const [me, setMeState] = useState<Me | null>(null);
  const [notice, setNotice] = useState('');
  const [parked, setParked] = useState(() => sessionStorage.getItem(PARKED_KEY) === 'yes');
  const openedHere = useRef(false);

  const setMe = useCallback((next: Me) => {
    setMeState(next);
    void writeSaved('me', next);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      setMe(await loadMe());
    } catch (error) {
      // Without signal, someone who was signed in can still add a stall to send later.
      const offline = error instanceof ApiError && error.status === 0;
      setMeState((offline && (await readSaved<Me>('me'))) || SIGNED_OUT);
    }
  }, [setMe]);

  // Saves every change, so a stall you just added is there without signal too.
  useEffect(() => {
    if (loaded && fetchedAt.current)
      void writeSaved('stalls', { stalls: loaded, at: fetchedAt.current } satisfies SavedStalls);
  }, [loaded]);

  const refresh = useCallback(async () => {
    try {
      const fresh = await loadStalls();
      fetchedAt.current = new Date().toISOString();
      setLoaded(fresh);
      setLoadFailed(false);
      setSavedAt(null);
      behind.current = false;
    } catch {
      behind.current = true;
      const saved = await readSaved<SavedStalls>('stalls');
      if (!saved) setLoadFailed(true);
      else {
        setLoaded((now) => now ?? saved.stalls);
        setSavedAt(saved.at);
      }
    }
  }, []);

  const sendWaiting = useCallback(async () => {
    if ((await readUnsent()).length === 0) return;
    const { sent, stalls: updated, signedOut } = await sendUnsent();
    setLoaded((old) => old && [...updated, ...old.filter((s) => !updated.some((u) => u.id === s.id))]);
    setUnsent(await readUnsent());
    if (signedOut) setMe(SIGNED_OUT);
    if (sent > 0) setMessage(`Sent ${sent} saved update${sent === 1 ? '' : 's'}.`);
  }, [setMe]);

  useEffect(() => {
    let running = false;
    let again = false;
    let lastSync = 0;
    const sync = async () => {
      again = true;
      if (running) return; // The run in progress goes round once more.
      running = true;
      while (again) {
        again = false;
        await sendWaiting();
        await refresh();
      }
      running = false;
      lastSync = Date.now();
    };
    void (async () => {
      // Show what's saved on the phone at once, then look for anything newer.
      const saved = await readSaved<SavedStalls>('stalls');
      if (saved) {
        fetchedAt.current ??= saved.at;
        setLoaded((now) => now ?? saved.stalls);
      }
      setUnsent(await readUnsent());
      await Promise.all([refreshMe(), sync()]);
    })();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSync > 30_000) void sync();
    };
    // Phones don't always say when a weak signal comes back, so keep trying while there's a reason to.
    const retry = setInterval(async () => {
      if (document.visibilityState === 'visible' && (behind.current || (await readUnsent()).length > 0)) void sync();
    }, 60_000);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(retry);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, refreshMe, sendWaiting]);

  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const stalls = useMemo(() => loaded && withUnsent(loaded, unsent), [loaded, unsent]);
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

  const showUnsent = async () => setUnsent(await readUnsent());
  const replaceStall = (stall: Stall) =>
    setLoaded((old) => [stall, ...(old ?? []).filter((s) => s.id !== stall.id)]);

  const saved = (stall: Stall | 'saved') => {
    if (stall === 'saved') {
      void showUnsent();
      setMessage("Saved on this phone. We'll put it on the map when you have signal.");
      window.location.replace('#/');
      return;
    }
    replaceStall(stall);
    if (me) setMe({ ...me, stallIds: [...new Set([...me.stallIds, stall.id])] });
    if (route.page === 'edit') {
      setNotice('Your changes are saved.');
      goBack();
      return;
    }
    setNotice("Thanks! It's on the map for everyone to see.");
    // Replaces the form in the history, so Back goes to the map and not to a finished form.
    window.location.replace(`#/stall/${encodeURIComponent(stall.id)}`);
  };

  const waiting = unsent.filter((item) => !(item.kind === 'add' && item.problem));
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
            <p className="about-link">
              <a href="#/about" onClick={() => (openedHere.current = true)}>About, privacy and offline use</a>
            </p>
          </section>
        </main>

        {savedAt && (
          <p className="toast offline" role="status">
            <span>No signal. Showing stalls saved {lastChecked(savedAt)}.</span>
          </p>
        )}
        {waiting.length > 0 && (
          <p className="toast offline" role="status">
            <span>
              {waiting.length} update{waiting.length === 1 ? '' : 's'} waiting to send
              {me && !me.email && waiting.some((i) => i.kind === 'add') && (
                <>. <a href="#/add" onClick={() => (openedHere.current = true)}>Sign in to send your stall</a></>
              )}
            </span>
          </p>
        )}
        {unsent.map((item) =>
          item.kind === 'add' && item.problem ? (
            <div className="toast" role="alert" key={item.id}>
              <span><strong>{item.draft.name}</strong> wasn't added. {item.problem}</span>
              <button type="button" className="button" onClick={() => void discardUnsent(item.id).then(showUnsent)}>Discard</button>
            </div>
          ) : null,
        )}
        {parked && <InstallBar />}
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
          onChecked={(result) => (result === 'saved' ? void showUnsent() : replaceStall(result))}
          onReportSaved={showUnsent}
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
      {route.page === 'about' && (
        <main className="stall-page">
          <button type="button" className="button back" onClick={goBack}>
            <span aria-hidden="true">←</span> Back
          </button>
          <AboutPage />
        </main>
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
            <AdminPage onChanged={() => void refresh()} />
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
            <SignIn
              intro="Sign in once on this phone to add stalls."
              onDone={async () => {
                setMe(await loadMe());
                await sendWaiting();
              }}
            />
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
