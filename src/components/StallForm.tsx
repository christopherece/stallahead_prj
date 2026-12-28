import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { fieldErrors, stallInput } from '../../shared/stallInput';
import { ApiError, saveStall } from '../lib/api';
import { addOrKeep } from '../lib/outbox';
import { guessRegion } from '../lib/guessRegion';
import { preparePhoto } from '../lib/preparePhoto';
import { REGIONS } from '../lib/regions';
import { CATEGORIES, CATEGORY_LABELS, PAYMENT_LABELS, type Category, type Payment, type Position, type Stall } from '../types';
import { CategoryIcon } from './Icon';
import { PinPicker } from './PinPicker';

interface ProductRow {
  key: number;
  category: Category;
  name: string;
  price: string;
}

const FIELD_ORDER = ['position', 'photo', 'products', 'payments', 'town', 'region', 'name', 'directions', 'signposted'];
const PAYMENTS = Object.keys(PAYMENT_LABELS) as Payment[];

function Section({ id, title, error, children }: { id: string; title: string; error?: string; children: ReactNode }) {
  return (
    <fieldset id={`section-${id}`} tabIndex={-1} aria-describedby={error ? `error-${id}` : undefined}>
      <legend>{title}</legend>
      {error && <p className="error" id={`error-${id}`}>{error}</p>}
      {children}
    </fieldset>
  );
}

interface Props {
  /** The stall being changed, or undefined when adding one. */
  stall?: Stall;
  onSaved: (result: Stall | 'saved') => void;
  onSignedOut: () => void;
}

export function StallForm({ stall, onSaved, onSignedOut }: Props) {
  const [position, setPosition] = useState<Position | null>(stall ?? null);
  const [town, setTown] = useState(stall?.town ?? '');
  const [region, setRegion] = useState(stall?.region ?? '');
  const [name, setName] = useState(stall?.name ?? '');
  const [directions, setDirections] = useState(stall?.directions ?? '');
  const [rows, setRows] = useState<ProductRow[]>(
    () => stall?.products.map((p, key) => ({ key, category: p.category, name: p.name, price: p.price ?? '' })) ?? [],
  );
  const [payments, setPayments] = useState<Payment[]>(stall?.payments ?? ['cash']);
  const [isOwner, setIsOwner] = useState(false);
  const [signposted, setSignposted] = useState(stall !== undefined);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(stall?.photoUrl ?? null);
  /** Problems the server or the photo step reported. The rest are worked out live below. */
  const [reported, setReported] = useState<Record<string, string>>({});
  const [attempted, setAttempted] = useState(false);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState<'photo' | 'saving' | null>(null);
  const newId = useRef(crypto.randomUUID());
  const nextKey = useRef(rows.length);
  // Suggestions never overwrite something the person typed.
  const typed = useRef({ town: stall !== undefined, region: stall !== undefined });

  useEffect(() => () => void (preview?.startsWith('blob:') && URL.revokeObjectURL(preview)), [preview]);

  const movePin = useCallback((spot: Position | null, nearestTown: string | null) => {
    setPosition(spot);
    if (!spot) return;
    if (!typed.current.region) setRegion(guessRegion(spot));
    if (!typed.current.town && nearestTown) setTown(nearestTown);
  }, []);

  const suggestedName = rows[0]?.name && town ? `${rows[0].name.trim()} at ${town.trim()}`.slice(0, 60) : '';

  const addRow = (category: Category) =>
    setRows((old) => [
      ...old,
      { key: nextKey.current++, category, name: category === 'other' ? '' : CATEGORY_LABELS[category], price: '' },
    ]);
  const changeRow = (key: number, patch: Partial<ProductRow>) =>
    setRows((old) => old.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusy('photo');
    setReported(({ photo: _old, ...rest }) => rest);
    try {
      const ready = await preparePhoto(file);
      setPhoto(ready);
      setPreview(URL.createObjectURL(ready));
    } catch (problem) {
      setReported((old) => ({ ...old, photo: (problem as Error).message }));
    } finally {
      setBusy(null);
    }
  };

  const draft = {
    position: position && { lat: position.lat, lng: position.lng },
    region,
    town,
    name: name.trim() || suggestedName,
    directions,
    products: rows.map(({ category, name, price }) => ({ category, name, price })),
    payments,
    isOwner,
    signposted,
  };
  // After the first try, each message goes away as soon as its problem is fixed.
  const checked = stallInput.safeParse(draft);
  const errors = { ...reported, ...(attempted && !checked.success ? fieldErrors(checked.error) : {}) };

  const goToFirst = (found: Record<string, string>) => {
    const first = FIELD_ORDER.find((field) => found[field]);
    if (first) document.getElementById(`section-${first}`)?.focus();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure('');
    setReported({});
    if (!checked.success) {
      setAttempted(true);
      goToFirst(fieldErrors(checked.error));
      return;
    }
    setBusy('saving');
    try {
      onSaved(
        stall
          ? await saveStall(draft, photo, { id: stall.id, removePhoto: Boolean(stall.photoUrl) && !preview })
          : await addOrKeep(newId.current, draft, photo),
      );
    } catch (problem) {
      setBusy(null);
      if (problem instanceof ApiError) {
        setReported(problem.fields);
        goToFirst(problem.fields);
        if (problem.status === 401) onSignedOut();
      }
      setFailure((problem as Error).message);
    }
  };

  return (
    <form onSubmit={submit} className="form" noValidate>
      <Section id="position" title="Where is it?" error={errors.position}>
        <PinPicker start={stall ?? null} error={errors.position} onChange={movePin} />
      </Section>

      <Section id="photo" title="Photo" error={errors.photo}>
        {preview && <img className="photo" src={preview} alt="Your photo of the stall" />}
        <div className="button-row">
          <label className="button button-file">
            {busy === 'photo' ? 'Getting it ready…' : preview ? 'Change photo' : 'Take or choose a photo'}
            <input
              type="file"
              accept="image/*"
              disabled={busy !== null}
              onChange={(e) => {
                void choosePhoto(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {preview && (
            <button type="button" className="button" onClick={() => { setPhoto(null); setPreview(null); }}>
              Remove
            </button>
          )}
        </div>
        <p className="hint">Optional. Keep people and number plates out of it. We remove the photo's location data.</p>
      </Section>

      <Section id="products" title="What's for sale?" error={errors.products}>
        {rows.map((row, i) => (
          <div className="product-row" key={row.key}>
            <CategoryIcon category={row.category} />
            <input
              aria-label={`Product ${i + 1}`}
              placeholder="What is it?"
              maxLength={40}
              value={row.name}
              onChange={(e) => changeRow(row.key, { name: e.target.value })}
            />
            <input
              aria-label={`Price of product ${i + 1}`}
              placeholder="$6 a bag"
              maxLength={30}
              value={row.price}
              onChange={(e) => changeRow(row.key, { price: e.target.value })}
            />
            <button
              type="button"
              className="button remove"
              aria-label={`Remove ${row.name || `product ${i + 1}`}`}
              onClick={() => setRows((old) => old.filter((r) => r.key !== row.key))}
            >
              ×
            </button>
          </div>
        ))}
        <p className="hint">{rows.length ? 'Tap to add more.' : 'Tap everything it sells.'} You can leave prices out.</p>
        <div className="choices">
          {CATEGORIES.map((category) => (
            <button key={category} type="button" className="chip" disabled={rows.length >= 12} onClick={() => addRow(category)}>
              <CategoryIcon category={category} />
              {CATEGORY_LABELS[category]}
            </button>
          ))}
        </div>
      </Section>

      <Section id="payments" title="How do people pay?" error={errors.payments}>
        <div className="choices">
          {PAYMENTS.map((payment) => (
            <button
              key={payment}
              type="button"
              className="chip"
              aria-pressed={payments.includes(payment)}
              onClick={() =>
                setPayments((old) => (old.includes(payment) ? old.filter((p) => p !== payment) : [...old, payment]))
              }
            >
              {payments.includes(payment) && <span aria-hidden="true">✓</span>}
              {PAYMENT_LABELS[payment]}
            </button>
          ))}
        </div>
      </Section>

      <Section id="town" title="Details" error={errors.town}>
        <label className="field">
          Nearest town
          <input
            maxLength={60}
            value={town}
            onChange={(e) => {
              typed.current.town = e.target.value !== '';
              setTown(e.target.value);
            }}
          />
        </label>
        <div id="section-region" tabIndex={-1}>
          {errors.region && <p className="error">{errors.region}</p>}
          <label className="field">
            Region
            <select
              value={region}
              onChange={(e) => {
                typed.current.region = true;
                setRegion(e.target.value);
              }}
            >
              <option value="" disabled>Choose a region</option>
              {REGIONS.map((r) => <option key={r.name}>{r.name}</option>)}
            </select>
          </label>
        </div>
        <div id="section-name" tabIndex={-1}>
          {errors.name && <p className="error">{errors.name}</p>}
          <label className="field">
            Stall name
            <input maxLength={60} placeholder={suggestedName || 'What the sign says'} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        <div id="section-directions" tabIndex={-1}>
          {errors.directions && <p className="error">{errors.directions}</p>}
          <label className="field">
            How to spot it, and where to pull over
            <textarea rows={3} maxLength={300} value={directions} onChange={(e) => setDirections(e.target.value)} />
          </label>
        </div>
        <p className="hint">This page is public, so leave out names, phone numbers and bank accounts.</p>
      </Section>

      <Section id="signposted" title="Last check" error={errors.signposted}>
        <label className="check">
          <input type="checkbox" checked={signposted} onChange={(e) => setSignposted(e.target.checked)} />
          It has a sign you can see from the road
        </label>
        {!stall && (
          <label className="check">
            <input type="checkbox" checked={isOwner} onChange={(e) => setIsOwner(e.target.checked)} />
            This is my stall
          </label>
        )}
      </Section>

      {attempted && !checked.success && <p className="error">A few details above need fixing first.</p>}
      {failure && <p className="error" role="alert">{failure}</p>}
      <button className="button button-main" disabled={busy !== null}>
        {busy === 'saving' ? 'Saving…' : stall ? 'Save changes' : 'Put it on the map'}
      </button>
    </form>
  );
}
