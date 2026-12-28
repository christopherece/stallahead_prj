import { formatDistance, isStale, lastChecked, type StallResult } from '../lib/stalls';
import type { Stall } from '../types';
import { CategoryIcon } from './Icon';

export function StockBadge({ stall }: { stall: Stall }) {
  return stall.stock === 'in_stock' ? (
    <span className="badge badge-in">In stock</span>
  ) : (
    <span className="badge badge-out">Sold out</span>
  );
}

export function StallList({ results }: { results: StallResult[] }) {
  return (
    <ul className="stall-list">
      {results.map(({ stall, km }) => (
        <li key={stall.id}>
          <a href={`#/stall/${encodeURIComponent(stall.id)}`} className="stall-row">
            <CategoryIcon category={stall.products[0]?.category ?? 'other'} />
            <span className="stall-row-text">
              <strong>{stall.name}</strong>
              <span>
                {stall.town}
                {km !== null && `, ${formatDistance(km)} away`}
              </span>
              <span>{stall.products.map((p) => p.name).join(', ')}</span>
              <span className="stall-row-status">
                <StockBadge stall={stall} />
                <span className={isStale(stall.checkedAt) ? 'stale' : undefined}>
                  Checked {lastChecked(stall.checkedAt)}
                  {isStale(stall.checkedAt) && ', may be out of date'}
                </span>
              </span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
