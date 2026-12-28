import { useState } from 'react';
import { checkOrKeep } from '../lib/outbox';
import type { Stall, StockCheck } from '../types';

const CHECKS: [StockCheck, string][] = [
  ['in_stock', 'In stock'],
  ['sold_out', 'Sold out'],
  ['still_right', 'Still right'],
];

export function StockButtons({ stall, onChecked }: { stall: Stall; onChecked: (result: Stall | 'saved') => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  const check = async (value: StockCheck) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await checkOrKeep(stall.id, value);
      onChecked(result);
      setMessage({
        text: result === 'saved' ? "Saved. We'll send it when you have signal." : 'Thanks! That helps the next person.',
        failed: false,
      });
    } catch (error) {
      setMessage({ text: (error as Error).message, failed: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="checks" aria-labelledby="checks-title">
      <h2 id="checks-title">At the stall? Tell others</h2>
      <div className="check-buttons">
        {CHECKS.map(([value, label]) => (
          <button key={value} type="button" className="button" disabled={busy || stall.isExample} onClick={() => check(value)}>
            {label}
          </button>
        ))}
      </div>
      {stall.isExample && <p>These buttons are off for examples. Add a stall to try them.</p>}
      {message && <p className={message.failed ? 'error' : undefined} role="status">{message.text}</p>}
    </section>
  );
}
