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
    store, photos, secret: 'test', now: () => now, sendCode: async (_email, code) => void codes.push(code),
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
    expect(await me.json()).toEqual({ email: 'someone@example.com', stallIds: [] });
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
