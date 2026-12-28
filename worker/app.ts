import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { checkInput, codeInput, emailInput, fieldErrors, reportInput, stallInput, type StallInput } from '../shared/stallInput';
import type { AdminStall, Stall } from '../src/types';
import type { SendCode } from './email';
import { stripJpeg, type PhotoStore } from './photos';
import type { StallRow, Store, User } from './store';

export interface Services {
  store: Store;
  photos: PhotoStore;
  /** Null when email isn't set up, which turns sign-in off rather than leaking codes. */
  sendCode: SendCode | null;
  secret: string;
  /** Email addresses that can open the admin page. */
  admins: string[];
  now?: () => number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CODE_LASTS = 10 * MINUTE;
const CODE_TRIES = 5;
const SESSION_LASTS = 90 * DAY;
const COOKIE = 'session';
/** Older checks that were waiting for signal are no longer worth having. */
const CHECK_LASTS = 7 * DAY;
const MAX_PHOTO_BYTES = 1_500_000;
/** Stops short of the 10 GB of photo storage that is free. */
const MAX_ALL_PHOTOS = 9_000_000_000;

export function toPublic(row: StallRow): Stall {
  return {
    id: row.id,
    name: row.name,
    town: row.town,
    region: row.region,
    lat: row.lat,
    lng: row.lng,
    directions: row.directions,
    photoUrl: row.photoKey && `/api/photos/${row.photoKey}`,
    products: row.products,
    payments: row.payments,
    stock: row.stock,
    checkedAt: new Date(row.checkedAt).toISOString(),
    confirmed: row.confirmed,
    isExample: false,
  };
}

/** A problem to show the person, rather than a fault in the app. */
class Refusal extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 413 | 429 | 503,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export function createApp(services: (c: Context) => Services) {
  const app = new Hono<{ Variables: { services: Services } }>();
  type Ctx = Context<{ Variables: { services: Services } }>;
  const time = (c: Ctx) => (c.get('services').now ?? Date.now)();

  async function scramble(c: Ctx, value: string): Promise<string> {
    const bytes = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw', bytes.encode(c.get('services').secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
    );
    const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes.encode(value)));
    return Array.from(signed, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function limit(c: Ctx, what: string, who: string, max: number, per: number) {
    const key = await scramble(c, `${what}:${who}`);
    const windowStart = Math.floor(time(c) / per) * per;
    if ((await c.get('services').store.hit(key, windowStart)) > max)
      throw new Refusal(429, `That's a lot in a short time. Try again ${per >= DAY ? 'tomorrow' : 'in an hour'}.`);
  }
  const address = (c: Ctx) => c.req.header('cf-connecting-ip') ?? 'local';

  async function currentUser(c: Ctx): Promise<User | undefined> {
    const token = getCookie(c, COOKIE);
    return token ? c.get('services').store.sessionUser(await scramble(c, `session:${token}`), time(c)) : undefined;
  }
  async function requireUser(c: Ctx): Promise<User> {
    const user = await currentUser(c);
    if (!user) throw new Refusal(401, 'Sign in first.');
    return user;
  }

  const isAdmin = (c: Ctx, user: User | undefined) => user !== undefined && c.get('services').admins.includes(user.email);
  async function requireAdmin(c: Ctx) {
    if (!isAdmin(c, await requireUser(c))) throw new Refusal(403, 'Only admins can do that.');
  }

  async function readJson(c: Ctx): Promise<Record<string, unknown>> {
    const body: unknown = await c.req.json().catch(() => null);
    if (typeof body !== 'object' || body === null) throw new Refusal(400, 'That request was not understood.');
    return body as Record<string, unknown>;
  }

  async function readStall(c: Ctx): Promise<{ input: StallInput; photo: Uint8Array<ArrayBuffer> | null; removePhoto: boolean }> {
    const form = await c.req.formData().catch(() => null);
    let data: unknown;
    try {
      data = JSON.parse(String(form?.get('stall')));
    } catch {
      throw new Refusal(400, 'That request was not understood.');
    }
    const parsed = stallInput.safeParse(data);
    if (!parsed.success) throw new Refusal(400, 'Some details need fixing.', fieldErrors(parsed.error));

    const file = form!.get('photo') as File | string | null;
    let photo: Uint8Array<ArrayBuffer> | null = null;
    if (file !== null) {
      if (typeof file === 'string') throw new Refusal(400, 'That request was not understood.');
      if (file.size > MAX_PHOTO_BYTES) throw new Refusal(413, 'That photo is too big.', { photo: 'That photo is too big.' });
      photo = stripJpeg(new Uint8Array(await file.arrayBuffer()));
      if (!photo) throw new Refusal(400, "That photo couldn't be read.", { photo: "That photo couldn't be read. Try another." });
    }
    return { input: parsed.data, photo, removePhoto: form!.get('removePhoto') === 'yes' };
  }

  async function storePhoto(c: Ctx, photo: Uint8Array<ArrayBuffer>): Promise<string> {
    const { store, photos } = c.get('services');
    if ((await store.photoBytesTotal()) + photo.length > MAX_ALL_PHOTOS)
      throw new Refusal(503, 'Photo storage is full.', { photo: 'Photo storage is full. Save without a photo for now.' });
    const key = `${crypto.randomUUID()}.jpg`;
    await photos.put(key, photo);
    return key;
  }

  const columns = (input: StallInput) => ({
    name: input.name,
    town: input.town,
    region: input.region,
    lat: Number(input.position.lat.toFixed(6)),
    lng: Number(input.position.lng.toFixed(6)),
    directions: input.directions,
    products: input.products,
    payments: input.payments,
  });

  app.use('/api/*', async (c, next) => {
    c.set('services', services(c));
    await next();
    c.header('x-content-type-options', 'nosniff');
    if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
  });
  // Changes are only accepted from our own pages.
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.header('origin') !== new URL(c.req.url).origin)
      throw new Refusal(403, 'That request came from another site.');
    await next();
  });
  app.use('/api/*', bodyLimit({ maxSize: MAX_PHOTO_BYTES + 50_000, onError: (c) => c.json({ error: 'That photo is too big.' }, 413) }));

  app.get('/api/stalls', async (c) => {
    const rows = await c.get('services').store.listStalls();
    return c.json({ stalls: rows.map(toPublic) });
  });

  app.get('/api/photos/:key', async (c) => {
    const key = c.req.param('key');
    const photo = /^[0-9a-f-]{36}\.jpg$/.test(key) ? await c.get('services').photos.get(key) : null;
    if (!photo) throw new Refusal(404, 'No photo here.');
    return c.body(photo, 200, { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' });
  });

  app.get('/api/me', async (c) => {
    const user = await currentUser(c);
    return c.json({
      email: user?.email ?? null,
      isAdmin: isAdmin(c, user),
      stallIds: user ? await c.get('services').store.stallIdsAddedBy(user.id) : [],
    });
  });

  app.post('/api/sign-in/code', async (c) => {
    const { store, sendCode } = c.get('services');
    if (!sendCode) throw new Refusal(503, "Sign-in isn't switched on yet.");
    const email = emailInput.safeParse((await readJson(c)).email);
    if (!email.success) throw new Refusal(400, "That doesn't look like an email address.");
    await limit(c, 'code-address', address(c), 20, HOUR);
    await limit(c, 'code-email', email.data, 5, HOUR);

    // Discard the uneven top of the range, so every code is equally likely.
    const random = new Uint32Array(1);
    do crypto.getRandomValues(random);
    while (random[0]! >= 4_294_000_000);
    const code = String(random[0]! % 1_000_000).padStart(6, '0');

    await store.saveCode(email.data, await scramble(c, `code:${email.data}:${code}`), time(c) + CODE_LASTS);
    try {
      await sendCode(email.data, code);
    } catch (error) {
      console.error('Sign-in email failed:', error);
      throw new Refusal(503, "We couldn't send the email. Try again in a few minutes.");
    }
    return c.json({ ok: true });
  });

  app.post('/api/sign-in', async (c) => {
    const { store } = c.get('services');
    const body = await readJson(c);
    const email = emailInput.safeParse(body.email);
    const code = codeInput.safeParse(body.code);
    if (!email.success || !code.success) throw new Refusal(400, 'The code is 6 numbers.');
    await limit(c, 'sign-in-address', address(c), 30, HOUR);

    const hash = await scramble(c, `code:${email.data}:${code.data}`);
    const saved = await store.countCodeAttempt(email.data);
    const good =
      saved !== undefined && saved.attempts <= CODE_TRIES && saved.codeHash === hash &&
      (await store.useCode(email.data, hash, time(c)));
    if (!good) throw new Refusal(400, 'That code is wrong or has run out. Check it, or ask for a new one.');

    const user = await store.findOrAddUser(email.data, time(c));
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
    await store.addSession(await scramble(c, `session:${token}`), user.id, time(c) + SESSION_LASTS);
    setCookie(c, COOKIE, token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: new URL(c.req.url).protocol === 'https:',
      path: '/',
      maxAge: SESSION_LASTS / 1000,
    });
    return c.json({ ok: true });
  });

  app.post('/api/sign-out', async (c) => {
    const token = getCookie(c, COOKIE);
    if (token) await c.get('services').store.endSession(await scramble(c, `session:${token}`));
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  app.post('/api/stalls', async (c) => {
    const { store, photos } = c.get('services');
    const user = await requireUser(c);
    const { input, photo } = await readStall(c);
    // The phone picks the id, so a stall sent twice over bad signal is only added once.
    const id = (await c.req.formData()).get('id') ?? crypto.randomUUID();
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
      throw new Refusal(400, 'That request was not understood.');
    const existing = await store.getStallForAdmin(id);
    if (existing) {
      if (existing.createdBy !== user.id) throw new Refusal(403, 'That request was not understood.');
      return c.json({ stall: toPublic(existing) });
    }
    await limit(c, 'add-user', user.id, 10, DAY);
    await limit(c, 'add-address', address(c), 20, DAY);

    const photoKey = photo && (await storePhoto(c, photo));
    const now = time(c);
    const row: StallRow = {
      id,
      ...columns(input),
      photoKey,
      photoBytes: photo?.length ?? 0,
      stock: 'in_stock',
      checkedAt: now,
      confirmed: false,
      createdBy: user.id,
      ownerId: input.isOwner ? user.id : null,
      createdAt: now,
      updatedAt: now,
      hiddenAt: null,
      removedAt: null,
    };
    try {
      await store.addStall(row);
    } catch (error) {
      if (photoKey) await photos.remove(photoKey);
      throw error;
    }
    return c.json({ stall: toPublic(row) }, 201);
  });

  app.put('/api/stalls/:id', async (c) => {
    const { store, photos } = c.get('services');
    const user = await requireUser(c);
    const old = await store.getStall(c.req.param('id'));
    if (!old) throw new Refusal(404, "That stall isn't there any more.");
    if (old.createdBy !== user.id) throw new Refusal(403, 'Only the person who added this stall can change it.');
    const { input, photo, removePhoto } = await readStall(c);
    await limit(c, 'edit-user', user.id, 60, DAY);

    const newKey = photo && (await storePhoto(c, photo));
    const changes = {
      ...columns(input),
      updatedAt: time(c),
      ...(photo || removePhoto ? { photoKey: newKey, photoBytes: photo?.length ?? 0 } : {}),
    };
    try {
      await store.changeStall(old.id, changes);
    } catch (error) {
      if (newKey) await photos.remove(newKey);
      throw error;
    }
    if (old.photoKey && (photo || removePhoto)) await photos.remove(old.photoKey);
    return c.json({ stall: toPublic({ ...old, ...changes }) });
  });

  // No sign-in, so a passing driver can do it in one tap.
  app.post('/api/stalls/:id/check', async (c) => {
    const { store } = c.get('services');
    const input = checkInput.safeParse(await readJson(c));
    if (!input.success) throw new Refusal(400, 'That request was not understood.');
    const id = c.req.param('id');
    await limit(c, 'check-address', address(c), 60, HOUR);
    await limit(c, 'check-stall', `${id}:${address(c)}`, 6, HOUR);
    const old = await store.getStall(id);
    if (!old) throw new Refusal(404, "That stall isn't there any more.");

    const at = Math.round(time(c) - input.data.secondsAgo * 1000);
    // Someone else has checked since, or this one waited too long. Either way the newer answer stands.
    if (at < old.checkedAt || at < time(c) - CHECK_LASTS) return c.json({ stall: toPublic(old) });

    const user = await currentUser(c);
    const changes = {
      stock: input.data.check === 'still_right' ? old.stock : input.data.check,
      checkedAt: at,
      // The person who added it can't be the one who confirms it.
      confirmed: old.confirmed || user?.id !== old.createdBy,
    };
    await store.changeStall(id, changes);
    return c.json({ stall: toPublic({ ...old, ...changes }) });
  });

  app.post('/api/stalls/:id/reports', async (c) => {
    const { store } = c.get('services');
    const input = reportInput.safeParse(await readJson(c));
    if (!input.success) throw new Refusal(400, Object.values(fieldErrors(input.error))[0]!);
    const id = c.req.param('id');
    await limit(c, 'report-address', address(c), 10, DAY);
    await limit(c, 'report-stall', `${id}:${address(c)}`, 2, DAY);
    if (!(await store.getStall(id))) throw new Refusal(404, "That stall isn't there any more.");
    await store.addReport({ id: crypto.randomUUID(), stallId: id, ...input.data, createdAt: time(c), resolvedAt: null });
    return c.json({ ok: true }, 201);
  });

  app.get('/api/admin/stalls', async (c) => {
    await requireAdmin(c);
    const { store } = c.get('services');
    const [open, hidden, newest] = await Promise.all([store.openReports(), store.hiddenStalls(), store.newestStalls()]);
    const found = new Map<string, AdminStall>();
    for (const row of [...open.map((o) => o.stall), ...hidden, ...newest]) {
      if (found.has(row.id)) continue;
      found.set(row.id, {
        ...toPublic(row),
        hidden: row.hiddenAt !== null,
        addedAt: new Date(row.createdAt).toISOString(),
        reports: open
          .filter((o) => o.report.stallId === row.id)
          .map(({ report }) => ({
            id: report.id,
            reason: report.reason,
            note: report.note,
            createdAt: new Date(report.createdAt).toISOString(),
          })),
      });
    }
    return c.json({ stalls: [...found.values()] });
  });

  app.post('/api/admin/stalls/:id/:action', async (c) => {
    await requireAdmin(c);
    const { store, photos } = c.get('services');
    const { id, action } = c.req.param();
    const stall = await store.getStallForAdmin(id);
    if (!stall) throw new Refusal(404, "That stall isn't there any more.");

    if (action === 'hide') await store.changeStall(id, { hiddenAt: time(c) });
    else if (action === 'show') await store.changeStall(id, { hiddenAt: null });
    else if (action === 'remove') {
      await store.changeStall(id, {
        name: '', town: '', directions: '', lat: 0, lng: 0, products: [], payments: [],
        photoKey: null, photoBytes: 0, ownerId: null, hiddenAt: time(c), removedAt: time(c),
      });
      if (stall.photoKey) await photos.remove(stall.photoKey);
    } else if (action !== 'keep') throw new Refusal(404, 'Nothing here.');
    // Whatever the choice was, the reports have now been dealt with.
    await store.resolveReports(id, time(c));
    return c.json({ ok: true });
  });

  app.notFound((c) => c.json({ error: 'Nothing here.' }, 404));
  app.onError((error, c) => {
    if (error instanceof Refusal) return c.json({ error: error.message, fields: error.fields }, error.status);
    console.error(error);
    return c.json({ error: 'Something went wrong on our side. Try again soon.' }, 500);
  });
  return app;
}
