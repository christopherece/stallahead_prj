import { useCallback, useEffect, useState } from 'react';
import { adminAct, loadAdminStalls, type AdminAction } from '../lib/api';
import { googleMapsUrl, lastChecked } from '../lib/stalls';
import { REPORT_REASONS, type AdminStall } from '../types';

export function AdminPage({ onChanged }: { onChanged: () => void }) {
  const [stalls, setStalls] = useState<AdminStall[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  /** The stall whose Remove button has been tapped once. */
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(
    () => loadAdminStalls().then(setStalls, (problem: Error) => setError(problem.message)),
    [],
  );
  useEffect(() => void load(), [load]);

  const act = async (id: string, action: AdminAction) => {
    setBusyId(id);
    setRemoving(null);
    setError('');
    try {
      await adminAct(id, action);
      onChanged();
      await load();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const card = (stall: AdminStall) => {
    const busy = busyId === stall.id;
    return (
      <li key={stall.id} className="admin-card">
        {stall.photoUrl && <img src={stall.photoUrl} alt="" loading="lazy" />}
        <h3>{stall.name}</h3>
        <p>
          {stall.town}, {stall.region}. Added {lastChecked(stall.addedAt)}.{' '}
          <a href={googleMapsUrl(stall)} target="_blank" rel="noopener noreferrer">See the spot</a>
        </p>
        <p>{stall.products.map((p) => (p.price ? `${p.name} (${p.price})` : p.name)).join(', ')}</p>
        {stall.directions && <p>{stall.directions}</p>}
        {stall.reports.map((report) => (
          <p key={report.id} className="notice notice-stale">
            <strong>{REPORT_REASONS[report.reason]}</strong>, {lastChecked(report.createdAt)}
            {report.note && <><br />{report.note}</>}
          </p>
        ))}
        <div className="button-row">
          {stall.reports.length > 0 && !stall.hidden && (
            <button type="button" className="button" disabled={busy} onClick={() => act(stall.id, 'keep')}>It's fine</button>
          )}
          <button type="button" className="button" disabled={busy} onClick={() => act(stall.id, stall.hidden ? 'show' : 'hide')}>
            {stall.hidden ? 'Show again' : 'Hide'}
          </button>
          {removing === stall.id ? (
            <>
              <button type="button" className="button button-danger" disabled={busy} onClick={() => act(stall.id, 'remove')}>
                Yes, remove for good
              </button>
              <button type="button" className="button" onClick={() => setRemoving(null)}>Cancel</button>
            </>
          ) : (
            <button type="button" className="button" disabled={busy} onClick={() => setRemoving(stall.id)}>Remove</button>
          )}
        </div>
      </li>
    );
  };

  const group = (title: string, empty: string, list: AdminStall[]) => (
    <section aria-label={title}>
      <h2>{title} ({list.length})</h2>
      {list.length ? <ul className="admin-list">{list.map(card)}</ul> : <p>{empty}</p>}
    </section>
  );

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {stalls === null ? (
        !error && <p>Loading…</p>
      ) : (
        <>
          <p>Hidden stalls can be shown again. Removing one wipes its details and photo for good.</p>
          {group('Reported', 'No reports to look at.', stalls.filter((s) => s.reports.length > 0))}
          {group('Newest', 'No other stalls yet.', stalls.filter((s) => !s.hidden && s.reports.length === 0))}
          {group('Hidden', 'Nothing is hidden.', stalls.filter((s) => s.hidden && s.reports.length === 0))}
        </>
      )}
    </>
  );
}
