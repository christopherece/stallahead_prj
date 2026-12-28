import { useEffect, useRef } from 'react';
import { googleMapsUrl, isStale, lastChecked } from '../lib/stalls';
import { PAYMENT_LABELS, type Stall } from '../types';
import { CategoryIcon } from './Icon';
import { ReportForm } from './ReportForm';
import { StockButtons } from './StockButtons';
import { StockBadge } from './StallList';

interface Props {
  stall: Stall | undefined;
  canEdit: boolean;
  notice: string;
  onChecked: (result: Stall | 'saved') => void;
  onReportSaved: () => void;
  onEdit: () => void;
  onBack: () => void;
}

export function StallPage({ stall, canEdit, notice, onChecked, onReportSaved, onEdit, onBack }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [stall?.id]);

  return (
    <main className="stall-page">
      <button type="button" className="button back" onClick={onBack}>
        <span aria-hidden="true">←</span> Back
      </button>

      {!stall ? (
        <>
          <h1 ref={heading} tabIndex={-1}>We can't find that stall</h1>
          <p>It may have been removed. Go back to see the stalls on the map.</p>
        </>
      ) : (
        <>
          {notice && <p className="notice notice-thanks" role="status">{notice}</p>}
          {stall.photoUrl ? (
            <img className="photo" src={stall.photoUrl} alt={`The stall: ${stall.name}`} />
          ) : (
            <div className="photo photo-empty">
              <CategoryIcon category={stall.products[0]?.category ?? 'other'} />
              <span>No photo yet</span>
            </div>
          )}

          <h1 ref={heading} tabIndex={-1}>{stall.name}</h1>
          <p className="place">{stall.town === stall.region ? stall.town : `${stall.town}, ${stall.region}`}</p>
          {stall.isExample && <p className="notice">Example only. This stall isn't real.</p>}
          {!stall.confirmed && <p className="notice">New, not yet confirmed by another visitor.</p>}

          <p className="checked">
            <StockBadge stall={stall} />
            <span>Last checked {lastChecked(stall.checkedAt)}</span>
          </p>
          {isStale(stall.checkedAt) && (
            <p className="notice notice-stale">Nobody has checked for 3 days or more, so this may be out of date.</p>
          )}

          <StockButtons key={`check-${stall.id}`} stall={stall} onChecked={onChecked} />

          <a className="button button-main" href={googleMapsUrl(stall)} target="_blank" rel="noopener noreferrer">
            Open in Google Maps
          </a>

          <h2>For sale</h2>
          <ul className="products">
            {stall.products.map((product) => (
              <li key={product.name}>
                <CategoryIcon category={product.category} />
                <span>{product.name}</span>
                <strong>{product.price ?? 'See sign'}</strong>
              </li>
            ))}
          </ul>

          <h2>How to pay</h2>
          <p>{stall.payments.map((p) => PAYMENT_LABELS[p]).join(', ')}</p>

          {stall.directions && (
            <>
              <h2>Finding it</h2>
              <p>{stall.directions}</p>
            </>
          )}

          {canEdit && (
            <a className="button button-wide" href={`#/edit/${encodeURIComponent(stall.id)}`} onClick={onEdit}>Change these details</a>
          )}
          {!stall.isExample && <ReportForm key={`report-${stall.id}`} stallId={stall.id} onSaved={onReportSaved} />}
        </>
      )}
    </main>
  );
}
