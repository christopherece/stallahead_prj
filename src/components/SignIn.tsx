import { useState, type FormEvent } from 'react';
import { requestCode, signIn } from '../lib/api';

/** Remembered so that switching to the mail app doesn't lose your place. */
const EMAIL_KEY = 'sign-in-email';

export function SignIn({ onDone }: { onDone: () => Promise<void> }) {
  const [email, setEmail] = useState(() => sessionStorage.getItem(EMAIL_KEY) ?? '');
  const [sent, setSent] = useState(email !== '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (event: FormEvent, work: () => Promise<void>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (event: FormEvent) =>
    run(event, async () => {
      await requestCode(email);
      sessionStorage.setItem(EMAIL_KEY, email);
      setSent(true);
    });
  const checkCode = (event: FormEvent) =>
    run(event, async () => {
      await signIn(email, code);
      sessionStorage.removeItem(EMAIL_KEY);
      await onDone();
    });

  return sent ? (
    <form onSubmit={checkCode} className="form">
      <p>We sent a 6-number code to <strong>{email}</strong>. It works for 10 minutes.</p>
      <label className="field">
        Code
        <input
          key="code"
          className="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button button-main" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
      <button
        type="button"
        className="button button-wide"
        onClick={() => {
          sessionStorage.removeItem(EMAIL_KEY);
          setSent(false);
          setCode('');
          setError('');
        }}
      >
        Change email or send a new code
      </button>
    </form>
  ) : (
    <form onSubmit={sendCode} className="form">
      <p>Sign in once on this phone to add stalls. There's no password.</p>
      <label className="field">
        Your email
        <input
          key="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <p className="hint">We only use it for signing in. It's never shown to anyone.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button button-main" disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</button>
    </form>
  );
}
