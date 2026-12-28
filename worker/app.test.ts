// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { memoryStore } from './memoryStore';
import { memoryPhotos, stripJpeg } from './photos';

const SITE = 'http://localhost';
const START = Date.UTC(2026, 11, 29);
const segment = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const ascii = (s: string) => [...s].map((ch) => ch.charCodeAt(0));
const EXIF = segment(0xe1, ascii('Exif\0\0GPS-SECRET'));
const JPEG = new Uint8Array([
  0xff, 0xd8, ...EXIF, ...segment(0xfe, ascii('COMMENT-SECRET')), ...segment(0xdb, [0, 1, 2]), ...segment(0xc0, [8, 0, 1, 0, 1]),
  ...segment(0xda, [1, 1, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9, ...ascii('TRAILING-SECRET'),
]);

const STALL = {
  position: { lat: -36.35, lng: 174.716 },
  region: 'Auckland',
  town: ' Ōtaki  Beach ',
  name: 'Eggs at Matakana',
  directions: 'Blue box by the gate.',
  products: [{ category: 'eggs', name: 'Eggs', price: '$8 a dozen' }],
  payments: ['cash'],
  isOwner: true,
  signposted: true,
};

let codes: string[];
let now: number;
let store: ReturnType<typeof memoryStore>;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  codes = [];
  now = START;
  store = memoryStore();
  const photos = memoryPhotos();
  app = createApp(() => ({
    store, photos, secret: 'test', admins: ['admin@example.com'], now: () => now, sendCode: async (_email, code) => void codes.push(code),
  }));
});

const post = (path: string, body: unknown, cookie = '') =>
  app.request(SITE + path, {
    method: 'POST',
    headers: { origin: SITE, 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  });

async function signIn(email = 'someone@example.com') {
  await post('/api/sign-in/code', { email });
  const response = await post('/api/sign-in', { email, code: codes.at(-1) });
  expect(response.status).toBe(200);
  return response.headers.get('set-cookie')!.split(';')[0]!;
}

function save(cookie: string, stall: unknown = STALL, extra: Record<string, string | Blob> = {}, path = '/api/stalls', method = 'POST') {
  const form = new FormData();
  form.set('stall', JSON.stringify(stall));
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return app.request(SITE + path, { method, headers: { origin: SITE, cookie }, body: form });
}
const listed = async () => ((await (await app.request(`${SITE}/api/stalls`)).json()) as { stalls: any[] }).stalls;

describe('sign-in', () => {
  it('lets each code be used once', async () => {
    const cookie = await signIn();
    const me = await app.request(`${SITE}/api/me`, { headers: { cookie } });
    expect(await me.json()).toEqual({ email: 'someone@example.com', isAdmin: false, stallIds: [] });
    expect((await post('/api/sign-in', { email: 'someone@example.com', code: codes[0] })).status).toBe(400);
  });
  it('refuses the right code after 5 wrong tries, or after 10 minutes', async () => {
    const email = 'a@example.com';
    await post('/api/sign-in/code', { email });
    const wrong = codes[0] === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect((await post('/api/sign-in', { email, code: wrong })).status).toBe(400);
    expect((await post('/api/sign-in', { email, code: codes[0] })).status).toBe(400);

    await post('/api/sign-in/code', { email });
    now += 10 * 60_000;
    expect((await post('/api/sign-in', { email, code: codes[1] })).status).toBe(400);
  });
  it('limits how many codes one address can be sent', async () => {
    for (let i = 0; i < 5; i++) expect((await post('/api/sign-in/code', { email: 'b@example.com' })).status).toBe(200);
    expect((await post('/api/sign-in/code', { email: 'B@example.com ' })).status).toBe(429);
    now += 3_600_000;
    expect((await post('/api/sign-in/code', { email: 'b@example.com' })).status).toBe(200);
  });
  it('ends on sign-out and after 90 days', async () => {
    const first = await signIn();
    await post('/api/sign-out', {}, first);
    expect((await save(first)).status).toBe(401);
    const second = await signIn();
    now += 90 * 86_400_000;
    expect((await save(second)).status).toBe(401);
  });
});

describe('adding a stall', () => {
  it('needs sign-in and our own site', async () => {
    expect((await save('')).status).toBe(401);
    const response = await app.request(`${SITE}/api/stalls`, { method: 'POST', headers: { origin: 'https://evil.example' } });
    expect(response.status).toBe(403);
  });
  it('shows straight away, unconfirmed, with nothing about the person', async () => {
    expect((await save(await signIn())).status).toBe(201);
    const [stall] = await listed();
    expect(stall).toMatchObject({ town: 'Ōtaki Beach', confirmed: false, stock: 'in_stock', isExample: false });
    expect(JSON.stringify(stall)).not.toMatch(/created|owner|example\.com/i);
  });
  it.each([
    ['a phone number', { directions: 'Call 021 555 1234 first' }, 'directions'],
    ['an email address', { name: 'eggs@example.com' }, 'name'],
    ['a bank account', { directions: 'Pay 12-3456-1234567-00' }, 'directions'],
    ['a spot in Australia', { position: { lat: -33.87, lng: 151.2 } }, 'position'],
    ['no products', { products: [] }, 'products'],
    ['a made-up region', { region: 'Narnia' }, 'region'],
    ['no roadside sign', { signposted: false }, 'signposted'],
    ['a very long name', { name: 'x'.repeat(61) }, 'name'],
  ])('refuses %s', async (_what, change, field) => {
    const response = await save(await signIn(), { ...STALL, ...change });
    expect(response.status).toBe(400);
    expect(Object.keys(((await response.json()) as any).fields)).toEqual([field]);
    expect(await listed()).toEqual([]);
  });
  it('allows prices and ordinary numbers', async () => {
    const ok = { ...STALL, directions: 'At 1204 State Highway 1, 200 m past the 100 km/h sign' };
    expect((await save(await signIn(), ok)).status).toBe(201);
  });
  it('stops at 10 a day', async () => {
    const cookie = await signIn();
    for (let i = 0; i < 10; i++) expect((await save(cookie)).status).toBe(201);
    expect((await save(cookie)).status).toBe(429);
  });
});

describe('photos', () => {
  it('removes location, comments and trailing data but keeps the picture', () => {
    const clean = stripJpeg(JPEG)!;
    expect(Buffer.from(clean).toString('latin1')).not.toContain('SECRET');
    expect([...clean.slice(-2)]).toEqual([0xff, 0xd9]);
    expect(Buffer.from(clean).includes(Buffer.from([0x12, 0xff, 0, 0x34, 0xff, 0xd0, 0x56]))).toBe(true);
  });
  it('refuses cut-off and non-JPEG files', () => {
    for (let end = 0; end < JPEG.length - 15; end++) expect(stripJpeg(JPEG.slice(0, end))).toBeNull();
    expect(stripJpeg(new Uint8Array(ascii('<svg onload=alert(1)>')))).toBeNull();
  });
  it('serves the cleaned photo', async () => {
    await save(await signIn(), STALL, { photo: new Blob([JPEG]) });
    const photo = await app.request(SITE + (await listed())[0].photoUrl);
    expect(photo.headers.get('content-type')).toBe('image/jpeg');
    expect(await photo.text()).not.toContain('SECRET');
  });
  it('refuses a photo that is too big', async () => {
    expect((await save(await signIn(), STALL, { photo: new Blob([new Uint8Array(1_520_000)]) })).status).toBe(413);
  });
});

describe('editing', () => {
  it('is only for the person who added the stall', async () => {
    const mine = await signIn('mine@example.com');
    await save(mine, STALL, { photo: new Blob([JPEG]) });
    const [before] = await listed();
    const path = `/api/stalls/${before.id}`;
    const changed = { ...STALL, name: 'Better eggs' };

    expect((await save(await signIn('other@example.com'), changed, {}, path, 'PUT')).status).toBe(403);
    expect((await save(mine, changed, {}, path, 'PUT')).status).toBe(200);
    expect((await listed())[0]).toMatchObject({ name: 'Better eggs', photoUrl: before.photoUrl });

    await save(mine, changed, { removePhoto: 'yes' }, path, 'PUT');
    expect((await listed())[0].photoUrl).toBeNull();
    expect((await app.request(SITE + before.photoUrl)).status).toBe(404);
  });
});

it('hides stalls an admin has hidden', async () => {
  await save(await signIn());
  await store.changeStall((await listed())[0].id, { hiddenAt: now });
  expect(await listed()).toEqual([]);
});

describe('stock checks', () => {
  const check = (id: string, value: string, cookie = '') => post(`/api/stalls/${id}/check`, { check: value, secondsAgo: 0 }, cookie);

  it('need no sign-in, and update the stock and time', async () => {
    await save(await signIn());
    const { id } = (await listed())[0];
    now += 4 * 86_400_000;
    expect((await check(id, 'sold_out')).status).toBe(200);
    expect((await listed())[0]).toMatchObject({ stock: 'sold_out', confirmed: true, checkedAt: new Date(now).toISOString() });
    now += 60_000;
    await check(id, 'still_right');
    expect((await listed())[0]).toMatchObject({ stock: 'sold_out', checkedAt: new Date(now).toISOString() });
  });
  it("don't let people confirm their own stall", async () => {
    const mine = await signIn();
    await save(mine);
    const { id } = (await listed())[0];
    now += 1000;
    await check(id, 'still_right', mine);
    expect((await listed())[0].confirmed).toBe(false);
    now += 1000;
    await check(id, 'still_right', await signIn('visitor@example.com'));
    expect((await listed())[0].confirmed).toBe(true);
  });
  it('are limited, checked and need a real stall', async () => {
    await save(await signIn());
    const { id } = (await listed())[0];
    expect((await check(id, 'free_money')).status).toBe(400);
    expect((await check('nope', 'in_stock')).status).toBe(404);
    for (let i = 0; i < 6; i++) expect((await check(id, 'in_stock')).status).toBe(200);
    expect((await check(id, 'in_stock')).status).toBe(429);
  });
});

describe('things sent late', () => {
  const late = (id: string, check: string, at: number) => post(`/api/stalls/${id}/check`, { check, secondsAgo: (now - at) / 1000 });

  it('uses the time of the tap, and never replaces a newer check', async () => {
    await save(await signIn());
    const { id } = (await listed())[0];
    now += 5 * 3_600_000;
    await late(id, 'sold_out', now - 3_600_000);
    expect((await listed())[0]).toMatchObject({ stock: 'sold_out', checkedAt: new Date(now - 3_600_000).toISOString() });
    expect((await late(id, 'in_stock', now - 2 * 3_600_000)).status).toBe(200);
    expect((await listed())[0].stock).toBe('sold_out');
    expect((await late(id, 'in_stock', now + 86_400_000)).status).toBe(400);
  });
  it('ignores checks more than a week old', async () => {
    await save(await signIn());
    const { id } = (await listed())[0];
    now += 20 * 86_400_000;
    await late(id, 'sold_out', now - 8 * 86_400_000);
    expect((await listed())[0].stock).toBe('in_stock');
  });
  it('adds a stall once, however often it is sent', async () => {
    const mine = await signIn();
    const id = crypto.randomUUID();
    expect((await save(mine, STALL, { id })).status).toBe(201);
    expect((await save(mine, STALL, { id })).status).toBe(200);
    expect(await listed()).toHaveLength(1);
    expect((await save(await signIn('other@example.com'), STALL, { id })).status).toBe(403);
    expect((await save(mine, STALL, { id: '../x' })).status).toBe(400);
  });
});

describe('reports and admin', () => {
  const report = (id: string, body: unknown = { reason: 'gone', note: ' Moved ' }) => post(`/api/stalls/${id}/reports`, body);
  const adminList = async (cookie: string) =>
    ((await (await app.request(`${SITE}/api/admin/stalls`, { headers: { cookie } })).json()) as { stalls: any[] }).stalls;
  const act = (id: string, action: string, cookie: string) => post(`/api/admin/stalls/${id}/${action}`, {}, cookie);

  it('shows reports to admins only', async () => {
    const mine = await signIn();
    await save(mine);
    const { id } = (await listed())[0];
    expect((await report(id)).status).toBe(201);
    expect((await report(id, { reason: 'boring', note: '' })).status).toBe(400);
    expect(JSON.stringify(await listed())).not.toContain('Moved');

    for (const cookie of ['', mine]) {
      const status = cookie ? 403 : 401;
      expect((await app.request(`${SITE}/api/admin/stalls`, { headers: { cookie } })).status).toBe(status);
      for (const action of ['hide', 'show', 'remove', 'keep']) expect((await act(id, action, cookie)).status).toBe(status);
    }
    const [stall] = await adminList(await signIn('Admin@example.com'));
    expect(stall.reports).toMatchObject([{ reason: 'gone', note: 'Moved' }]);
    expect(JSON.stringify(stall)).not.toContain('someone@example.com');
  });
  it('limits reports about one stall', async () => {
    await save(await signIn());
    const { id } = (await listed())[0];
    await report(id);
    await report(id);
    expect((await report(id)).status).toBe(429);
  });
  it('hides, shows and clears reports', async () => {
    await save(await signIn());
    const { id } = (await listed())[0];
    const admin = await signIn('admin@example.com');
    await report(id);
    await act(id, 'keep', admin);
    expect((await adminList(admin))[0]).toMatchObject({ hidden: false, reports: [] });

    await act(id, 'hide', admin);
    expect(await listed()).toEqual([]);
    expect((await post(`/api/stalls/${id}/check`, { check: 'in_stock', secondsAgo: 0 })).status).toBe(404);
    expect((await adminList(admin))[0].hidden).toBe(true);
    await act(id, 'show', admin);
    expect(await listed()).toHaveLength(1);
  });
  it('wipes a removed stall and its photo for good', async () => {
    await save(await signIn(), STALL, { photo: new Blob([JPEG]) });
    const { id, photoUrl } = (await listed())[0];
    const admin = await signIn('admin@example.com');
    expect((await act(id, 'remove', admin)).status).toBe(200);
    expect(await listed()).toEqual([]);
    expect(await adminList(admin)).toEqual([]);
    expect((await app.request(SITE + photoUrl)).status).toBe(404);
    expect((await act(id, 'show', admin)).status).toBe(404);
  });
});
