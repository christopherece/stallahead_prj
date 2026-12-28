import { useState, type FormEvent } from 'react';
import { reportOrKeep } from '../lib/outbox';
import { REPORT_REASONS, type ReportReason } from '../types';

export function ReportForm({ stallId, onSaved }: { stallId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<'sent' | 'saved' | null>(null);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!reason) {
      setError('Choose what is wrong.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await reportOrKeep(stallId, reason, note);
      setSent(result);
      if (result === 'saved') onSaved();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <p className="notice report" role="status">
        {sent === 'saved' ? "Saved. We'll send it when you have signal." : "Thanks for telling us. We'll take a look."}
      </p>
    );
  if (!open)
    return (
      <button type="button" className="button button-wide report" onClick={() => setOpen(true)}>
        Report a problem
      </button>
    );
  return (
    <form className="form report" onSubmit={send}>
      <fieldset>
        <legend>What's wrong?</legend>
        {(Object.keys(REPORT_REASONS) as ReportReason[]).map((key) => (
          <label className="check" key={key}>
            <input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key)} />
            {REPORT_REASONS[key]}
          </label>
        ))}
      </fieldset>
      <label className="field">
        Anything else? (optional)
        <textarea rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="button-row">
        <button className="button button-send" disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button>
        <button type="button" className="button" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
